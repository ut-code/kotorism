import { describe, expect, it } from "bun:test";
import { DEFAULT_MODELS, OPENROUTER_URL, resolveModels } from "./openrouter";

describe("resolveModels", () => {
  it("環境変数がなければデフォルトのモデルを使う", () => {
    expect(resolveModels(undefined)).toEqual([...DEFAULT_MODELS]);
    expect(resolveModels("  ")).toEqual([...DEFAULT_MODELS]);
  });

  it("環境変数のモデルを先頭にし、上限の3件に収める", () => {
    const models = resolveModels("example/model:free");
    expect(models[0]).toBe("example/model:free");
    expect(models).toHaveLength(3);
  });

  it("環境変数がデフォルトのモデルと同じでも重複させない", () => {
    const models = resolveModels(DEFAULT_MODELS[1]);
    expect(models[0]).toBe(DEFAULT_MODELS[1]);
    expect(new Set(models).size).toBe(models.length);
  });
});

describe("OpenRouter の設定", () => {
  it("API の URL と既定のモデルは空でない", () => {
    expect(OPENROUTER_URL).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(DEFAULT_MODELS.every((model) => /^[\w.-]+\/[\w.:-]+$/.test(model))).toBe(true);
  });
});
