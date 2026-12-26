import { describe, expect, it } from "bun:test";

import { ESSAY_CRITERIA, ESSAY_LENGTH_OPTIONS } from "./types";

describe("作文の設定の選択肢", () => {
  it("分量目安は 20〜100 を 10 刻みで選べる", () => {
    expect(ESSAY_LENGTH_OPTIONS).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100]);
  });

  it("採点の基準には、重ならない名前がある", () => {
    const labels = ESSAY_CRITERIA.map((c) => c.label);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
