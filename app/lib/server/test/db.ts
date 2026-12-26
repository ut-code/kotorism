import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { and, eq, getTableColumns, isNull } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

import { db } from "@/lib/server/db/index.server";
import { orThrow } from "@/lib/server/db/rows.server";
import { cards, notebookShares, notebooks, users } from "@/lib/server/db/schema";

// drizzle/*.sql を古い順に、テスト用の DB へ当てる
export async function applyMigrations() {
  for (const name of readdirSync(migrationsDir).sort()) {
    if (name.endsWith(".sql")) await runMigration(name);
  }
}

async function runMigration(name: string) {
  const sql = readFileSync(path.join(migrationsDir, name), "utf8");
  for (const statement of sql.split("--> statement-breakpoint")) {
    if (statement.trim()) await db.run(statement);
  }
}

const migrationsDir = path.join(process.cwd(), "drizzle");

let sequence = 0;
const nextId = (prefix: string) => `${prefix}_${(sequence += 1)}`;

export function createUser() {
  const id = nextId("user");
  return db
    .insert(users)
    .values({ id, name: id, email: `${id}@example.test` })
    .returning()
    .get();
}

export function createNotebook(
  ownerId: string,
  overrides: {
    isPublic?: boolean;
    isCommunityShared?: boolean;
    allowCommunityEdits?: boolean;
    language?: string | null;
  } = {},
) {
  return db
    .insert(notebooks)
    .values({
      title: "テスト用の単語帳",
      columns: ["見出し語", "意味"],
      userId: ownerId,
      ...overrides,
    })
    .returning()
    .get();
}

export function createCard(notebookId: string, head: string, position = 0) {
  return db
    .insert(cards)
    .values({ notebookId, position, data: { head, rows: [{ 意味: `${head}の意味` }] } })
    .returning()
    .get();
}

export function addEditor(notebookId: string, userId: string) {
  return db.insert(notebookShares).values({ notebookId, userId }).returning().get();
}

// action が throw する redirect(Response)から、遷移先を取り出す
export async function redirectLocation(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
  } catch (error) {
    if (error instanceof Response && error.status >= 300 && error.status < 400) {
      return error.headers.get("Location");
    }
    throw error;
  }
  return null;
}

type AnyTable = SQLiteTable & { $inferSelect: Record<string, unknown> };

// テスト用: 列名と値の組を、すべて一致する条件にする
function matching<T extends AnyTable>(table: T, values: Partial<T["$inferSelect"]>) {
  const columns = getTableColumns(table) as Record<string, SQLiteColumn>;
  return and(
    ...Object.entries(values).map(([key, value]) =>
      value === null ? isNull(columns[key]) : eq(columns[key], value),
    ),
  );
}

export function countRows<T extends AnyTable>(table: T, values: Partial<T["$inferSelect"]> = {}) {
  return db.$count(table, matching(table, values));
}

export async function getRow<T extends AnyTable>(
  table: T,
  values: Partial<T["$inferSelect"]>,
): Promise<T["$inferSelect"]> {
  return orThrow(
    await db.select().from(table).where(matching(table, values)).get(),
  ) as T["$inferSelect"];
}

export function getRows<T extends AnyTable>(table: T, values: Partial<T["$inferSelect"]>) {
  return db.select().from(table).where(matching(table, values)) as Promise<T["$inferSelect"][]>;
}
