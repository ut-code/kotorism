import { describe, expect, it } from "bun:test";

import { splitAtPhraseBreaks } from "./phrase-breaks";

describe("splitAtPhraseBreaks", () => {
  it("「・」の後ろで区切り、「指示詞の表完成演習」は1つの塊のままにする", () => {
    expect(splitAtPhraseBreaks("人称代名詞・所有形容詞・冠詞・指示詞の表完成演習")).toEqual([
      "人称代名詞・",
      "所有形容詞・",
      "冠詞・",
      "指示詞の表完成演習",
    ]);
  });

  it("括弧の前後と空白の後ろで区切る", () => {
    expect(splitAtPhraseBreaks("文法クイズ（基本1）まとめ")).toEqual([
      "文法クイズ",
      "（基本1）",
      "まとめ",
    ]);
    expect(splitAtPhraseBreaks("数字 と 時刻")).toEqual(["数字 ", "と ", "時刻"]);
  });

  it("区切りが無ければそのまま1つの塊にする", () => {
    expect(splitAtPhraseBreaks("作文")).toEqual(["作文"]);
    expect(splitAtPhraseBreaks("")).toEqual([]);
  });
});

describe("splitAtPhraseBreaks の区切り文字", () => {
  it.each(["・", "、", "，", "／", "/", " ", "　", "）", ")"])("「%s」の後ろで区切る", (mark) => {
    expect(splitAtPhraseBreaks(`前${mark}後`)).toEqual([`前${mark}`, "後"]);
  });

  it.each(["（", "("])("「%s」の前で区切り、先頭なら空の塊を作らない", (mark) => {
    expect(splitAtPhraseBreaks(`前${mark}後`)).toEqual(["前", `${mark}後`]);
    expect(splitAtPhraseBreaks(`${mark}後`)).toEqual([`${mark}後`]);
  });
});
