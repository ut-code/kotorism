import { describe, expect, it } from "bun:test";

import {
  formatDuration,
  isStudiedDay,
  isStudyEventType,
  STUDY_EVENT_LABELS,
  STUDY_EVENT_TYPES,
} from "./study-events";

describe("formatDuration", () => {
  it("1分未満と0分を区別する", () => {
    expect(formatDuration(0)).toBe("0分");
    expect(formatDuration(1)).toBe("1分未満");
    expect(formatDuration(59)).toBe("1分未満");
  });

  it("1時間未満は分だけ、ちょうどの時間は時間だけを出す", () => {
    expect(formatDuration(60)).toBe("1分");
    expect(formatDuration(59 * 60 + 59)).toBe("59分");
    expect(formatDuration(3600)).toBe("1時間");
    expect(formatDuration(2 * 3600 + 23 * 60 + 30)).toBe("2時間23分");
  });
});

describe("isStudiedDay", () => {
  it("1件でも学習するか、60秒以上学習した日を数える", () => {
    expect(isStudiedDay(undefined)).toBe(false);
    expect(isStudiedDay({ count: 0, seconds: 0 })).toBe(false);
    expect(isStudiedDay({ count: 0, seconds: 59 })).toBe(false);
    expect(isStudiedDay({ count: 0, seconds: 60 })).toBe(true);
    expect(isStudiedDay({ count: 1, seconds: 0 })).toBe(true);
  });
});

describe("isStudyEventType", () => {
  it("定義済みの種類だけを受け付ける", () => {
    expect(STUDY_EVENT_TYPES.every(isStudyEventType)).toBe(true);
    expect(isStudyEventType("card")).toBe(false);
    expect(isStudyEventType("")).toBe(false);
  });
});

describe("STUDY_EVENT_LABELS", () => {
  it("どの種類にも、ほかと重ならない名前がある", () => {
    const labels = STUDY_EVENT_TYPES.map((type) => STUDY_EVENT_LABELS[type]);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
