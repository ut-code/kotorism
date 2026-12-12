import { describe, expect, it } from "vite-plus/test";

import { sectionCardStatus, sectionCardStatusLabel } from "./section-card-status";

type StatusInput = Parameters<typeof sectionCardStatus>[0];

const label = (input: Partial<StatusInput>) =>
  sectionCardStatusLabel(
    sectionCardStatus({
      viewed: false,
      hasPractice: false,
      practiceCompleted: false,
      attemptCount: 0,
      correctCount: 0,
      ...input,
    }),
  );

describe("sectionCardStatus", () => {
  it("開いたことがなく回答もなければ「未着手」", () => {
    expect(label({})).toBe("未着手");
  });

  it("開いたことがあり回答がなければ（読み物のセクションなど）「取り組んだ」", () => {
    expect(label({ viewed: true })).toBe("取り組んだ");
  });

  it("演習はページを開いただけでは未着手のまま", () => {
    expect(label({ viewed: true, hasPractice: true })).toBe("未着手");
  });

  it("演習は問題に回答してもセット完了までは未着手のまま", () => {
    expect(
      label({
        viewed: true,
        hasPractice: true,
        attemptCount: 1,
        correctCount: 1,
      }),
    ).toBe("未着手");
  });

  it("回答記録がない演習でも、完了すれば「取り組んだ」になる", () => {
    expect(label({ hasPractice: true, practiceCompleted: true })).toBe("取り組んだ");
  });

  it("クイズに回答していれば通算の正解数を出す（開いた記録が消えていても）", () => {
    expect(
      label({
        viewed: true,
        hasPractice: true,
        practiceCompleted: true,
        attemptCount: 10,
        correctCount: 8,
      }),
    ).toBe("正解 8/10");
    expect(
      label({
        hasPractice: true,
        practiceCompleted: true,
        attemptCount: 3,
        correctCount: 0,
      }),
    ).toBe("正解 0/3");
  });

  it("正解数が回答数を超える不整合なデータでも、回答数までにおさえる", () => {
    expect(
      label({
        viewed: true,
        hasPractice: true,
        practiceCompleted: true,
        attemptCount: 2,
        correctCount: 5,
      }),
    ).toBe("正解 2/2");
  });
});
