import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/server/db/index.server";
import { cards, communityNotebookFavorites, notebooks } from "@/lib/server/db/schema";
import { requireUser } from "@/lib/server/session.server";
import {
  applyMigrations,
  countRows,
  createCard,
  createNotebook,
  createUser,
  getRow,
} from "@/lib/server/test/db";

import {
  addNotebookColumn,
  createCard as createCardAction,
  deleteNotebookColumn,
  moveCard,
  moveNotebook,
  moveNotebookColumn,
  toggleNotebookFavorite,
  updateCards,
} from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));

const loginAs = (user: { id: string }) => vi.mocked(requireUser).mockResolvedValue(user as never);

function form(entries: [string, string][]) {
  const formData = new FormData();
  for (const [key, value] of entries) formData.append(key, value);
  return formData;
}

const savedCards = () =>
  db.select().from(cards).where(eq(cards.notebookId, notebook.id)).orderBy(asc(cards.position));

let owner: { id: string };
let notebook: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  owner = await createUser();
  notebook = await createNotebook(owner.id);
  loginAs(owner);
});

describe("createCard の見出し語が空の行", () => {
  it("意味も空なら、上の単語に何も足さずに断る", async () => {
    await createCard(notebook.id, "chat");
    expect(
      await createCardAction(
        notebook.id,
        form([
          ["head", ""],
          ["row:0:意味", " "],
        ]),
      ),
    ).toEqual({
      error: "見出し語を入力してください（見出し語を空けると、上の単語の組として追加します）",
    });
  });

  it("長すぎる値は断る", async () => {
    await createCard(notebook.id, "chat");
    expect(
      await createCardAction(
        notebook.id,
        form([
          ["head", ""],
          ["row:0:意味", "a".repeat(1001)],
        ]),
      ),
    ).toEqual({ error: "1つの欄は1000文字以内で入力してください。" });
  });
});

describe("updateCards", () => {
  it("新しい単語だけでも保存し、いまの単語の後ろへ順に並べる", async () => {
    await createCard(notebook.id, "chat", 3);
    const state = await updateCards(
      notebook.id,
      form([
        ["newCardId", "n1"],
        ["newCardId", "n2"],
        ["newCardId", "n3"],
        ["card:n1:head", "chien"],
        ["card:n2:head", " "],
        ["card:n3:head", "oiseau"],
      ]),
    );
    expect(state).toEqual({});
    expect(
      (await savedCards()).map((c) => [c.position, (c.data as { head: string }).head]),
    ).toEqual([
      [3, "chat"],
      [4, "chien"],
      [5, "oiseau"],
    ]);
  });

  it("問題のある行は、行番号を付けて知らせる", async () => {
    const chat = await createCard(notebook.id, "chat", 0);
    expect(
      await updateCards(
        notebook.id,
        form([
          ["cardId", chat.id],
          [`card:${chat.id}:head`, ""],
        ]),
      ),
    ).toEqual({ error: "1行目の単語: 見出し語を入力してください。" });
    expect(
      await updateCards(
        notebook.id,
        form([
          ["cardId", chat.id],
          [`card:${chat.id}:head`, "chat"],
          ["newCardId", "n1"],
          ["newCardId", "n2"],
          ["card:n1:head", "chien"],
          ["card:n2:head", "oiseau"],
          ["card:n2:row:0:意味", "a".repeat(1001)],
        ]),
      ),
    ).toEqual({ error: "3行目の単語: 1つの欄は1000文字以内で入力してください。" });
  });

  it("上に単語が無いのに見出し語が空の行は、その行番号で知らせる", async () => {
    expect(
      await updateCards(
        notebook.id,
        form([
          ["newCardId", "n1"],
          ["card:n1:head", ""],
          ["card:n1:row:0:意味", "猫"],
        ]),
      ),
    ).toEqual({
      error:
        "1行目の単語: 見出し語を入力してください（見出し語を空けると、上の単語の組として追加します）",
    });
  });

  it("ほかの単語帳の単語が混ざっていたら、何も保存しない", async () => {
    const chat = await createCard(notebook.id, "chat", 0);
    const other = await createCard((await createNotebook(owner.id)).id, "maison", 0);
    expect(
      await updateCards(
        notebook.id,
        form([
          ["cardId", chat.id],
          [`card:${chat.id}:head`, "changed"],
          ["cardId", other.id],
          [`card:${other.id}:head`, "changed"],
        ]),
      ),
    ).toEqual({ error: "保存できない単語が含まれています。ページを再読み込みしてください。" });
    expect((await savedCards()).map((c) => (c.data as { head: string }).head)).toEqual(["chat"]);
  });
});

describe("全体共有のお気に入り", () => {
  const favoriteRows = () => countRows(communityNotebookFavorites, { notebookId: notebook.id });

  it("全体共有中の単語帳をお気に入りにすると、みんなの単語帳でもお気に入りにし、外すと外す", async () => {
    const shared = await createNotebook(owner.id, { isCommunityShared: true });
    notebook = shared;
    await toggleNotebookFavorite(shared.id);
    expect(await favoriteRows()).toBe(1);
    await toggleNotebookFavorite(shared.id);
    expect(await favoriteRows()).toBe(0);
  });

  it("すでにみんなの単語帳でお気に入りでも、重ねて付けない", async () => {
    const shared = await createNotebook(owner.id, { isCommunityShared: true });
    notebook = shared;
    await db.insert(communityNotebookFavorites).values({ notebookId: shared.id, userId: owner.id });
    await toggleNotebookFavorite(shared.id);
    expect(await favoriteRows()).toBe(1);
  });

  it("共有していない単語帳では、みんなの単語帳のお気に入りを付けない", async () => {
    await toggleNotebookFavorite(notebook.id);
    expect(await favoriteRows()).toBe(0);
  });
});

describe("moveNotebook", () => {
  it("前に入れる単語帳が見つからなければ、動かさずに知らせる", async () => {
    expect(
      await moveNotebook(
        form([
          ["notebookId", notebook.id],
          ["beforeNotebookId", "missing"],
        ]),
      ),
    ).toEqual({ error: "並べ替える単語帳が見つかりません。ページを再読み込みしてください。" });
  });
});

describe("updateCards の空の行", () => {
  it("何も入力していない新しい行は、先頭にあっても飛ばす", async () => {
    const state = await updateCards(
      notebook.id,
      form([
        ["newCardId", "n1"],
        ["newCardId", "n2"],
        ["card:n1:head", " "],
        ["card:n1:row:0:意味", ""],
        ["card:n2:head", "chien"],
      ]),
    );
    expect(state).toEqual({});
    expect((await savedCards()).map((c) => (c.data as { head: string }).head)).toEqual(["chien"]);
  });
});

describe("列と単語の並べ替え・削除の境界", () => {
  const columnForm = (from: number, insertAt: number) =>
    form([
      ["from", String(from)],
      ["insertAt", String(insertAt)],
    ]);

  it("列は見出し語の後ろの範囲でだけ動かせる", async () => {
    await addNotebookColumn(notebook.id, form([["name", "発音"]]));
    await addNotebookColumn(notebook.id, form([["name", "例文"]]));
    const error = { error: "並べ替えの位置が正しくありません。" };
    expect(await moveNotebookColumn(notebook.id, columnForm(4, 1))).toEqual(error);
    expect(await moveNotebookColumn(notebook.id, columnForm(1, 5))).toEqual(error);
    expect(await moveNotebookColumn(notebook.id, columnForm(1, 4))).toEqual({});
    expect((await getRow(notebooks, { id: notebook.id })).columns).toEqual([
      "見出し語",
      "発音",
      "例文",
      "意味",
    ]);
  });

  it("列を消しても、ほかの列の値は残す", async () => {
    await addNotebookColumn(notebook.id, form([["name", "発音"]]));
    const card = await createCard(notebook.id, "chat");
    await db
      .update(cards)
      .set({ data: { head: "chat", rows: [{ 意味: "猫", 発音: "ʃa" }] } })
      .where(eq(cards.id, card.id));
    await deleteNotebookColumn(notebook.id, 1);
    expect((await getRow(cards, { id: card.id })).data).toEqual({
      head: "chat",
      rows: [{ 発音: "ʃa" }],
    });
  });

  it("並びに無い位置や、末尾より後ろへは単語を動かさない", async () => {
    const chat = await createCard(notebook.id, "chat", 0);
    await createCard(notebook.id, "chien", 1);
    const error = { error: "単語の並びが変わっています。ページを再読み込みしてください。" };
    const moveForm = (from: number, insertAt: number, cardId: string) =>
      form([
        ["from", String(from)],
        ["insertAt", String(insertAt)],
        ["cardId", cardId],
      ]);
    expect(await moveCard(notebook.id, moveForm(5, 0, chat.id))).toEqual(error);
    expect(await moveCard(notebook.id, moveForm(0, 3, chat.id))).toEqual(error);
    expect(await moveCard(notebook.id, moveForm(0, 2, chat.id))).toEqual({});
    expect((await savedCards()).map((c) => (c.data as { head: string }).head)).toEqual([
      "chien",
      "chat",
    ]);
  });
});
