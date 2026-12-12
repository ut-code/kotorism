// My単語帳のクイズで、Excelテンプレート（/my-notebooks/template?language=...）の列のまま
// 使っている単語帳にだけ付ける補助。見出し語を読み上げて発音を聞かせ、
// 中国語で拼音を答えるときは意味をヒントとして出し、意味を答えるときは拼音を見出し語の上に出す

import type { NotebookLanguage } from "@/lib/shared/notebook-language";
import type { QuizQuestion } from "./deck-progress";

// 各言語のテンプレートの1行目。テンプレートのダウンロードと共有する
export const NOTEBOOK_TEMPLATE_COLUMNS = {
  英語: ["単語", "意味"],
  ドイツ語: ["単語", "意味", "性", "複数形", "格・前置詞"],
  中国語: ["単語", "意味", "拼音"],
  フランス語: ["単語", "意味", "性", "格・前置詞"],
  スペイン語: ["単語", "意味", "性", "格・前置詞"],
} as const satisfies Record<string, readonly string[]>;

export type TemplateLanguage = keyof typeof NOTEBOOK_TEMPLATE_COLUMNS;

// 読み上げに使う言語（BCP47タグ）
const SPEECH_LANGS: Record<TemplateLanguage, string> = {
  英語: "en-US",
  ドイツ語: "de-DE",
  中国語: "zh-CN",
  フランス語: "fr-FR",
  スペイン語: "es-ES",
};

const NOTEBOOK_LANGUAGE_TEMPLATES: Record<NotebookLanguage, TemplateLanguage> = {
  french: "フランス語",
  german: "ドイツ語",
  spanish: "スペイン語",
  chinese: "中国語",
};

export type QuizSupport = {
  // 正解と同じ組から、見出し語の下にヒントとして出す列。出さなければ null
  hintColumn: string | null;
  // 正解と同じ組から、見出し語の上に（読みとして）出す列。出さなければ null
  rubyColumn: string | null;
  // 見出し語を読み上げる言語
  speechLang: string;
  // 見出し語を読み上げるタイミング。出題したとき（question）か、答え合わせ（answer）か
  speakOn: "question" | "answer";
};

const startsWith = (columns: readonly string[], prefix: readonly string[]) =>
  prefix.every((name, i) => columns[i] === name);

// 列の先頭がいちばん長く一致するテンプレートの言語（後ろに列を足すのは構わない）。
// 一致するテンプレートが複数（列が同じフランス語とスペイン語）なら決められないので null
function templateLanguageOf(columns: readonly string[]): TemplateLanguage | null {
  const matches = (Object.keys(NOTEBOOK_TEMPLATE_COLUMNS) as TemplateLanguage[]).filter(
    (language) => startsWith(columns, NOTEBOOK_TEMPLATE_COLUMNS[language]),
  );
  const longest = Math.max(0, ...matches.map((l) => NOTEBOOK_TEMPLATE_COLUMNS[l].length));
  const candidates = matches.filter((l) => NOTEBOOK_TEMPLATE_COLUMNS[l].length === longest);
  return candidates.length === 1 ? candidates[0] : null;
}

// テンプレートの形式の単語帳で、意味（全言語）か拼音（中国語）を答えるときだけ補助を返す。
// 拼音を答えるときは、読み上げると答えが分かってしまうので答え合わせで読み上げる。
// 意味を答えるときは出題したときに読み上げ、その言語は、単語帳の言語を選んでいればそれ、
// 無ければテンプレートの列から決める
export function quizSupport(
  columns: readonly string[],
  answerColumn: string,
  language: NotebookLanguage | null,
): QuizSupport | null {
  const [, meaning, pinyin] = NOTEBOOK_TEMPLATE_COLUMNS.中国語;

  if (answerColumn === pinyin) {
    if (!startsWith(columns, NOTEBOOK_TEMPLATE_COLUMNS.中国語)) return null;
    return {
      hintColumn: meaning,
      rubyColumn: null,
      speechLang: SPEECH_LANGS.中国語,
      speakOn: "answer",
    };
  }

  if (answerColumn === meaning) {
    if (!startsWith(columns, NOTEBOOK_TEMPLATE_COLUMNS.英語)) return null;
    const template = language ? NOTEBOOK_LANGUAGE_TEMPLATES[language] : templateLanguageOf(columns);
    if (!template) return null;
    const hasPinyin =
      template === "中国語" && startsWith(columns, NOTEBOOK_TEMPLATE_COLUMNS.中国語);
    return {
      hintColumn: null,
      rubyColumn: hasPinyin ? pinyin : null,
      speechLang: SPEECH_LANGS[template],
      speakOn: "question",
    };
  }

  return null;
}

export type NotebookQuizCard = {
  id: string;
  head: string;
  rows: Record<string, string>[];
};

const QUIZ_CHOICE_COUNT = 4;

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function shuffleQuizItems<T>(items: T[]): T[] {
  return shuffle(items);
}

// 正解と同じ組（行）にある、ヒントの列の値を重複なくつなげる
export function quizHint(
  rows: Record<string, string>[],
  answerColumn: string,
  answer: string,
  hintColumn: string,
): string {
  const hints = rows
    .filter((row) => row[answerColumn] === answer)
    .map((row) => row[hintColumn])
    .filter(Boolean);
  return [...new Set(hints)].join("、");
}

// 選んだ2列の対応する値からクイズ問題を作る
export function buildNotebookQuizQuestions(
  cards: NotebookQuizCard[],
  targets: NotebookQuizCard[],
  viewColumn: string,
  answerColumn: string,
  roundSize: number,
  hintColumn: string | null,
  rubyColumn: string | null,
): QuizQuestion[] {
  const pairs: Omit<QuizQuestion, "choices">[] = [];

  for (const card of targets) {
    const seenPairs = new Set<string>();
    for (const row of card.rows) {
      const prompt = row[viewColumn];
      const answer = row[answerColumn];
      if (!prompt || !answer) continue;
      const key = JSON.stringify([prompt, answer]);
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      const hint = hintColumn ? quizHint(card.rows, answerColumn, answer, hintColumn) : "";
      const ruby = rubyColumn ? quizHint(card.rows, answerColumn, answer, rubyColumn) : "";
      pairs.push({
        cardId: card.id,
        head: card.head,
        prompt,
        answer,
        hint,
        ruby,
      });
    }
  }

  const allAnswers = [
    ...new Set(cards.flatMap((card) => card.rows.map((row) => row[answerColumn])).filter(Boolean)),
  ];
  const picked = shuffle(pairs).slice(0, roundSize > 0 ? roundSize : pairs.length);

  return picked.map((pair) => {
    const wrong = shuffle(allAnswers.filter((value) => value !== pair.answer)).slice(
      0,
      QUIZ_CHOICE_COUNT - 1,
    );
    return { ...pair, choices: shuffle([pair.answer, ...wrong]) };
  });
}

// クイズ中に付け外しする★（自分の CardProgress の starred / starCount）
export type QuizStar = { starred: boolean; starCount: number };

// ★の付け外し。サーバーの toggleStar と同じく、つけるたびに回数を1増やし、外しても回数は残す
export function toggleQuizStar(star: QuizStar): QuizStar {
  return star.starred
    ? { starred: false, starCount: star.starCount }
    : { starred: true, starCount: star.starCount + 1 };
}

// 出題する単語。すべて（all）か、★のついた単語だけ（starred）か
export type QuizTarget = "all" | "starred";

export function quizTargetCards<T extends { id: string }>(
  cards: T[],
  target: QuizTarget,
  stars: Record<string, QuizStar>,
): T[] {
  if (target === "all") return cards;
  return cards.filter((card) => stars[card.id]?.starred);
}

// 選んだ2列の組み合わせごとに問題数を数える（空欄と重複は数えない）
export function quizQuestionCount(
  cards: NotebookQuizCard[],
  viewColumn: string,
  answerColumn: string,
) {
  return cards.reduce((sum, card) => {
    const pairs = new Set<string>();
    for (const row of card.rows) {
      const prompt = row[viewColumn];
      const answer = row[answerColumn];
      if (prompt && answer) pairs.add(JSON.stringify([prompt, answer]));
    }
    return sum + pairs.size;
  }, 0);
}

const QUIZ_ROUND_SIZES = [5, 10, 20];

// 問題数の選択肢（0 は「全問」）。出題できる数以上の数は「全問」と同じなので出さない
export function quizRoundSizeOptions(available: number): number[] {
  return [...QUIZ_ROUND_SIZES.filter((size) => size < available), 0];
}

// 選んだ問題数を、出題できる数に合わせる。初期値の10問でも、10問以下しか出せなければ「全問」になる
export function effectiveQuizRoundSize(roundSize: number, available: number): number {
  return roundSize > 0 && roundSize < available ? roundSize : 0;
}
