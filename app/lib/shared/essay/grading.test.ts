import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { OPENROUTER_URL } from "../openrouter";
import { EssayGradingError, gradeEssay } from "./grading";

const criteriaMax = { vocabulary: 5, grammar: 4, structure: 3, content: 2 };
const input = {
  languageLabel: "フランス語",
  topicPrompt: "自己紹介",
  targetWordCount: 40,
  lengthUnit: "words" as const,
  actualLength: 12,
  content: "Je m'appelle Marie.",
  criteriaMax,
};

const fetchMock = vi.fn<typeof fetch>();
const realFetch = globalThis.fetch;

function reply(content: string | undefined, init: { status?: number; model?: string } = {}) {
  fetchMock.mockResolvedValue(
    new Response(
      JSON.stringify({
        ...(init.model ? { model: init.model } : {}),
        choices: content === undefined ? [] : [{ message: { content } }],
      }),
      { status: init.status ?? 200 },
    ),
  );
}

const scored = {
  vocabulary: { score: 4.6, comment: "  語彙は十分です。 " },
  grammar: { score: 9, comment: "文法の誤りはありません。" },
  structure: { score: -1, comment: 3 },
  content: { score: "2" },
  overallComment: " よく書けています。 ",
};

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = "test-key";
  delete process.env.OPENROUTER_MODEL;
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as never;
});

afterEach(() => {
  delete process.env.OPENROUTER_API_KEY;
  globalThis.fetch = realFetch;
});

describe("gradeEssay のリクエスト", () => {
  it("OpenRouter に、採点の指示と作文を JSON 形式で頼む", async () => {
    reply(JSON.stringify(scored));
    await gradeEssay(input);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(OPENROUTER_URL);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      Authorization: "Bearer test-key",
      "Content-Type": "application/json",
    });
    const body = JSON.parse(String(init?.body));
    expect(body.models).toEqual([
      "nvidia/nemotron-3.5-super-vl:free",
      "google/gemma-4-31b-it:free",
      "openrouter/free",
    ]);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.temperature).toBe(0.3);
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    expect(body.messages[0].content).toContain("語学教師");
    expect(body.messages[0].content).toContain("JSON形式のみ");
  });

  it("作文の情報と、基準ごとの配点を指示に入れる", async () => {
    reply(JSON.stringify(scored));
    await gradeEssay(input);
    const prompt: string = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages[1].content;
    expect(prompt).toStartWith("【言語】フランス語\n【お題】自己紹介\n");
    expect(prompt).toContain("【目安の語数】40語程度");
    expect(prompt).toContain("【学習者の作文の実際の語数】12語");
    expect(prompt).toContain("【学習者の作文】\nJe m'appelle Marie.\n");
    expect(prompt).toContain(
      "- 語彙（vocabulary）: 0〜5点\n- 文法（grammar）: 0〜4点\n- 構成（structure）: 0〜3点（文章が短い/日常的な内容でも、話の流れが自然なら大きく減点しない）\n- 内容（content）: 0〜2点\n",
    );
  });

  it("字数で数える言語は「字」で指示する", async () => {
    reply(JSON.stringify(scored));
    await gradeEssay({ ...input, lengthUnit: "characters" });
    const prompt: string = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages[1].content;
    expect(prompt).toContain("【目安の字数】40字程度");
  });
});

describe("gradeEssay の応答の読み取り", () => {
  it("点数は配点の範囲の整数に丸め、講評は前後の空白を除く", async () => {
    reply(`はい、採点しました。\n${JSON.stringify(scored)}\n以上です。`, { model: "used-model" });
    expect(await gradeEssay(input)).toEqual({
      model: "used-model",
      feedback: {
        vocabulary: { max: 5, score: 5, comment: "語彙は十分です。" },
        grammar: { max: 4, score: 4, comment: "文法の誤りはありません。" },
        structure: { max: 3, score: 0, comment: "" },
        content: { max: 2, score: 0, comment: "" },
        overallComment: "よく書けています。",
      },
    });
  });

  it("基準が欠けていても 0 点・講評なしで埋め、応答にモデル名が無ければ先頭のモデルを記録する", async () => {
    reply(JSON.stringify({ vocabulary: "good", grammar: null }));
    const { feedback, model } = await gradeEssay(input);
    expect(model).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(feedback.vocabulary).toEqual({ max: 5, score: 0, comment: "" });
    expect(feedback.grammar).toEqual({ max: 4, score: 0, comment: "" });
    expect(feedback.overallComment).toBe("");
  });

  it("小数の点数は四捨五入する", async () => {
    reply(JSON.stringify({ ...scored, vocabulary: { score: 2.4 }, grammar: { score: 2.5 } }));
    const { feedback } = await gradeEssay(input);
    expect(feedback.vocabulary.score).toBe(2);
    expect(feedback.grammar.score).toBe(3);
  });
});

describe("gradeEssay の失敗", () => {
  async function failure(): Promise<string> {
    const error = await gradeEssay(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EssayGradingError);
    return (error as Error).message;
  }

  it("API キーが無ければ問い合わせない", async () => {
    delete process.env.OPENROUTER_API_KEY;
    expect(await failure()).toContain("OPENROUTER_API_KEYが未設定です");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("接続できない・エラーが返る・中身が無い", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    expect(await failure()).toBe(
      "AIサーバーへの接続に失敗しました。時間をおいて再度お試しください。",
    );

    reply(JSON.stringify(scored), { status: 429 });
    expect(await failure()).toBe(
      "AIによる添削に失敗しました（エラーコード: 429）。時間をおいて再度お試しください。",
    );

    reply(undefined);
    expect(await failure()).toBe("AIから添削結果を取得できませんでした。");
  });

  it("JSON が見つからない・壊れている・オブジェクトでない", async () => {
    for (const text of ["採点できません", "} {", "abc }"]) {
      reply(text);
      expect(await failure()).toBe("AIの応答からJSONを読み取れませんでした。");
    }
    reply("{ not json }");
    expect(await failure()).toBe("AIの応答を解析できませんでした。");
    reply("{ oops");
    expect(await failure()).toBe("AIの応答からJSONを読み取れませんでした。");
  });
});
