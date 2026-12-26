// /learn/[language] のセクション一覧のカードに小さく出す進み具合。
// 読み物は閲覧記録、演習は完了記録を使い、クイズ形式では通算の正解数・回答数も表示する
export type SectionCardStatus =
  | { kind: "new" }
  | { kind: "started" }
  | { kind: "quiz"; correct: number; attempts: number };

export function sectionCardStatus({
  viewed,
  hasPractice,
  practiceCompleted,
  attemptCount,
  correctCount,
}: {
  viewed: boolean;
  hasPractice: boolean;
  practiceCompleted: boolean;
  attemptCount: number;
  correctCount: number;
}): SectionCardStatus {
  if (hasPractice && !practiceCompleted) return { kind: "new" };
  if (attemptCount > 0) {
    return { kind: "quiz", correct: Math.min(correctCount, attemptCount), attempts: attemptCount };
  }
  // ここまで来た演習のあるセクションは、演習を完了している
  return viewed || hasPractice ? { kind: "started" } : { kind: "new" };
}

export function sectionCardStatusLabel(status: SectionCardStatus): string {
  switch (status.kind) {
    case "new":
      return "未着手";
    case "started":
      return "取り組んだ";
    case "quiz":
      return `正解 ${status.correct}/${status.attempts}`;
  }
}
