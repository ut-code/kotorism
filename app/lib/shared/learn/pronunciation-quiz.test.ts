import { describe, expect, it } from "bun:test";

import {
  pronunciationQuiz,
  pronunciationUnits as units,
} from "@/routes/learn._french.french.09/quiz-data";

import { BLANK, type GrammarUnitDef } from "./grammar-quiz";
import {
  findPronunciationProblems,
  PRONUNCIATION_KINDS,
  speechForChoice,
  type PronunciationQuestion,
} from "./pronunciation-quiz";

const UNITS: GrammarUnitDef[] = [
  { id: "nasal", label: "鼻母音" },
  { id: "liaison", label: "リエゾン" },
];

const listening = (overrides: Partial<PronunciationQuestion> = {}): PronunciationQuestion => ({
  kind: "listening",
  id: "l1",
  units: ["nasal"],
  prompt: `p${BLANK}`,
  speech: "pain",
  note: "パン",
  choices: ["ain", "an", "on", "ou"],
  answer: "ain",
  explanation: "解説",
  ...overrides,
});

const rule = (overrides: Partial<PronunciationQuestion> = {}): PronunciationQuestion => ({
  kind: "rule",
  id: "r1",
  units: ["liaison"],
  prompt: "リエゾンで s は何の音になる？",
  choices: ["[z]", "[s]", "[ks]", "読まない"],
  answer: "[z]",
  explanation: "解説",
  ...overrides,
});

const reading = (overrides: Partial<PronunciationQuestion> = {}): PronunciationQuestion => ({
  kind: "reading",
  id: "d1",
  units: ["nasal"],
  prompt: "bonne",
  choices: ["[bɔn]", "[bɔ̃]", "[bun]", "[byn]"],
  choiceSpeech: ["bonne", "bon", "boune", "bune"],
  answer: "[bɔn]",
  explanation: "解説",
  ...overrides,
});

const problems = (questions: PronunciationQuestion[]) =>
  findPronunciationProblems(questions, UNITS);

describe("findPronunciationProblems", () => {
  it("正しい問題には問題点がない", () => {
    expect(problems([listening(), rule(), reading()])).toEqual([]);
  });

  it("id の重複・解説の欠落・知らない単元タグを見つける", () => {
    expect(problems([listening({ id: "x" }), rule({ id: "x" })])).toEqual([
      "x: id が重複しています",
    ]);
    expect(problems([rule({ explanation: " " })])).toEqual(["r1: 解説がありません"]);
    expect(problems([rule({ units: ["liaison", "unknown"] })])).toEqual([
      "r1: 知らない単元タグがあります",
    ]);
    expect(problems([rule({ units: [] })])).toEqual(["r1: 単元タグがありません"]);
  });

  it("選択肢が4つでない・重複する・正解を含まない問題を見つける", () => {
    expect(problems([rule({ choices: ["[z]", "[s]", "[ks]"] })])).toEqual([
      "r1: 選択肢が4つではありません",
    ]);
    expect(problems([rule({ choices: ["[z]", "[z]", "[ks]", "x"] })])).toEqual([
      "r1: 選択肢が重複しています",
    ]);
    expect(problems([rule({ answer: "[ʃ]" })])).toEqual(["r1: 正解が選択肢にありません"]);
  });

  it("聞き取り: 空欄がちょうど1つで、正解を入れると読み上げる語になる", () => {
    expect(problems([listening({ prompt: "pain" })])).toEqual([
      "l1: 空欄がちょうど1つではありません",
    ]);
    expect(problems([listening({ speech: "pont" })])).toEqual([
      "l1: 空欄に正解を入れても読み上げる語になりません",
    ]);
    expect(problems([listening({ speech: undefined })])).toEqual(["l1: 読み上げる語がありません"]);
  });

  it("読み方: どの選択肢にも別々の読み上げがあり、正解はその語自体を読み上げる", () => {
    expect(problems([reading({ choiceSpeech: ["bonne", "bon", "boune"] })])).toEqual([
      "d1: 選択肢の読み上げが選択肢と同じ数ではありません",
    ]);
    expect(problems([reading({ choiceSpeech: undefined })])).toEqual([
      "d1: 選択肢の読み上げが選択肢と同じ数ではありません",
    ]);
    expect(problems([reading({ choiceSpeech: ["bonne", "bon", "bon", "bune"] })])).toEqual([
      "d1: 選択肢の読み上げが重複しています",
    ]);
    expect(problems([reading({ choiceSpeech: ["bone", "bon", "boune", "bune"] })])).toEqual([
      "d1: 正解の選択肢が問題の語そのものを読み上げません",
    ]);
  });

  it("ルール: 読み上げを持たない", () => {
    expect(problems([rule({ speech: "x" })])).toEqual(["r1: ルールの問題に読み上げがあります"]);
    expect(problems([rule({ choiceSpeech: ["a", "b", "c", "d"] })])).toEqual([
      "r1: ルールの問題に読み上げがあります",
    ]);
  });
});

describe("PRONUNCIATION_KINDS", () => {
  it("3つの形式に、重ならない名前と説明がある", () => {
    expect(PRONUNCIATION_KINDS.map((k) => k.id)).toEqual(["listening", "rule", "reading"]);
    for (const key of ["label", "sub"] as const) {
      const texts = PRONUNCIATION_KINDS.map((k) => k[key]);
      expect(texts.every((t) => t.length > 0)).toBe(true);
      expect(new Set(texts).size).toBe(texts.length);
    }
  });
});

describe("speechForChoice", () => {
  it("読み方の問題では、選択肢に対応する読み上げの文字列を返す", () => {
    expect(speechForChoice(reading(), "[bun]")).toBe("boune");
    expect(speechForChoice(reading(), "[bɔn]")).toBe("bonne");
  });

  it("読み上げの無い問題・選択肢には undefined を返す", () => {
    expect(speechForChoice(rule(), "[z]")).toBeUndefined();
    expect(speechForChoice(reading(), "[xx]")).toBeUndefined();
  });
});

describe("フランス語の発音クイズの出題データ", () => {
  it("どの問題にも不備がない", () => {
    expect(findPronunciationProblems(pronunciationQuiz, units)).toEqual([]);
  });

  it("聞き取り・ルール・読み方の3つの形式をすべて含む", () => {
    expect(new Set(pronunciationQuiz.map((q) => q.kind))).toEqual(
      new Set(["listening", "rule", "reading"]),
    );
  });

  it("正解の位置が1番目に偏っていない", () => {
    const first = pronunciationQuiz.filter((q) => q.choices[0] === q.answer).length;
    expect(first).toBeLessThan(pronunciationQuiz.length / 2);
  });

  it("単元は4〜8種あり、どの単元にも6問以上・2つ以上の形式の問題がある", () => {
    expect(units.length).toBeGreaterThanOrEqual(4);
    expect(units.length).toBeLessThanOrEqual(8);
    for (const unit of units) {
      const questions = pronunciationQuiz.filter((q) => q.units.includes(unit.id));
      expect(questions.length, unit.label).toBeGreaterThanOrEqual(6);
      expect(new Set(questions.map((q) => q.kind)).size, unit.label).toBeGreaterThanOrEqual(2);
    }
  });
});
