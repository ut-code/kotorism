import { describe, expect, it } from "bun:test";

import {
  CARD_HEAD_MAX_LENGTH,
  CARD_VALUE_MAX_LENGTH,
  COLUMN_NAME_MAX_LENGTH,
  COMMUNITY_NOTEBOOK_SEARCH_MAX_LENGTH,
  MAX_STAR_COUNT,
  NOTEBOOK_TITLE_MAX_LENGTH,
  parseCardHead,
  parseCardValue,
  parseColumnName,
  parseMove,
  parseDuplicateChoice,
  parseNotebookLanguage,
  parseNotebookTitle,
  parseNewNotebookTitle,
  parseCommunitySharingSettings,
  parseCommunityNotebookFavorite,
  parseCommunityNotebookFilters,
  DEFAULT_NOTEBOOK_TITLE,
  parseStarCount,
} from "./notebook-schema";

describe("parseNotebookTitle", () => {
  it("前後の空白を取り除いて返す", () => {
    expect(parseNotebookTitle("  今日の単語  ")).toEqual({ success: true, data: "今日の単語" });
  });

  it("空・空白のみ・上限超過・文字列以外はエラーメッセージ付きで拒否する", () => {
    for (const input of ["", "   ", "あ".repeat(NOTEBOOK_TITLE_MAX_LENGTH + 1), null, 1]) {
      const result = parseNotebookTitle(input);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error).toBeTruthy();
    }
    expect(parseNotebookTitle("あ".repeat(NOTEBOOK_TITLE_MAX_LENGTH)).success).toBe(true);
  });
});

describe("parseColumnName", () => {
  it("空と上限超過を拒否する", () => {
    expect(parseColumnName(" 意味 ")).toEqual({ success: true, data: "意味" });
    expect(parseColumnName("").success).toBe(false);
    expect(parseColumnName("a".repeat(COLUMN_NAME_MAX_LENGTH + 1)).success).toBe(false);
  });
});

describe("parseCardHead", () => {
  it("見出し語は必須で、上限を超えたら拒否する", () => {
    expect(parseCardHead(" chat ")).toEqual({ success: true, data: "chat" });
    expect(parseCardHead("  ").success).toBe(false);
    expect(parseCardHead("a".repeat(CARD_HEAD_MAX_LENGTH + 1)).success).toBe(false);
  });
});

describe("parseCardValue", () => {
  it("空は許可(未入力の欄)し、上限を超えたら拒否する", () => {
    expect(parseCardValue("  ")).toEqual({ success: true, data: "" });
    expect(parseCardValue("a".repeat(CARD_VALUE_MAX_LENGTH + 1)).success).toBe(false);
  });
});

describe("parseStarCount", () => {
  it("整数に丸め、0 以上 MAX_STAR_COUNT 以下に収める。不正な値は 0", () => {
    expect(parseStarCount("3")).toBe(3);
    expect(parseStarCount("2.9")).toBe(2);
    expect(parseStarCount("-5")).toBe(0);
    expect(parseStarCount("abc")).toBe(0);
    expect(parseStarCount(null)).toBe(0);
    expect(parseStarCount(undefined)).toBe(0);
    expect(parseStarCount("Infinity")).toBe(0);
    expect(parseStarCount("999999999")).toBe(MAX_STAR_COUNT);
  });
});

describe("parseMove", () => {
  it("並べ替えの「何番目を」「どの間へ」を、0以上の整数として受け取る", () => {
    expect(parseMove({ from: "2", insertAt: "0" })).toEqual({
      success: true,
      data: { from: 2, insertAt: 0 },
    });
  });

  it("数でない・負の数・小数は拒否する", () => {
    expect(parseMove({ from: "a", insertAt: "0" }).success).toBe(false);
    expect(parseMove({ from: "-1", insertAt: "0" }).success).toBe(false);
    expect(parseMove({ from: "1.5", insertAt: "0" }).success).toBe(false);
    expect(parseMove({ from: "1" }).success).toBe(false);
  });
});

describe("parseNewNotebookTitle", () => {
  it("新しく作る単語帳は、タイトルが空なら「無題の単語帳」にする", () => {
    expect(DEFAULT_NOTEBOOK_TITLE).toBe("無題の単語帳");
    expect(parseNewNotebookTitle(null)).toEqual({ success: true, data: "無題の単語帳" });
    expect(parseNewNotebookTitle("  ")).toEqual({ success: true, data: "無題の単語帳" });
  });

  it("タイトルがあれば、そのタイトルで作る（上限は通常のタイトルと同じ）", () => {
    expect(parseNewNotebookTitle(" 11月の英単語 ")).toEqual({
      success: true,
      data: "11月の英単語",
    });
    expect(parseNewNotebookTitle("a".repeat(NOTEBOOK_TITLE_MAX_LENGTH + 1)).success).toBe(false);
  });
});

describe("parseDuplicateChoice", () => {
  it("名前が重なったときの選び方（このまま・番号・日付）を受け取り、無ければ undefined", () => {
    expect(parseDuplicateChoice("keep")).toEqual({ success: true, data: "keep" });
    expect(parseDuplicateChoice("number")).toEqual({ success: true, data: "number" });
    expect(parseDuplicateChoice("date")).toEqual({ success: true, data: "date" });
    expect(parseDuplicateChoice(null)).toEqual({ success: true, data: undefined });
    expect(parseDuplicateChoice("other").success).toBe(false);
  });
});

describe("parseNotebookLanguage", () => {
  it("4言語はそのまま、空（指定なし）は null にする", () => {
    expect(parseNotebookLanguage("chinese")).toEqual({ success: true, data: "chinese" });
    expect(parseNotebookLanguage("")).toEqual({ success: true, data: null });
  });

  it("それ以外の値は拒否する", () => {
    for (const input of ["english", null, 1]) {
      expect(parseNotebookLanguage(input).success).toBe(false);
    }
  });
});

describe("parseCommunitySharingSettings", () => {
  it("全体共有と編集許可の設定を boolean に変換する", () => {
    expect(
      parseCommunitySharingSettings({
        isCommunityShared: "true",
        allowCommunityEdits: "true",
      }),
    ).toEqual({
      success: true,
      data: { isCommunityShared: true, allowCommunityEdits: true },
    });
  });

  describe("parseCommunityNotebookFilters", () => {
    it("検索語・言語・並び順を読み取る", () => {
      expect(
        parseCommunityNotebookFilters({
          search: "  動詞  ",
          language: "french",
        }),
      ).toEqual({
        success: true,
        data: { search: "動詞", language: "french", sortBy: "newest" },
      });
      expect(parseCommunityNotebookFilters({})).toEqual({
        success: true,
        data: { search: "", language: "", sortBy: "newest" },
      });
      expect(parseCommunityNotebookFilters({ sortBy: "popular" }).success).toBe(true);
    });

    it("不明な言語・並び順・長すぎる検索語を拒否する", () => {
      expect(parseCommunityNotebookFilters({ language: "english" }).success).toBe(false);
      expect(parseCommunityNotebookFilters({ sortBy: "oldest" }).success).toBe(false);
      expect(
        parseCommunityNotebookFilters({
          search: "a".repeat(COMMUNITY_NOTEBOOK_SEARCH_MAX_LENGTH + 1),
        }).success,
      ).toBe(false);
    });
  });

  describe("parseCommunityNotebookFavorite", () => {
    it("単語帳IDとお気に入り状態を検証する", () => {
      expect(
        parseCommunityNotebookFavorite({ notebookId: "notebook_1", isFavorite: "true" }),
      ).toEqual({
        success: true,
        data: { notebookId: "notebook_1", isFavorite: true },
      });
      expect(parseCommunityNotebookFavorite({ notebookId: "", isFavorite: "true" }).success).toBe(
        false,
      );
      expect(
        parseCommunityNotebookFavorite({ notebookId: "notebook_1", isFavorite: "yes" }).success,
      ).toBe(false);
    });
  });

  it("全体共有を停止するときは編集許可も無効にし、不正な値を拒否する", () => {
    expect(
      parseCommunitySharingSettings({
        isCommunityShared: "false",
        allowCommunityEdits: "false",
      }),
    ).toEqual({
      success: true,
      data: { isCommunityShared: false, allowCommunityEdits: false },
    });
    expect(
      parseCommunitySharingSettings({
        isCommunityShared: "false",
        allowCommunityEdits: "true",
      }).success,
    ).toBe(false);
    expect(
      parseCommunitySharingSettings({
        isCommunityShared: "yes",
        allowCommunityEdits: "false",
      }).success,
    ).toBe(false);
  });
});

describe("画面に出すエラーメッセージ", () => {
  const error = (message: string) => ({ success: false as const, error: message });

  it("文字の欄は、項目名と上限を入れて知らせる", () => {
    expect(parseNotebookTitle(1)).toEqual(error("単語帳のタイトルを入力してください。"));
    expect(parseNotebookTitle(" ")).toEqual(error("単語帳のタイトルを入力してください。"));
    expect(parseNotebookTitle("a".repeat(101))).toEqual(
      error("単語帳のタイトルは100文字以内で入力してください。"),
    );
    expect(parseColumnName("")).toEqual(error("列名を入力してください。"));
    expect(parseCardHead("")).toEqual(error("見出し語を入力してください。"));
    expect(parseCardValue("a".repeat(1001))).toEqual(
      error("1つの欄は1000文字以内で入力してください。"),
    );
  });

  it("選択肢の欄は、選び方が正しくないと知らせる", () => {
    expect(parseDuplicateChoice("rename")).toEqual(error("名前の付け方が正しくありません。"));
    expect(parseNotebookLanguage("klingon")).toEqual(error("言語の指定が正しくありません。"));
    expect(parseMove({ from: "x", insertAt: 0 })).toEqual(
      error("並べ替えの位置が正しくありません。"),
    );
  });

  it("全体共有の設定", () => {
    expect(
      parseCommunitySharingSettings({ isCommunityShared: "yes", allowCommunityEdits: "false" }),
    ).toEqual(error("全体共有の設定が正しくありません。"));
    expect(
      parseCommunitySharingSettings({ isCommunityShared: "true", allowCommunityEdits: "yes" }),
    ).toEqual(error("編集許可の設定が正しくありません。"));
    expect(
      parseCommunitySharingSettings({ isCommunityShared: "false", allowCommunityEdits: "true" }),
    ).toEqual(error("全体共有を有効にしてから編集を許可してください。"));
  });

  it("みんなの単語帳の絞り込みは、4言語・その他・指定なしの言語を受け付ける", () => {
    for (const language of ["french", "other", ""]) {
      expect(parseCommunityNotebookFilters({ language })).toMatchObject({
        success: true,
        data: { language },
      });
    }
  });

  it("みんなの単語帳の絞り込み", () => {
    expect(parseCommunityNotebookFilters({ search: "a".repeat(101) })).toEqual(
      error("検索語は100文字以内で入力してください。"),
    );
    expect(parseCommunityNotebookFilters({ language: "klingon" })).toEqual(
      error("言語の指定が正しくありません。"),
    );
    expect(parseCommunityNotebookFilters({ sortBy: "oldest" })).toEqual(
      error("並び順の指定が正しくありません。"),
    );
  });

  it("みんなの単語帳のお気に入り", () => {
    expect(parseCommunityNotebookFavorite({ notebookId: " ", isFavorite: "true" })).toEqual(
      error("単語帳の指定が正しくありません。"),
    );
    expect(
      parseCommunityNotebookFavorite({ notebookId: "a".repeat(101), isFavorite: "true" }),
    ).toEqual(error("単語帳の指定が正しくありません。"));
    expect(parseCommunityNotebookFavorite({ notebookId: 1, isFavorite: "true" }).success).toBe(
      false,
    );
    expect(parseCommunityNotebookFavorite({ notebookId: "n1", isFavorite: "1" })).toEqual(
      error("お気に入りの設定が正しくありません。"),
    );
    expect(parseCommunityNotebookFavorite({ notebookId: " n1 ", isFavorite: "false" })).toEqual({
      success: true,
      data: { notebookId: "n1", isFavorite: false },
    });
  });
});
