import { describe, expect, it } from "bun:test";

import { LANGUAGE_INTROS } from "./language-intros";
import { LANGUAGES } from "./languages";

describe("LANGUAGE_INTROS", () => {
  it("学習教材のどの言語にも、名前・あいさつ・紹介がある", () => {
    expect(Object.keys(LANGUAGE_INTROS).sort()).toEqual(
      LANGUAGES.map((l) => l.languageSlug).sort(),
    );
    for (const intro of Object.values(LANGUAGE_INTROS)) {
      expect(intro.nativeName.length).toBeGreaterThan(0);
      expect(intro.greeting.length).toBeGreaterThan(0);
      expect(intro.description.length).toBeGreaterThan(0);
    }
  });

  it("ラテン文字で書かない言語のあいさつにだけ、読み方を添える", () => {
    for (const intro of Object.values(LANGUAGE_INTROS)) {
      const latin = /^[\p{Script=Latin}\s!¡]+$/u.test(intro.greeting);
      expect(intro.greetingReading === undefined).toBe(latin);
      if (!latin) expect(intro.greetingReading).toMatch(/\p{Script=Latin}/u);
    }
  });
});
