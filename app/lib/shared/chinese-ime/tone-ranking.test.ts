import { describe, expect, it } from "bun:test";

import type { CandidateItem } from "./dictionary";
import { charTones, rankCandidatesByTone } from "./tone-ranking";

const candidate = (text: string, syllableCount = [...text].length): CandidateItem => ({
  text,
  weight: 0,
  syllableCount,
  kind: syllableCount > 1 ? "word" : "char",
});

const texts = (items: CandidateItem[]) => items.map((item) => item.text);

describe("charTones", () => {
  it("その音節で読むときの声調を、よく使う読みから順に返す（軽声は 0）", () => {
    expect(charTones("吗", "ma")).toEqual([0, 2, 3]);
    expect(charTones("长", "zhang")).toEqual([3]);
    expect(charTones("女", "nv")).toEqual([3]);
  });

  it("その音節の読みが無い字や、表に無い字は空", () => {
    expect(charTones("马", "niu")).toEqual([]);
    expect(charTones("A", "ma")).toEqual([]);
  });
});

describe("rankCandidatesByTone", () => {
  it("声調を付けていなければ、元の順のまま", () => {
    const items = [candidate("妈"), candidate("马")];
    expect(rankCandidatesByTone(items, ["ma"], [null])).toBe(items);
  });

  it("主な読みで一致・ほかの読みで一致・判断できない・一致しない、の順に並べ、同じグループは元の順", () => {
    const items = [
      candidate("妈"),
      candidate("A"),
      candidate("吗"),
      candidate("马上", 1),
      candidate("马"),
      candidate("B"),
    ];
    expect(texts(rankCandidatesByTone(items, ["ma"], [3]))).toEqual([
      "马",
      "吗",
      "A",
      "马上",
      "B",
      "妈",
    ]);
  });

  it("声調を付けた音節だけで比べ、付けていない音節は気にしない", () => {
    const items = [candidate("妈妈"), candidate("马马"), candidate("吗马")];
    expect(texts(rankCandidatesByTone(items, ["ma", "ma"], [null, 3]))).toEqual([
      "马马",
      "吗马",
      "妈妈",
    ]);
    expect(texts(rankCandidatesByTone(items, ["ma", "ma"], [3, null]))).toEqual([
      "马马",
      "吗马",
      "妈妈",
    ]);
  });
});

describe("rankCandidatesByTone の音節の数", () => {
  it("声調の指定が候補の字より少なければ、残りの字は気にしない", () => {
    const items = [candidate("妈马"), candidate("马马")];
    expect(texts(rankCandidatesByTone(items, ["ma", "ma"], [3]))).toEqual(["马马", "妈马"]);
  });
});
