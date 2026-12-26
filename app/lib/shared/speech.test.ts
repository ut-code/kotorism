import { afterAll, beforeEach, describe, expect, it, vi } from "bun:test";

class FakeUtterance {
  lang = "";
  rate = 1;
  voice: { name: string; lang: string } | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  static last: FakeUtterance | null = null;
  constructor(public text: string) {
    FakeUtterance.last = this;
  }
}

const voices: { name: string; lang: string }[] = [];
const synth = {
  getVoices: vi.fn(() => voices),
  cancel: vi.fn(),
  speak: vi.fn(),
};

const globals = globalThis as unknown as Record<string, unknown>;
globals.window = { speechSynthesis: synth };
globals.SpeechSynthesisUtterance = FakeUtterance;

const { SPEECH_RATE, createUtterance, speak } = await import("./speech");
const voicesRequestedOnLoad = synth.getVoices.mock.calls.length;

afterAll(() => {
  delete globals.window;
  delete globals.SpeechSynthesisUtterance;
});

beforeEach(() => {
  voices.length = 0;
  synth.cancel.mockClear();
  synth.speak.mockClear();
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("読み込み時", () => {
  it("音声の一覧を早めに取りに行く", () => {
    expect(voicesRequestedOnLoad).toBe(1);
  });
});

describe("createUtterance", () => {
  it("言語と、ゆっくりめの速さを設定する", () => {
    const utterance = createUtterance("Bonjour", "fr-FR") as unknown as FakeUtterance;
    expect(utterance.text).toBe("Bonjour");
    expect(utterance.lang).toBe("fr-FR");
    expect(utterance.rate).toBe(SPEECH_RATE);
    expect(SPEECH_RATE).toBeLessThan(1);
    expect(utterance.voice).toBeNull();
  });

  it("その言語の音声のうち、高品質な名前の音声を優先する", () => {
    voices.push(
      { name: "English Natural", lang: "en-US" },
      { name: "Thomas", lang: "fr-FR" },
      { name: "Microsoft Denise Online (Natural)", lang: "FR-ca" },
    );
    const utterance = createUtterance("Bonjour", "FR-fr") as unknown as FakeUtterance;
    expect(utterance.voice?.name).toBe("Microsoft Denise Online (Natural)");
  });

  it.each(["Google français", "Amelie Neural", "Audrey (Enhanced)", "Marie Premium"])(
    "%s も高品質な音声として選ぶ",
    (name) => {
      voices.push({ name: "Thomas", lang: "fr-FR" }, { name, lang: "fr-FR" });
      expect((createUtterance("a", "fr-FR") as unknown as FakeUtterance).voice?.name).toBe(name);
    },
  );

  it("言語は - の前の部分全体で照合する", () => {
    voices.push({ name: "Finnish Natural", lang: "fi-FI" }, { name: "Thomas", lang: "fr-FR" });
    expect((createUtterance("a", "fr-FR") as unknown as FakeUtterance).voice?.name).toBe("Thomas");
  });

  it("高品質な音声が無ければ、その言語の最初の音声を使う", () => {
    voices.push({ name: "Google US English", lang: "en-US" }, { name: "Thomas", lang: "fr-FR" });
    expect((createUtterance("a", "fr-FR") as unknown as FakeUtterance).voice?.name).toBe("Thomas");
  });
});

describe("speak", () => {
  it("前の読み上げを止め、少し待ってから読み上げる", async () => {
    expect(speak("Hallo", "de-DE")).toBe(true);
    expect(synth.cancel).toHaveBeenCalledTimes(1);
    expect(synth.speak).not.toHaveBeenCalled();
    await wait(60);
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect((synth.speak.mock.calls[0] as unknown as [FakeUtterance])[0].text).toBe("Hallo");
  });

  it("待っている間に次の読み上げが始まったら、前のものは読み上げない", async () => {
    speak("eins", "de-DE");
    speak("zwei", "de-DE");
    await wait(60);
    expect(synth.speak).toHaveBeenCalledTimes(1);
    expect((synth.speak.mock.calls[0] as unknown as [FakeUtterance])[0].text).toBe("zwei");
  });

  it("終わったとき・失敗したときに知らせる", async () => {
    const onEnd = vi.fn();
    const onError = vi.fn();
    speak("eins", "de-DE", { onEnd, onError });
    await wait(60);
    const utterance = (synth.speak.mock.calls[0] as unknown as [FakeUtterance])[0];
    utterance.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
    utterance.onerror?.();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("終わった読み上げの知らせが、次の読み上げを取り消さない", async () => {
    speak("eins", "de-DE");
    await wait(60);
    const first = (synth.speak.mock.calls[0] as unknown as [FakeUtterance])[0];
    speak("zwei", "de-DE");
    first.onend?.();
    first.onerror?.();
    await wait(60);
    expect(synth.speak).toHaveBeenCalledTimes(2);
  });

  it.each(["onend", "onerror"] as const)(
    "読み上げを始める前に %s が来たら、遅れて読み上げない",
    async (event) => {
      speak("eins", "de-DE");
      FakeUtterance.last?.[event]?.();
      await wait(60);
      expect(synth.speak).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["読み上げに対応していないブラウザ", {}],
    ["サーバー", undefined],
  ])("%sでは何もしない", (_label, window) => {
    const browser = globals.window;
    if (window) globals.window = window;
    else delete globals.window;
    try {
      expect(speak("Hallo", "de-DE")).toBe(false);
      expect((createUtterance("a", "de-DE") as unknown as FakeUtterance).voice).toBeNull();
    } finally {
      globals.window = browser;
    }
    expect(synth.cancel).not.toHaveBeenCalled();
  });
});
