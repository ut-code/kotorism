import { describe, expect, it, vi } from "bun:test";

import { verbs as frenchVerbs } from "@/routes/learn._french.french.03/verbs";
import { verbs as germanVerbs } from "@/routes/learn._german.german.03/verbs";
import { verbs as spanishVerbs } from "@/routes/learn._spanish.spanish.03/verbs";
import { speak } from "@/lib/shared/speech";

import { germanConjugationConfig } from "./de/config";
import { spanishConjugationConfig } from "./es/config";
import { frenchConjugationConfig } from "./fr/config";

vi.mock("@/lib/shared/speech", () => ({ speak: vi.fn(() => true) }));

type AnyConfig = {
  languageSlug: string;
  verbGroups: { label: string; match: (verb: never) => boolean }[];
  buildConjugation: (verb: never) => unknown;
  speak: (text: string, handlers?: object) => boolean;
  toolbarChars: string[];
  inputPlaceholder: string;
};

const languages = [
  { config: frenchConjugationConfig, verbs: frenchVerbs, lang: "fr-FR" },
  { config: spanishConjugationConfig, verbs: spanishVerbs, lang: "es-ES" },
  { config: germanConjugationConfig, verbs: germanVerbs, lang: "de-DE" },
] as unknown as { config: AnyConfig; verbs: object[]; lang: string }[];

describe.each(languages)("$config.languageSlug の活用練習の設定", ({ config, verbs, lang }) => {
  it("動詞の種類には、重ならない名前がある", () => {
    const labels = config.verbGroups.map((group) => group.label);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("その言語の発音で読み上げる", () => {
    const handlers = { onEnd: () => {} };
    config.speak("texte", handlers);
    expect(speak).toHaveBeenLastCalledWith("texte", lang, handlers);
  });

  it("活用形に出てくる特殊文字は、すべて入力ボタンにある", () => {
    const used = new Set<string>();
    for (const verb of verbs) {
      const text = JSON.stringify(config.buildConjugation(verb as never));
      for (const ch of text) if (ch.charCodeAt(0) > 127 && /\p{L}/u.test(ch)) used.add(ch);
    }
    expect([...used].filter((ch) => !config.toolbarChars.includes(ch))).toEqual([]);
    expect(new Set(config.toolbarChars).size).toBe(config.toolbarChars.length);
    expect(config.toolbarChars.every((ch) => [...ch].length === 1)).toBe(true);
  });

  it("入力欄に、何を入力するかの案内がある", () => {
    expect(config.inputPlaceholder).toBe("活用形を入力…");
  });
});

describe("動詞の種類への振り分け", () => {
  const base = { id: "v", infinitive: "v", meaning: "", auxiliary: "avoir" };
  const groupOf = (config: AnyConfig, verb: object) =>
    config.verbGroups.filter((group) => group.match(verb as never)).map((group) => group.label);

  it("フランス語は群ごと・不規則に1つずつ振り分ける", () => {
    const config = frenchConjugationConfig as unknown as AnyConfig;
    expect(groupOf(config, { ...base, kind: "regular", group: 1 })).toEqual(["第1群(-er)"]);
    expect(groupOf(config, { ...base, kind: "regular", group: 2 })).toEqual(["第2群(-ir)"]);
    expect(groupOf(config, { ...base, kind: "regular", group: 3 })).toEqual(["第3群(規則)"]);
    expect(groupOf(config, { ...base, kind: "irregular", group: 1 })).toEqual(["不規則動詞"]);
  });

  it("スペイン語は語尾ごと・不規則に1つずつ振り分ける", () => {
    const config = spanishConjugationConfig as unknown as AnyConfig;
    expect(groupOf(config, { ...base, kind: "regular", group: "ar" })).toEqual(["規則 -ar"]);
    expect(groupOf(config, { ...base, kind: "regular", group: "er" })).toEqual(["規則 -er"]);
    expect(groupOf(config, { ...base, kind: "regular", group: "ir" })).toEqual(["規則 -ir"]);
    expect(groupOf(config, { ...base, kind: "irregular", group: "ar" })).toEqual(["不規則動詞"]);
  });

  it("ドイツ語は規則・不規則に振り分ける", () => {
    const config = germanConjugationConfig as unknown as AnyConfig;
    expect(groupOf(config, { ...base, kind: "regular" })).toEqual(["弱変化(規則)"]);
    expect(groupOf(config, { ...base, kind: "irregular" })).toEqual(["強変化・混合変化(不規則)"]);
  });
});
