import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
  vi,
} from "bun:test";

import { eq } from "drizzle-orm";
import { db } from "@/lib/server/db/index.server";
import { notebooks, sectionViews } from "@/lib/server/db/schema";
import {
  addEditor,
  applyMigrations,
  createNotebook,
  createUser,
  getRows,
} from "@/lib/server/test/db";

import {
  getRecentNotebooks,
  getRecentSections,
  recordNotebookView,
  recordSectionView,
} from "./recent-activity.server";

vi.mock("@/lib/shared/learn/content", () => ({
  getSections: vi.fn(async (language: string) =>
    language === "french"
      ? ["01", "02", "03", "04", "05"].map((slug) => ({ sectionSlug: slug, title: `第${slug}課` }))
      : [],
  ),
}));

let user: { id: string };
let minute = 0;

function tick() {
  minute += 1;
  setSystemTime(new Date(Date.UTC(2026, 5, 1, 0, minute)));
}

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  user = await createUser();
});

afterEach(() => {
  setSystemTime();
});

describe("最近見た単語帳", () => {
  it("最後に開いた順に3冊まで返し、開き直すと先頭に来る", async () => {
    const books = [];
    for (let i = 0; i < 4; i += 1) {
      const book = await createNotebook(user.id);
      await db
        .update(notebooks)
        .set({ title: `book-${i}` })
        .where(eq(notebooks.id, book.id));
      books.push(book);
      tick();
      await recordNotebookView(user.id, book.id);
    }
    tick();
    await recordNotebookView(user.id, books[0].id);

    expect((await getRecentNotebooks(user.id)).map((b) => b.title)).toEqual([
      "book-0",
      "book-3",
      "book-2",
    ]);
  });

  it("今も開ける単語帳だけを返す", async () => {
    const owner = await createUser();
    const shared = await createNotebook(owner.id);
    await addEditor(shared.id, user.id);
    const community = await createNotebook(owner.id, {
      isCommunityShared: true,
      allowCommunityEdits: true,
    });
    const readOnly = await createNotebook(owner.id, { isCommunityShared: true });
    const unshared = await createNotebook(owner.id);
    for (const book of [shared, community, readOnly, unshared]) {
      tick();
      await recordNotebookView(user.id, book.id);
    }

    expect((await getRecentNotebooks(user.id)).map((b) => b.id)).toEqual([community.id, shared.id]);
  });
});

describe("最近見た学習ページ", () => {
  it("存在しない言語・ページは記録しない", async () => {
    await recordSectionView(user.id, "klingon", "01");
    await recordSectionView(user.id, "french", "99");
    expect(await getRows(sectionViews, { userId: user.id })).toEqual([]);
  });

  it("同じページは1件にまとめ、最後に開いた順に3件まで返す", async () => {
    for (const slug of ["01", "02", "03", "04", "02"]) {
      tick();
      await recordSectionView(user.id, "french", slug);
    }
    expect(await getRows(sectionViews, { userId: user.id })).toHaveLength(4);
    expect(await getRecentSections(user.id)).toEqual([
      { href: "/learn/french/02", languageLabel: "フランス語", title: "第02課" },
      { href: "/learn/french/04", languageLabel: "フランス語", title: "第04課" },
      { href: "/learn/french/03", languageLabel: "フランス語", title: "第03課" },
    ]);
  });

  it("今は無いページを飛ばして、3件そろえる", async () => {
    for (const slug of ["01", "02", "03"]) {
      tick();
      await recordSectionView(user.id, "french", slug);
    }
    for (const [language, slug] of [
      ["french", "gone-1"],
      ["german", "01"],
      ["french", "gone-2"],
    ]) {
      tick();
      await db
        .insert(sectionViews)
        .values({ userId: user.id, language, sectionSlug: slug, lastViewedAt: new Date() });
    }
    expect((await getRecentSections(user.id)).map((s) => s.href)).toEqual([
      "/learn/french/03",
      "/learn/french/02",
      "/learn/french/01",
    ]);
  });
});
