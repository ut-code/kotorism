import { getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import * as schema from "./schema";

const createDb = () => drizzle({ connection: { url: process.env.DATABASE_URL! }, schema });

// Dev mode re-evaluates modules on every change; reuse one client across HMR so connections do not pile up.
const globalForDb = globalThis as unknown as { db: ReturnType<typeof createDb> | undefined };

export const db = globalForDb.db ?? createDb();

if (process.env.NODE_ENV !== "production") globalForDb.db = db;

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

type BatchItem = Parameters<Db["batch"]>[0][number];

// Runs the statements atomically, like Prisma's $transaction([...]). db.batch rejects an empty list.
export async function batch(statements: BatchItem[]) {
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}

// Drizzle leaves column names unqualified in single-table queries, so a correlated subquery that
// refers to an outer column would resolve it against the inner table. Qualify such references.
export function outer(column: SQLiteColumn) {
  return sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;
}
