import { describe, expect, it } from "bun:test";

import {
  CHINESE_IME_DICTIONARY,
  convertSentence,
  getCharCandidates,
  getWordCandidates,
  lookupCandidates,
} from "./dictionary";
import { isPinyinSyllable } from "./syllables";

describe("dictionary lookup", () => {
  it("1字辞書を引くと頻度順に漢字が並ぶ", () => {
    const ni = getCharCandidates("ni");
    expect(ni.length).toBeGreaterThan(0);
    // 最初の候補は「你」
    expect(ni[0].text).toBe("你");
    // 頻度降順になっている
    for (let i = 1; i < ni.length; i++) {
      expect(ni[i - 1].weight).toBeGreaterThanOrEqual(ni[i].weight);
    }
  });

  it("単語辞書を引ける（nihao → 你好, zhongguo → 中国）", () => {
    const nihao = getWordCandidates(["ni", "hao"]);
    expect(nihao.map((c) => c.text)).toContain("你好");

    const zhongguo = getWordCandidates(["zhong", "guo"]);
    expect(zhongguo.map((c) => c.text)).toContain("中国");
  });

  it("中検3級・大学第2外国語レベルの主要語彙が含まれている", () => {
    const testCases: Array<{ syllables: string[]; expected: string }> = [
      { syllables: ["xue", "xi"], expected: "学习" },
      { syllables: ["xie", "xie"], expected: "谢谢" },
      { syllables: ["dui", "bu", "qi"], expected: "对不起" },
      { syllables: ["mei", "guan", "xi"], expected: "没关系" },
      { syllables: ["shen", "me"], expected: "什么" },
      { syllables: ["zen", "me", "yang"], expected: "怎么样" },
      { syllables: ["wei", "shen", "me"], expected: "为什么" },
      { syllables: ["yin", "wei"], expected: "因为" },
      { syllables: ["suo", "yi"], expected: "所以" },
      { syllables: ["xi", "huan"], expected: "喜欢" },
      { syllables: ["ri", "ben"], expected: "日本" },
      { syllables: ["ming", "tian"], expected: "明天" },
      { syllables: ["xian", "zai"], expected: "现在" },
      { syllables: ["peng", "you"], expected: "朋友" },
      { syllables: ["lao", "shi"], expected: "老师" },
      { syllables: ["xue", "sheng"], expected: "学生" },
    ];

    for (const { syllables, expected } of testCases) {
      const candidates = getWordCandidates(syllables);
      expect(
        candidates.map((c) => c.text),
        `missing ${expected} for ${syllables.join(" ")}`,
      ).toContain(expected);
    }
  });

  it("lookupCandidates は最長一致単語、続けて1字候補を返す", () => {
    const result = lookupCandidates(["ni", "hao"], "nihao");
    // 最初の候補は最長一致単語「你好」
    expect(result[0].text).toBe("你好");
    expect(result[0].syllableCount).toBe(2);

    // 続けて1字の候補（先頭音節 ni の候補）が並ぶ
    const charResults = result.filter((c) => c.syllableCount === 1);
    expect(charResults.length).toBeGreaterThan(0);
    expect(charResults[0].text).toBe("你");
  });
});

describe("convertSentence", () => {
  it("変換できない入力や空の入力は null", () => {
    expect(convertSentence("")).toBeNull();
    expect(convertSentence("'")).toBeNull();
    expect(convertSentence("xxx")).toBeNull();
  });

  it("区切りの無いピンインは、大文字小文字や声調の数字を問わず単語に区切って変換する", () => {
    expect(convertSentence("HAO")).toBe("好");
    expect(convertSentence("hao3")).toBe("好");
    expect(convertSentence("ni3hao3")).toBe("你好");
    expect(convertSentence("tushuguan")).toBe("图书馆");
    expect(convertSentence("ni'hao")).toBe("你好");
  });

  it("hao を ha + o のように、感嘆詞へ細かく区切らない", () => {
    expect(convertSentence("hao")).toBe("好");
    expect(convertSentence("woele")).toBe("我饿了");
    expect(convertSentence("nihaoma")).toBe("你好吗");
  });

  it("感嘆詞や n だけの入力も変換する", () => {
    expect(convertSentence("o")).toBe("哦");
    expect(convertSentence("n")).toBe("嗯");
    expect(convertSentence("hm")).toBe("哼");
  });
});

describe("lookupCandidates の並びと重複", () => {
  it("音節が無ければ候補も無い", () => {
    expect(lookupCandidates([], "")).toEqual([]);
  });

  it("文の候補と同じ単語は二重に出さない", () => {
    const candidates = lookupCandidates(["ni", "hao"], "nihao");
    expect(candidates[0]).toEqual({
      text: "你好",
      weight: 2500,
      syllableCount: 2,
      kind: "sentence",
    });
    expect(candidates.filter((c) => c.text === "你好")).toHaveLength(1);
    expect(candidates.slice(1).every((c) => c.kind === "char" && c.syllableCount === 1)).toBe(true);
  });

  it("文、先頭からの最長一致の単語、先頭の1字の順に並べる", () => {
    const candidates = lookupCandidates(["ni", "hao", "ma"], "nihaoma");
    expect(candidates.slice(0, 3)).toEqual([
      { text: "你好吗", weight: 3000, syllableCount: 3, kind: "sentence" },
      { text: "你好", weight: 1000, syllableCount: 2, kind: "word" },
      { text: "你", weight: 1000, syllableCount: 1, kind: "char" },
    ]);
  });

  it("生の入力があれば、文の候補はその区切り方で変換する", () => {
    expect(lookupCandidates(["xi", "an"], "xi'an")[0]).toMatchObject({
      text: "西安",
      kind: "sentence",
    });
  });
});

describe("単語辞書の見出し", () => {
  const keys = Object.keys(CHINESE_IME_DICTIONARY.words);

  it("どの単語も、アポストロフィで区切った2音節以上の読みを持つ", () => {
    expect(keys.filter((key) => key.split("'").length < 2)).toEqual([]);
  });

  it("車站のように、区切りの抜けた読みは無い", () => {
    expect(convertSentence("chezhan")).toBe("车站");
  });
});

describe("辞書の単語の変換", () => {
  const typeable = Object.keys(CHINESE_IME_DICTIONARY.words).filter((key) =>
    key.split("'").every((syllable) => isPinyinSyllable(syllable)),
  );

  it("区切らずに打っても、区切って打っても、その読みのいちばんよく使う単語になる", () => {
    const wrong = typeable.flatMap((key) => {
      const best = getWordCandidates(key.split("'"))[0].text;
      return [key, key.replaceAll("'", "")]
        .map((input) => [input, convertSentence(input)] as const)
        .filter(([, converted]) => converted !== best)
        .map(([input, converted]) => `${input}: ${converted} (${best})`);
    });
    expect(wrong).toEqual([]);
  });
});

describe("辞書の並び", () => {
  it("どの読みの候補も、よく使う順（weight の大きい順）に並んでいる", () => {
    for (const dict of [CHINESE_IME_DICTIONARY.chars, CHINESE_IME_DICTIONARY.words]) {
      const unsorted = Object.entries(dict).filter(([, entries]) =>
        entries.some((entry, i) => i > 0 && entry.weight > entries[i - 1].weight),
      );
      expect(unsorted.map(([key]) => key)).toEqual([]);
    }
  });
});

describe("感嘆詞と1文字の音節の区切り方", () => {
  it.each([
    ["chuo", "戳"],
    ["die", "爹"],
    ["dia", "嗲"],
    ["ngao", "嗯高"],
    ["ngai", "嗯爱"],
    ["CHUO", "戳"],
  ])("%s は %s にする（o・e・a・ng・n の字に細かく区切らない）", (input, expected) => {
    expect(convertSentence(input)).toBe(expected);
  });
});

describe("音節ごとにアポストロフィで区切った文", () => {
  it.each([
    ["wo'ai'ni", "我爱你"],
    ["wo'shi'xue'sheng", "我是学生"],
  ])("%s を %s にする", (input, expected) => {
    expect(convertSentence(input)).toBe(expected);
  });
});

describe("候補の重なりと、辞書に無い読み", () => {
  it("文の候補と同じ1字は、1字の候補に重ねて出さない", () => {
    const texts = lookupCandidates(["hao"], "hao").map((c) => c.text);
    expect(texts.filter((text) => text === "好")).toHaveLength(1);
  });

  it("辞書に無い読みには候補が無い", () => {
    expect(getCharCandidates("xyz")).toEqual([]);
    expect(getWordCandidates(["xyz", "abc"])).toEqual([]);
  });
});
