import { describe, expect, it } from "bun:test";

import {
  commitAll,
  createImeState,
  handleImeAction,
  type ImeKeyAction,
  type ImeState,
} from "./engine";

const typeAll = (input: string) => {
  let state = createImeState();
  for (const c of input) state = handleImeAction(state, { type: "char", char: c });
  return state;
};

const press = (state: ImeState, ...actions: ImeKeyAction[]) =>
  actions.reduce((current, action) => handleImeAction(current, action), state);

describe("文字の入力", () => {
  it("大文字は小文字にして入れ、1文字のピンインの文字だけを受け付ける", () => {
    expect(typeAll("NI").rawInput).toBe("ni");
    for (const char of ["1a", "a1", "ab", "1"]) {
      const state = handleImeAction(typeAll("n"), { type: "char", char });
      expect(state.rawInput).toBe("n");
      expect(state.committedText).toBeNull();
    }
  });
});

describe("候補が無いときのキー", () => {
  it("スペース・Enter はピンインのまま確定し、空ならスペース・改行を入れる", () => {
    expect(typeAll("x").candidates).toEqual([]);
    expect(press(typeAll("x"), { type: "space" })).toEqual({
      ...createImeState(),
      committedText: "x ",
    });
    expect(press(typeAll("x"), { type: "enter" })).toEqual({
      ...createImeState(),
      committedText: "x",
    });
    expect(press(createImeState(), { type: "space" }).committedText).toBe(" ");
    expect(press(createImeState(), { type: "enter" }).committedText).toBe("\n");
    expect(press(createImeState(), { type: "commit_raw" }).committedText).toBe("\n");
  });

  it("Backspace・候補の移動は、空なら何も変えない", () => {
    const empty = createImeState();
    for (const type of [
      "backspace",
      "next_candidate",
      "prev_candidate",
      "arrow_left",
      "arrow_right",
    ] as const) {
      expect(press({ ...empty, committedText: "前の確定" }, { type })).toEqual(empty);
    }
    expect(press(typeAll("x"), { type: "next_candidate" }).selectedIndex).toBe(0);
  });

  it("まとめて確定すると、候補の無いピンインはそのまま残す", () => {
    expect(commitAll(typeAll("x"))).toBe("x");
    expect(commitAll(typeAll("nihao"))).toBe("你好");
  });
});

describe("番号・タップで候補を選ぶ", () => {
  it.each([
    ["digit", (n: number) => ({ type: "digit", digit: n + 1 }) as const],
    ["select", (n: number) => ({ type: "select", index: n }) as const],
  ])("%s は範囲内の候補だけを確定する", (_label, pick) => {
    const state = typeAll("hao");
    const count = state.candidates.length;
    expect(press(state, pick(0)).committedText).toBe(state.candidates[0].text);
    expect(press(state, pick(count - 1)).committedText).toBe(state.candidates[count - 1].text);
    for (const outside of [-1, count]) {
      const next = press(state, pick(outside));
      expect(next.committedText).toBeNull();
      expect(next.rawInput).toBe("hao");
    }
  });

  it("1字を確定すると、アポストロフィを飛ばして残りを続けて変換する", () => {
    const state = typeAll("xi'an");
    const charIndex = state.candidates.findIndex((c) => c.kind === "char");
    const next = press(state, { type: "select", index: charIndex });
    expect(next.committedText).toBe(state.candidates[charIndex].text);
    expect(next.rawInput).toBe("an");
  });
});

describe("候補の移動", () => {
  it("←→ は端で止まり、次・前の候補は端で反対側へ回る", () => {
    const state = typeAll("hao");
    const last = state.candidates.length - 1;
    expect(press(state, { type: "arrow_left" }).selectedIndex).toBe(0);
    expect(press({ ...state, selectedIndex: last }, { type: "arrow_right" }).selectedIndex).toBe(
      last,
    );
    expect(press(state, { type: "prev_candidate" }).selectedIndex).toBe(last);
    expect(press({ ...state, selectedIndex: last }, { type: "next_candidate" }).selectedIndex).toBe(
      0,
    );
  });
});

describe("声調", () => {
  it("母音1文字の音節にも声調を付けられる", () => {
    expect(press(typeAll("a"), { type: "set_tone", tone: 1 }).rawInput).toBe("ā");
    expect(press(typeAll("o"), { type: "set_tone", tone: 4 }).rawInput).toBe("ò");
  });

  it("音節に区切れない入力でも、末尾の母音の声調を切り替える", () => {
    let state = typeAll("v");
    const forms = [];
    for (let i = 0; i < 5; i += 1) {
      state = press(state, { type: "tone", direction: 1 });
      forms.push(state.rawInput);
    }
    expect(forms).toEqual(["ǖ", "ǘ", "ǚ", "ǜ", "v"]);
  });
});

describe("音節ごとの声調", () => {
  it("声調はその音節だけに効き、ほかの音節の候補の並びは変えない", () => {
    expect(
      typeAll("tāmen")
        .candidates.slice(0, 2)
        .map((c) => c.text),
    ).toEqual(["他们", "她们"]);
    expect(typeAll("zhōngguó").candidates[0].text).toBe("中国");
    expect(
      typeAll("nihǎo")
        .candidates.slice(0, 3)
        .map((c) => c.text),
    ).toEqual(["你好", "你", "呢"]);
  });
});
