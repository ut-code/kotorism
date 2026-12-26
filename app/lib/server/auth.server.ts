import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { db } from "@/lib/server/db/index.server";
import * as schema from "@/lib/server/db/schema";
import { passwordAuthEnabled } from "@/lib/shared/password-auth";
import {
  googleProfileToUser,
  withoutClientInfo,
  withoutOAuthTokens,
} from "@/lib/shared/personal-data";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "sqlite",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: { enabled: passwordAuthEnabled(process.env) },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      mapProfileToUser: googleProfileToUser,
    },
  },
  // 使わない個人情報(トークン、IP アドレス、User-Agent)は保存しない。理由は lib/shared/personal-data.ts
  databaseHooks: {
    account: {
      create: { before: async (account) => ({ data: withoutOAuthTokens(account) }) },
      update: { before: async (account) => ({ data: withoutOAuthTokens(account) }) },
    },
    session: {
      create: { before: async (session) => ({ data: withoutClientInfo(session) }) },
      update: { before: async (session) => ({ data: withoutClientInfo(session) }) },
    },
  },
  advanced: { ipAddress: { disableIpTracking: true } },
});
