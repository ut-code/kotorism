import { describe, expect, it } from "bun:test";

import { LANGUAGES } from "../learn/languages";
import { getEssayTopic, getEssayTopics } from "./topics";
import { ESSAY_LENGTH_OPTIONS } from "./types";

describe("作文のお題", () => {
  it.each(LANGUAGES.map((l) => l.languageSlug))(
    "%s には、id の重ならない、お題文と分量のあるお題がある",
    (language) => {
      const topics = getEssayTopics(language);
      expect(topics.length).toBeGreaterThan(0);
      expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length);
      for (const topic of topics) {
        expect(topic.prompt.length).toBeGreaterThan(0);
        expect(ESSAY_LENGTH_OPTIONS).toContain(topic.targetWordCount);
        expect(getEssayTopic(language, topic.id)).toBe(topic);
      }
    },
  );

  it("知らない言語にはお題が無い", () => {
    expect(getEssayTopics("klingon")).toEqual([]);
    expect(getEssayTopic("french", "missing")).toBeUndefined();
  });
});

describe("お題の id", () => {
  it("どれも小文字の英単語をハイフンでつないだ形", () => {
    for (const topic of getEssayTopics("french")) expect(topic.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
});
