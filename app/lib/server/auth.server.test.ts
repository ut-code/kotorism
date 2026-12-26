import { beforeAll, describe, expect, it, vi } from "bun:test";

import { accounts, sessions } from "@/lib/server/db/schema";
import { applyMigrations, createUser, getRow, getRows } from "@/lib/server/test/db";

// パスワード登録でセッションを作るため、auth.server を読み込む前に有効にしておく
vi.stubEnv("PASSWORD_SIGNUP", "true");
const { auth } = await import("@/lib/server/auth.server");

beforeAll(async () => {
  await applyMigrations();
});

describe("使わない個人情報を DB に保存しない", () => {
  it("セッションに IP アドレスと User-Agent を保存しない", async () => {
    const { user } = await auth.api.signUpEmail({
      body: { name: "taro", email: "taro@vocabook.local", password: "password-1234" },
      headers: new Headers({ "x-forwarded-for": "203.0.113.1", "user-agent": "Mozilla/5.0" }),
    });

    const saved = await getRows(sessions, { userId: user.id });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ ipAddress: null, userAgent: null });
  });

  it("OAuth のトークンは作成時も更新時も保存しない", async () => {
    const user = await createUser();
    const ctx = await auth.$context;
    const tokens = {
      accessToken: "ya29.xxx",
      refreshToken: "1//xxx",
      idToken: "eyJ.xxx",
      accessTokenExpiresAt: new Date(),
    };
    const account = await ctx.internalAdapter.createAccount({
      userId: user.id,
      providerId: "google",
      accountId: "1234567890",
      ...tokens,
    });
    await ctx.internalAdapter.updateAccount(account.id, tokens);

    expect(await getRow(accounts, { id: account.id })).toMatchObject({
      accessToken: null,
      refreshToken: null,
      idToken: null,
      accessTokenExpiresAt: null,
    });
  });
});

describe("認証の設定", () => {
  it("セッションを更新するときも、IP アドレスと User-Agent を消す", async () => {
    const hook = auth.options.databaseHooks?.session?.update?.before;
    expect(
      await hook?.({ ipAddress: "203.0.113.1", userAgent: "Mozilla/5.0", token: "t" } as never),
    ).toEqual({ data: { ipAddress: null, userAgent: null, token: "t" } });
  });

  it("IP アドレスを追跡しない", () => {
    expect(auth.options.advanced?.ipAddress?.disableIpTracking).toBe(true);
  });

  it("Google ログインは、環境変数のクライアント ID と秘密鍵を使い、無ければ空にする", () => {
    const google = auth.options.socialProviders?.google;
    expect(google?.clientId).toBe(process.env.GOOGLE_CLIENT_ID ?? "");
    expect(google?.clientSecret).toBe(process.env.GOOGLE_CLIENT_SECRET ?? "");
    expect(typeof google?.mapProfileToUser).toBe("function");
  });
});

describe("アカウントの保存のフック", () => {
  it.each(["create", "update"] as const)("%s でも OAuth のトークンを消す", async (when) => {
    const hook = auth.options.databaseHooks?.account?.[when]?.before;
    expect(
      await hook?.({
        accessToken: "a",
        refreshToken: "r",
        idToken: "i",
        providerId: "google",
      } as never),
    ).toEqual({
      data: {
        accessToken: null,
        refreshToken: null,
        idToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
        providerId: "google",
      },
    });
  });
});
