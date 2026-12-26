import ExcelJS from "exceljs";
import { describe, expect, it } from "bun:test";

import { createTemplateWorkbookBuffer, ExcelParseError, parseExcelWorkbook } from "./excel";
import { MAX_EXCEL_UPLOAD_SIZE } from "./excel-constraints";

async function workbookBuffer(rows: (string | number | null)[][]): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1");
  for (const row of rows) sheet.addRow(row);
  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

describe("parseExcelWorkbook", () => {
  it("1 行目を列名、2 行目以降を見出し語ごとのカードに変換する", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "意味", "例文"],
        ["chat", "猫", "Un chat."],
        ["chien", "犬", null],
      ]),
    );
    expect(result.columns).toEqual(["見出し語", "意味", "例文"]);
    expect(result.rows).toEqual([
      { head: "chat", rows: [{ 意味: "猫", 例文: "Un chat." }] },
      { head: "chien", rows: [{ 意味: "犬" }] },
    ]);
  });

  it("同じ見出し語が複数行に渡ると、1 枚のカードの複数の組にまとめる", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "意味"],
        ["avocat", "弁護士"],
        ["avocat", "アボカド"],
      ]),
    );
    expect(result.rows).toEqual([
      { head: "avocat", rows: [{ 意味: "弁護士" }, { 意味: "アボカド" }] },
    ]);
  });

  it("数値のセルも文字列として読む", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "意味"],
        ["un", 1],
      ]),
    );
    expect(result.rows[0].rows).toEqual([{ 意味: "1" }]);
  });

  it("xlsx でないデータは ExcelParseError", async () => {
    await expect(parseExcelWorkbook(new TextEncoder().encode("not excel").buffer)).rejects.toThrow(
      ExcelParseError,
    );
  });

  it("10 MB を超えるファイルは解析前に拒否する", async () => {
    await expect(parseExcelWorkbook(new ArrayBuffer(MAX_EXCEL_UPLOAD_SIZE + 1))).rejects.toThrow(
      ExcelParseError,
    );
  });

  it("xlsx でないデータのエラーでは、Googleスプレッドシートを .xlsx で書き出す方法を案内する", async () => {
    // Googleスプレッドシートから CSV などで書き出したファイルを選んだときを想定する
    await expect(
      parseExcelWorkbook(new TextEncoder().encode("見出し語,意味\nmerci,ありがとう").buffer),
    ).rejects.toThrow(
      /Googleスプレッドシート.*「ファイル」→「ダウンロード」→「Microsoft Excel（\.xlsx）」/,
    );
  });
});

describe("createTemplateWorkbookBuffer", () => {
  it("1 行目だけの有効な xlsx を作る(データ行が無いので、そのままでは取り込めない)", async () => {
    const buffer = await createTemplateWorkbookBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    expect(workbook.worksheets[0].actualRowCount).toBe(1);
    await expect(parseExcelWorkbook(buffer)).rejects.toThrow(ExcelParseError);
  });
});

async function sheetBuffer(fill: (sheet: ExcelJS.Worksheet) => void): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  fill(workbook.addWorksheet("Sheet1"));
  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

describe("parseExcelWorkbook のセルと行の扱い", () => {
  it("数式・リッチテキスト・リンク・日付のセルを表示どおりの文字列にし、前後の空白を除く", async () => {
    const result = await parseExcelWorkbook(
      await sheetBuffer((sheet) => {
        sheet.addRow(["見出し語", "数式", "空の数式", "リッチ", "リンク", "日付"]);
        sheet.addRow([
          "  chat  ",
          { formula: "1+1", result: 2 },
          { formula: "A1", result: undefined },
          { richText: [{ text: "un " }, { text: "chat" }] },
          { text: "辞書", hyperlink: "https://example.test" },
          new Date(Date.UTC(2026, 3, 5, 12)),
        ]);
      }),
    );
    expect(result.rows).toEqual([
      {
        head: "chat",
        rows: [
          {
            数式: "2",
            リッチ: "un chat",
            リンク: "辞書",
            日付: new Date(Date.UTC(2026, 3, 5, 12)).toLocaleDateString("ja-JP"),
          },
        ],
      },
    ]);
  });

  it("空の列名には列番号の名前を付け、同じ列名には番号を付けて区別する", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "", "意味", "意味"],
        ["chat", "a", "b", "c"],
      ]),
    );
    expect(result.columns).toEqual(["見出し語", "列2", "意味", "意味 (4)"]);
  });

  it("見出し語の空の行はそれぞれ別のカードにし、見出し語だけの行には空の組を持たせる", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "意味"],
        [null, "猫"],
        [null, "犬"],
        ["chat", null],
      ]),
    );
    expect(result.rows).toEqual([
      { head: "", rows: [{ 意味: "猫" }] },
      { head: "", rows: [{ 意味: "犬" }] },
      { head: "chat", rows: [{}] },
    ]);
  });

  it("空白だけの行と、間の空の行は飛ばす", async () => {
    const result = await parseExcelWorkbook(
      await sheetBuffer((sheet) => {
        sheet.addRow(["見出し語", "意味"]);
        sheet.addRow(["chat", "猫"]);
        sheet.addRow(["   ", " "]);
        sheet.getRow(5).values = ["chien", "犬"];
      }),
    );
    expect(result.rows.map((card) => card.head)).toEqual(["chat", "chien"]);
  });

  it("データの無いシートや、1行目しか無いシートは取り込まない", async () => {
    await expect(parseExcelWorkbook(await sheetBuffer(() => {}))).rejects.toThrow(
      "シートにデータが見つかりませんでした。",
    );
    await expect(parseExcelWorkbook(await workbookBuffer([["見出し語", "意味"]]))).rejects.toThrow(
      "2行目以降にデータが見つかりませんでした。",
    );
    await expect(
      parseExcelWorkbook(
        await workbookBuffer([
          ["見出し語", "意味"],
          ["  ", ""],
        ]),
      ),
    ).rejects.toThrow("2行目以降にデータが見つかりませんでした。");
  });

  it("ちょうど上限の大きさのファイルは、大きさでは拒否しない", async () => {
    await expect(parseExcelWorkbook(new ArrayBuffer(MAX_EXCEL_UPLOAD_SIZE))).rejects.toThrow(
      "Excelファイル（.xlsx）として読み込めませんでした。",
    );
  });
});

describe("parseExcelWorkbook の列と組（続き）", () => {
  it("1行目の途中の空のセルにも列番号の名前を付け、1行目より広い行の列も読む", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", null, "意味"],
        ["chat", "a", "猫", "x"],
      ]),
    );
    expect(result.columns).toEqual(["見出し語", "列2", "意味", "列4"]);
    expect(result.rows).toEqual([{ head: "chat", rows: [{ 列2: "a", 意味: "猫", 列4: "x" }] }]);
  });

  it("空の列名の代わりの名前が、ほかの列名と重なれば番号を付ける", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "列3", ""],
        ["chat", "a", "b"],
      ]),
    );
    expect(result.columns).toEqual(["見出し語", "列3", "列3 (3)"]);
  });

  it("同じ見出し語の、値の無い行は組を増やさない", async () => {
    const result = await parseExcelWorkbook(
      await workbookBuffer([
        ["見出し語", "意味"],
        ["chat", "猫"],
        ["chat", null],
      ]),
    );
    expect(result.rows).toEqual([{ head: "chat", rows: [{ 意味: "猫" }] }]);
  });
});
