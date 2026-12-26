import { describe, expect, it } from "bun:test";

import { PINYIN_TONE_CYCLES, PINYIN_TOOLBAR_CHARS } from "./pinyin-tones";

describe("PINYIN_TONE_CYCLES", () => {
  it("母音ごとに、声調なし・第1〜4声の5つの1文字が並ぶ", () => {
    expect(PINYIN_TONE_CYCLES.map((cycle) => cycle[0])).toEqual(["a", "e", "i", "o", "u", "ü"]);
    for (const cycle of PINYIN_TONE_CYCLES) {
      expect(cycle).toHaveLength(5);
      expect(new Set(cycle).size).toBe(5);
      for (const ch of cycle) {
        expect([...ch]).toHaveLength(1);
        expect(ch.normalize("NFD").at(0)).toBe(cycle[0].normalize("NFD").at(0));
      }
    }
  });

  it("声調記号は第1〜4声の順（¯ ´ ˇ `）", () => {
    const marks = ["̄", "́", "̌", "̀"];
    for (const cycle of PINYIN_TONE_CYCLES) {
      expect(cycle.slice(1).map((ch) => ch.normalize("NFD").at(-1))).toEqual(marks);
    }
  });
});

describe("PINYIN_TOOLBAR_CHARS", () => {
  it("ü と、声調記号付きのすべての母音を1つずつ並べる", () => {
    expect(PINYIN_TOOLBAR_CHARS[0]).toBe("ü");
    expect(PINYIN_TOOLBAR_CHARS).toHaveLength(1 + 6 * 4);
    expect(new Set(PINYIN_TOOLBAR_CHARS).size).toBe(PINYIN_TOOLBAR_CHARS.length);
    expect(PINYIN_TOOLBAR_CHARS).toContain("ǜ");
  });
});
