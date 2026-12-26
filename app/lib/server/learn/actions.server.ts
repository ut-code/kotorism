import { and, eq } from "drizzle-orm";

import { db } from "@/lib/server/db/index.server";
import { sectionProgress } from "@/lib/server/db/schema";
import { getCurrentUser } from "@/lib/server/session.server";
import { recordSectionView as recordSectionViewForUser } from "@/lib/server/recent-activity.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import { getSections } from "@/lib/shared/learn/content";
import { getLanguage } from "@/lib/shared/learn/languages";
import {
  applyManualToggle,
  applyMarkReviewed,
  applyQuizAnswer,
  createInitialSectionProgressState,
  type SectionProgressState,
} from "../../shared/learn/section-progress";
import type { SectionProgressDTO } from "../../shared/learn/shared";

type Key = { language: string; sectionSlug: string };

const uniqueTarget = [
  sectionProgress.userId,
  sectionProgress.language,
  sectionProgress.sectionSlug,
];

function findRow(userId: string, key: Key) {
  return db.query.sectionProgress.findFirst({
    where: and(
      eq(sectionProgress.userId, userId),
      eq(sectionProgress.language, key.language),
      eq(sectionProgress.sectionSlug, key.sectionSlug),
    ),
  });
}

function toDTO(key: Key, state: SectionProgressState): SectionProgressDTO {
  return {
    ...key,
    attemptCount: state.attemptCount,
    correctCount: state.correctCount,
    box: state.box,
    autoTagged: state.autoTagged,
    manuallyTagged: state.manuallyTagged,
    needsReview: state.needsReview,
    nextReviewAt: state.nextReviewAt.toISOString(),
    lastReviewedAt: state.lastReviewedAt ? state.lastReviewedAt.toISOString() : null,
  };
}

async function loadState(userId: string, key: Key): Promise<SectionProgressState> {
  const row = await findRow(userId, key);
  if (!row) return createInitialSectionProgressState(new Date());

  return {
    attemptCount: row.attemptCount,
    correctCount: row.correctCount,
    box: row.box,
    autoTagged: row.autoTagged,
    manuallyTagged: row.manuallyTagged,
    needsReview: row.needsReview,
    nextReviewAt: row.nextReviewAt,
    lastReviewedAt: row.lastReviewedAt,
  };
}

async function saveState(userId: string, key: Key, next: SectionProgressState) {
  await db
    .insert(sectionProgress)
    .values({ userId, ...key, ...next })
    .onConflictDoUpdate({ target: uniqueTarget, set: { ...next, updatedAt: new Date() } });
  // セクション一覧ページ（苦手バッジ表示）を次回アクセス時に最新化する
}

// 現在ログイン中のユーザーの、このセクションにおける学習進捗を返す。
// SectionReviewControls がマウント時に呼び、苦手タグの表示・非表示を判断する
// （未ログインの場合は isLoggedIn: false を返し、コンポーネント側でUI自体を隠す合図にする）
export async function getSectionProgress(
  language: string,
  sectionSlug: string,
): Promise<{ isLoggedIn: boolean; progress: SectionProgressDTO | null }> {
  const user = await getCurrentUser();
  if (!user) return { isLoggedIn: false, progress: null };

  const key: Key = { language, sectionSlug };
  const row = await findRow(user.id, key);
  return { isLoggedIn: true, progress: row ? toDTO(key, row) : null };
}

// クイズ形式のセクション（動詞活用ドリルなど）で1問答えるたびに呼ぶ。未ログインなら何もしない
// （練習自体はログイン無しでも続けられるよう、エラーやリダイレクトは起こさない）
export async function recordSectionQuizAnswer(
  language: string,
  sectionSlug: string,
  correct: boolean,
) {
  const user = await getCurrentUser();
  if (!user) return;

  const key: Key = { language, sectionSlug };
  const next = applyQuizAnswer(await loadState(user.id, key), correct, new Date());
  await saveState(user.id, key, next);
  await recordSectionStudyEvent(user.id, "section_quiz", key);
}

// 演習を完了したときに記録する。未ログインや演習のないセクションは記録しない
export async function completeSectionPractice(language: string, sectionSlug: string) {
  const user = await getCurrentUser();
  if (!user || !getLanguage(language)) return;

  const sections = await getSections(language);
  if (!sections.some((section) => section.sectionSlug === sectionSlug && section.hasPractice)) {
    return;
  }

  const key: Key = { language, sectionSlug };
  await db
    .insert(sectionProgress)
    .values({ userId: user.id, ...key, practiceCompleted: true })
    .onConflictDoUpdate({
      target: uniqueTarget,
      set: { practiceCompleted: true, updatedAt: new Date() },
    });
}

// 「復習済みにする」ボタン。読み物セクションの自己申告用で、任意のセクションに使える
export async function markSectionReviewed(language: string, sectionSlug: string) {
  const user = await getCurrentUser();
  if (!user) return;

  const key: Key = { language, sectionSlug };
  const next = applyMarkReviewed(await loadState(user.id, key), new Date());
  await saveState(user.id, key, next);
  await recordSectionStudyEvent(user.id, "section_review", key);
}

// 学習カレンダー用の記録。存在しない言語のセクションは集計を汚さないよう記録しない
async function recordSectionStudyEvent(
  userId: string,
  eventType: "section_quiz" | "section_review",
  key: Key,
) {
  if (!getLanguage(key.language)) return;
  await recordStudyEvent(userId, {
    eventType,
    itemId: key.sectionSlug,
    language: key.language,
  });
}

// 「苦手」手動タグのON/OFFを切り替える。未ログインなら何もしない
export async function toggleManualSectionTag(language: string, sectionSlug: string) {
  const user = await getCurrentUser();
  if (!user) return;

  const key: Key = { language, sectionSlug };
  const next = applyManualToggle(await loadState(user.id, key), new Date());
  await saveState(user.id, key, next);
}

// セクションページを開いたときに呼び、閲覧日時を記録する（トップページの「最近見た学習ページ」用）。
// 未ログインなら何もしない
export async function recordSectionView(language: string, sectionSlug: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await recordSectionViewForUser(user.id, language, sectionSlug);
}
