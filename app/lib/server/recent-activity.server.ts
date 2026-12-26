import { getSections } from "@/lib/shared/learn/content";
import { getLanguage } from "@/lib/shared/learn/languages";
import { and, desc, eq, exists, or } from "drizzle-orm";

import { db, outer } from "@/lib/server/db/index.server";
import { notebookShares, notebookViews, notebooks, sectionViews } from "@/lib/server/db/schema";

const RECENT_NOTEBOOK_LIMIT = 3;
const RECENT_SECTION_LIMIT = 3;
// 削除・改名・アクセス権の喪失で表示できない履歴が混ざっても、上限件数をそろえられるよう多めに読む
const SCAN_FACTOR = 3;

import type { RecentNotebook, RecentSection } from "@/components/home/RecentActivity";

// 単語帳を開いた日時を記録する。呼び出し側でアクセス権の確認を済ませてから呼ぶ
export async function recordNotebookView(userId: string, notebookId: string) {
  const now = new Date();
  await db
    .insert(notebookViews)
    .values({ userId, notebookId, lastViewedAt: now })
    .onConflictDoUpdate({
      target: [notebookViews.userId, notebookViews.notebookId],
      set: { lastViewedAt: now },
    });
}

// 学習ページを開いた日時を記録する。存在しない言語・セクションは記録しない
export async function recordSectionView(userId: string, language: string, sectionSlug: string) {
  if (!getLanguage(language)) return;
  const sections = await getSections(language);
  if (!sections.some((s) => s.sectionSlug === sectionSlug)) return;

  const now = new Date();
  await db
    .insert(sectionViews)
    .values({ userId, language, sectionSlug, lastViewedAt: now })
    .onConflictDoUpdate({
      target: [sectionViews.userId, sectionViews.language, sectionViews.sectionSlug],
      set: { lastViewedAt: now },
    });
}

// 最後に開いた順に、最近見た単語帳を返す。
// 共同編集から外れた単語帳は出さないよう、今もアクセス権のあるものに絞る
export async function getRecentNotebooks(userId: string): Promise<RecentNotebook[]> {
  return db
    .select({ id: notebooks.id, title: notebooks.title })
    .from(notebookViews)
    .innerJoin(notebooks, eq(notebooks.id, notebookViews.notebookId))
    .where(
      and(
        eq(notebookViews.userId, userId),
        or(
          eq(notebooks.userId, userId),
          exists(
            db
              .select({ id: notebookShares.id })
              .from(notebookShares)
              .where(
                and(
                  eq(notebookShares.notebookId, outer(notebooks.id)),
                  eq(notebookShares.userId, userId),
                ),
              ),
          ),
          and(eq(notebooks.isCommunityShared, true), eq(notebooks.allowCommunityEdits, true)),
        ),
      ),
    )
    .orderBy(desc(notebookViews.lastViewedAt))
    .limit(RECENT_NOTEBOOK_LIMIT);
}

// 最後に開いた順に、最近見た学習ページを返す。削除・改名されて今は存在しないセクションは除く
export async function getRecentSections(userId: string): Promise<RecentSection[]> {
  const rows = await db
    .select({ language: sectionViews.language, sectionSlug: sectionViews.sectionSlug })
    .from(sectionViews)
    .where(eq(sectionViews.userId, userId))
    .orderBy(desc(sectionViews.lastViewedAt))
    .limit(RECENT_SECTION_LIMIT * SCAN_FACTOR);

  const recent: RecentSection[] = [];
  for (const row of rows) {
    const language = getLanguage(row.language);
    if (!language) continue;
    const section = (await getSections(row.language)).find(
      (s) => s.sectionSlug === row.sectionSlug,
    );
    if (!section) continue;
    recent.push({
      href: `/learn/${row.language}/${row.sectionSlug}`,
      languageLabel: language.label,
      title: section.title,
    });
    if (recent.length >= RECENT_SECTION_LIMIT) break;
  }
  return recent;
}
