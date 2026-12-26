// Applies Drizzle migrations at startup. Databases created by Prisma (before the switch to Drizzle)
// already have the baseline schema, so the baseline is recorded as applied instead of run.
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";

const LAST_PRISMA_MIGRATION = "20261213110000_backfill_owner_notebook_favorites";
const migrationsFolder = "./drizzle";

const client = createClient({ url: process.env.DATABASE_URL! });

async function tableExists(name: string) {
  const result = await client.execute({
    sql: "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
    args: [name],
  });
  return result.rows.length > 0;
}

async function baselinePrismaDatabase() {
  if (!(await tableExists("_prisma_migrations")) || (await tableExists("__drizzle_migrations"))) {
    return;
  }
  const applied = await client.execute({
    sql: "SELECT 1 FROM _prisma_migrations WHERE migration_name = ? AND finished_at IS NOT NULL",
    args: [LAST_PRISMA_MIGRATION],
  });
  if (applied.rows.length === 0) {
    throw new Error(
      `Prisma migration ${LAST_PRISMA_MIGRATION} is not applied. Deploy the last Prisma version first.`,
    );
  }
  const [baseline] = readMigrationFiles({ migrationsFolder });
  await client.batch([
    "CREATE TABLE __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)",
    {
      sql: "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
      args: [baseline.hash, baseline.folderMillis],
    },
  ]);
  console.log("Recorded the Drizzle baseline for a database created by Prisma.");
}

await baselinePrismaDatabase();
await migrate(drizzle({ client }), { migrationsFolder });
client.close();
