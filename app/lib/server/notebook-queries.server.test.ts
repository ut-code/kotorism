import { beforeAll, describe, expect, it } from "bun:test";

import { db } from "@/lib/server/db/index.server";
import { cardProgress, notebooks } from "@/lib/server/db/schema";
import {
  cardCount,
  findCardProgress,
  findNotebookWithCards,
} from "@/lib/server/notebook-queries.server";
import { applyMigrations, createCard, createNotebook, createUser } from "@/lib/server/test/db";

beforeAll(async () => {
  await applyMigrations();
});

describe("cardCount", () => {
  it("単語帳ごとに、その単語帳の単語だけを数える", async () => {
    const user = await createUser();
    const withCards = await createNotebook(user.id);
    const empty = await createNotebook(user.id);
    await createCard(withCards.id, "a", 0);
    await createCard(withCards.id, "b", 1);

    const rows = await db.select({ id: notebooks.id, cardCount }).from(notebooks);
    const counts = Object.fromEntries(rows.map((row) => [row.id, row.cardCount]));
    expect(counts).toMatchObject({ [withCards.id]: 2, [empty.id]: 0 });
  });
});

describe("findNotebookWithCards", () => {
  it("単語を並び順に返す", async () => {
    const user = await createUser();
    const notebook = await createNotebook(user.id);
    const heads = Array.from({ length: 12 }, (_, n) => `w${String(n).padStart(2, "0")}`);
    for (const [n, head] of [...heads.entries()].reverse()) await createCard(notebook.id, head, n);
    const found = await findNotebookWithCards(notebook.id);
    expect(found?.cards.map((card) => (card.data as { head: string }).head)).toEqual(heads);
  });
});

describe("findCardProgress", () => {
  it("自分の、この単語帳の単語の進捗だけを返す", async () => {
    const [me, other] = [await createUser(), await createUser()];
    const notebook = await createNotebook(me.id);
    const otherNotebook = await createNotebook(me.id);
    const card = await createCard(notebook.id, "a");
    const otherCard = await createCard(otherNotebook.id, "b");
    await db.insert(cardProgress).values([
      { cardId: card.id, userId: me.id, starred: true, starCount: 2, viewCount: 3 },
      { cardId: card.id, userId: other.id, starCount: 9 },
      { cardId: otherCard.id, userId: me.id, starCount: 5 },
    ]);
    expect(await findCardProgress(me.id, notebook.id)).toEqual([
      { cardId: card.id, starred: true, starCount: 2, viewCount: 3 },
    ]);
  });
});
