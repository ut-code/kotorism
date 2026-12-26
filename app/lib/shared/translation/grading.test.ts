import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { OPENROUTER_URL } from "../openrouter";
import { gradeTranslation, TranslationGradingError } from "./grading";

const input = {
  languageLabel: "ドイツ語",
  direction: "toJapanese" as const,
  sourceText: "Guten Tag.",
  referenceTranslation: "こんにちは。",
  content: "こんにちは。",
  scoreMax: 10,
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

const promptOf = (call = 0): string =>
  JSON.parse(String(fetchMock.mock.calls[call][1]?.body)).messages[1].content;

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

describe("gradeTranslation のリクエスト", () => {
  it("OpenRouter に、採点の指示と訳文を JSON 形式で頼む", async () => {
    reply(JSON.stringify({ score: 8, comment: "良い訳です。" }));
    await gradeTranslation(input);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(OPENROUTER_URL);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      Authorization: "Bearer test-key",
      "Content-Type": "application/json",
    });
    const body = JSON.parse(String(init?.body));
    expect(body.models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.temperature).toBe(0.3);
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    expect(body.messages[0].content).toContain("訳文");
    expect(body.messages[0].content).toContain("JSON形式のみ");
  });

  it("訳す方向・原文・模範解答・訳文と満点を指示に入れる", async () => {
    reply(JSON.stringify({ score: 8 }));
    await gradeTranslation(input);
    const prompt = promptOf();
    expect(prompt).toStartWith("【言語】ドイツ語\n");
    expect(prompt).toContain(
      "【訳す方向】ドイツ語 → 日本語\n【原文】Guten Tag.\n【模範解答（一例）】こんにちは。\n【学習者の訳文】\nこんにちは。\n",
    );
    expect(prompt).toContain("0〜10点の整数で採点してください。");
    expect(prompt).toContain("scoreは0〜10点の整数");
  });

  it("日本語から訳す方向や、模範解答の無い題材も指示できる", async () => {
    reply(JSON.stringify({ score: 8 }));
    await gradeTranslation({ ...input, direction: "fromJapanese", referenceTranslation: null });
    const prompt = promptOf();
    expect(prompt).toContain("【訳す方向】日本語 → ドイツ語\n【原文】Guten Tag.\n【学習者の訳文】");
    expect(prompt).not.toContain("模範解答（一例）");
  });
});

describe("gradeTranslation の応答の読み取り", () => {
  it("点数は満点の範囲の整数に丸め、講評は前後の空白を除く", async () => {
    reply(`結果: ${JSON.stringify({ score: 12.2, comment: "  自然です。 " })}`, { model: "used" });
    expect(await gradeTranslation(input)).toEqual({
      model: "used",
      feedback: { max: 10, score: 10, comment: "自然です。" },
    });

    reply(JSON.stringify({ score: -3, comment: 1 }));
    expect((await gradeTranslation(input)).feedback).toEqual({ max: 10, score: 0, comment: "" });

    reply(JSON.stringify({ score: 6.5 }));
    const result = await gradeTranslation(input);
    expect(result.feedback.score).toBe(7);
    expect(result.model).toBe("nvidia/nemotron-3.5-super-vl:free");
  });
});

describe("gradeTranslation の失敗", () => {
  async function failure(): Promise<string> {
    const error = await gradeTranslation(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TranslationGradingError);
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
    reply("{}", { status: 503 });
    expect(await failure()).toBe(
      "AIによる添削に失敗しました（エラーコード: 503）。時間をおいて再度お試しください。",
    );
    reply(undefined);
    expect(await failure()).toBe("AIから添削結果を取得できませんでした。");
  });

  it("JSON が見つからない・壊れている", async () => {
    for (const text of ["採点できません", "} {", "abc }", "{ oops"]) {
      reply(text);
      expect(await failure()).toBe("AIの応答からJSONを読み取れませんでした。");
    }
    reply("{ not json }");
    expect(await failure()).toBe("AIの応答を解析できませんでした。");
  });
});
