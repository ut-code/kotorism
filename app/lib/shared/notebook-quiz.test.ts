import { describe, expect, it, spyOn } from "bun:test";

import {
  buildNotebookQuizQuestions,
  effectiveQuizRoundSize,
  NOTEBOOK_TEMPLATE_COLUMNS,
  quizHint,
  quizQuestionCount,
  quizRoundSizeOptions,
  quizSupport,
  quizTargetCards,
  shuffleQuizItems,
  toggleQuizStar,
} from "./notebook-quiz";

const { 英語, ドイツ語, 中国語, フランス語, スペイン語 } = NOTEBOOK_TEMPLATE_COLUMNS;

describe("quizSupport: 拼音を答えるとき", () => {
  it("中国語のテンプレートの列なら、意味をヒントにし、見出し語を中国語で読み上げる", () => {
    expect(quizSupport(中国語, "拼音", null)).toEqual({
      hintColumn: "意味",
      rubyColumn: null,
      speechLang: "zh-CN",
      speakOn: "answer",
    });
  });

  it("テンプレートの後ろに列を足していても使える", () => {
    expect(quizSupport([...中国語, "例文"], "拼音", null)).not.toBeNull();
  });

  it("1行目が中国語のテンプレートと違う単語帳では使わない", () => {
    expect(quizSupport(["見出し語", "意味", "拼音"], "拼音", "chinese")).toBeNull();
    expect(quizSupport(["単語", "拼音", "意味"], "拼音", "chinese")).toBeNull();
  });
});

describe("quizSupport: 意味を答えるとき", () => {
  it("テンプレートの列から言語を決めて、出題したときに見出し語を読み上げる（ヒントは出さない）", () => {
    expect(quizSupport(英語, "意味", null)).toEqual({
      hintColumn: null,
      rubyColumn: null,
      speechLang: "en-US",
      speakOn: "question",
    });
    expect(quizSupport(ドイツ語, "意味", null)?.speechLang).toBe("de-DE");
    expect(quizSupport(中国語, "意味", null)?.speechLang).toBe("zh-CN");
  });

  it("中国語のテンプレートなら、拼音を見出し語の上に出す", () => {
    expect(quizSupport(中国語, "意味", null)?.rubyColumn).toBe("拼音");
    expect(quizSupport(中国語, "意味", "chinese")?.rubyColumn).toBe("拼音");
  });

  it("中国語でも拼音の列が無ければ、見出し語の上には何も出さない", () => {
    expect(quizSupport(英語, "意味", "chinese")).toMatchObject({
      rubyColumn: null,
      speechLang: "zh-CN",
    });
  });

  it("中国語以外では、見出し語の上には何も出さない", () => {
    expect(quizSupport(ドイツ語, "意味", null)?.rubyColumn).toBeNull();
  });

  it("単語帳の言語を選んでいれば、その言語で読み上げる", () => {
    expect(quizSupport(フランス語, "意味", "french")?.speechLang).toBe("fr-FR");
    expect(quizSupport(スペイン語, "意味", "spanish")?.speechLang).toBe("es-ES");
    expect(quizSupport(英語, "意味", "german")?.speechLang).toBe("de-DE");
  });

  it("フランス語とスペイン語のテンプレートは列が同じなので、言語を選んでいなければ読み上げない", () => {
    expect(quizSupport(フランス語, "意味", null)).toBeNull();
  });

  it("1行目が「単語・意味」で始まらない単語帳では使わない", () => {
    expect(quizSupport(["見出し語", "意味"], "意味", "french")).toBeNull();
  });

  it("意味・拼音以外の列を答えるときは使わない", () => {
    expect(quizSupport(ドイツ語, "性", "german")).toBeNull();
  });
});

describe("quizHint", () => {
  const rows = [
    { 意味: "夫", 拼音: "zhàngfu" },
    { 意味: "一人前の男", 拼音: "zhàngfū" },
    { 意味: "おっと", 拼音: "zhàngfu" },
  ];

  it("正解と同じ組のヒントの列の値を、重複なく「、」でつなぐ", () => {
    expect(quizHint(rows, "拼音", "zhàngfu", "意味")).toBe("夫、おっと");
  });

  it("ヒントの値が無ければ空文字", () => {
    expect(quizHint([{ 拼音: "lìzi" }], "拼音", "lìzi", "意味")).toBe("");
  });
});

describe("buildNotebookQuizQuestions", () => {
  const cards = [
    {
      id: "a",
      head: "走る",
      rows: [
        { 単語: "走る", 意味: "run" },
        { 単語: "走る", 意味: "sprint" },
        { 単語: "走る", 意味: "共通" },
        { 単語: "走る", 意味: "run" },
      ],
    },
    {
      id: "b",
      head: "歩く",
      rows: [
        { 単語: "歩く", 意味: "walk" },
        { 単語: "歩く", 意味: "共通" },
      ],
    },
    { id: "c", head: "泳ぐ", rows: [{ 単語: "泳ぐ", 意味: "swim" }] },
  ];

  it("選んだ列の値を使って問題を作り、選んだ答え列の値を正解にする", () => {
    const questions = buildNotebookQuizQuestions(cards, cards, "単語", "意味", 0, null, null);

    expect(questions).toHaveLength(6);
    expect(questions.find((question) => question.answer === "sprint")).toMatchObject({
      head: "走る",
      prompt: "走る",
      answer: "sprint",
    });
    expect(questions.every((question) => question.choices.includes(question.answer))).toBe(true);
  });

  it("見せる列と答える列を入れ替えても、同じ組み合わせから問題を作る", () => {
    const questions = buildNotebookQuizQuestions(cards, [cards[0]!], "意味", "単語", 0, null, null);

    expect(questions).toHaveLength(3);
    expect(questions).toContainEqual(
      expect.objectContaining({ prompt: "sprint", head: "走る", answer: "走る" }),
    );
    expect(questions).toContainEqual(
      expect.objectContaining({ prompt: "共通", head: "走る", answer: "走る" }),
    );
    expect(questions.every((question) => question.choices.includes(question.answer))).toBe(true);
    expect(
      questions.every((question) => new Set(question.choices).size === question.choices.length),
    ).toBe(true);
  });
});

describe("toggleQuizStar", () => {
  it("★が無ければ★をつけ、つけた回数を1増やす", () => {
    expect(toggleQuizStar({ starred: false, starCount: 0 })).toEqual({
      starred: true,
      starCount: 1,
    });
    expect(toggleQuizStar({ starred: false, starCount: 2 })).toEqual({
      starred: true,
      starCount: 3,
    });
  });

  it("★があれば外す（つけた回数はそのまま）", () => {
    expect(toggleQuizStar({ starred: true, starCount: 2 })).toEqual({
      starred: false,
      starCount: 2,
    });
  });
});

describe("quizTargetCards", () => {
  const cards = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const stars = {
    a: { starred: true, starCount: 1 },
    b: { starred: false, starCount: 1 },
  };

  it("すべてなら、全ての単語を出題する", () => {
    expect(quizTargetCards(cards, "all", stars)).toEqual(cards);
  });

  it("★つきなら、いま★のついた単語だけを出題する", () => {
    expect(quizTargetCards(cards, "starred", stars)).toEqual([{ id: "a" }]);
  });
});

describe("クイズの問題数", () => {
  it("選んだ2列の組み合わせを1問と数える（空欄と重複は数えない）", () => {
    const cards = [
      {
        head: "走る",
        id: "a",
        rows: [
          { 単語: "run", 意味: "走る" },
          { 単語: "run", 意味: "走る" },
          { 単語: "sprint", 意味: "急ぐ" },
        ],
      },
      { head: "猫", id: "b", rows: [{ 単語: "", 意味: "猫" }] },
      { head: "走る", id: "c", rows: [{ 単語: "run", 意味: "走る" }] },
    ];
    expect(quizQuestionCount(cards, "単語", "意味")).toBe(3);
  });

  it("出題できる数以上の選択肢は出さず、「全問」は常に出す", () => {
    expect(quizRoundSizeOptions(4)).toEqual([0]);
    expect(quizRoundSizeOptions(5)).toEqual([0]);
    expect(quizRoundSizeOptions(8)).toEqual([5, 0]);
    expect(quizRoundSizeOptions(10)).toEqual([5, 0]);
    expect(quizRoundSizeOptions(30)).toEqual([5, 10, 20, 0]);
  });

  it("初期値の10問は、10問以下しか出せないとき「全問」になる", () => {
    expect(effectiveQuizRoundSize(10, 8)).toBe(0);
    expect(effectiveQuizRoundSize(10, 10)).toBe(0);
    expect(effectiveQuizRoundSize(10, 11)).toBe(10);
    expect(effectiveQuizRoundSize(0, 30)).toBe(0);
  });
});

describe("クイズの細かい規則", () => {
  const withRandom = <T>(value: number, run: () => T): T => {
    const spy = spyOn(Math, "random").mockReturnValue(value);
    try {
      return run();
    } finally {
      spy.mockRestore();
    }
  };

  const card = (id: string, rows: Record<string, string>[]) => ({ id, head: id, rows });

  it("テンプレートの列は、どれも「単語」「意味」から始まり、空の列名や重なりが無い", () => {
    for (const columns of Object.values(NOTEBOOK_TEMPLATE_COLUMNS)) {
      expect(columns.slice(0, 2)).toEqual(["単語", "意味"]);
      expect(columns.every((name) => name.length > 0)).toBe(true);
      expect(new Set(columns).size).toBe(columns.length);
    }
  });

  it("中国語の単語帳でも、拼音の列が無ければルビを付けない", () => {
    expect(quizSupport(英語, "意味", "chinese")?.rubyColumn).toBeNull();
  });

  it("選択肢と出題の順を Fisher-Yates で混ぜる", () => {
    expect(withRandom(0.5, () => shuffleQuizItems(["a", "b", "c", "d"]))).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
  });

  it("ヒントは、その答えの組のものだけを集める", () => {
    const rows = [
      { 意味: "猫", 例: "un chat" },
      { 意味: "犬", 例: "un chien" },
      { 意味: "猫", 例: "le chat" },
    ];
    expect(quizHint(rows, "意味", "猫", "例")).toBe("un chat、le chat");
  });

  it("問題文か答えの欠けた組は出さず、ヒントの列が無ければヒントは空", () => {
    const questions = buildNotebookQuizQuestions(
      [card("c1", [{ 単語: "chat", 意味: "猫" }, { 単語: "chien" }, { 意味: "鳥" }])],
      [card("c1", [{ 単語: "chat", 意味: "猫" }, { 単語: "chien" }, { 意味: "鳥" }])],
      "単語",
      "意味",
      0,
      null,
      null,
    );
    expect(questions.map((q) => [q.prompt, q.answer, q.hint, q.ruby])).toEqual([
      ["chat", "猫", "", ""],
    ]);
  });

  it("選択肢は答えを含めて4つで、答えの無い組から空の選択肢を作らない", () => {
    const cards = [
      card("a", [{ 単語: "a", 意味: "A" }]),
      card("b", [{ 単語: "b", 意味: "B" }]),
      card("c", [{ 単語: "c", 意味: "C" }]),
      card("d", [{ 単語: "d", 意味: "D" }]),
      card("e", [{ 単語: "e", 意味: "E" }]),
      card("x", [{ 単語: "x" }]),
    ];
    const [question] = withRandom(0, () =>
      buildNotebookQuizQuestions(cards, [cards[0]], "単語", "意味", 0, null, null),
    );
    expect(question.choices).toHaveLength(4);
    expect(new Set(question.choices)).toEqual(new Set(["A", "C", "D", "E"]));
  });

  it("問題数を決めると、混ぜた順でその数だけ出す", () => {
    const cards = ["p1", "p2", "p3"].map((id) => card(id, [{ 単語: id, 意味: id.toUpperCase() }]));
    const questions = withRandom(0, () =>
      buildNotebookQuizQuestions(cards, cards, "単語", "意味", 1, null, null),
    );
    expect(questions.map((q) => q.prompt)).toEqual(["p2"]);
  });
});

describe("クイズの細かい規則（続き）", () => {
  const card = (id: string, rows: Record<string, string>[]) => ({ id, head: id, rows });

  it("中国語でない単語帳には、列が中国語のテンプレートでもルビを付けない", () => {
    expect(quizSupport(中国語, "意味", "french")?.rubyColumn).toBeNull();
  });

  it("ヒントの欠けた組は、ヒントに入れない", () => {
    expect(quizHint([{ 意味: "猫", 例: "un chat" }, { 意味: "猫" }], "意味", "猫", "例")).toBe(
      "un chat",
    );
  });

  it("答えの無い組は、ほかの問題の選択肢にも使わない", () => {
    const cards = [
      card("a", [{ 単語: "a", 意味: "A" }]),
      card("b", [{ 単語: "b", 意味: "B" }]),
      card("x", [{ 単語: "x" }]),
    ];
    const [question] = buildNotebookQuizQuestions(cards, [cards[0]], "単語", "意味", 0, null, null);
    expect([...question.choices].sort()).toStrictEqual(["A", "B"]);
  });
});
