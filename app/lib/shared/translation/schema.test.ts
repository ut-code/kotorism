import { describe, expect, it } from "bun:test";

import { parseSubmitTranslationInput } from "./schema";

const valid = {
  language: "german",
  problemSource: "preset",
  problemId: "greeting-1",
  content: "Guten Tag.",
  scoreMax: 10,
};

describe("parseSubmitTranslationInput", () => {
  it("プリセットの問題の提出を通す", () => {
    expect<unknown>(parseSubmitTranslationInput(valid)).toEqual({ success: true, data: valid });
  });

  it("カスタム原文の提出を通す", () => {
    const custom = {
      ...valid,
      problemSource: "custom",
      problemId: undefined,
      direction: "toJapanese",
      customSourceText: "Guten Tag.",
    };
    expect(parseSubmitTranslationInput(custom).success).toBe(true);
  });

  it.each([
    ["言語が文字列でない", { ...valid, language: null }],
    ["題材の指定方法が不明", { ...valid, problemSource: "other" }],
    ["訳す方向が不明", { ...valid, problemSource: "custom", direction: "sideways" }],
    ["問題 ID が文字列でない", { ...valid, problemId: 1 }],
    ["原文が文字列でない", { ...valid, customSourceText: [] }],
    ["訳文が文字列でない", { ...valid, content: 123 }],
    ["訳文が無い", { ...valid, content: undefined }],
    ["満点が数値でない", { ...valid, scoreMax: "10" }],
    ["満点が無い", { ...valid, scoreMax: undefined }],
    ["オブジェクトでない", null],
  ])("%s場合は拒否する", (_label, input) => {
    expect(parseSubmitTranslationInput(input).success).toBe(false);
  });
});

describe("parseSubmitTranslationInput の欄ごとのメッセージ", () => {
  it.each([
    ["language", 1, "言語が正しくありません。"],
    ["problemSource", "other", "題材の指定方法が正しくありません。"],
    ["problemId", 1, "問題が正しくありません。"],
    ["direction", "sideways", "訳す方向が正しくありません。"],
    ["customSourceText", 1, "原文を入力してください。"],
    ["content", 1, "訳文を入力してください。"],
    ["scoreMax", "10", "満点の指定が正しくありません。"],
  ])("%s が正しくなければ、その欄のメッセージを返す", (key, value, error) => {
    expect(parseSubmitTranslationInput({ ...valid, [key]: value })).toEqual({
      success: false,
      error,
    });
  });
});
