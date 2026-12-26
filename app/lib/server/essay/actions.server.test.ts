import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { getCurrentUser, requireUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import { applyMigrations, createUser, getRows } from "@/lib/server/test/db";
import { essaySubmissions } from "@/lib/server/db/schema";
import { db } from "@/lib/server/db/index.server";
import { EssayGradingError, gradeEssay } from "@/lib/shared/essay/grading";

import { getEssayHistory, submitEssay } from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({
  requireUser: vi.fn(),
  getCurrentUser: vi.fn(),
}));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));
vi.mock("@/lib/shared/essay/grading", () => ({
  EssayGradingError: class EssayGradingError extends Error {},
  gradeEssay: vi.fn(),
}));

const feedback = { overall: "よく書けています。" };

const criteriaMax = { vocabulary: 5, grammar: 5, structure: 5, content: 5 };
const valid = {
  language: "french",
  topicSource: "custom",
  customTopicPrompt: "自己紹介を書く",
  customTargetWordCount: 40,
  content: "Bonjour.",
  criteriaMax,
};

let user: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  user = await createUser();
  vi.mocked(requireUser).mockResolvedValue(user as never);
  vi.mocked(gradeEssay).mockReset();
  vi.mocked(gradeEssay).mockResolvedValue({ feedback: feedback as never, model: "test-model" });
  vi.mocked(recordStudyEvent).mockClear();
});

// API は request.json() の結果をそのまま渡してくるので、型が崩れた入力でも落ちずにエラーを返す必要がある
describe("submitEssay の入力検証", () => {
  it.each([
    ["本文が文字列でない", { ...valid, content: 123 }],
    ["配点が null", { ...valid, criteriaMax: null }],
    ["配点の一部が無い", { ...valid, criteriaMax: { vocabulary: 5 } }],
    ["お題文が文字列でない", { ...valid, customTopicPrompt: { a: 1 } }],
    ["本文だけの文字列", "content"],
    ["null", null],
  ])("%s場合は例外にせず error を返す", async (_label, input) => {
    const result = await submitEssay(input as never);
    expect(result).toEqual({ error: expect.any(String) });
  });

  it("言語が不明なら従来どおりの文言で断る", async () => {
    expect(await submitEssay({ ...valid, language: "klingon" })).toEqual({
      error: "言語が正しくありません。",
    });
  });
});

describe("submitEssay の中身の検証", () => {
  it.each([
    [
      "配点が下限未満",
      { ...valid, criteriaMax: { ...criteriaMax, grammar: 1 } },
      "「文法」の配点は2〜5点の範囲で指定してください。",
    ],
    [
      "配点が上限超え",
      { ...valid, criteriaMax: { ...criteriaMax, content: 6 } },
      "「内容」の配点は2〜5点の範囲で指定してください。",
    ],
    [
      "配点が整数でない",
      { ...valid, criteriaMax: { ...criteriaMax, vocabulary: 2.5 } },
      "「語彙」の配点は2〜5点の範囲で指定してください。",
    ],
    [
      "用意したお題が無い",
      { ...valid, topicSource: "preset", topicId: "no-such-topic" },
      "お題が見つかりませんでした。",
    ],
    [
      "用意したお題の id が無い",
      { ...valid, topicSource: "preset" },
      "お題が見つかりませんでした。",
    ],
    ["自分のお題が空白だけ", { ...valid, customTopicPrompt: "   " }, "お題を入力してください。"],
    ["自分のお題が無い", { ...valid, customTopicPrompt: undefined }, "お題を入力してください。"],
    [
      "自分のお題が長すぎる",
      { ...valid, customTopicPrompt: "あ".repeat(201) },
      "お題は200字以内で入力してください。",
    ],
    ["分量が選択肢に無い", { ...valid, customTargetWordCount: 45 }, "分量目安が正しくありません。"],
    ["分量が無い", { ...valid, customTargetWordCount: undefined }, "分量目安が正しくありません。"],
    ["本文が空白だけ", { ...valid, content: "  " }, "作文を入力してください。"],
    [
      "本文が長すぎる",
      { ...valid, content: "a".repeat(2001) },
      "作文は2000字以内で入力してください。",
    ],
  ])("%s場合は添削せずに断る", async (_label, input, error) => {
    expect(await submitEssay(input)).toEqual({ error });
    expect(gradeEssay).not.toHaveBeenCalled();
  });

  it("上限ちょうどの長さのお題と本文は受け付ける", async () => {
    const result = await submitEssay({
      ...valid,
      customTopicPrompt: "あ".repeat(200),
      content: "a".repeat(2000),
    });
    expect(result).toHaveProperty("submission");
  });
});

describe("submitEssay の添削と保存", () => {
  it("用意したお題では、そのお題文と分量で添削し、結果を保存して学習記録を付ける", async () => {
    const result = await submitEssay({
      ...valid,
      topicSource: "preset",
      topicId: "self-introduction",
      content: "  Je m'appelle Marie.  ",
    });

    expect(gradeEssay).toHaveBeenCalledWith(
      expect.objectContaining({
        languageLabel: "フランス語",
        topicPrompt: "名前・出身・年齢・趣味など、自己紹介の文章を書いてください。",
        targetWordCount: 40,
        content: "Je m'appelle Marie.",
        criteriaMax,
      }),
    );
    const [row] = await getRows(essaySubmissions, { userId: user.id });
    expect(row).toMatchObject({
      language: "french",
      topicSource: "preset",
      topicId: "self-introduction",
      content: "Je m'appelle Marie.",
      feedback,
      model: "test-model",
    });
    expect(result).toEqual({
      submission: expect.objectContaining({ id: row.id, topicId: "self-introduction" }),
    });
    expect(recordStudyEvent).toHaveBeenCalledWith(user.id, {
      eventType: "essay",
      itemId: row.id,
      language: "french",
    });
  });

  it("自分のお題は前後の空白を除いて使い、お題の id は保存しない", async () => {
    await submitEssay({ ...valid, customTopicPrompt: "  週末の予定  ", customTargetWordCount: 60 });
    expect(gradeEssay).toHaveBeenCalledWith(
      expect.objectContaining({ topicPrompt: "週末の予定", targetWordCount: 60 }),
    );
    expect(await getRows(essaySubmissions, { userId: user.id })).toEqual([
      expect.objectContaining({ topicSource: "custom", topicId: null, topicPrompt: "週末の予定" }),
    ]);
  });

  it("添削で分かっている失敗はその文言を返し、何も保存しない", async () => {
    vi.mocked(gradeEssay).mockRejectedValue(new EssayGradingError("混み合っています。"));
    expect(await submitEssay(valid)).toEqual({ error: "混み合っています。" });
    expect(await getRows(essaySubmissions, { userId: user.id })).toEqual([]);
    expect(recordStudyEvent).not.toHaveBeenCalled();
  });

  it("予期しない失敗は、決まった文言で返す", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(gradeEssay).mockRejectedValue(new Error("boom"));
    expect(await submitEssay(valid)).toEqual({
      error: "AIによる添削中に予期しないエラーが発生しました。時間をおいて再度お試しください。",
    });
    consoleError.mockRestore();
  });
});

describe("getEssayHistory", () => {
  const insert = (userId: string, language: string, content: string, createdAt: Date) =>
    db.insert(essaySubmissions).values({
      userId,
      language,
      topicSource: "custom",
      topicPrompt: "お題",
      targetWordCount: 40,
      content,
      feedback,
      model: "test-model",
      createdAt,
    });
  it("未ログインなら空で、ログイン案内に切り替えられるよう知らせる", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect(await getEssayHistory("french")).toEqual({ isLoggedIn: false, submissions: [] });
  });

  it("自分のその言語の提出だけを、新しい順に返す", async () => {
    const other = await createUser();
    await insert(user.id, "french", "old", new Date("2026-06-01T00:00:00Z"));
    await insert(user.id, "french", "new", new Date("2026-06-02T00:00:00Z"));
    await insert(user.id, "german", "german", new Date("2026-06-03T00:00:00Z"));
    await insert(other.id, "french", "other", new Date("2026-06-04T00:00:00Z"));

    vi.mocked(getCurrentUser).mockResolvedValue(user as never);
    const history = await getEssayHistory("french");
    expect(history.isLoggedIn).toBe(true);
    expect(history.submissions.map((s) => s.content)).toEqual(["new", "old"]);
  });

  it("新しいものから20件までにする", async () => {
    for (let i = 0; i < 21; i += 1) {
      await insert(user.id, "french", `essay-${i}`, new Date(Date.UTC(2026, 5, 1, 0, i)));
    }
    vi.mocked(getCurrentUser).mockResolvedValue(user as never);
    const { submissions } = await getEssayHistory("french");
    expect(submissions).toHaveLength(20);
    expect(submissions[0].content).toBe("essay-20");
    expect(submissions.at(-1)?.content).toBe("essay-1");
  });
});
