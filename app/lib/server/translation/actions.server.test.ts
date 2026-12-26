import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { getCurrentUser, requireUser } from "@/lib/server/session.server";
import { recordStudyEvent } from "@/lib/server/study-events.server";
import { applyMigrations, createUser, getRows } from "@/lib/server/test/db";
import { translationSubmissions } from "@/lib/server/db/schema";
import { db } from "@/lib/server/db/index.server";
import { getTranslationProblems } from "@/lib/shared/translation/problems";
import { gradeTranslation, TranslationGradingError } from "@/lib/shared/translation/grading";

import { getTranslationHistory, submitTranslation } from "./actions.server";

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

describe("submitTranslation の添削と保存", () => {
  it("用意した問題では、その原文・方向・模範訳で添削し、結果を保存して学習記録を付ける", async () => {
    const problem = getTranslationProblems("german")[0];
    const result = await submitTranslation({
      ...valid,
      problemSource: "preset",
      problemId: problem.id,
      direction: undefined,
      content: "  訳文  ",
    });

    expect(gradeTranslation).toHaveBeenCalledWith({
      languageLabel: "ドイツ語",
      direction: problem.direction,
      sourceText: problem.sourceText,
      referenceTranslation: problem.referenceTranslation,
      content: "訳文",
      scoreMax: 10,
    });
    const [row] = await getRows(translationSubmissions, { userId: user.id });
    expect(row).toMatchObject({
      language: "german",
      problemSource: "preset",
      problemId: problem.id,
      direction: problem.direction,
      content: "訳文",
      feedback,
      model: "test-model",
    });
    expect(result).toEqual({ submission: expect.objectContaining({ id: row.id }) });
    expect(recordStudyEvent).toHaveBeenCalledWith(user.id, {
      eventType: "translation",
      itemId: row.id,
      language: "german",
    });
  });

  it("自分の原文は前後の空白を除いて使い、模範訳と問題の id は持たない", async () => {
    await submitTranslation({
      ...valid,
      direction: "fromJapanese",
      customSourceText: "  おはよう  ",
    });
    expect(gradeTranslation).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: "fromJapanese",
        sourceText: "おはよう",
        referenceTranslation: null,
      }),
    );
    expect(await getRows(translationSubmissions, { userId: user.id })).toEqual([
      expect.objectContaining({
        problemSource: "custom",
        problemId: null,
        referenceTranslation: null,
      }),
    ]);
  });

  it("添削で分かっている失敗はその文言を返し、何も保存しない", async () => {
    vi.mocked(gradeTranslation).mockRejectedValue(
      new TranslationGradingError("混み合っています。"),
    );
    expect(await submitTranslation(valid)).toEqual({ error: "混み合っています。" });
    expect(await getRows(translationSubmissions, { userId: user.id })).toEqual([]);
    expect(recordStudyEvent).not.toHaveBeenCalled();
  });

  it("予期しない失敗は、決まった文言で返す", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(gradeTranslation).mockRejectedValue(new Error("boom"));
    expect(await submitTranslation(valid)).toEqual({
      error: "AIによる添削中に予期しないエラーが発生しました。時間をおいて再度お試しください。",
    });
    consoleError.mockRestore();
  });
});

describe("getTranslationHistory", () => {
  const insert = (userId: string, language: string, content: string, createdAt: Date) =>
    db.insert(translationSubmissions).values({
      userId,
      language,
      problemSource: "custom",
      direction: "toJapanese",
      sourceText: "Guten Tag.",
      content,
      feedback,
      model: "test-model",
      createdAt,
    });

  it("未ログインなら空で、ログイン案内に切り替えられるよう知らせる", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect(await getTranslationHistory("german")).toEqual({ isLoggedIn: false, submissions: [] });
  });

  it("自分のその言語の提出だけを、新しいものから20件まで返す", async () => {
    const other = await createUser();
    for (let i = 0; i < 21; i += 1) {
      await insert(user.id, "german", `de-${i}`, new Date(Date.UTC(2026, 5, 1, 0, i)));
    }
    await insert(user.id, "french", "fr", new Date(Date.UTC(2026, 5, 2)));
    await insert(other.id, "german", "other", new Date(Date.UTC(2026, 5, 2)));

    vi.mocked(getCurrentUser).mockResolvedValue(user as never);
    const history = await getTranslationHistory("german");
    expect(history.isLoggedIn).toBe(true);
    expect(history.submissions.map((s) => s.content)).toEqual(
      Array.from({ length: 20 }, (_, i) => `de-${20 - i}`),
    );
  });
});
