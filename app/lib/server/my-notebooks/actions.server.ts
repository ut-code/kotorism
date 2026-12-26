import { redirect } from "react-router";

import { and, asc, count, desc, eq, inArray, max, min, ne, sql, type SQL } from "drizzle-orm";

import { batch, db } from "@/lib/server/db/index.server";
import { orThrow, single } from "@/lib/server/db/rows.server";
import {
  cardProgress,
  cards as cardsTable,
  communityNotebookFavorites,
  deletedNotebooks,
  notebooks as notebooksTable,
} from "@/lib/server/db/schema";
import { requireUser } from "@/lib/server/session.server";
import {
  requireNotebookRole,
  requireNotebookShareAccess,
} from "@/lib/server/notebook-access.server";
import { notFound } from "@/lib/server/http.server";
import { ExcelParseError, parseExcelWorkbook } from "@/lib/shared/excel";
import { EXCEL_UPLOAD_SIZE_ERROR, MAX_EXCEL_UPLOAD_SIZE } from "@/lib/shared/excel-constraints";
import { normalizeCardData, type CardData } from "@/lib/shared/card-data";
import {
  DEFAULT_HEAD_COLUMN,
  mergeImportedColumns,
  normalizeColumns,
} from "@/lib/shared/notebook-columns";
import {
  parseCardHead,
  parseCardValue,
  parseColumnName,
  parseCommunitySharingSettings,
  parseDuplicateChoice,
  parseMove,
  parseNewNotebookTitle,
  parseNotebookLanguage,
  parseNotebookTitle,
  parseStarCount,
  NOTEBOOK_TITLE_MAX_LENGTH,
} from "@/lib/shared/notebook-schema";
import { isBlankCardFields, pickCardFields } from "@/lib/shared/bulk-edit";
import { compactRows, groupContinuationRows } from "@/lib/shared/card-groups";
import { clampToGroup, notebookGroup, sortNotebooks } from "@/lib/shared/notebook-order";
import { moveToInsertionPoint } from "@/lib/shared/reorder";
import { datedTitle, numberedTitle, type RenameNotebookState } from "@/lib/shared/notebook-title";
import { toStudyDay } from "@/lib/shared/study-calendar";
import type { FormState } from "@/lib/shared/form-state";
import { recordStudyEvent } from "@/lib/server/study-events.server";

type NotebookColumns = Partial<Record<keyof typeof notebooksTable.$inferSelect, true>>;

function findNotebook<C extends NotebookColumns>(notebookId: string, columns: C) {
  return db.query.notebooks
    .findFirst({ where: eq(notebooksTable.id, notebookId), columns })
    .then(orThrow);
}

function findOwnNotebook<C extends NotebookColumns>(
  notebookId: string,
  userId: string,
  columns: C,
) {
  return db.query.notebooks
    .findFirst({
      where: and(eq(notebooksTable.id, notebookId), eq(notebooksTable.userId, userId)),
      columns,
    })
    .then(orThrow);
}

async function loadColumns(notebookId: string) {
  return normalizeColumns((await findNotebook(notebookId, { columns: true })).columns);
}

function updateNotebook(notebookId: string, values: Partial<typeof notebooksTable.$inferInsert>) {
  return db.update(notebooksTable).set(values).where(eq(notebooksTable.id, notebookId));
}

// まだカードが無ければ -1
async function maxCardPosition(notebookId: string) {
  const [row] = await db
    .select({ position: max(cardsTable.position) })
    .from(cardsTable)
    .where(eq(cardsTable.notebookId, notebookId));
  return row?.position ?? -1;
}

// 一覧のお気に入り以外（学習済みも除く）の一番上の並び順。単語帳が無ければ 1
async function topListPosition(userId: string) {
  const [row] = await db
    .select({ position: min(notebooksTable.listPosition) })
    .from(notebooksTable)
    .where(
      and(
        eq(notebooksTable.userId, userId),
        eq(notebooksTable.favorite, false),
        eq(notebooksTable.studied, false),
      ),
    );
  return row?.position ?? 1;
}

// 全体共有のお気に入りを付ける・外す。作成者は単語帳のお気に入りと揃え、共有中でお気に入りのときだけ残す
export function setCommunityFavorite(notebookId: string, userId: string, keep: boolean) {
  return keep
    ? db
        .insert(communityNotebookFavorites)
        .values({ notebookId, userId })
        .onConflictDoNothing({
          target: [communityNotebookFavorites.notebookId, communityNotebookFavorites.userId],
        })
    : db
        .delete(communityNotebookFavorites)
        .where(
          and(
            eq(communityNotebookFavorites.notebookId, notebookId),
            eq(communityNotebookFavorites.userId, userId),
          ),
        );
}

async function requireCard(cardId: string, notebookId: string) {
  orThrow(
    await db.query.cards.findFirst({
      where: and(eq(cardsTable.id, cardId), eq(cardsTable.notebookId, notebookId)),
      columns: { id: true },
    }),
  );
}

function upsertCardProgress(
  values: typeof cardProgress.$inferInsert,
  set: Partial<Record<"starred", boolean> & Record<"starCount" | "viewCount", number | SQL>>,
) {
  return db
    .insert(cardProgress)
    .values(values)
    .onConflictDoUpdate({
      target: [cardProgress.cardId, cardProgress.userId],
      set: { ...set, updatedAt: new Date() },
    });
}

const COPY_CHUNK_SIZE = 500;

// フォームの `row:0:列名`, `row:1:列名`, ... という連番の入力欄を、存在する分だけ読み取って組にする
// （入力欄は必ず0番から連番で置く）。同じ連番内の列同士は同じ組（Excelの1行に相当）として対応付けられる。
// 空文字の値は保存せず、どの列も空の組は取り除く（compactRows）
function readCardRows(
  columns: string[],
  formData: FormData,
): { rows: CardData["rows"] } | { error: string } {
  const bodyColumns = columns.slice(1);
  const rows: CardData["rows"] = [];
  let i = 0;
  while (bodyColumns.some((column) => formData.has(`row:${i}:${column}`))) {
    const row: Record<string, string> = {};
    for (const column of bodyColumns) {
      const value = parseCardValue(formData.get(`row:${i}:${column}`) ?? "");
      if (!value.success) return { error: value.error };
      if (value.data !== "") row[column] = value.data;
    }
    rows.push(row);
    i += 1;
  }
  return { rows: compactRows(rows) };
}

// フォームの入力を検証してカードのデータにする。不正な入力(空の見出し語・長すぎる値)はエラーメッセージを返す
function readCardData(
  columns: string[],
  formData: FormData,
): { data: CardData } | { error: string } {
  const head = parseCardHead(formData.get("head") ?? "");
  if (!head.success) return { error: head.error };
  const parsed = readCardRows(columns, formData);
  if ("error" in parsed) return parsed;
  return { data: { head: head.data, rows: parsed.rows } };
}

// 見出し語の欄が空（空白だけ）か。見出し語が空の行は、上の単語の新しい組にする（groupContinuationRows）
const hasBlankHead = (formData: FormData) => String(formData.get("head") ?? "").trim() === "";

// 表に足した1行ぶんの入力を読み取る。見出し語が空の行は、見出し語を空のまま組だけ読み取る（上の単語に付ける分）
function readTableRow(
  columns: string[],
  formData: FormData,
): { data: CardData } | { error: string } {
  if (!hasBlankHead(formData)) return readCardData(columns, formData);
  const parsed = readCardRows(columns, formData);
  return "error" in parsed ? parsed : { data: { head: "", rows: parsed.rows } };
}

// 見出し語が空の行の、上に単語が無いとき
const NO_WORD_ABOVE_ERROR =
  "見出し語を入力してください（見出し語を空けると、上の単語の組として追加します）";

// 既存の単語帳へ、Excelファイルから単語をまとめて追加する。
// Excel側の列名（見出し語列を除く）を既存の単語帳の列と名前で突き合わせ、
// 一致する列名があればそこに追加し、無ければ単語帳の末尾に新しい列として追加する
export async function importCardsFromExcel(
  notebookId: string,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Excelファイル（.xlsx）を選択してください。" };
  }
  if (file.size > MAX_EXCEL_UPLOAD_SIZE) {
    return { error: EXCEL_UPLOAD_SIZE_ERROR };
  }

  const existingColumns = await loadColumns(notebookId);

  // Excelを解析（1行目=列名、2行目以降=単語データに変換）。
  // 解析に失敗した場合はエラーメッセージをフォームに戻す（それ以外の例外は再送出）
  let parsed;
  try {
    parsed = await parseExcelWorkbook(await file.arrayBuffer());
  } catch (error) {
    if (error instanceof ExcelParseError) {
      return { error: error.message };
    }
    throw error;
  }

  // 見出し語列（1列目）の値はCard.dataのheadという固定フィールドで扱われ、列名に依存しないため、
  // 列名は既定のままなら書き換えるだけでよい。2列目以降は既存の列名リストに突き合わせる
  const newColumns = mergeImportedColumns(existingColumns, parsed.columns);

  // 追加するカードは既存カードの最大positionの続きから採番する
  let nextPosition = (await maxCardPosition(notebookId)) + 1;

  await batch([
    db.update(notebooksTable).set({ columns: newColumns }).where(eq(notebooksTable.id, notebookId)),
    ...parsed.rows.map((data) =>
      db.insert(cardsTable).values({ notebookId, data, position: nextPosition++ }),
    ),
  ]);

  return {};
}

// Excelを介さず、アプリ上でゼロから単語帳を作成する。
// 「見出し語」「意味」の2列・単語0件で作成し、以降は列の追加・名前の変更・削除と
// 単語の追加を、この単語帳のページの表（NotebookTable）の上でそのまま行える
export async function createBlankNotebook(formData: FormData): Promise<FormState> {
  const user = await requireUser();

  // 一覧の「新しい単語帳」ではタイトルを送らないので、仮のタイトル（無題の単語帳）で作る
  const title = parseNewNotebookTitle(formData.get("title"));
  if (!title.success) {
    return { error: title.error };
  }

  // 新しい単語帳は、一覧のお気に入り以外（学習済みも除く）の一番上に並べる（並び順を、いまの一番上より1つ小さくする）
  const notebook = await db
    .insert(notebooksTable)
    .values({
      title: title.data,
      userId: user.id,
      columns: [DEFAULT_HEAD_COLUMN, "意味"],
      listPosition: (await topListPosition(user.id)) - 1,
    })
    .returning({ id: notebooksTable.id })
    .get();

  // ?new=1 で開くと、単語帳のページはタイトルを入力できる状態で始まる（NotebookTitle）。
  // ホームの「Excelから取り込む」（then=import）から作ったときは ?import=1 も付け、取り込み欄を開いた状態で始める
  const importQuery = formData.get("then") === "import" ? "&import=1" : "";
  throw redirect(`/my-notebooks/${notebook.id}?new=1${importQuery}`);
}

// 共有元を変更せず、ログインユーザーの単語帳として複製する
export async function copySharedNotebook(notebookId: string): Promise<never> {
  const user = await requireUser();
  const source = await db.query.notebooks.findFirst({
    where: eq(notebooksTable.id, notebookId),
    with: { cards: { orderBy: asc(cardsTable.position) } },
  });
  if (!source) notFound();
  await requireNotebookShareAccess(source);

  const copySuffix = "（コピー）";
  const copyBase = `${source.title.slice(0, NOTEBOOK_TITLE_MAX_LENGTH - copySuffix.length)}${copySuffix}`;
  const [existingTitles, top] = await Promise.all([
    db
      .select({ title: notebooksTable.title })
      .from(notebooksTable)
      .where(eq(notebooksTable.userId, user.id)),
    topListPosition(user.id),
  ]);
  const existing = existingTitles.map((notebook) => notebook.title);
  const title = existing.includes(copyBase) ? numberedTitle(copyBase, existing) : copyBase;
  const copy = await db.transaction(async (tx) => {
    const created = await tx
      .insert(notebooksTable)
      .values({
        title,
        columns: normalizeColumns(source.columns),
        language: source.language,
        userId: user.id,
        isPublic: false,
        isCommunityShared: false,
        communitySharedAt: null,
        allowCommunityEdits: false,
        favorite: false,
        studied: false,
        listPosition: top - 1,
      })
      .returning({ id: notebooksTable.id })
      .get();
    // SQLite limits the number of bound parameters per statement, so insert large notebooks in chunks
    for (let start = 0; start < source.cards.length; start += COPY_CHUNK_SIZE) {
      await tx.insert(cardsTable).values(
        source.cards.slice(start, start + COPY_CHUNK_SIZE).map((card) => ({
          notebookId: created.id,
          data: normalizeCardData(card.data),
          position: card.position,
        })),
      );
    }
    return created;
  });

  throw redirect(`/my-notebooks/${copy.id}`);
}

// 単語帳のタイトルを変える。作成者のみ実行可能。
// 自分の別の単語帳と名前が重なるときは、選び方（onDuplicate）が無ければ保存せずに候補を返し、
// 選び方があれば「このまま」「番号を付ける」「今日の日付を付ける」のどれかで保存する
export async function renameNotebook(
  notebookId: string,
  formData: FormData,
): Promise<RenameNotebookState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");
  const title = parseNotebookTitle(formData.get("title") ?? "");
  if (!title.success) return { error: title.error };
  const choice = parseDuplicateChoice(formData.get("onDuplicate"));
  if (!choice.success) return { error: choice.error };

  const others = await db
    .select({ title: notebooksTable.title })
    .from(notebooksTable)
    .where(and(eq(notebooksTable.userId, user.id), ne(notebooksTable.id, notebookId)));
  const existing = others.map((other) => other.title);
  let newTitle = title.data;
  if (existing.includes(title.data)) {
    const today = toStudyDay(new Date());
    const numbered = numberedTitle(title.data, existing);
    const dated = datedTitle(title.data, today, existing);
    if (choice.data === undefined) {
      return { duplicate: { title: title.data, numbered, dated } };
    }
    if (choice.data === "number") newTitle = numbered;
    if (choice.data === "date") newTitle = dated;
  }

  await updateNotebook(notebookId, { title: newTitle });
  return {};
}

// 単語帳の言語（単語を入力するときの補助に使う）を変える。作成者のみ実行可能
export async function updateNotebookLanguage(
  notebookId: string,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");
  const language = parseNotebookLanguage(formData.get("language"));
  if (!language.success) return { error: language.error };
  await updateNotebook(notebookId, { language: language.data });
  return {};
}

// My単語帳の一覧で、単語帳をお気に入りにする・外す。お気に入りは一覧の一番上にまとめて並ぶ。作成者のみ実行可能
export async function toggleNotebookFavorite(notebookId: string): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");
  const notebook = await findNotebook(notebookId, { favorite: true, isCommunityShared: true });
  const isFavorite = !notebook.favorite;
  await batch([
    db
      .update(notebooksTable)
      .set({ favorite: isFavorite })
      .where(eq(notebooksTable.id, notebookId)),
    setCommunityFavorite(notebookId, user.id, notebook.isCommunityShared && isFavorite),
  ]);
  return {};
}

// My単語帳の一覧で、単語帳を長押ししたまま動かして並べ替える。notebookId の単語帳を、beforeNotebookId の単語帳の前へ
// （無ければ自分のまとまりのいちばん後ろへ）動かす。番号ではなく id で受け取るので、並べ替えている間に
// 別の画面で単語帳が増減していても、狙った位置に入る。自分の単語帳を一覧と同じ順（sortNotebooks）に並べてから動かし、
// 並びの順に listPosition を振り直す。お気に入りとそれ以外の境目はまたがず、自分のまとまりの端に入れる（clampToGroup）
export async function moveNotebook(formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const notebooks = sortNotebooks(
    await db
      .select({
        id: notebooksTable.id,
        favorite: notebooksTable.favorite,
        studied: notebooksTable.studied,
        listPosition: notebooksTable.listPosition,
        createdAt: notebooksTable.createdAt,
      })
      .from(notebooksTable)
      .where(eq(notebooksTable.userId, user.id)),
  );
  const ids = notebooks.map((notebook) => notebook.id);
  const from = ids.indexOf(String(formData.get("notebookId") ?? ""));
  const beforeId = String(formData.get("beforeNotebookId") ?? "");
  const before = beforeId === "" ? notebooks.length : ids.indexOf(beforeId);
  if (from === -1 || before === -1) {
    return { error: "並べ替える単語帳が見つかりません。ページを再読み込みしてください。" };
  }
  // 前に入れる単語帳を指定しないとき（before が一覧の末尾）は、自分のまとまりのいちばん後ろへ収まる
  const insertAt = clampToGroup(notebooks.map(notebookGroup), from, before);

  const ordered = moveToInsertionPoint(notebooks, from, insertAt);
  await batch(
    ordered
      .map((notebook, position) => ({ ...notebook, newPosition: position }))
      .filter((notebook) => notebook.listPosition !== notebook.newPosition)
      .map((notebook) =>
        db
          .update(notebooksTable)
          .set({ listPosition: notebook.newPosition })
          .where(eq(notebooksTable.id, notebook.id)),
      ),
  );
  return {};
}

// My単語帳の一覧で、単語帳を学習済みにする・学習中に戻す。学習済みは一覧の一番下にまとめてグレーで並ぶ。作成者のみ実行可能
export async function toggleNotebookStudied(notebookId: string): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");
  const notebook = await findNotebook(notebookId, { studied: true });
  await updateNotebook(notebookId, { studied: !notebook.studied });
  return {};
}

// 単語帳を削除する（中の単語もまとめて削除される）。作成者のみ実行可能。
// 学習記録（StudyEvent など）は単語帳と外部キーでつないでいないので残る。学習カレンダーで元の名前を出せるよう、
// 削除と同時に名前を控えておく（DeletedNotebook）
export async function deleteNotebook(notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");

  const notebook = await findOwnNotebook(notebookId, user.id, { title: true });
  await batch([
    db
      .insert(deletedNotebooks)
      .values({ id: notebookId, title: notebook.title })
      .onConflictDoUpdate({
        target: deletedNotebooks.id,
        set: { title: notebook.title, deletedAt: new Date() },
      }),
    db
      .delete(notebooksTable)
      .where(and(eq(notebooksTable.id, notebookId), eq(notebooksTable.userId, user.id))),
  ]);
  throw redirect("/my-notebooks");
}

// 単語帳に単語を1件、手動で追加する
export async function createCard(notebookId: string, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  const columns = await loadColumns(notebookId);

  // 見出し語を空けて入力したら、いちばん下の単語の新しい組として足す（多義語を1つの単語にまとめる）
  if (hasBlankHead(formData)) {
    const parsedRows = readCardRows(columns, formData);
    if ("error" in parsedRows) return { error: parsedRows.error };
    const values = parsedRows.rows.filter((row) => Object.keys(row).length > 0);
    const lastCard = await db.query.cards.findFirst({
      where: eq(cardsTable.notebookId, notebookId),
      orderBy: desc(cardsTable.position),
      columns: { id: true, data: true },
    });
    if (values.length === 0 || !lastCard) return { error: NO_WORD_ABOVE_ERROR };
    const current = normalizeCardData(lastCard.data);
    await db
      .update(cardsTable)
      .set({ data: { ...current, rows: compactRows([...current.rows, ...values]) } })
      .where(eq(cardsTable.id, lastCard.id));
    return { added: current.head };
  }

  const parsed = readCardData(columns, formData);
  if ("error" in parsed) {
    return { error: parsed.error };
  }
  const data = parsed.data;

  // 新規カードは常に末尾に追加する。既存カードの最大positionを調べ、+1した値を採番する。
  // カードが1件も無ければ -1 を基点として扱う（結果0番になる）
  await db
    .insert(cardsTable)
    .values({ notebookId, data, position: (await maxCardPosition(notebookId)) + 1 });

  return { added: data.head };
}

// 単語帳内の単語を1件、編集する
export async function updateCard(
  cardId: string,
  notebookId: string,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  const columns = await loadColumns(notebookId);
  const parsed = readCardData(columns, formData);
  if ("error" in parsed) {
    return { error: parsed.error };
  }
  const data = parsed.data;

  single(
    await db
      .update(cardsTable)
      .set({ data })
      .where(and(eq(cardsTable.id, cardId), eq(cardsTable.notebookId, notebookId)))
      .returning({ id: cardsTable.id }),
  );

  return {};
}

// 単語帳の表の「表を編集」から、全部の単語をまとめて保存する。送られてくる単語ごとの入力欄は
// `card:<単語のid>:head` のように単語のidが前に付いている（lib/shared/bulk-edit.ts）。編集中に足した行は
// newCardId（画面で仮に付けた番号）で送られてくるので、新しい単語としていまの単語の後ろに加える。
// 一部だけ保存されることがないよう、全部の単語を先に読み取ってから、1つのトランザクションでまとめて保存する
export async function updateCards(notebookId: string, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  const columns = await loadColumns(notebookId);
  const cardIds = [...new Set(formData.getAll("cardId").map(String))];

  const updates: { id: string; data: CardData }[] = [];
  for (const [index, cardId] of cardIds.entries()) {
    const parsed = readCardData(columns, pickCardFields(formData, cardId));
    if ("error" in parsed) {
      return { error: `${index + 1}行目の単語: ${parsed.error}` };
    }
    updates.push({ id: cardId, data: parsed.data });
  }

  // 編集中に表の＋や ↓ で足した行（newCardId は画面で仮に付けた番号）。何も入力していない行は飛ばす。
  // 見出し語が空の行は、すぐ上の単語の新しい組にする（足した行の先頭なら、いまある最後の単語の組）
  const newEntries: CardData[] = [];
  for (const [index, newCardId] of formData.getAll("newCardId").map(String).entries()) {
    const fields = pickCardFields(formData, newCardId);
    if (isBlankCardFields(fields)) continue;
    const parsed = readTableRow(columns, fields);
    if ("error" in parsed) {
      return { error: `${cardIds.length + index + 1}行目の単語: ${parsed.error}` };
    }
    newEntries.push(parsed.data);
  }
  const { continuation, cards: newCards } = groupContinuationRows(newEntries);
  if (continuation.length > 0) {
    const lastUpdate = updates.at(-1);
    if (!lastUpdate) return { error: `${cardIds.length + 1}行目の単語: ${NO_WORD_ABOVE_ERROR}` };
    lastUpdate.data.rows = compactRows([...lastUpdate.data.rows, ...continuation]);
  }

  // この単語帳の単語だけを更新する（他の単語帳の単語のidが送られてきても書き換えない）
  const [{ owned }] = await db
    .select({ owned: count() })
    .from(cardsTable)
    .where(and(eq(cardsTable.notebookId, notebookId), inArray(cardsTable.id, cardIds)));
  if (owned !== cardIds.length) {
    return { error: "保存できない単語が含まれています。ページを再読み込みしてください。" };
  }
  // 新しい単語は、いまの単語の後ろに並べる
  const nextPosition = (await maxCardPosition(notebookId)) + 1;
  // 保存中に別の操作で単語が消えていたら、全部を取り消す（一部だけ保存しない）
  await db.transaction(async (tx) => {
    for (const { id, data } of updates) {
      single(
        await tx
          .update(cardsTable)
          .set({ data })
          .where(and(eq(cardsTable.id, id), eq(cardsTable.notebookId, notebookId)))
          .returning({ id: cardsTable.id }),
      );
    }
    for (const [index, data] of newCards.entries()) {
      await tx.insert(cardsTable).values({ notebookId, data, position: nextPosition + index });
    }
  });

  return {};
}

// 全カードのデータを取得し、変換関数を適用してまとめて保存するヘルパー。
// 列の追加・変更に伴うデータ移行はすべてこの形で行う
async function migrateAllCards(
  notebookId: string,
  newColumns: string[],
  transform: (data: CardData) => CardData,
) {
  const cards = await db
    .select({ id: cardsTable.id, data: cardsTable.data })
    .from(cardsTable)
    .where(eq(cardsTable.notebookId, notebookId));

  await batch([
    db.update(notebooksTable).set({ columns: newColumns }).where(eq(notebooksTable.id, notebookId)),
    ...cards.map((card) => {
      const data = transform(normalizeCardData(card.data));
      return db.update(cardsTable).set({ data }).where(eq(cardsTable.id, card.id));
    }),
  ]);
}

// 単語帳の末尾に列（意味・発音などの列）を1つ追加する。
// 新設列は既存カードのどのデータにも存在しないだけなので、移行は不要
// （表ではキー無し＝空欄として表示される）
export async function addNotebookColumn(
  notebookId: string,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  const parsedName = parseColumnName(formData.get("name") ?? "");

  if (!parsedName.success) {
    return { error: parsedName.error };
  }
  const name = parsedName.data;

  const columns = await loadColumns(notebookId);

  if (columns.includes(name)) {
    return { error: "同じ名前の列がすでにあります。" };
  }

  await updateNotebook(notebookId, { columns: [...columns, name] });

  return {};
}

// 単語帳の列名を変更する。1列目（見出し語）はラベルの変更のみで済むが、
// 2列目以降は既存カードのcellsオブジェクトのキー名も
// 古い列名→新しい列名へ一括で付け替えないと、値が宙に浮いて表示されなくなる
export async function renameNotebookColumn(
  notebookId: string,
  columnIndex: number,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  const parsedName = parseColumnName(formData.get("name") ?? "");

  if (!parsedName.success) {
    return { error: parsedName.error };
  }
  const newName = parsedName.data;

  const columns = await loadColumns(notebookId);
  const oldName = columns[columnIndex];

  if (oldName === undefined) {
    return { error: "指定された列が見つかりません。" };
  }
  if (newName === oldName) {
    return {};
  }
  if (columns.includes(newName)) {
    return { error: "同じ名前の列がすでにあります。" };
  }

  const newColumns = columns.map((column, index) => (index === columnIndex ? newName : column));

  if (columnIndex === 0) {
    // 見出し語列はラベルの変更のみ（card.data.headはキーではなく固定フィールドのため移行不要）
    await updateNotebook(notebookId, { columns: newColumns });
  } else {
    await migrateAllCards(notebookId, newColumns, (data) => {
      const rows = data.rows.map((row) => {
        if (!(oldName in row)) return row;
        const { [oldName]: value, ...rest } = row;
        return { ...rest, [newName]: value };
      });
      return { ...data, rows };
    });
  }

  return {};
}

// 単語帳の列（見出し語列以外）を削除する。見出し語列は構造上削除不可。
// 既存カードのcellsから該当キーも取り除く
// 表の列を長押ししたまま動かして並べ替える。列の値は列名で持っているので、カードのデータは書き換えなくてよい。
// 先頭の見出し語の列（カードの表面）は動かさず、ほかの列だけを、見出し語の列より後ろで並べ替える
export async function moveNotebookColumn(
  notebookId: string,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  const move = parseMove({ from: formData.get("from"), insertAt: formData.get("insertAt") });
  if (!move.success) return { error: move.error };
  const { from, insertAt } = move.data;

  const columns = await loadColumns(notebookId);
  if (from < 1 || from >= columns.length || insertAt < 1 || insertAt > columns.length) {
    return { error: "並べ替えの位置が正しくありません。" };
  }

  await updateNotebook(notebookId, { columns: moveToInsertionPoint(columns, from, insertAt) });
  return {};
}

export async function deleteNotebookColumn(notebookId: string, columnIndex: number) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  const columns = await loadColumns(notebookId);
  const name = columns[columnIndex];

  // 見出し語列（0番目）は削除不可。存在しない列指定は何もしない
  if (columnIndex <= 0 || name === undefined) {
    return;
  }

  const newColumns = columns.filter((_, index) => index !== columnIndex);

  await migrateAllCards(notebookId, newColumns, (data) => {
    const rows = data.rows.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([key]) => key !== name)),
    );
    return { ...data, rows };
  });
}

// 単語帳内の単語を1件、削除する
// 表の行（単語）を長押ししたまま動かして並べ替える。from 番目の単語（cardId で照合する）を insertAt 番目の間へ動かし、
// 並びの順に position を振り直す。並べ替えている間に単語が増減して並びが変わっていたら、何もしない
export async function moveCard(notebookId: string, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  const move = parseMove({ from: formData.get("from"), insertAt: formData.get("insertAt") });
  if (!move.success) return { error: move.error };
  const { from, insertAt } = move.data;

  const cards = await db
    .select({ id: cardsTable.id, position: cardsTable.position })
    .from(cardsTable)
    .where(eq(cardsTable.notebookId, notebookId))
    .orderBy(asc(cardsTable.position));
  if (cards[from]?.id !== formData.get("cardId") || insertAt > cards.length) {
    return { error: "単語の並びが変わっています。ページを再読み込みしてください。" };
  }

  const ordered = moveToInsertionPoint(cards, from, insertAt);
  await batch(
    ordered
      .map((card, position) => ({ ...card, newPosition: position }))
      .filter((card) => card.position !== card.newPosition)
      .map((card) =>
        db.update(cardsTable).set({ position: card.newPosition }).where(eq(cardsTable.id, card.id)),
      ),
  );
  return {};
}

export async function deleteCard(cardId: string, notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  single(
    await db
      .delete(cardsTable)
      .where(and(eq(cardsTable.id, cardId), eq(cardsTable.notebookId, notebookId)))
      .returning({ id: cardsTable.id }),
  );
}

// 単語帳の公開・非公開を切り替える。公開中は /share/[notebookId] からログイン無しで閲覧できる。作成者のみ実行可能
export async function toggleNotebookPublic(notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");

  const notebook = await findOwnNotebook(notebookId, user.id, { isPublic: true });
  await updateNotebook(notebookId, { isPublic: !notebook.isPublic });
}

// 全体共有の掲載と、ログインユーザーへの編集許可を作成者が設定する
export async function updateNotebookCommunitySharing(
  notebookId: string,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "owner");

  const settings = parseCommunitySharingSettings({
    isCommunityShared: formData.get("isCommunityShared"),
    allowCommunityEdits: formData.get("allowCommunityEdits"),
  });
  if (!settings.success) return { error: settings.error };

  const notebook = await findOwnNotebook(notebookId, user.id, {
    isCommunityShared: true,
    communitySharedAt: true,
    favorite: true,
  });
  const communitySharedAt = settings.data.isCommunityShared
    ? notebook.isCommunityShared && notebook.communitySharedAt
      ? notebook.communitySharedAt
      : new Date()
    : null;

  await batch([
    db
      .update(notebooksTable)
      .set({ ...settings.data, communitySharedAt })
      .where(and(eq(notebooksTable.id, notebookId), eq(notebooksTable.userId, user.id))),
    setCommunityFavorite(notebookId, user.id, settings.data.isCommunityShared && notebook.favorite),
  ]);
  return {};
}

// 単語の★を付け外しする。付けるときだけ starCount を+1し、外してもstarCountは減らさない。
// ★・回数はユーザーごとに独立しているため、共同編集者同士で付け外ししても互いに影響しない
export async function toggleStar(cardId: string, notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  await requireCard(cardId, notebookId);

  const progress = await db.query.cardProgress.findFirst({
    where: and(eq(cardProgress.cardId, cardId), eq(cardProgress.userId, user.id)),
    columns: { starred: true },
  });
  const starred = progress?.starred ?? false;

  await upsertCardProgress(
    { cardId, userId: user.id, starred: true, starCount: 1 },
    starred ? { starred: false } : { starred: true, starCount: sql`${cardProgress.starCount} + 1` },
  );

  // 通常の暗記学習（全件）は並び順・件数が変わらないので再検証してよい
  // 復習モード（★のみ）は外した瞬間にカードが抜けて表示中のインデックスがずれるため、セッション中は再検証せず、次回開いたときのDB取得だけに反映させる
}

// 単語帳の表の★。押すたびに★を付けた状態にして回数を+1する（付いていても外さない）。
// ★を外すときは回数の修正（setStarCount / resetStar）で0に戻す
export async function addStar(cardId: string, notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  await requireCard(cardId, notebookId);

  await upsertCardProgress(
    { cardId, userId: user.id, starred: true, starCount: 1 },
    { starred: true, starCount: sql`${cardProgress.starCount} + 1` },
  );
}

// 誤ってクリックした場合などに、★の回数を手動で書き換える
// 0にした場合は「一度も★を付けていない」状態と矛盾しないよう、starredも自動でfalseに戻す
export async function setStarCount(cardId: string, notebookId: string, formData: FormData) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  await requireCard(cardId, notebookId);

  const starCount = parseStarCount(formData.get("count"));

  await upsertCardProgress(
    { cardId, userId: user.id, starCount },
    starCount === 0 ? { starCount: 0, starred: false } : { starCount },
  );
}

// ★の回数・付け外し状態をまとめて未使用の状態（0・未付与）に戻す
export async function resetStar(cardId: string, notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  await requireCard(cardId, notebookId);

  await upsertCardProgress(
    { cardId, userId: user.id, starCount: 0, starred: false },
    { starCount: 0, starred: false },
  );
}

// 単語帳内の全カードの★（回数・付け外し状態）を一括でリセットする（自分の進捗のみ）
export async function resetAllStars(notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");

  await db
    .update(cardProgress)
    .set({ starCount: 0, starred: false })
    .where(
      and(
        eq(cardProgress.userId, user.id),
        inArray(
          cardProgress.cardId,
          db
            .select({ id: cardsTable.id })
            .from(cardsTable)
            .where(eq(cardsTable.notebookId, notebookId)),
        ),
      ),
    );
}

// 暗記学習モード（/study, /review）でカードが1枚表示されるたびに呼び、表示回数を+1する
// ★の付け外しとは異なりカードの抽出条件（starred）を変えないため、復習モード（/review）を再検証しても表示中のカード構成はズレない
// mode は学習カレンダーで「暗記学習」と「★の復習」を分けて数えるためのもの
export async function incrementViewCount(
  cardId: string,
  notebookId: string,
  mode: "study" | "review",
) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  await requireCard(cardId, notebookId);

  await upsertCardProgress(
    { cardId, userId: user.id, viewCount: 1 },
    { viewCount: sql`${cardProgress.viewCount} + 1` },
  );
  await recordStudyEvent(user.id, {
    eventType: mode === "review" ? "card_review" : "card_study",
    itemId: cardId,
    deckId: notebookId,
  });
}

// 単語帳クイズで1問答えるたびに呼び、学習カレンダー用に記録する
export async function recordCardQuizAnswer(cardId: string, notebookId: string) {
  const user = await requireUser();
  await requireNotebookRole(notebookId, user.id, "member");
  await requireCard(cardId, notebookId);

  await recordStudyEvent(user.id, { eventType: "card_quiz", itemId: cardId, deckId: notebookId });
}
