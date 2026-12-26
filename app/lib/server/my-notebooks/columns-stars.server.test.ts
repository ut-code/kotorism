import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { cardProgress, cards, notebooks } from "@/lib/server/db/schema";
import type { CardData } from "@/lib/shared/card-data";
import { requireUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import {
  addEditor,
  applyMigrations,
  createCard,
  createNotebook,
  createUser,
  getRow,
  getRows,
} from "@/lib/server/test/db";

import {
  addNotebookColumn,
  addStar,
  deleteNotebookColumn,
  incrementViewCount,
  recordCardQuizAnswer,
  renameNotebookColumn,
  resetAllStars,
  resetStar,
} from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));

const loginAs = (user: { id: string }) => vi.mocked(requireUser).mockResolvedValue(user as never);

function nameForm(name: string) {
  const formData = new FormData();
  formData.set("name", name);
  return formData;
}

let owner: { id: string };
let editor: { id: string };
let notebook: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  [owner, editor] = await Promise.all([createUser(), createUser()]);
  notebook = await createNotebook(owner.id);
  await addEditor(notebook.id, editor.id);
  loginAs(editor);
});

const columnsOf = async () => (await getRow(notebooks, { id: notebook.id })).columns;
const cardData = async (id: string) => (await getRow(cards, { id })).data as CardData;

describe("addNotebookColumn", () => {
  it("末尾に列を足し、同じ名前の列は足さない", async () => {
    expect(await addNotebookColumn(notebook.id, nameForm("発音"))).toEqual({});
    expect(await columnsOf()).toEqual(["見出し語", "意味", "発音"]);
    expect(await addNotebookColumn(notebook.id, nameForm("意味"))).toEqual({
      error: "同じ名前の列がすでにあります。",
    });
    expect(await columnsOf()).toEqual(["見出し語", "意味", "発音"]);
  });
});

describe("renameNotebookColumn", () => {
  it("2列目以降は、単語の値も新しい列名へ付け替える", async () => {
    const card = await createCard(notebook.id, "chat");
    expect(await renameNotebookColumn(notebook.id, 1, nameForm("和訳"))).toEqual({});
    expect(await columnsOf()).toEqual(["見出し語", "和訳"]);
    expect((await cardData(card.id)).rows).toEqual([{ 和訳: "chatの意味" }]);
  });

  it("見出し語の列は名前だけを変える", async () => {
    const card = await createCard(notebook.id, "chat");
    expect(await renameNotebookColumn(notebook.id, 0, nameForm("単語"))).toEqual({});
    expect(await columnsOf()).toEqual(["単語", "意味"]);
    expect(await cardData(card.id)).toEqual({ head: "chat", rows: [{ 意味: "chatの意味" }] });
  });

  it("同じ名前なら何もせず、ほかの列と重なる名前や無い列はエラーにする", async () => {
    expect(await renameNotebookColumn(notebook.id, 1, nameForm("意味"))).toEqual({});
    expect(await renameNotebookColumn(notebook.id, 1, nameForm("見出し語"))).toEqual({
      error: "同じ名前の列がすでにあります。",
    });
    expect(await renameNotebookColumn(notebook.id, 2, nameForm("発音"))).toEqual({
      error: "指定された列が見つかりません。",
    });
    expect(await columnsOf()).toEqual(["見出し語", "意味"]);
  });
});

describe("deleteNotebookColumn", () => {
  it("列と、単語のその列の値を消す", async () => {
    await addNotebookColumn(notebook.id, nameForm("発音"));
    const card = await createCard(notebook.id, "chat");
    await deleteNotebookColumn(notebook.id, 1);
    expect(await columnsOf()).toEqual(["見出し語", "発音"]);
    expect((await cardData(card.id)).rows).toEqual([{}]);
  });

  it("見出し語の列と、無い列は消さない", async () => {
    await deleteNotebookColumn(notebook.id, 0);
    await deleteNotebookColumn(notebook.id, 2);
    await deleteNotebookColumn(notebook.id, -1);
    expect(await columnsOf()).toEqual(["見出し語", "意味"]);
  });
});

describe("★の付け直し", () => {
  const progressOf = (cardId: string, userId: string) => getRow(cardProgress, { cardId, userId });

  it("表の★は押すたびに回数を増やし、外さない", async () => {
    const card = await createCard(notebook.id, "chat");
    await addStar(card.id, notebook.id);
    await addStar(card.id, notebook.id);
    expect(await progressOf(card.id, editor.id)).toMatchObject({ starred: true, starCount: 2 });
  });

  it("1枚のリセットは、その単語の自分の★だけを未使用に戻す", async () => {
    const card = await createCard(notebook.id, "chat");
    loginAs(owner);
    await addStar(card.id, notebook.id);
    loginAs(editor);
    await resetStar(card.id, notebook.id);
    expect(await progressOf(card.id, editor.id)).toMatchObject({ starred: false, starCount: 0 });
    expect(await progressOf(card.id, owner.id)).toMatchObject({ starred: true, starCount: 1 });
  });

  it("まとめてのリセットは、この単語帳の自分の★だけを戻す", async () => {
    const [first, second] = [
      await createCard(notebook.id, "a", 0),
      await createCard(notebook.id, "b", 1),
    ];
    const other = await createNotebook(editor.id);
    const otherCard = await createCard(other.id, "c");
    for (const card of [first, second]) await addStar(card.id, notebook.id);
    await addStar(otherCard.id, other.id);
    loginAs(owner);
    await addStar(first.id, notebook.id);

    loginAs(editor);
    await resetAllStars(notebook.id);
    expect(await getRows(cardProgress, { userId: editor.id, starred: true })).toEqual([
      expect.objectContaining({ cardId: otherCard.id, starCount: 1 }),
    ]);
    expect(await progressOf(first.id, owner.id)).toMatchObject({ starred: true, starCount: 1 });
  });
});

describe("学習の記録", () => {
  beforeEach(() => {
    vi.mocked(recordStudyEvent).mockClear();
  });

  it("表示回数を増やし、暗記学習と★の復習を分けて記録する", async () => {
    const card = await createCard(notebook.id, "chat");
    await incrementViewCount(card.id, notebook.id, "study");
    await incrementViewCount(card.id, notebook.id, "review");
    expect((await getRow(cardProgress, { cardId: card.id, userId: editor.id })).viewCount).toBe(2);
    expect(vi.mocked(recordStudyEvent).mock.calls).toEqual([
      [editor.id, { eventType: "card_study", itemId: card.id, deckId: notebook.id }],
      [editor.id, { eventType: "card_review", itemId: card.id, deckId: notebook.id }],
    ]);
  });

  it("単語帳クイズの解答を記録する", async () => {
    const card = await createCard(notebook.id, "chat");
    await recordCardQuizAnswer(card.id, notebook.id);
    expect(vi.mocked(recordStudyEvent)).toHaveBeenCalledWith(editor.id, {
      eventType: "card_quiz",
      itemId: card.id,
      deckId: notebook.id,
    });
  });

  it("ほかの単語帳のカードは記録しない", async () => {
    const other = await createNotebook(owner.id);
    const otherCard = await createCard(other.id, "chat");
    await expect(recordCardQuizAnswer(otherCard.id, notebook.id)).rejects.toBeDefined();
    expect(vi.mocked(recordStudyEvent)).not.toHaveBeenCalled();
  });
});
