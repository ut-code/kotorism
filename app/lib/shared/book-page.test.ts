import { describe, expect, it } from "bun:test";

import { BOOK_PAGE_SHAPE, bookPagePath } from "./book-page";

const SHAPE = {
  dipTop: 72,
  topBend: 0.41,
  topRound: 1,
  dipBottom: 40,
  bottomBend: 0,
  radius: 12,
};

describe("bookPagePath", () => {
  it("外側の上の角から始まり、閉じた輪郭になる", () => {
    const d = bookPagePath(500, 600, SHAPE);
    expect(d.startsWith("M0,12 Q0,0 12,0")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
  });

  it("のど側の上端は外側より dipTop だけ下がり、のど側の下端はページの下端にある", () => {
    const d = bookPagePath(500, 600, SHAPE);
    // 上の辺: 曲がり始め(幅の41%)から、のど(x=500)で縦になって y=72 に着く
    expect(d).toContain("C205,0 500,0 500,72");
    // のどの辺はページの下端の手前(角の丸みの分)まで下り、丸い角を回る
    expect(d).toContain("V588 Q500,600 488,600");
  });

  it("外側の下端はページの下端より dipBottom だけ上にある", () => {
    const d = bookPagePath(500, 600, SHAPE);
    expect(d).toContain("0,560 12,560");
    expect(d).toContain("Q0,560 0,548");
  });

  it("ページが小さくても、角の丸みが辺からはみ出さない", () => {
    const d = bookPagePath(40, 600, { ...SHAPE, radius: 30 });
    expect(d.startsWith("M0,10 Q0,0 10,0")).toBe(true);
  });

  it("トップページで使う形は、モックで決めた値になっている", () => {
    expect(BOOK_PAGE_SHAPE).toEqual(SHAPE);
  });
});

describe("bookPagePath の輪郭全体", () => {
  it("上の辺の曲がり方・丸み、下の辺の下がり方を、形の値どおりに描く", () => {
    expect(bookPagePath(200, 300, { ...SHAPE, topRound: 0.5, bottomBend: 0.25 })).toBe(
      "M0,12 Q0,0 12,0 C82,0 200,36 200,72 V288 Q200,300 188,300 C120,270 50,260 12,260 Q0,260 0,248 Z",
    );
  });

  it("ページの背が低いときは、角の丸みを下の辺までの高さの 1/4 に抑える", () => {
    expect(bookPagePath(200, 60, { ...SHAPE, dipTop: 10, topBend: 0.5 })).toBe(
      "M0,5 Q0,0 5,0 C100,0 200,0 200,10 V55 Q200,60 195,60 C160,30 0,20 5,20 Q0,20 0,15 Z",
    );
  });
});
