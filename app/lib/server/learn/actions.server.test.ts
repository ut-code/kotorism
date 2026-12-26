import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
  vi,
} from "bun:test";

import { sectionProgress } from "@/lib/server/db/schema";
import { recordSectionView as recordSectionViewForUser } from "@/lib/server/recent-activity.server";
import { getCurrentUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import { applyMigrations, createUser, getRows } from "@/lib/server/test/db";

import {
  completeSectionPractice,
  getSectionProgress,
  markSectionReviewed,
  recordSectionQuizAnswer,
  recordSectionView,
  toggleManualSectionTag,
} from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));
vi.mock("@/lib/server/recent-activity.server", () => ({ recordSectionView: vi.fn() }));
vi.mock("@/lib/shared/learn/content", () => ({
  getSections: vi.fn(async (language: string) =>
    language === "french"
      ? [
          { sectionSlug: "verbs", title: "動詞", hasPractice: true },
          { sectionSlug: "reading", title: "読み物", hasPractice: false },
        ]
      : [],
  ),
}));

let user: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  user = await createUser();
  vi.mocked(getCurrentUser).mockResolvedValue(user as never);
  vi.mocked(recordStudyEvent).mockClear();
  vi.mocked(recordSectionViewForUser).mockClear();
});

afterEach(() => {
  setSystemTime();
});

const progressRows = () => getRows(sectionProgress, { userId: user.id });

describe("未ログイン", () => {
  it("どの操作も何も記録しない", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect(await getSectionProgress("french", "verbs")).toEqual({
      isLoggedIn: false,
      progress: null,
    });
    await recordSectionQuizAnswer("french", "verbs", true);
    await completeSectionPractice("french", "verbs");
    await markSectionReviewed("french", "verbs");
    await toggleManualSectionTag("french", "verbs");
    await recordSectionView("french", "verbs");
    expect(await progressRows()).toEqual([]);
    expect(recordStudyEvent).not.toHaveBeenCalled();
    expect(recordSectionViewForUser).not.toHaveBeenCalled();
  });
});

describe("recordSectionQuizAnswer", () => {
  it("解答を積み上げて進捗を保存し、学習記録を付ける", async () => {
    await recordSectionQuizAnswer("french", "verbs", true);
    await recordSectionQuizAnswer("french", "verbs", false);
    expect(await progressRows()).toEqual([
      expect.objectContaining({
        language: "french",
        sectionSlug: "verbs",
        attemptCount: 2,
        correctCount: 1,
        box: 0,
        autoTagged: true,
        needsReview: true,
      }),
    ]);
    expect(recordStudyEvent).toHaveBeenCalledTimes(2);
    expect(recordStudyEvent).toHaveBeenCalledWith(user.id, {
      eventType: "section_quiz",
      itemId: "verbs",
      language: "french",
    });
  });

  it("存在しない言語は進捗も学習記録も残さない", async () => {
    await recordSectionQuizAnswer("klingon", "verbs", true);
    await markSectionReviewed("klingon", "verbs");
    await toggleManualSectionTag("klingon", "verbs");
    expect(await progressRows()).toEqual([]);
    expect(recordStudyEvent).not.toHaveBeenCalled();
  });
});

describe("getSectionProgress", () => {
  it("まだ記録が無ければ null、あれば日時を文字列にして返す", async () => {
    expect(await getSectionProgress("french", "verbs")).toEqual({
      isLoggedIn: true,
      progress: null,
    });

    setSystemTime(new Date("2026-06-01T00:00:00Z"));
    await markSectionReviewed("french", "verbs");
    const { progress } = await getSectionProgress("french", "verbs");
    expect(progress).toMatchObject({
      language: "french",
      sectionSlug: "verbs",
      attemptCount: 0,
      box: 1,
      lastReviewedAt: "2026-06-01T00:00:00.000Z",
    });
    expect(typeof progress?.nextReviewAt).toBe("string");
  });
});

describe("markSectionReviewed / toggleManualSectionTag", () => {
  it("復習済みにすると箱を進め、学習記録を付ける", async () => {
    await markSectionReviewed("french", "reading");
    await markSectionReviewed("french", "reading");
    expect(await progressRows()).toEqual([expect.objectContaining({ box: 2 })]);
    expect(recordStudyEvent).toHaveBeenCalledWith(user.id, {
      eventType: "section_review",
      itemId: "reading",
      language: "french",
    });
  });

  it("苦手タグは押すたびに付け外しし、学習記録は付けない", async () => {
    await toggleManualSectionTag("french", "verbs");
    expect(await progressRows()).toEqual([
      expect.objectContaining({ manuallyTagged: true, needsReview: true }),
    ]);
    await toggleManualSectionTag("french", "verbs");
    expect(await progressRows()).toEqual([
      expect.objectContaining({ manuallyTagged: false, needsReview: false }),
    ]);
    expect(recordStudyEvent).not.toHaveBeenCalled();
  });
});

describe("completeSectionPractice", () => {
  it("演習のあるセクションだけ完了を記録し、ほかの進捗は残す", async () => {
    await recordSectionQuizAnswer("french", "verbs", true);
    await completeSectionPractice("french", "verbs");
    expect(await progressRows()).toEqual([
      expect.objectContaining({ sectionSlug: "verbs", practiceCompleted: true, attemptCount: 1 }),
    ]);
  });

  it("演習の無いセクション・無いセクション・無い言語は記録しない", async () => {
    await completeSectionPractice("french", "reading");
    await completeSectionPractice("french", "missing");
    await completeSectionPractice("klingon", "verbs");
    expect(await progressRows()).toEqual([]);
  });
});

describe("recordSectionView", () => {
  it("ログイン中のユーザーの閲覧として記録する", async () => {
    await recordSectionView("french", "verbs");
    expect(recordSectionViewForUser).toHaveBeenCalledWith(user.id, "french", "verbs");
  });
});
