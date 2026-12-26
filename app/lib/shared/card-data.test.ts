import { describe, expect, it } from "bun:test";

import { normalizeCardData } from "./card-data";

describe("normalizeCardData", () => {
  it("最新形式 {head, rows} は空文字や文字列以外の値を落として返す", () => {
    expect(
      normalizeCardData({ head: "chat", rows: [{ 訳: "猫", 発音: "", メモ: 1 }, { 訳: "雌猫" }] }),
    ).toEqual({ head: "chat", rows: [{ 訳: "猫" }, { 訳: "雌猫" }] });
  });

  it("rows が空なら空の組を 1 件持つ", () => {
    expect(normalizeCardData({ head: "a", rows: [] })).toEqual({ head: "a", rows: [{}] });
  });

  it("旧形式 cells は添字で突き合わせて組にする", () => {
    expect(
      normalizeCardData({ head: "chat", cells: { 訳: ["猫", "雌猫"], 発音: ["ʃa"] } }),
    ).toEqual({ head: "chat", rows: [{ 訳: "猫", 発音: "ʃa" }, { 訳: "雌猫" }] });
  });

  it("さらに旧形式 single + senses を組に変換する", () => {
    expect(
      normalizeCardData({
        head: "chat",
        single: { 発音: "ʃa" },
        senses: [{ 訳: "猫" }, { 訳: "雌猫" }],
      }),
    ).toEqual({ head: "chat", rows: [{ 発音: "ʃa", 訳: "猫" }, { 訳: "雌猫" }] });
  });

  it("壊れた入力でも空のカードを返す", () => {
    expect(normalizeCardData(null)).toEqual({ head: "", rows: [{}] });
    expect(normalizeCardData("x")).toEqual({ head: "", rows: [{}] });
  });
});

describe("normalizeCardData の細かい規則", () => {
  it("rows の中の、オブジェクトでない組は空の組にする", () => {
    expect(
      normalizeCardData({ head: "a", rows: [null, "x", ["y"], { 意味: "猫" }] }),
    ).toStrictEqual({
      head: "a",
      rows: [{}, {}, {}, { 意味: "猫" }],
    });
  });

  it("cells 形式では、文字列でない値・空の値を落とし、足りない添字の列は組に入れない", () => {
    expect(
      normalizeCardData({
        head: "a",
        cells: { 意味: ["猫", "", 3, "ねこ"], 発音: ["ʃa"], 例: "x" },
      }),
    ).toStrictEqual({ head: "a", rows: [{ 意味: "猫", 発音: "ʃa" }, { 意味: "ねこ" }] });
  });

  it("配列の cells や single は旧形式として読まない", () => {
    expect(normalizeCardData({ head: "a", cells: ["猫"], single: ["猫"] })).toStrictEqual({
      head: "a",
      rows: [{}],
    });
  });

  it("single + senses 形式では、空の値を落とす", () => {
    expect(
      normalizeCardData({
        head: "a",
        single: { 意味: "猫", 発音: "" },
        senses: [{ 意味: "", 例: "un chat" }],
      }),
    ).toStrictEqual({ head: "a", rows: [{ 意味: "猫", 例: "un chat" }] });
  });
});

describe("normalizeCardData の旧形式の見分け方", () => {
  it("文字列の cells や single は旧形式として読まず、ほかの旧形式の値を使う", () => {
    expect(normalizeCardData({ head: "a", cells: "x", single: { 意味: "猫" } })).toStrictEqual({
      head: "a",
      rows: [{ 意味: "猫" }],
    });
    expect(normalizeCardData({ head: "a", single: "ab" })).toStrictEqual({ head: "a", rows: [{}] });
  });

  it("single の空の値は、senses の値の位置をずらさない", () => {
    expect(
      normalizeCardData({ head: "a", single: { 意味: "" }, senses: [{ 意味: "猫" }] }),
    ).toStrictEqual({ head: "a", rows: [{ 意味: "猫" }] });
  });
});
