import { afterEach, beforeAll, describe, expect, it, setSystemTime } from "bun:test";

import { eq } from "drizzle-orm";
import { db } from "@/lib/server/db/index.server";
import { studyStreaks } from "@/lib/server/db/schema";
import { applyMigrations, createUser } from "@/lib/server/test/db";

import {
  acknowledgeCelebration,
  getDailyStats,
  getPendingCelebration,
  getStreakSummary,
  recordStudyEvent,
  recordStudyTime,
} from "./study-events.server";

beforeAll(async () => {
  await applyMigrations();
});

afterEach(() => {
  setSystemTime();
});

const noFilters = { language: "", deck: "", type: "" };
const card = { eventType: "card_study", itemId: "card-1" } as const;
const section = { eventType: "section_study", itemId: "intro", language: "french" } as const;

function at(day: string) {
  setSystemTime(new Date(`${day}T12:00:00+09:00`));
}

async function studyOn(userId: string, day: string) {
  at(day);
  await recordStudyEvent(userId, card);
}

function streakOf(userId: string) {
  return db.select().from(studyStreaks).where(eq(studyStreaks.userId, userId)).get();
}

describe("連続学習日数", () => {
  it("続けて学習すると伸び、同じ日に何度学習しても1日分しか進まない", async () => {
    const user = await createUser();
    await studyOn(user.id, "2026-06-01");
    await studyOn(user.id, "2026-06-02");
    await studyOn(user.id, "2026-06-02");
    await studyOn(user.id, "2026-06-03");
    expect(await streakOf(user.id)).toMatchObject({
      currentStreak: 3,
      longestStreak: 3,
      lastStudyDay: "2026-06-03",
    });
  });

  it("途切れると1日目からやり直し、最長記録とお祝いの状態はそれに合わせる", async () => {
    const user = await createUser();
    for (const day of ["2026-06-01", "2026-06-02", "2026-06-03"]) await studyOn(user.id, day);
    await db
      .update(studyStreaks)
      .set({ celebratedStreak: 3 })
      .where(eq(studyStreaks.userId, user.id));
    await studyOn(user.id, "2026-06-05");
    expect(await streakOf(user.id)).toMatchObject({
      currentStreak: 1,
      longestStreak: 3,
      celebratedStreak: 0,
    });
  });

  it("記録が無いユーザーは、日別集計から今日までの連続日数を数えて始める", async () => {
    const user = await createUser();
    for (const day of ["2026-06-01", "2026-06-03", "2026-06-04"]) await studyOn(user.id, day);
    await db.delete(studyStreaks).where(eq(studyStreaks.userId, user.id));
    await studyOn(user.id, "2026-06-05");
    expect(await streakOf(user.id)).toMatchObject({ currentStreak: 3, longestStreak: 3 });
  });

  it("今日か昨日まで続いていれば有効で、それより前なら途切れた扱い", async () => {
    const user = await createUser();
    expect(await getStreakSummary(user.id, "2026-06-10")).toEqual({
      current: 0,
      longest: 0,
      studiedToday: false,
    });
    await studyOn(user.id, "2026-06-09");
    await studyOn(user.id, "2026-06-10");
    expect(await getStreakSummary(user.id, "2026-06-10")).toEqual({
      current: 2,
      longest: 2,
      studiedToday: true,
    });
    expect(await getStreakSummary(user.id, "2026-06-11")).toEqual({
      current: 2,
      longest: 2,
      studiedToday: false,
    });
    expect(await getStreakSummary(user.id, "2026-06-12")).toEqual({
      current: 0,
      longest: 2,
      studiedToday: false,
    });
  });
});

describe("節目のお祝い", () => {
  async function streakUser(currentStreak: number, lastStudyDay: string, celebratedStreak = 0) {
    const user = await createUser();
    await db.insert(studyStreaks).values({
      userId: user.id,
      currentStreak,
      longestStreak: currentStreak,
      lastStudyDay,
      celebratedStreak,
    });
    return user;
  }

  it("まだお祝いしていない一番大きい節目を返す", async () => {
    at("2026-06-10");
    expect(await getPendingCelebration((await streakUser(9, "2026-06-10")).id)).toBeNull();
    expect(await getPendingCelebration((await streakUser(10, "2026-06-10")).id)).toBe(10);
    expect(await getPendingCelebration((await streakUser(25, "2026-06-09", 10)).id)).toBe(20);
    expect(await getPendingCelebration((await streakUser(25, "2026-06-10", 20)).id)).toBeNull();
  });

  it("途切れた連続や記録の無いユーザーはお祝いしない", async () => {
    at("2026-06-10");
    expect(await getPendingCelebration((await streakUser(10, "2026-06-08")).id)).toBeNull();
    expect(await getPendingCelebration((await createUser()).id)).toBeNull();
  });

  it("閉じた節目は二度出さず、届いていない節目や小さい節目では上書きしない", async () => {
    at("2026-06-10");
    const user = await streakUser(20, "2026-06-10", 10);
    await acknowledgeCelebration(user.id, 30);
    await acknowledgeCelebration(user.id, 20);
    await acknowledgeCelebration(user.id, 10);
    expect((await streakOf(user.id))?.celebratedStreak).toBe(20);
    expect(await getPendingCelebration(user.id)).toBeNull();
  });
});

describe("recordStudyTime", () => {
  it("1回の送信は0〜120秒に丸め、同じページの送信は1行にまとめる", async () => {
    const user = await createUser();
    at("2026-06-01");
    await recordStudyTime(user.id, "tab-1", section, 30.9);
    await recordStudyTime(user.id, "tab-1", section, 500);
    await recordStudyTime(user.id, "tab-1", section, -10);
    await recordStudyTime(user.id, "tab-1", section, 0.5);
    expect(await getDailyStats(user.id, "2026-06-01", "2026-06-01", noFilters)).toEqual({
      "2026-06-01": { count: 0, seconds: 150 },
    });
  });

  it("その日の学習時間が60秒に届いてから連続日数に数える", async () => {
    const user = await createUser();
    at("2026-06-01");
    await recordStudyTime(user.id, "tab-1", section, 59);
    expect(await streakOf(user.id)).toBeUndefined();
    await recordStudyTime(user.id, "tab-2", section, 1);
    expect(await streakOf(user.id)).toMatchObject({ currentStreak: 1, lastStudyDay: "2026-06-01" });
  });
});

describe("getDailyStats", () => {
  it("期間と絞り込みに合う日だけを、日ごとに合計する", async () => {
    const user = await createUser();
    at("2026-06-01");
    await recordStudyEvent(user.id, { ...card, deckId: "deck-a" });
    await recordStudyEvent(user.id, { ...card, deckId: "deck-b" });
    await recordStudyTime(user.id, "tab-1", section, 90);
    at("2026-06-02");
    await recordStudyEvent(user.id, { eventType: "card_quiz", itemId: "card-2", deckId: "deck-a" });
    at("2026-06-03");
    await recordStudyEvent(user.id, card);

    const range = ["2026-06-01", "2026-06-02"] as const;
    expect(await getDailyStats(user.id, ...range, noFilters)).toEqual({
      "2026-06-01": { count: 2, seconds: 90 },
      "2026-06-02": { count: 1, seconds: 0 },
    });
    expect(await getDailyStats(user.id, ...range, { ...noFilters, deck: "deck-a" })).toEqual({
      "2026-06-01": { count: 1, seconds: 0 },
      "2026-06-02": { count: 1, seconds: 0 },
    });
    expect(await getDailyStats(user.id, ...range, { ...noFilters, language: "french" })).toEqual({
      "2026-06-01": { count: 0, seconds: 90 },
    });
    expect(await getDailyStats(user.id, ...range, { ...noFilters, type: "card_quiz" })).toEqual({
      "2026-06-02": { count: 1, seconds: 0 },
    });
  });
});

describe("記録の細かい規則", () => {
  it("0秒の送信では、その日を記録しない", async () => {
    const user = await createUser();
    at("2026-07-01");
    await recordStudyTime(user.id, "tab-1", section, 0);
    expect(await getDailyStats(user.id, "2026-07-01", "2026-07-01", noFilters)).toEqual({});
  });

  it("続けて学習した日は、節目のお祝いの状態を残す", async () => {
    const user = await createUser();
    await studyOn(user.id, "2026-07-01");
    await db
      .update(studyStreaks)
      .set({ celebratedStreak: 10 })
      .where(eq(studyStreaks.userId, user.id));
    await studyOn(user.id, "2026-07-02");
    expect((await streakOf(user.id))?.celebratedStreak).toBe(10);
  });

  it("記録が無いユーザーの連続日数は、60秒未満しか開いていない日を学習した日に数えない", async () => {
    const user = await createUser();
    await studyOn(user.id, "2026-07-01");
    at("2026-07-02");
    await recordStudyTime(user.id, "tab-1", section, 30);
    await db.delete(studyStreaks).where(eq(studyStreaks.userId, user.id));
    await studyOn(user.id, "2026-07-03");
    expect(await streakOf(user.id)).toMatchObject({ currentStreak: 1 });
  });
});
