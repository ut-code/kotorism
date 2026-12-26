import { afterEach, describe, expect, it } from "bun:test";

import {
  DEFAULT_STAR_COLORS,
  loadStarColors,
  saveStarColors,
  STAR_COLOR_LABELS,
  STAR_COLOR_LEVELS,
  starColorFor,
} from "./star-colors";

const globals = globalThis as unknown as Record<string, unknown>;

function withStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  globals.window = {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  };
  return data;
}

afterEach(() => {
  delete globals.window;
});

describe("★の色の段階", () => {
  it("3段階に、重ならない名前がある", () => {
    expect(STAR_COLOR_LEVELS).toEqual(["level1", "level2", "level3"]);
    const labels = STAR_COLOR_LEVELS.map((level) => STAR_COLOR_LABELS[level]);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(3);
  });

  it("回数に応じて色を選び、0回なら色を付けない", () => {
    const colors = { level1: "#1", level2: "#2", level3: "#3" };
    expect([-1, 0, 1, 2, 3, 9].map((n) => starColorFor(n, colors))).toEqual([
      undefined,
      undefined,
      "#1",
      "#2",
      "#3",
      "#3",
    ]);
  });

  it("既定の色は、どれも16進カラーコード", () => {
    for (const color of Object.values(DEFAULT_STAR_COLORS)) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe("色の保存と読み込み", () => {
  it("サーバーでは既定の色を返し、保存しない", () => {
    expect(loadStarColors()).toEqual(DEFAULT_STAR_COLORS);
    expect(() => saveStarColors(DEFAULT_STAR_COLORS)).not.toThrow();
  });

  it("保存した色を、足りない段階は既定の色で補って読み込む", () => {
    withStorage();
    saveStarColors({ ...DEFAULT_STAR_COLORS, level2: "#000000" });
    expect(loadStarColors()).toEqual({ ...DEFAULT_STAR_COLORS, level2: "#000000" });
    withStorage({ "vocabook:starColors": JSON.stringify({ level3: "#ffffff" }) });
    expect(loadStarColors()).toEqual({ ...DEFAULT_STAR_COLORS, level3: "#ffffff" });
  });

  it("保存が無い・壊れているときは既定の色にする", () => {
    withStorage();
    expect(loadStarColors()).toEqual(DEFAULT_STAR_COLORS);
    withStorage({ "vocabook:starColors": "{broken" });
    expect(loadStarColors()).toEqual(DEFAULT_STAR_COLORS);
  });
});
