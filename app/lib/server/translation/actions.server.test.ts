import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { requireUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import { applyMigrations, createUser } from "@/lib/server/test/db";
import { gradeTranslation } from "@/lib/shared/translation/grading";

import { submitTranslation } from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({
  requireUser: vi.fn(),
  getCurrentUser: vi.fn(),
}));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));
vi.mock("@/lib/shared/translation/grading", () => ({
  TranslationGradingError: class TranslationGradingError extends Error {},
  gradeTranslation: vi.fn(),
}));

const feedback = { overall: "自然な訳です。" };

const valid = {
  language: "german",
  problemSource: "custom",
  direction: "toJapanese",
  customSourceText: "Guten Tag.",
  content: "こんにちは。",
  scoreMax: 10,
};

let user: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  user = await createUser();
  vi.mocked(requireUser).mockResolvedValue(user as never);
  vi.mocked(gradeTranslation).mockReset();
  vi.mocked(gradeTranslation).mockResolvedValue({
    feedback: feedback as never,
    model: "test-model",
  });
  vi.mocked(recordStudyEvent).mockClear();
});

// API は request.json() の結果をそのまま渡してくるので、型が崩れた入力でも落ちずにエラーを返す必要がある
describe("submitTranslation の入力検証", () => {
  it.each([
    ["訳文が文字列でない", { ...valid, content: 123 }],
    ["原文が文字列でない", { ...valid, customSourceText: ["a"] }],
    ["満点が数値でない", { ...valid, scoreMax: "10" }],
    ["訳文が無い", { ...valid, content: undefined }],
    ["null", null],
  ])("%s場合は例外にせず error を返す", async (_label, input) => {
    const result = await submitTranslation(input as never);
    expect(result).toEqual({ error: expect.any(String) });
  });

  it("言語が不明なら従来どおりの文言で断る", async () => {
    expect(await submitTranslation({ ...valid, language: "klingon" })).toEqual({
      error: "言語が正しくありません。",
    });
  });

  it("満点が選択肢にないなら従来どおりの文言で断る", async () => {
    expect(await submitTranslation({ ...valid, scoreMax: 11 })).toEqual({
      error: "満点の指定が正しくありません。",
    });
  });
});

describe("submitTranslation の中身の検証", () => {
  it.each([
    [
      "用意した問題が無い",
      { ...valid, problemSource: "preset", problemId: "no-such-problem" },
      "問題が見つかりませんでした。",
    ],
    [
      "用意した問題の id が無い",
      { ...valid, problemSource: "preset" },
      "問題が見つかりませんでした。",
    ],
    [
      "自分の原文で訳す方向が無い",
      { ...valid, direction: undefined },
      "訳す方向が正しくありません。",
    ],
    ["自分の原文が空白だけ", { ...valid, customSourceText: "  " }, "原文を入力してください。"],
    ["自分の原文が無い", { ...valid, customSourceText: undefined }, "原文を入力してください。"],
    [
      "自分の原文が長すぎる",
      { ...valid, customSourceText: "a".repeat(301) },
      "原文は300字以内で入力してください。",
    ],
    ["訳文が空白だけ", { ...valid, content: "  " }, "訳文を入力してください。"],
    [
      "訳文が長すぎる",
      { ...valid, content: "あ".repeat(501) },
      "訳文は500字以内で入力してください。",
    ],
  ])("%s場合は添削せずに断る", async (_label, input, error) => {
    expect(await submitTranslation(input)).toEqual({ error });
    expect(gradeTranslation).not.toHaveBeenCalled();
  });

  it("上限ちょうどの長さの原文と訳文は受け付ける", async () => {
    const result = await submitTranslation({
      ...valid,
      customSourceText: "a".repeat(300),
      content: "あ".repeat(500),
    });
    expect(result).toHaveProperty("submission");
  });
});
