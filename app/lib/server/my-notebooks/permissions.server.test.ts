import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { cardProgress, cards, notebooks } from "@/lib/server/db/schema";
import { requireUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import {
  addEditor,
  applyMigrations,
  countRows,
  createCard,
  createNotebook,
  createUser,
  getRow,
} from "@/lib/server/test/db";

import {
  addNotebookColumn,
  addStar,
  createCard as createCardAction,
  deleteCard,
  deleteNotebookColumn,
  importCardsFromExcel,
  incrementViewCount,
  moveCard,
  moveNotebookColumn,
  recordCardQuizAnswer,
  renameNotebookColumn,
  resetAllStars,
  resetStar,
  setStarCount,
  toggleStar,
  updateCard,
  updateCards,
} from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));

const loginAs = (user: { id: string }) => vi.mocked(requireUser).mockResolvedValue(user as never);

function form(entries: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) formData.set(key, value);
  return formData;
}

const NO_PERMISSION = "この単語帳を操作する権限がありません。";

let owner: { id: string };
let editor: { id: string };
let stranger: { id: string };
let notebook: { id: string };
let card: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  [owner, editor, stranger] = await Promise.all([createUser(), createUser(), createUser()]);
  notebook = await createNotebook(owner.id);
  await addEditor(notebook.id, editor.id);
  card = await createCard(notebook.id, "chat", 0);
  await createCard(notebook.id, "chien", 1);
  vi.mocked(recordStudyEvent).mockClear();
});

const snapshot = async () => ({
  notebook: await getRow(notebooks, { id: notebook.id }),
  cards: await countRows(cards, { notebookId: notebook.id }),
  card: await getRow(cards, { id: card.id }),
  progress: await countRows(cardProgress, {}),
});

const memberActions: [string, () => Promise<unknown>][] = [
  ["importCardsFromExcel", () => importCardsFromExcel(notebook.id, form({}))],
  ["createCard", () => createCardAction(notebook.id, form({ head: "maison" }))],
  ["updateCard", () => updateCard(card.id, notebook.id, form({ head: "changed" }))],
  ["updateCards", () => updateCards(notebook.id, form({ rows: "[]" }))],
  ["addNotebookColumn", () => addNotebookColumn(notebook.id, form({ name: "発音" }))],
  ["renameNotebookColumn", () => renameNotebookColumn(notebook.id, 1, form({ name: "和訳" }))],
  ["moveNotebookColumn", () => moveNotebookColumn(notebook.id, form({ from: "1", insertAt: "2" }))],
  ["deleteNotebookColumn", () => deleteNotebookColumn(notebook.id, 1)],
  ["moveCard", () => moveCard(notebook.id, form({ from: "0", insertAt: "2", cardId: card.id }))],
  ["deleteCard", () => deleteCard(card.id, notebook.id)],
  ["toggleStar", () => toggleStar(card.id, notebook.id)],
  ["addStar", () => addStar(card.id, notebook.id)],
  ["setStarCount", () => setStarCount(card.id, notebook.id, form({ count: "3" }))],
  ["resetStar", () => resetStar(card.id, notebook.id)],
  ["resetAllStars", () => resetAllStars(notebook.id)],
  ["incrementViewCount", () => incrementViewCount(card.id, notebook.id, "study")],
  ["recordCardQuizAnswer", () => recordCardQuizAnswer(card.id, notebook.id)],
];

describe("単語帳に関わっていない人", () => {
  it.each(memberActions)("%s は権限エラーにして何も変えない", async (_name, run) => {
    const before = await snapshot();
    loginAs(stranger);
    await expect(run()).rejects.toThrow(NO_PERMISSION);
    expect(await snapshot()).toEqual(before);
    expect(recordStudyEvent).not.toHaveBeenCalled();
  });
});

describe("ほかの単語帳のカード", () => {
  const cardActions: [string, (cardId: string) => Promise<unknown>][] = [
    ["toggleStar", (id) => toggleStar(id, notebook.id)],
    ["addStar", (id) => addStar(id, notebook.id)],
    ["setStarCount", (id) => setStarCount(id, notebook.id, form({ count: "3" }))],
    ["resetStar", (id) => resetStar(id, notebook.id)],
    ["incrementViewCount", (id) => incrementViewCount(id, notebook.id, "review")],
  ];

  it.each(cardActions)("%s は、自分の単語帳の ID を使っても操作できない", async (_name, run) => {
    const other = await createNotebook(editor.id);
    const otherCard = await createCard(other.id, "maison");
    loginAs(editor);
    await expect(run(otherCard.id)).rejects.toBeDefined();
    expect(await countRows(cardProgress, { cardId: otherCard.id })).toBe(0);
    expect(recordStudyEvent).not.toHaveBeenCalled();
  });
});
