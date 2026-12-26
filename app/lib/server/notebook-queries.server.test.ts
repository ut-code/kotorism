import { beforeAll, describe, expect, it } from "bun:test";

import { db } from "@/lib/server/db/index.server";
import { notebooks } from "@/lib/server/db/schema";
import { cardCount } from "@/lib/server/notebook-queries.server";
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
