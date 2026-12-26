import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { apiGet, apiPost } from "./api-client";

const fetchMock = vi.fn<typeof fetch>();
const realFetch = globalThis.fetch;

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as never;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("apiGet", () => {
  it("パラメータをクエリにして取得し、JSON を返す", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: 1 }));
    expect(await apiGet("/api/learn", { language: "french", q: "a b" })).toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledWith("/api/learn?language=french&q=a+b");
  });

  it("失敗したら、URL と状態コードを入れて投げる", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    await expect(apiGet("/api/learn", {})).rejects.toThrow("GET /api/learn failed: 404");
  });
});

describe("apiPost", () => {
  it("JSON を POST して、JSON を返す", async () => {
    fetchMock.mockResolvedValue(Response.json({ saved: true }));
    expect(await apiPost("/api/essay", { a: 1 })).toEqual({ saved: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/essay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"a":1}',
    });
  });

  it("失敗したら、URL と状態コードを入れて投げる", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 500 }));
    await expect(apiPost("/api/essay", {})).rejects.toThrow("POST /api/essay failed: 500");
  });
});
