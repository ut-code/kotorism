import { eq } from "drizzle-orm";

import { db } from "@/lib/server/db/index.server";
import { users } from "@/lib/server/db/schema";
import { parseDisplayName } from "@/lib/shared/display-name-schema";

export async function updateDisplayName(userId: string, input: unknown) {
  const parsed = parseDisplayName(input);
  if (parsed.success) {
    await db.update(users).set({ name: parsed.data }).where(eq(users.id, userId));
  }
  return parsed;
}
