import { getSections } from "@/lib/shared/learn/content";
import { getLanguage } from "@/lib/shared/learn/languages";
import { and, asc, desc, eq, exists, gte, inArray, lt, lte, ne, or, sql, sum } from "drizzle-orm";

import { db, outer } from "@/lib/server/db/index.server";
import {
  deletedNotebooks,
  notebookShares,
  notebooks as notebooksTable,
  studyDailyStats,
  studyEvents,
  studyStreaks,
  studyTimeLogs,
} from "@/lib/server/db/schema";
import { addDays, studyDayRange, toStudyDay } from "@/lib/shared/study-calendar";
import {
  LEARNED_WORD_EVENT_TYPES,
  MIN_STUDY_SECONDS,
  REVIEW_EVENT_TYPES,
  STREAK_MILESTONE_INTERVAL,
  STUDY_EVENT_LABELS,
  isStudiedDay,
  isStudyEventType,
  type DayStat,
  type PeriodDetail,
  NOTEBOOK_CATEGORY,
  type PeriodMaterial,
  type StreakSummary,
  type StudyEventType,
} from "@/lib/shared/study-events";

// 期間の内訳として読み込むイベントの上限（極端に多い期間でも応答が重くなりすぎないように）
const PERIOD_EVENT_LIMIT = 20000;
// 1回の送信で加算する学習時間の上限（秒）。ブラウザは30秒ごとに送るので、多少の遅れを見込んだ値にする
const MAX_SECONDS_PER_REPORT = 120;

type StudyActivity = {
  eventType: StudyEventType;
  itemId: string;
  deckId?: string;
  language?: string;
};

const statTarget = [
  studyDailyStats.userId,
  studyDailyStats.day,
  studyDailyStats.eventType,
  studyDailyStats.deckId,
  studyDailyStats.language,
];

function findStreak(userId: string) {
  return db.query.studyStreaks.findFirst({ where: eq(studyStreaks.userId, userId) });
}

// 自分の単語帳か、共同編集中の単語帳
function accessibleBy(userId: string) {
  return or(
    eq(notebooksTable.userId, userId),
    exists(
      db
        .select({ id: notebookShares.id })
        .from(notebookShares)
        .where(
          and(
            eq(notebookShares.notebookId, outer(notebooksTable.id)),
            eq(notebookShares.userId, userId),
          ),
        ),
    ),
  );
}

// 日ごとの学習件数と学習時間の合計
async function dailySums(where: ReturnType<typeof and>) {
  return db
    .select({
      day: studyDailyStats.day,
      count: sql<number>`coalesce(sum(${studyDailyStats.count}), 0)`.mapWith(Number),
      seconds: sql<number>`coalesce(sum(${studyDailyStats.seconds}), 0)`.mapWith(Number),
    })
    .from(studyDailyStats)
    .where(where)
    .groupBy(studyDailyStats.day)
    .orderBy(desc(studyDailyStats.day));
}

function statKey(userId: string, day: string, activity: StudyActivity) {
  return {
    userId,
    day,
    eventType: activity.eventType,
    deckId: activity.deckId ?? "",
    language: activity.language ?? "",
  };
}

// 学習操作を1件記録し、日別集計も同時に1増やす。呼び出し側でアクセス権の確認を済ませてから呼ぶ。
// 記録に失敗しても学習そのもの（★・表示回数・提出など）は成功させたいため、例外は投げずにログだけ残す
export async function recordStudyEvent(userId: string, activity: StudyActivity) {
  const occurredAt = new Date();
  const day = toStudyDay(occurredAt);
  const key = statKey(userId, day, activity);

  try {
    await db.batch([
      db.insert(studyEvents).values({
        userId,
        occurredAt,
        eventType: activity.eventType,
        itemId: activity.itemId,
        deckId: activity.deckId ?? null,
        language: activity.language ?? null,
      }),
      db
        .insert(studyDailyStats)
        .values({ ...key, count: 1 })
        .onConflictDoUpdate({
          target: statTarget,
          set: { count: sql`${studyDailyStats.count} + 1` },
        }),
    ]);
    await touchStreak(userId, day);
  } catch (error) {
    console.error("Failed to record study event", error);
  }
}

// 学習ページを開いていた時間を加算する。clientId はページを開くたびにブラウザ側で作る識別子で、
// 同じページを開いている間の送信は同じ行（日付をまたいだら新しい行）にまとめる。
// 呼び出し側でアクセス権の確認を済ませてから呼ぶ
export async function recordStudyTime(
  userId: string,
  clientId: string,
  activity: StudyActivity,
  rawSeconds: number,
) {
  const seconds = Math.min(MAX_SECONDS_PER_REPORT, Math.max(0, Math.floor(rawSeconds)));
  if (seconds === 0) return;
  const day = toStudyDay(new Date());
  const key = statKey(userId, day, activity);

  await db.batch([
    db
      .insert(studyTimeLogs)
      .values({
        userId,
        clientId,
        day,
        eventType: activity.eventType,
        itemId: activity.itemId,
        deckId: activity.deckId ?? null,
        language: activity.language ?? null,
        seconds,
      })
      .onConflictDoUpdate({
        target: [studyTimeLogs.userId, studyTimeLogs.clientId, studyTimeLogs.day],
        set: { seconds: sql`${studyTimeLogs.seconds} + ${seconds}`, updatedAt: new Date() },
      }),
    db
      .insert(studyDailyStats)
      .values({ ...key, seconds })
      .onConflictDoUpdate({
        target: statTarget,
        set: { seconds: sql`${studyDailyStats.seconds} + ${seconds}` },
      }),
  ]);

  // ページを一瞬開いただけの日は連続日数に数えない
  const [total] = await db
    .select({ seconds: sum(studyDailyStats.seconds).mapWith(Number) })
    .from(studyDailyStats)
    .where(and(eq(studyDailyStats.userId, userId), eq(studyDailyStats.day, day)));
  if ((total?.seconds ?? 0) >= MIN_STUDY_SECONDS) await touchStreak(userId, day);
}

// ---- 連続学習日数 ----

// 日別集計から、day まで何日続けて学習しているかを数える（StudyStreak がまだ無いユーザーの初期化用）
async function countStreakFromStats(userId: string, day: string): Promise<number> {
  const rows = await dailySums(
    and(eq(studyDailyStats.userId, userId), lte(studyDailyStats.day, day)),
  );
  const studied = new Set(rows.filter((row) => isStudiedDay(row)).map((row) => row.day));
  let streak = 0;
  for (let d = day; studied.has(d); d = addDays(d, -1)) streak += 1;
  return streak;
}

// day に学習したことを連続日数へ反映する。同じ日に何度呼んでも1日分しか進まない
async function touchStreak(userId: string, day: string) {
  const streak = await findStreak(userId);
  if (!streak) {
    const current = await countStreakFromStats(userId, day);
    await db
      .insert(studyStreaks)
      .values({ userId, currentStreak: current, longestStreak: current, lastStudyDay: day })
      .onConflictDoNothing({ target: studyStreaks.userId });
    return;
  }
  if (streak.lastStudyDay >= day) return;

  const continued = streak.lastStudyDay === addDays(day, -1);
  const current = continued ? streak.currentStreak + 1 : 1;
  // 同時に届いたリクエストで二重に進めないよう、読んだ時点の lastStudyDay のままの場合だけ更新する
  await db
    .update(studyStreaks)
    .set({
      currentStreak: current,
      longestStreak: Math.max(streak.longestStreak, current),
      lastStudyDay: day,
      // 途切れたら節目のお祝いもやり直す
      ...(continued ? {} : { celebratedStreak: 0 }),
    })
    .where(
      and(eq(studyStreaks.userId, userId), eq(studyStreaks.lastStudyDay, streak.lastStudyDay)),
    );
}

export async function getStreakSummary(userId: string, today: string): Promise<StreakSummary> {
  const streak = await findStreak(userId);
  if (!streak) return { current: 0, longest: 0, studiedToday: false };
  const alive = streak.lastStudyDay >= addDays(today, -1);
  return {
    current: alive ? streak.currentStreak : 0,
    longest: streak.longestStreak,
    studiedToday: streak.lastStudyDay === today,
  };
}

// まだお祝いしていない節目（10・20・30…日）に達していれば、その日数を返す
export async function getPendingCelebration(userId: string): Promise<number | null> {
  const today = toStudyDay(new Date());
  const streak = await findStreak(userId);
  if (!streak || streak.lastStudyDay < addDays(today, -1)) return null;
  const milestone =
    Math.floor(streak.currentStreak / STREAK_MILESTONE_INTERVAL) * STREAK_MILESTONE_INTERVAL;
  return milestone > 0 && milestone > streak.celebratedStreak ? milestone : null;
}

// お祝いメッセージを閉じたときに呼び、同じ節目を二度表示しないようにする
export async function acknowledgeCelebration(userId: string, milestone: number) {
  await db
    .update(studyStreaks)
    .set({ celebratedStreak: milestone })
    .where(
      and(
        eq(studyStreaks.userId, userId),
        lt(studyStreaks.celebratedStreak, milestone),
        gte(studyStreaks.currentStreak, milestone),
      ),
    );
}

// ---- 学習カレンダーの集計 ----

export type StudyFilters = {
  language: string;
  deck: string;
  type: string;
};

// 絞り込み条件を StudyEvent / StudyTimeLog / StudyDailyStat 共通の where 条件にする。
// 言語で絞ると言語を持たない単語帳の操作は外れ、単語帳で絞ると学習教材の操作は外れる
function filterWhere(
  table: typeof studyEvents | typeof studyTimeLogs | typeof studyDailyStats,
  filters: StudyFilters,
) {
  return and(
    filters.language ? eq(table.language, filters.language) : undefined,
    filters.deck ? eq(table.deckId, filters.deck) : undefined,
    filters.type ? eq(table.eventType, filters.type) : undefined,
  );
}

// firstDay〜lastDay（日本時間の日付）の、日ごとの学習件数と学習時間
export async function getDailyStats(
  userId: string,
  firstDay: string,
  lastDay: string,
  filters: StudyFilters,
): Promise<Record<string, DayStat>> {
  const rows = await dailySums(
    and(
      eq(studyDailyStats.userId, userId),
      gte(studyDailyStats.day, firstDay),
      lte(studyDailyStats.day, lastDay),
      filterWhere(studyDailyStats, filters),
    ),
  );
  return Object.fromEntries(rows.map(({ day, ...stat }) => [day, stat]));
}

// 絞り込みに出す単語帳。今アクセスできる単語帳（自分の単語帳・共同編集中の単語帳）に限る
export async function getDeckOptions(userId: string): Promise<{ id: string; title: string }[]> {
  const [ownNotebooks, studiedDecks] = await Promise.all([
    db
      .select({ id: notebooksTable.id, title: notebooksTable.title })
      .from(notebooksTable)
      .where(accessibleBy(userId))
      .orderBy(asc(notebooksTable.title)),
    // 学習記録のある単語帳。削除済みでも記録が残っていれば、絞り込みに出す
    db
      .selectDistinct({ deckId: studyDailyStats.deckId })
      .from(studyDailyStats)
      .where(and(eq(studyDailyStats.userId, userId), ne(studyDailyStats.deckId, ""))),
  ]);
  const deleted = await db
    .select({ id: deletedNotebooks.id, title: deletedNotebooks.title })
    .from(deletedNotebooks)
    .where(
      inArray(
        deletedNotebooks.id,
        studiedDecks.map((stat) => stat.deckId),
      ),
    )
    .orderBy(asc(deletedNotebooks.title));
  return [
    ...ownNotebooks,
    ...deleted.map((notebook) => ({ id: notebook.id, title: deletedLabel(notebook.title) })),
  ];
}

// 削除した単語帳の表示名（元の名前に「（削除済み）」を付ける）
function deletedLabel(title: string) {
  return `${title}（削除済み）`;
}

type ActivityRow = {
  eventType: string;
  itemId: string;
  deckId: string | null;
  language: string | null;
};

// 教材ごとにまとめるためのキー
function materialKey(row: ActivityRow): string {
  if (row.deckId) return `deck:${row.deckId}`;
  if (row.eventType === "essay" || row.eventType === "translation") {
    return `${row.eventType}:${row.language}`;
  }
  return `section:${row.language}:${row.itemId}`;
}

// firstDay〜lastDay の学習内容を、教材ごと・日ごとにまとめて返す
export async function getPeriodDetail(
  userId: string,
  firstDay: string,
  lastDay: string,
  filters: StudyFilters,
): Promise<PeriodDetail> {
  const [events, timeLogs] = await Promise.all([
    db
      .select({
        occurredAt: studyEvents.occurredAt,
        eventType: studyEvents.eventType,
        itemId: studyEvents.itemId,
        deckId: studyEvents.deckId,
        language: studyEvents.language,
      })
      .from(studyEvents)
      .where(
        and(
          eq(studyEvents.userId, userId),
          gte(studyEvents.occurredAt, studyDayRange(firstDay).start),
          lt(studyEvents.occurredAt, studyDayRange(lastDay).end),
          filterWhere(studyEvents, filters),
        ),
      )
      .orderBy(asc(studyEvents.occurredAt))
      .limit(PERIOD_EVENT_LIMIT),
    db
      .select({
        day: studyTimeLogs.day,
        eventType: studyTimeLogs.eventType,
        itemId: studyTimeLogs.itemId,
        deckId: studyTimeLogs.deckId,
        language: studyTimeLogs.language,
        seconds: studyTimeLogs.seconds,
      })
      .from(studyTimeLogs)
      .where(
        and(
          eq(studyTimeLogs.userId, userId),
          gte(studyTimeLogs.day, firstDay),
          lte(studyTimeLogs.day, lastDay),
          filterWhere(studyTimeLogs, filters),
        ),
      ),
  ]);

  const deckIds = [
    ...new Set([...events, ...timeLogs].flatMap((row) => (row.deckId ? [row.deckId] : []))),
  ];
  const decks = await db
    .select({ id: notebooksTable.id, title: notebooksTable.title })
    .from(notebooksTable)
    .where(and(inArray(notebooksTable.id, deckIds), accessibleBy(userId)));
  const deckTitles = new Map(decks.map((deck) => [deck.id, deck.title]));
  // 削除した単語帳は、削除時に控えた名前で出す
  const deletedDecks = await db
    .select({ id: deletedNotebooks.id, title: deletedNotebooks.title })
    .from(deletedNotebooks)
    .where(
      inArray(
        deletedNotebooks.id,
        deckIds.filter((id) => !deckTitles.has(id)),
      ),
    );
  const deletedTitles = new Map(deletedDecks.map((deck) => [deck.id, deck.title]));

  const materials = new Map<string, PeriodMaterial>();
  async function materialFor(row: ActivityRow): Promise<PeriodMaterial> {
    const key = materialKey(row);
    let material = materials.get(key);
    if (!material) {
      material = {
        key,
        ...(await describeMaterial(row, deckTitles, deletedTitles)),
        seconds: 0,
        counts: [],
      };
      materials.set(key, material);
    }
    return material;
  }

  const secondsByDay = new Map<string, Record<string, number>>();
  let totalSeconds = 0;
  for (const log of timeLogs) {
    const material = await materialFor(log);
    material.seconds += log.seconds;
    totalSeconds += log.seconds;
    const daySeconds = secondsByDay.get(log.day) ?? {};
    daySeconds[material.key] = (daySeconds[material.key] ?? 0) + log.seconds;
    secondsByDay.set(log.day, daySeconds);
  }

  // 学んだ単語は「日付:カードid」で数え、同じ日の重複だけを除く
  const learnedWords = new Set<string>();
  let reviewCount = 0;
  for (const event of events) {
    if (!isStudyEventType(event.eventType)) continue;
    const eventType = event.eventType;
    if (LEARNED_WORD_EVENT_TYPES.includes(eventType)) {
      learnedWords.add(`${toStudyDay(event.occurredAt)}:${event.itemId}`);
    }
    if (REVIEW_EVENT_TYPES.includes(eventType)) reviewCount += 1;

    const material = await materialFor(event);
    const count = material.counts.find((c) => c.eventType === eventType);
    if (count) count.count += 1;
    else material.counts.push({ eventType, label: STUDY_EVENT_LABELS[eventType], count: 1 });
  }

  const days: PeriodDetail["days"] = [];
  for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
    days.push({ day, seconds: secondsByDay.get(day) ?? {} });
  }

  return {
    firstDay,
    lastDay,
    totalSeconds,
    totalCount: events.length,
    learnedWordCount: learnedWords.size,
    reviewCount,
    materials: [...materials.values()].sort(
      (a, b) =>
        b.seconds - a.seconds ||
        b.counts.reduce((sum, c) => sum + c.count, 0) -
          a.counts.reduce((sum, c) => sum + c.count, 0),
    ),
    days,
    truncated: events.length >= PERIOD_EVENT_LIMIT,
  };
}

async function describeMaterial(
  row: ActivityRow,
  deckTitles: Map<string, string>,
  deletedTitles: Map<string, string>,
): Promise<Pick<PeriodMaterial, "label" | "category" | "href">> {
  if (row.deckId) {
    const title = deckTitles.get(row.deckId);
    const deletedTitle = deletedTitles.get(row.deckId);
    return {
      label:
        title ??
        (deletedTitle !== undefined
          ? deletedLabel(deletedTitle)
          : "（削除された、または共有が解除された単語帳）"),
      category: NOTEBOOK_CATEGORY,
      href: title ? `/my-notebooks/${row.deckId}` : null,
    };
  }

  const languageLabel = (row.language && getLanguage(row.language)?.label) ?? "";
  if (row.eventType === "essay" || row.eventType === "translation") {
    return { label: STUDY_EVENT_LABELS[row.eventType], category: languageLabel, href: null };
  }

  const section = row.language
    ? (await getSections(row.language)).find((s) => s.sectionSlug === row.itemId)
    : undefined;
  return {
    label: section?.title ?? "（削除された学習ページ）",
    category: languageLabel,
    href: section ? `/learn/${row.language}/${row.itemId}` : null,
  };
}
