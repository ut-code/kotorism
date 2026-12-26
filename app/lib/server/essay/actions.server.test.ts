import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { requireUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import { applyMigrations, createUser } from "@/lib/server/test/db";
import { gradeEssay } from "@/lib/shared/essay/grading";

import { submitEssay } from "./actions.server";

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
