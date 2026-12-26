import { and, asc, eq, sql } from "drizzle-orm";

import { db, outer } from "@/lib/server/db/index.server";
import { cardProgress, cards, notebooks } from "@/lib/server/db/schema";

// 単語帳と、その中の単語を position 昇順（＝Excelの元の並び順）で取得する
export function findNotebookWithCards(notebookId: string) {
  return db.query.notebooks.findFirst({
    where: eq(notebooks.id, notebookId),
    with: { cards: { orderBy: asc(cards.position) } },
  });
}

// ★・表示回数はユーザーごとに独立しているため、単語帳の中の自分の進捗だけを取得する
export function findCardProgress(userId: string, notebookId: string) {
  return db
    .select({
      cardId: cardProgress.cardId,
      starred: cardProgress.starred,
      starCount: cardProgress.starCount,
      viewCount: cardProgress.viewCount,
    })
    .from(cardProgress)
    .innerJoin(cards, eq(cards.id, cardProgress.cardId))
    .where(and(eq(cardProgress.userId, userId), eq(cards.notebookId, notebookId)));
}

// 単語帳ごとの単語数（select の列に使う）
export const cardCount =
  sql<number>`(select count(*) from ${cards} where ${cards.notebookId} = ${outer(notebooks.id)})`.mapWith(
    Number,
  );
