import ExcelJS from "exceljs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "bun:test";

import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/server/db/index.server";
import { cards, notebooks } from "@/lib/server/db/schema";
import { requireUser } from "@/lib/server/session.server";
import {
  applyMigrations,
  createCard,
  createNotebook,
  createUser,
  getRow,
  redirectLocation,
} from "@/lib/server/test/db";
import { EXCEL_UPLOAD_SIZE_ERROR, MAX_EXCEL_UPLOAD_SIZE } from "@/lib/shared/excel-constraints";

import { copySharedNotebook, importCardsFromExcel } from "./actions.server";

vi.mock("@/lib/server/session.server", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/server/study-events.server", () => ({ recordStudyEvent: vi.fn() }));

const loginAs = (user: { id: string }) => vi.mocked(requireUser).mockResolvedValue(user as never);

async function excelFile(rows: string[][]): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1");
  for (const row of rows) sheet.addRow(row);
  return new File([(await workbook.xlsx.writeBuffer()) as ArrayBuffer], "words.xlsx");
}

function fileForm(file: File | string | null) {
  const formData = new FormData();
  if (file !== null) formData.set("file", file);
  return formData;
}

const cardsOf = (notebookId: string) =>
  db.select().from(cards).where(eq(cards.notebookId, notebookId)).orderBy(asc(cards.position));

let owner: { id: string };
let notebook: { id: string };

beforeAll(async () => {
  await applyMigrations();
});

beforeEach(async () => {
  owner = await createUser();
  notebook = await createNotebook(owner.id);
  loginAs(owner);
});

describe("importCardsFromExcel", () => {
  it("今ある単語の後ろに足し、無い列は末尾に加える", async () => {
    await createCard(notebook.id, "chat", 4);
    const file = await excelFile([
      ["見出し語", "意味", "発音"],
      ["chien", "犬", "ʃjɛ̃"],
      ["maison", "家", "mɛzɔ̃"],
    ]);
    expect(await importCardsFromExcel(notebook.id, fileForm(file))).toEqual({});

    expect((await getRow(notebooks, { id: notebook.id })).columns).toEqual([
      "見出し語",
      "意味",
      "発音",
    ]);
    expect(
      (await cardsOf(notebook.id)).map((c) => [c.position, (c.data as { head: string }).head]),
    ).toEqual([
      [4, "chat"],
      [5, "chien"],
      [6, "maison"],
    ]);
  });

  it("空の単語帳には 0 番から並べる", async () => {
    const file = await excelFile([
      ["見出し語", "意味"],
      ["chien", "犬"],
    ]);
    await importCardsFromExcel(notebook.id, fileForm(file));
    expect((await cardsOf(notebook.id)).map((c) => c.position)).toEqual([0]);
  });

  it("ファイルが無い・空・読めないときは、理由を返して何も足さない", async () => {
    expect(await importCardsFromExcel(notebook.id, fileForm(null))).toEqual({
      error: "Excelファイル（.xlsx）を選択してください。",
    });
    expect(await importCardsFromExcel(notebook.id, fileForm("text"))).toEqual({
      error: "Excelファイル（.xlsx）を選択してください。",
    });
    expect(await importCardsFromExcel(notebook.id, fileForm(new File([], "empty.xlsx")))).toEqual({
      error: "Excelファイル（.xlsx）を選択してください。",
    });
    const broken = await importCardsFromExcel(
      notebook.id,
      fileForm(new File(["x"], "broken.xlsx")),
    );
    expect(broken).toEqual({ error: expect.stringContaining("読み込めませんでした") });
    expect(
      await importCardsFromExcel(
        notebook.id,
        fileForm(new File([new Uint8Array(MAX_EXCEL_UPLOAD_SIZE + 1)], "large.xlsx")),
      ),
    ).toEqual({ error: EXCEL_UPLOAD_SIZE_ERROR });
    expect(await cardsOf(notebook.id)).toEqual([]);
  });
});

describe("copySharedNotebook", () => {
  it("長いタイトルは、コピーの印を付けても上限に収まるよう切り詰める", async () => {
    const source = await createNotebook(owner.id, { isPublic: true });
    await db
      .update(notebooks)
      .set({ title: "あ".repeat(100) })
      .where(eq(notebooks.id, source.id));
    const copier = await createUser();
    loginAs(copier);
    const location = await redirectLocation(() => copySharedNotebook(source.id));
    const copy = await getRow(notebooks, { id: location!.split("/").at(-1)! });
    expect(copy.title).toBe(`${"あ".repeat(95)}（コピー）`);
  });

  it("コピーは一覧のお気に入り以外の一番上に並ぶ", async () => {
    const source = await createNotebook(owner.id, { isPublic: true });
    const copier = await createUser();
    const mine = await createNotebook(copier.id);
    loginAs(copier);
    const location = await redirectLocation(() => copySharedNotebook(source.id));
    const copy = await getRow(notebooks, { id: location!.split("/").at(-1)! });
    expect(copy.listPosition).toBeLessThan((await getRow(notebooks, { id: mine.id })).listPosition);
  });
});
