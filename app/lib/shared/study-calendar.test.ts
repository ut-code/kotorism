import { describe, expect, it } from "bun:test";

import {
  addDays,
  addMonths,
  calendarRange,
  dayOfWeek,
  daysInMonth,
  formatDayLabel,
  formatMonthLabel,
  formatPeriodLabel,
  formatShortDay,
  isCalendarView,
  isValidDay,
  isValidMonth,
  periodOf,
  studyDayRange,
  toStudyDay,
  weekStart,
} from "./study-calendar";

describe("toStudyDay", () => {
  it("日本時間の 0:00 で日付が変わる", () => {
    expect(toStudyDay(new Date("2026-03-31T14:59:59.999Z"))).toBe("2026-03-31");
    expect(toStudyDay(new Date("2026-03-31T15:00:00Z"))).toBe("2026-04-01");
  });
});

describe("studyDayRange", () => {
  it("日本時間のその日 0:00 から翌日 0:00 まで", () => {
    const { start, end } = studyDayRange("2026-04-01");
    expect(start.toISOString()).toBe("2026-03-31T15:00:00.000Z");
    expect(end.toISOString()).toBe("2026-04-01T15:00:00.000Z");
  });
});

describe("isValidDay", () => {
  it("実在する YYYY-MM-DD だけを受け付ける", () => {
    expect(isValidDay("2024-02-29")).toBe(true);
    expect(isValidDay("2025-02-29")).toBe(false);
    expect(isValidDay("2026-13-01")).toBe(false);
    expect(isValidDay("2026-4-01")).toBe(false);
    expect(isValidDay("x2026-04-01")).toBe(false);
    expect(isValidDay("2026-04-01x")).toBe(false);
  });
});

describe("isValidMonth", () => {
  it("01〜12 月の YYYY-MM だけを受け付ける", () => {
    expect(isValidMonth("2026-01")).toBe(true);
    expect(isValidMonth("2026-12")).toBe(true);
    expect(isValidMonth("2026-00")).toBe(false);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("2026-1")).toBe(false);
    expect(isValidMonth("x2026-01")).toBe(false);
    expect(isValidMonth("2026-01x")).toBe(false);
  });
});

describe("addDays", () => {
  it("月や年をまたいで前後に進める", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2026-04-10", 0)).toBe("2026-04-10");
  });
});

describe("addMonths", () => {
  it("年をまたいで前後に進める", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-05", -11)).toBe("2025-06");
  });
});

describe("dayOfWeek / weekStart", () => {
  it("日曜を 0 として曜日を返し、週の始まりは日曜", () => {
    expect(dayOfWeek("2026-12-27")).toBe(0);
    expect(dayOfWeek("2026-12-26")).toBe(6);
    expect(weekStart("2026-12-26")).toBe("2026-12-20");
    expect(weekStart("2026-12-27")).toBe("2026-12-27");
  });
});

describe("daysInMonth", () => {
  it("1日から末日まで並べる", () => {
    const days = daysInMonth("2024-02");
    expect(days).toHaveLength(29);
    expect(days[0]).toBe("2024-02-01");
    expect(days.at(-1)).toBe("2024-02-29");
  });
});

describe("calendarRange", () => {
  it("今月を含む過去12ヶ月", () => {
    expect(calendarRange("2026-12-26")).toEqual({
      firstMonth: "2026-01",
      lastMonth: "2026-12",
      firstDay: "2026-01-01",
    });
  });
});

describe("ラベル", () => {
  it("月・日・短い日付を先頭の 0 なしで表示する", () => {
    expect(formatMonthLabel("2026-04")).toBe("2026年4月");
    expect(formatDayLabel("2026-04-05")).toBe("2026年4月5日（日）");
    expect(formatDayLabel("2026-04-11")).toBe("2026年4月11日（土）");
    expect(formatShortDay("2026-04-05")).toBe("4/5");
  });

  it("すべての曜日に名前がある", () => {
    const labels = [
      "2026-04-05",
      "2026-04-06",
      "2026-04-07",
      "2026-04-08",
      "2026-04-09",
      "2026-04-10",
      "2026-04-11",
    ].map((day) => formatDayLabel(day).slice(-2, -1));
    expect(labels).toEqual(["日", "月", "火", "水", "木", "金", "土"]);
  });
});

describe("isCalendarView", () => {
  it("day / week / month だけを受け付ける", () => {
    expect(["day", "week", "month"].every(isCalendarView)).toBe(true);
    expect(isCalendarView("year")).toBe(false);
    expect(isCalendarView("")).toBe(false);
  });
});

describe("periodOf", () => {
  const firstDay = "2026-01-01";
  const today = "2026-12-26";

  it("日表示はその日だけ", () => {
    expect(periodOf("day", "2026-06-10", firstDay, today)).toEqual({
      firstDay: "2026-06-10",
      lastDay: "2026-06-10",
    });
  });

  it("週表示は日曜〜土曜", () => {
    expect(periodOf("week", "2026-06-10", firstDay, today)).toEqual({
      firstDay: "2026-06-07",
      lastDay: "2026-06-13",
    });
  });

  it("月表示は1日〜末日", () => {
    expect(periodOf("month", "2026-06-10", firstDay, today)).toEqual({
      firstDay: "2026-06-01",
      lastDay: "2026-06-30",
    });
  });

  it("表示範囲の外にはみ出さない", () => {
    expect(periodOf("week", "2026-01-01", firstDay, today)).toEqual({
      firstDay: "2026-01-01",
      lastDay: "2026-01-03",
    });
    expect(periodOf("week", "2026-12-24", firstDay, today)).toEqual({
      firstDay: "2026-12-20",
      lastDay: "2026-12-26",
    });
    expect(periodOf("month", "2026-12-01", firstDay, today)).toEqual({
      firstDay: "2026-12-01",
      lastDay: "2026-12-26",
    });
  });

  it("境界の日ちょうどはそのまま", () => {
    expect(periodOf("week", "2026-01-04", "2026-01-04", "2026-01-10")).toEqual({
      firstDay: "2026-01-04",
      lastDay: "2026-01-10",
    });
  });
});

describe("formatPeriodLabel", () => {
  it("表示単位ごとに期間を表示する", () => {
    expect(formatPeriodLabel("day", "2026-04-05", "2026-04-05")).toBe("2026年4月5日（日）");
    expect(formatPeriodLabel("month", "2026-04-01", "2026-04-30")).toBe("2026年4月");
    expect(formatPeriodLabel("week", "2026-04-05", "2026-04-11")).toBe("2026年4月5日〜4月11日");
  });

  it("年をまたぐ週は終わりにも年を付ける", () => {
    expect(formatPeriodLabel("week", "2026-12-27", "2027-01-02")).toBe(
      "2026年12月27日〜2027年1月2日",
    );
  });
});
