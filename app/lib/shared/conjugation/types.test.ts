import { describe, expect, it } from "bun:test";

import { verbs as frenchVerbs } from "@/routes/learn._french.french.03/verbs";
import { verbs as germanVerbs } from "@/routes/learn._german.german.03/verbs";
import { verbs as spanishVerbs } from "@/routes/learn._spanish.spanish.03/verbs";

import * as de from "./de/types";
import { buildConjugation as buildGerman } from "./de/engine";
import * as es from "./es/types";
import { buildConjugation as buildSpanish } from "./es/engine";
import * as fr from "./fr/types";
import { buildConjugation as buildFrench } from "./fr/engine";

type Language = {
  name: string;
  persons: readonly string[];
  tenses: { mood: string; tense: string; label: string }[];
  table: unknown;
  formsFor: (table: never, mood: string, tense: string) => readonly string[];
};

const languages: Language[] = [
  {
    name: "french",
    persons: fr.PERSONS,
    tenses: fr.TENSE_OPTIONS,
    table: buildFrench(frenchVerbs[0]),
    formsFor: fr.formsFor as never,
  },
  {
    name: "spanish",
    persons: es.PERSONS,
    tenses: es.TENSE_OPTIONS,
    table: buildSpanish(spanishVerbs[0]),
    formsFor: es.formsFor as never,
  },
  {
    name: "german",
    persons: de.PERSONS,
    tenses: de.TENSE_OPTIONS,
    table: buildGerman(germanVerbs[0]),
    formsFor: de.formsFor as never,
  },
];

describe.each(languages)("$name の人称と出題する時制", ({ persons, tenses, table, formsFor }) => {
  it("人称は6つで、重ならない", () => {
    expect(persons).toHaveLength(6);
    expect(persons.every((p) => p.length > 0)).toBe(true);
    expect(new Set(persons).size).toBe(6);
  });

  it("出題する時制は、どれも活用表から6つの形を引け、重ならない名前がある", () => {
    for (const { mood, tense } of tenses) {
      const forms = formsFor(table as never, mood, tense);
      expect(forms).toHaveLength(6);
      expect(forms.every((form) => typeof form === "string" && form.length > 0)).toBe(true);
    }
    const labels = tenses.map((t) => t.label);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("知らない法はエラーにする", () => {
    expect(() => formsFor(table as never, "", "présent")).toThrow("unknown mood: ");
  });
});
