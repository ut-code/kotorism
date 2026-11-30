import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_MODELS, resolveModels } from "./openrouter";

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
