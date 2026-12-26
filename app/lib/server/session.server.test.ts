import { beforeEach, describe, expect, it, vi } from "bun:test";

import { auth } from "@/lib/server/auth.server";
import { runWithRequest } from "@/lib/server/request-context.server";

import { getCurrentUser, redirectIfLoggedIn, requireUser } from "./session.server";

vi.mock("@/lib/server/auth.server", () => ({ auth: { api: { getSession: vi.fn() } } }));

const getSession = vi.mocked(auth.api.getSession);
const user = { id: "u1", name: "u1" };

const inRequest = <T>(url: string, run: () => Promise<T>) =>
  runWithRequest(new Request(url, { headers: { cookie: "session=1" } }), run);

async function redirectOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof Response) return error.headers.get("Location");
    throw error;
  }
}

beforeEach(() => {
  getSession.mockReset();
});

describe("getCurrentUser", () => {
  it("リクエストの Cookie でセッションを1回だけ引き、同じリクエストの中では使い回す", async () => {
    getSession.mockResolvedValue({ user } as never);
    await inRequest("https://example.com/", async () => {
      expect(await getCurrentUser()).toEqual(user as never);
      expect(await getCurrentUser()).toEqual(user as never);
    });
    expect(getSession).toHaveBeenCalledTimes(1);
    const [options] = getSession.mock.calls[0] as unknown as [{ headers: Headers }];
    expect(options.headers.get("cookie")).toBe("session=1");
  });

  it("セッションが無ければ null", async () => {
    getSession.mockResolvedValue(null as never);
    expect(await inRequest("https://example.com/", () => getCurrentUser())).toBeNull();
  });
});

describe("requireUser", () => {
  it("ログインしていれば、そのユーザーを返す", async () => {
    getSession.mockResolvedValue({ user } as never);
    expect(await inRequest("https://example.com/", () => requireUser())).toEqual(user as never);
  });

  it("ログインしていなければ、元のパスを付けて /login へ送る", async () => {
    getSession.mockResolvedValue(null as never);
    expect(
      await redirectOf(() =>
        inRequest("https://example.com/my-notebooks/n1?tab=quiz", () => requireUser()),
      ),
    ).toBe("/login?redirect=%2Fmy-notebooks%2Fn1%3Ftab%3Dquiz");
  });
});

describe("redirectIfLoggedIn", () => {
  it("ログイン済みなら /my-notebooks へ送り、そうでなければ何もしない", async () => {
    getSession.mockResolvedValue({ user } as never);
    expect(
      await redirectOf(() => inRequest("https://example.com/login", () => redirectIfLoggedIn())),
    ).toBe("/my-notebooks");
    getSession.mockResolvedValue(null as never);
    expect(
      await redirectOf(() => inRequest("https://example.com/login", () => redirectIfLoggedIn())),
    ).toBeNull();
  });
});
