import { useState } from "react";
import { useFetcher } from "react-router";

import { AUDIO_OPTIONS, SpeakButton } from "@/components/practice/PracticeControls";
import { useStarColors } from "@/hooks/useStarColors";
import { useSessionProgress } from "@/hooks/useSessionProgress";
import { useStudyTimer } from "@/hooks/useStudyTimer";
import {
  deckProgressKey,
  restoreQuizProgress,
  type QuizProgress,
  type QuizQuestion as Question,
} from "@/lib/shared/deck-progress";
import type { NotebookLanguage } from "@/lib/shared/notebook-language";
import {
  buildNotebookQuizQuestions,
  effectiveQuizRoundSize,
  quizQuestionCount,
  quizRoundSizeOptions,
  quizSupport,
  quizTargetCards,
  shuffleQuizItems,
  toggleQuizStar,
  type QuizStar,
  type QuizTarget,
} from "@/lib/shared/notebook-quiz";
import { speak } from "@/lib/shared/speech";
import { starColorFor } from "@/lib/shared/star-colors";

type QuizCard = {
  id: string;
  head: string;
  // 見出し語1件につく「組」の並び。同じ添字の値同士が列をまたいで対応する
  rows: Record<string, string>[];
  // 自分がこの単語に★をつけているか・★をつけた累計回数（共有リンクのクイズでは無い）
  starred?: boolean;
  starCount?: number;
};

export default function QuizDeck({
  notebookId,
  language,
  columns,
  cards,
  readOnly = false,
}: {
  notebookId: string;
  language: NotebookLanguage | null;
  columns: string[];
  cards: QuizCard[];
  // 共有リンク（/share/...）から解くとき。単語帳のメンバーではないので、
  // ★の付け外し・回答や学習時間の記録はせず、問題を解くことだけができる
  readOnly?: boolean;
}) {
  // 回答の記録（学習カレンダー用）。結果を画面に反映する必要は無いので、送りっぱなしにする
  const answerFetcher = useFetcher();
  const headColumn = columns[0] ?? "";
  const quizCards = cards.map((card) => ({
    ...card,
    rows: card.rows.map((row) => ({ ...row, [headColumn]: card.head })),
  }));

  // 答えの選択肢を作れるよう、2種類以上の値がある列を候補にする
  const answerColumns = columns.filter((column) => {
    const values = new Set(
      quizCards.flatMap((card) => card.rows.map((row) => row[column])).filter(Boolean),
    );
    return values.size >= 2;
  });

  const [phase, setPhase] = useState<"settings" | "quiz" | "result">("settings");
  const [viewColumn, setViewColumn] = useState(headColumn);
  const [answerColumn, setAnswerColumn] = useState(
    answerColumns.find((column) => column !== headColumn) ?? answerColumns[0] ?? "",
  );
  const [roundSize, setRoundSize] = useState(10);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState<Question[]>([]);
  const [correctCount, setCorrectCount] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [audio, setAudio] = useState<"on" | "off">("on");
  const [target, setTarget] = useState<QuizTarget>("all");
  // ★はクイズ中に付け外ししても、サーバーの往復を待たずに切り替える。
  // ページを開いている間はここが正で、付け外しはそのつど toggleStar で保存する
  const starFetcher = useFetcher();
  const [stars, setStars] = useState<Record<string, QuizStar>>(() =>
    Object.fromEntries(
      cards.map((card) => [
        card.id,
        { starred: card.starred ?? false, starCount: card.starCount ?? 0 },
      ]),
    ),
  );
  const { colors: starColors } = useStarColors();

  // 誤ってリロードしても、解いている途中（と結果画面）から再開できるように sessionStorage に保存する。
  // 設定画面では保存を消す（次に開いたときは設定から始める）
  const progress: QuizProgress | null =
    phase === "settings"
      ? null
      : {
          phase,
          viewColumn,
          answerColumn,
          roundSize,
          target,
          audio,
          questions,
          index,
          selected,
          mistakes,
          correctCount,
        };
  useSessionProgress(
    deckProgressKey(readOnly ? "share-quiz" : "quiz", notebookId),
    progress,
    (saved) => {
      const restored = restoreQuizProgress(saved, {
        cardIds: cards.map((card) => card.id),
        columns,
        answerColumns,
      });
      if (!restored) return;
      setPhase(restored.phase);
      setViewColumn(restored.viewColumn);
      setAnswerColumn(restored.answerColumn);
      setRoundSize(restored.roundSize);
      setTarget(restored.target);
      setAudio(restored.audio);
      setQuestions(restored.questions);
      setIndex(restored.index);
      setSelected(restored.selected);
      setMistakes(restored.mistakes);
      setCorrectCount(restored.correctCount);
    },
  );

  const starredCount = quizTargetCards(cards, "starred", stars).length;
  // ★つきの単語が無くなったら、★つきのみは選べないので「すべて」に戻す
  const effectiveTarget: QuizTarget = starredCount > 0 ? target : "all";
  const targetCards = quizTargetCards(quizCards, effectiveTarget, stars);
  // 単語が少ないときは、出題できる数より多い問題数は選べず、初期値の10問も「全問」になる
  const availableCount = quizQuestionCount(targetCards, viewColumn, answerColumn);
  const effectiveRoundSize = effectiveQuizRoundSize(roundSize, availableCount);
  // テンプレートの見出し語を表示して意味・拼音を答えるときだけ、読み上げや補助を使う
  const support = viewColumn === headColumn ? quizSupport(columns, answerColumn, language) : null;
  // 読み上げは、補助の付く列を答えていて、設定で「読み上げる」を選んだときだけ
  const speech = audio === "on" ? support : null;

  const speakHead = (head: string) => {
    if (!speech) return;
    const started = speak(head, speech.speechLang, {
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
    setSpeaking(started);
  };

  // 意味を答えるときは、単語を出したとき（選択肢を選ぶ前）に読み上げる
  const showQuestion = (question: Question | undefined) => {
    if (question && speech?.speakOn === "question") speakHead(question.head);
  };

  // 問題に答えている間（設定画面・結果画面以外）の学習時間を記録する
  useStudyTimer(
    phase === "quiz" && !readOnly ? { kind: "deck", deckId: notebookId, mode: "quiz" } : null,
  );

  const start = (list: Question[]) => {
    setQuestions(list);
    setIndex(0);
    setSelected(null);
    setMistakes([]);
    setCorrectCount(0);
    setPhase("quiz");
    showQuestion(list[0]);
  };

  if (columns.length < 2 || answerColumns.length === 0) {
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        クイズには、異なる要素が2つ以上あり、答えの候補が2種類以上必要です。単語を追加してから挑戦してください。
      </p>
    );
  }

  if (phase === "settings") {
    return (
      <div className="flex flex-col items-center gap-8">
        <section className="w-full">
          <div className="mb-2 text-sm font-bold text-zinc-800 dark:text-zinc-100">見る列</div>
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
            問題文に表示する列を選んでください。
          </p>
          <div className="mb-6 flex flex-wrap justify-center gap-2">
            {columns.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setViewColumn(name)}
                aria-label={`見る列: ${name}`}
                aria-pressed={viewColumn === name}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${
                  viewColumn === name
                    ? "bg-button-notebook text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="mb-2 text-sm font-bold text-zinc-800 dark:text-zinc-100">答える列</div>
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
            見る列とは別の列を選んでください。
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {columns.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setAnswerColumn(name)}
                disabled={!answerColumns.includes(name)}
                aria-pressed={answerColumn === name}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  answerColumn === name
                    ? "bg-button-notebook text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
          {viewColumn === answerColumn ? (
            <p className="mt-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
              見る列と答える列は、別々に選んでください。
            </p>
          ) : availableCount === 0 ? (
            <p className="mt-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
              この条件で出題できる問題がありません。別の要素か出題対象を選んでください。
            </p>
          ) : null}
        </section>

        {!readOnly && (
          <section className="w-full">
            <div className="mb-3 text-sm font-bold text-zinc-800 dark:text-zinc-100">
              出題する単語
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {(["all", "starred"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTarget(value)}
                  disabled={value === "starred" && starredCount === 0}
                  aria-pressed={effectiveTarget === value}
                  className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    effectiveTarget === value
                      ? "bg-button-notebook text-white"
                      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                  }`}
                >
                  {value === "all" ? "すべて" : `★つきのみ（${starredCount}語）`}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="w-full">
          <div className="mb-3 text-sm font-bold text-zinc-800 dark:text-zinc-100">問題数</div>
          <div className="flex flex-wrap justify-center gap-2">
            {quizRoundSizeOptions(availableCount).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setRoundSize(size)}
                aria-pressed={effectiveRoundSize === size}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${
                  effectiveRoundSize === size
                    ? "bg-button-notebook text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                }`}
              >
                {size === 0 ? `全問（${availableCount}問）` : `${size}問`}
              </button>
            ))}
          </div>
        </section>

        {/* 読み上げが起こりうる（テンプレートの単語帳で意味・拼音を答える）ときだけ選べる */}
        {support && (
          <section className="w-full">
            <div className="mb-3 text-sm font-bold text-zinc-800 dark:text-zinc-100">
              {support.speakOn === "question" ? "出題時の読み上げ" : "答え合わせの読み上げ"}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {AUDIO_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setAudio(option.value)}
                  aria-pressed={audio === option.value}
                  className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${
                    audio === option.value
                      ? "bg-button-notebook text-white"
                      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>
        )}

        <button
          type="button"
          disabled={
            viewColumn === answerColumn ||
            !answerColumns.includes(answerColumn) ||
            availableCount === 0
          }
          onClick={() =>
            start(
              buildNotebookQuizQuestions(
                quizCards,
                targetCards,
                viewColumn,
                answerColumn,
                effectiveRoundSize,
                support?.hintColumn ?? null,
                support?.rubyColumn ?? null,
              ),
            )
          }
          className="rounded-full bg-button-notebook px-10 py-3 font-bold text-white shadow-md transition-all hover:scale-105 hover:bg-button-notebook-hover disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
        >
          クイズを始める
        </button>
      </div>
    );
  }

  if (phase === "result") {
    const percent = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    return (
      <div className="rounded-2xl border border-black/[.08] bg-white p-6 dark:border-white/[.145] dark:bg-zinc-950">
        <div className="text-sm text-zinc-500 dark:text-zinc-400">結果</div>
        <div className="mt-2 text-5xl font-bold text-zinc-800 dark:text-zinc-100">
          {correctCount} / {questions.length}
        </div>
        <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">正答率 {percent}%</div>

        {mistakes.length > 0 ? (
          <div className="mt-6 text-left">
            <div className="mb-2 text-sm font-bold text-zinc-700 dark:text-zinc-200">
              間違えた単語
            </div>
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {mistakes.map((m) => (
                <li
                  key={`${m.cardId}:${m.prompt}:${m.answer}`}
                  className="flex items-baseline gap-3 py-2"
                >
                  <span className="font-bold text-zinc-800 dark:text-zinc-100">{m.prompt}</span>
                  <span className="text-zinc-600 dark:text-zinc-300">{m.answer}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-6 font-bold text-green-600 dark:text-green-400">全問正解です！</div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {mistakes.length > 0 && (
            <button
              type="button"
              onClick={() => start(shuffleQuizItems(mistakes))}
              className="rounded-full bg-button-notebook px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-button-notebook-hover"
            >
              間違えた単語だけもう一度
            </button>
          )}
          <button
            type="button"
            onClick={() => setPhase("settings")}
            className="rounded-full border border-zinc-200 px-6 py-2.5 text-sm font-bold text-zinc-600 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            設定に戻る
          </button>
        </div>
      </div>
    );
  }

  const question = questions[index];
  if (!question) {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">出題できる単語がありません。</p>;
  }
  const answered = selected !== null;
  const isLast = index + 1 >= questions.length;

  const choose = (choice: string) => {
    if (answered) return;
    setSelected(choice);
    if (speech?.speakOn === "answer") speakHead(question.head);
    if (!readOnly) {
      answerFetcher.submit(
        { intent: "recordQuizAnswer", cardId: question.cardId },
        { method: "post", action: `/my-notebooks/${notebookId}` },
      );
    }
    if (choice === question.answer) setCorrectCount((count) => count + 1);
    else setMistakes((prev) => [...prev, question]);
  };

  const star = stars[question.cardId] ?? { starred: false, starCount: 0 };
  const starColor = starColorFor(star.starCount, starColors);
  const toggleStar = () => {
    setStars((prev) => ({ ...prev, [question.cardId]: toggleQuizStar(star) }));
    starFetcher.submit(
      { intent: "toggleStar", cardId: question.cardId },
      { method: "post", action: `/my-notebooks/${notebookId}` },
    );
  };

  const next = () => {
    if (isLast) {
      setPhase("result");
    } else {
      setIndex((i) => i + 1);
      setSelected(null);
      showQuestion(questions[index + 1]);
    }
  };

  return (
    <div className="rounded-2xl border border-black/[.08] bg-white p-6 dark:border-white/[.145] dark:bg-zinc-950">
      <div className="flex items-center justify-between text-sm text-zinc-500 dark:text-zinc-400">
        <span>
          {index + 1} / {questions.length}問目
        </span>
        <span>正解: {correctCount}</span>
      </div>

      <div className="mt-6 text-xs text-zinc-500 dark:text-zinc-500">
        {viewColumn} → {answerColumn}
      </div>
      {question.ruby && (
        <div data-quiz-ruby className="mt-1 text-base text-zinc-500 dark:text-zinc-400">
          {question.ruby}
        </div>
      )}
      <div data-quiz-head className="mt-1 text-3xl font-bold text-zinc-800 dark:text-zinc-100">
        {question.prompt}
      </div>
      {speech?.speakOn === "question" && (
        <div className="mt-3">
          <SpeakButton speaking={speaking} onClick={() => speakHead(question.head)} />
        </div>
      )}
      {support?.hintColumn && question.hint && (
        <div className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          {support.hintColumn}：{question.hint}
        </div>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {question.choices.map((choice) => {
          const isAnswer = choice === question.answer;
          const isSelected = choice === selected;
          const stateClass = !answered
            ? "border-zinc-200 hover:border-coral-300 hover:bg-coral-50 dark:border-zinc-700 dark:hover:border-coral-700 dark:hover:bg-coral-950/20"
            : isAnswer
              ? "border-green-500 bg-green-50 dark:bg-green-900/20"
              : isSelected
                ? "border-red-500 bg-red-50 dark:bg-red-900/20"
                : "border-zinc-200 opacity-60 dark:border-zinc-700";
          return (
            <button
              key={choice}
              type="button"
              onClick={() => choose(choice)}
              disabled={answered}
              className={`rounded-xl border-2 px-4 py-3 text-left text-base text-zinc-800 transition-colors dark:text-zinc-100 ${stateClass}`}
            >
              {choice}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="mt-4 flex flex-col items-center gap-3">
          {selected === question.answer ? (
            <div className="font-bold text-green-600 dark:text-green-400">正解！</div>
          ) : (
            <div className="font-bold text-red-600 dark:text-red-400">
              不正解 — 正解は「{question.answer}」
            </div>
          )}
          {speech?.speakOn === "answer" && (
            <SpeakButton speaking={speaking} onClick={() => speakHead(question.head)} />
          )}
          <div className="flex items-center gap-3">
            {/* 覚えにくい単語に★をつけておき、あとで★つきの単語だけを出題できるようにする。
                色は暗記学習モードの★と同じく、★をつけた回数で変える */}
            {!readOnly && (
              <button
                type="button"
                onClick={toggleStar}
                aria-label={star.starred ? "★を外す" : "★をつける"}
                aria-pressed={star.starred}
                style={starColor ? { color: starColor } : undefined}
                className={`flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 text-2xl transition-colors dark:border-zinc-700 ${
                  starColor
                    ? "hover:opacity-75"
                    : "text-zinc-300 hover:text-zinc-400 dark:text-zinc-600 dark:hover:text-zinc-500"
                }`}
              >
                {star.starred ? "★" : "☆"}
              </button>
            )}
            <button
              type="button"
              onClick={next}
              className="rounded-full bg-button-notebook px-8 py-2.5 text-sm font-bold text-white transition-colors hover:bg-button-notebook-hover"
            >
              {isLast ? "結果を見る" : "次の問題へ"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
