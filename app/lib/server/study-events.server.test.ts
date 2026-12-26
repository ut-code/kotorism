import { afterEach, beforeAll, describe, expect, it, setSystemTime, vi } from "bun:test";

import { eq } from "drizzle-orm";
import { db } from "@/lib/server/db/index.server";
import { notebooks, studyEvents } from "@/lib/server/db/schema";
import { requireUser } from "@/lib/server/session.server";
import {
  addEditor,
  applyMigrations,
  countRows,
  createNotebook,
  createUser,
} from "@/lib/server/test/db";
import { toStudyDay } from "@/lib/shared/study-calendar";

import { deleteNotebook } from "./my-notebooks/actions.server";
import {
  getDeckOptions,
  getPeriodDetail,
  recordStudyEvent,
  recordStudyTime,
} from "./study-events.server";

vi.mock("@/lib/server/session.server", () => ({ requireUser: vi.fn() }));
// 教材のセクション一覧（MDX）はこのテストの対象外なので読み込まない
vi.mock("@/lib/shared/learn/content", () => ({
  getSections: vi.fn(async (language: string) =>
    language === "french" ? [{ sectionSlug: "greetings", title: "あいさつ" }] : [],
  ),
}));

beforeAll(async () => {
  await applyMigrations();
});

afterEach(() => {
  setSystemTime();
});

const noFilters = { language: "", deck: "", type: "" };

describe("削除した単語帳の学習記録", () => {
  it("単語帳を削除しても学習記録は残り、学習カレンダーには元の名前に（削除済み）を付けて出す", async () => {
    const user = await createUser();
    const notebook = await db
      .update(notebooks)
      .set({ title: "フランス語の基本単語" })
      .where(eq(notebooks.id, (await createNotebook(user.id)).id))
      .returning()
      .get();
    // 学習の記録と、日ごとの集計を一緒に書く（アプリと同じ書き方）
    await recordStudyEvent(user.id, {
      eventType: "card_study",
      itemId: "card-1",
      deckId: notebook.id,
    });

    vi.mocked(requireUser).mockResolvedValue(user as never);
    await deleteNotebook(notebook.id).catch((error) => {
      // 削除後は一覧へ redirect する（Response が throw される）
      if (!(error instanceof Response)) throw error;
    });

    expect(await countRows(notebooks, { id: notebook.id })).toBe(0);
    const today = toStudyDay(new Date());
    const detail = await getPeriodDetail(user.id, today, today, noFilters);
    expect(detail.materials).toHaveLength(1);
    expect(detail.materials[0].label).toBe("フランス語の基本単語（削除済み）");
    expect(detail.materials[0].href).toBeNull();

    // 学習カレンダーの単語帳の絞り込みにも、記録のある削除済みの単語帳を出す
    expect(await getDeckOptions(user.id)).toContainEqual({
      id: notebook.id,
      title: "フランス語の基本単語（削除済み）",
    });
  });

  it("記録の無い削除済みの単語帳は、絞り込みに出さない", async () => {
    const user = await createUser();
    const notebook = await createNotebook(user.id);
    vi.mocked(requireUser).mockResolvedValue(user as never);
    await deleteNotebook(notebook.id).catch((error) => {
      if (!(error instanceof Response)) throw error;
    });
    expect(await getDeckOptions(user.id)).toEqual([]);
  });
});

describe("getPeriodDetail", () => {
  function at(day: string, time = "12:00") {
    setSystemTime(new Date(`${day}T${time}:00+09:00`));
  }

  it("学んだ単語は同じ日の重複だけを除き、復習と件数を数える", async () => {
    const user = await createUser();
    at("2026-06-01");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c1" });
    await recordStudyEvent(user.id, { eventType: "card_quiz", itemId: "c1" });
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c2" });
    await recordStudyEvent(user.id, { eventType: "card_review", itemId: "c1" });
    at("2026-06-02");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c1" });
    await recordStudyEvent(user.id, {
      eventType: "section_review",
      itemId: "greetings",
      language: "french",
    });
    at("2026-06-03");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c3" });

    const detail = await getPeriodDetail(user.id, "2026-06-01", "2026-06-02", noFilters);
    expect(detail.totalCount).toBe(6);
    expect(detail.learnedWordCount).toBe(3);
    expect(detail.reviewCount).toBe(2);
    expect(detail.truncated).toBe(false);
  });

  it("日本時間の日付で期間を区切る", async () => {
    const user = await createUser();
    at("2026-06-01", "00:00");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c1" });
    at("2026-06-01", "23:59");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c2" });
    at("2026-06-02", "00:00");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c3" });
    expect((await getPeriodDetail(user.id, "2026-06-01", "2026-06-01", noFilters)).totalCount).toBe(
      2,
    );
  });

  it("教材ごとに件数と時間をまとめ、時間の長い順、同じなら件数の多い順に並べる", async () => {
    const user = await createUser();
    const owner = await createUser();
    const own = await createNotebook(user.id);
    const shared = await createNotebook(owner.id);
    await addEditor(shared.id, user.id);
    const unshared = await createNotebook(owner.id);
    at("2026-06-01");
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c1", deckId: own.id });
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c2", deckId: own.id });
    await recordStudyEvent(user.id, { eventType: "card_quiz", itemId: "c1", deckId: own.id });
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c3", deckId: shared.id });
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c4", deckId: unshared.id });
    await recordStudyEvent(user.id, { eventType: "card_study", itemId: "c5", deckId: unshared.id });
    await recordStudyTime(
      user.id,
      "tab-1",
      { eventType: "section_study", itemId: "greetings", language: "french" },
      100,
    );
    at("2026-06-02");
    await recordStudyTime(
      user.id,
      "tab-2",
      { eventType: "section_study", itemId: "greetings", language: "french" },
      20,
    );
    await recordStudyTime(
      user.id,
      "tab-3",
      { eventType: "essay", itemId: "e1", language: "german" },
      60,
    );
    await recordStudyTime(
      user.id,
      "tab-4",
      { eventType: "section_study", itemId: "gone", language: "french" },
      30,
    );

    const detail = await getPeriodDetail(user.id, "2026-06-01", "2026-06-03", noFilters);
    expect(detail.totalSeconds).toBe(210);
    expect(
      detail.materials.map(({ label, category, href, seconds }) => ({
        label,
        category,
        href,
        seconds,
      })),
    ).toEqual([
      { label: "あいさつ", category: "フランス語", href: "/learn/french/greetings", seconds: 120 },
      { label: "作文", category: "ドイツ語", href: null, seconds: 60 },
      { label: "（削除された学習ページ）", category: "フランス語", href: null, seconds: 30 },
      { label: own.title, category: "My単語帳", href: `/my-notebooks/${own.id}`, seconds: 0 },
      {
        label: "（削除された、または共有が解除された単語帳）",
        category: "My単語帳",
        href: null,
        seconds: 0,
      },
      { label: shared.title, category: "My単語帳", href: `/my-notebooks/${shared.id}`, seconds: 0 },
    ]);
    expect(detail.materials[3].counts).toEqual([
      { eventType: "card_study", label: "暗記学習", count: 2 },
      { eventType: "card_quiz", label: "単語帳クイズ", count: 1 },
    ]);
    expect(detail.days).toEqual([
      { day: "2026-06-01", seconds: { "section:french:greetings": 100 } },
      {
        day: "2026-06-02",
        seconds: { "section:french:greetings": 20, "essay:german": 60, "section:french:gone": 30 },
      },
      { day: "2026-06-03", seconds: {} },
    ]);
  });
});

describe("getPeriodDetail の教材のまとめ方（続き）", () => {
  function at(day: string) {
    setSystemTime(new Date(`${day}T12:00:00+09:00`));
  }

  it("学習記録の言語・単語帳も教材に使い、翻訳は言語ごとにまとめる", async () => {
    const user = await createUser();
    const own = await createNotebook(user.id);
    at("2026-06-01");
    await recordStudyEvent(user.id, {
      eventType: "section_review",
      itemId: "greetings",
      language: "french",
    });
    await recordStudyEvent(user.id, { eventType: "translation", itemId: "t1", language: "german" });
    await recordStudyEvent(user.id, { eventType: "translation", itemId: "t2", language: "german" });
    await recordStudyTime(
      user.id,
      "tab-1",
      { eventType: "card_study", itemId: "c1", deckId: own.id },
      30,
    );

    const detail = await getPeriodDetail(user.id, "2026-06-01", "2026-06-01", noFilters);
    expect(
      detail.materials.map(({ key, label, category, seconds }) => ({
        key,
        label,
        category,
        seconds,
      })),
    ).toEqual([
      { key: `deck:${own.id}`, label: own.title, category: "My単語帳", seconds: 30 },
      { key: "translation:german", label: "翻訳", category: "ドイツ語", seconds: 0 },
      { key: "section:french:greetings", label: "あいさつ", category: "フランス語", seconds: 0 },
    ]);
  });

  it("学習時間の多い教材を、先に記録したものより上に並べる", async () => {
    const user = await createUser();
    at("2026-06-01");
    await recordStudyTime(
      user.id,
      "tab-1",
      { eventType: "essay", itemId: "e1", language: "french" },
      10,
    );
    await recordStudyTime(
      user.id,
      "tab-2",
      { eventType: "essay", itemId: "e2", language: "german" },
      50,
    );
    const detail = await getPeriodDetail(user.id, "2026-06-01", "2026-06-01", noFilters);
    expect(detail.materials.map((m) => m.key)).toEqual(["essay:german", "essay:french"]);
  });

  it("読み込む上限ちょうどの数のイベントがあれば、一部を読み込めなかったかもしれないと知らせる", async () => {
    const user = await createUser();
    const occurredAt = new Date("2026-06-01T03:00:00Z");
    const rows = Array.from({ length: 20000 }, (_, i) => ({
      userId: user.id,
      occurredAt,
      eventType: "card_study",
      itemId: `c${i}`,
    }));
    for (let i = 0; i < rows.length; i += 2000) {
      await db.insert(studyEvents).values(rows.slice(i, i + 2000));
    }
    expect((await getPeriodDetail(user.id, "2026-06-01", "2026-06-01", noFilters)).truncated).toBe(
      true,
    );
    await db.delete(studyEvents).where(eq(studyEvents.itemId, "c0"));
    expect((await getPeriodDetail(user.id, "2026-06-01", "2026-06-01", noFilters)).truncated).toBe(
      false,
    );
  });
});
