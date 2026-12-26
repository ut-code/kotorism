import { describe, expect, it } from "bun:test";

import { sectionProgressKey } from "./shared";

describe("sectionProgressKey", () => {
  it("言語とセクションの組ごとに別のキーにする", () => {
    expect(sectionProgressKey("french", "01")).toBe("french.01");
    expect(sectionProgressKey("french", "01")).not.toBe(sectionProgressKey("german", "01"));
  });
});
