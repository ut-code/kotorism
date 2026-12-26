import { beforeAll, describe, expect, it, onTestFinished } from "bun:test";

import { eq, sql } from "drizzle-orm";
import { db, batch } from "@/lib/server/db/index.server";
import { users } from "@/lib/server/db/schema";
import { applyMigrations, createUser } from "@/lib/server/test/db";

beforeAll(async () => {
  await applyMigrations();
});

const rawCreatedAt = async (id: string) =>
  (await db.get<{ createdAt: string }>(sql`select createdAt from users where id = ${id}`))
    .createdAt;

describe("日時の列", () => {
  it("Prisma と同じく、+00:00 の付いた ISO 8601 の文字列で保存する", async () => {
    const user = await createUser();
    await db
      .update(users)
      .set({ createdAt: new Date("2026-10-06T13:15:12.870Z") })
      .where(eq(users.id, user.id));
    expect(await rawCreatedAt(user.id)).toBe("2026-10-06T13:15:12.870+00:00");
  });

  it("時差の書かれていない値は UTC として、書かれた値はそのまま読む", async () => {
    const originalTimeZone = process.env.TZ;
    process.env.TZ = "Asia/Tokyo";
    onTestFinished(() => {
      process.env.TZ = originalTimeZone;
    });
    const user = await createUser();
    for (const [stored, expected] of [
      ["2026-10-06T13:15:12.870", "2026-10-06T13:15:12.870Z"],
      ["2026-10-06T22:15:12.870+09:00", "2026-10-06T13:15:12.870Z"],
      ["2026-10-06T13:15:12.870Z", "2026-10-06T13:15:12.870Z"],
    ]) {
      await db.run(sql`update users set createdAt = ${stored} where id = ${user.id}`);
      const [row] = await db
        .select({ createdAt: users.createdAt })
        .from(users)
        .where(eq(users.id, user.id));
      expect(row.createdAt.toISOString()).toBe(expected);
    }
  });
});

describe("batch", () => {
  it("空のときは何もしない", async () => {
    await expect(batch([])).resolves.toBeUndefined();
  });
});
