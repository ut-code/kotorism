import { describe, expect, it } from "bun:test";

import { getRequestPath, getRequestStore, runWithRequest } from "./request-context.server";

describe("getRequestStore", () => {
  it("リクエストの中では同じ Request を返し、外から呼ぶとエラーにする", () => {
    const request = new Request("https://example.com/");
    expect(runWithRequest(request, () => getRequestStore().request)).toBe(request);
    expect(() => getRequestStore()).toThrow("リクエストの外から呼ばれました");
  });
});

describe("getRequestPath", () => {
  const path = (url: string) => getRequestPath(new Request(url));

  it("パスとクエリを返す", () => {
    expect(path("https://example.com/my-notebooks?tab=quiz")).toBe("/my-notebooks?tab=quiz");
  });

  it("クライアント遷移のデータリクエストの URL を、通常の URL に戻す", () => {
    expect(path("https://example.com/learn.data?_routes=routes%2Flearn&x=1")).toBe("/learn?x=1");
    expect(path("https://example.com/_.data?_routes=root")).toBe("/");
    expect(path("https://example.com/a.data/b")).toBe("/a.data/b");
  });
});

describe("getRequestPath の細かい規則", () => {
  it("_.data は末尾にあるときだけ取り除く", () => {
    expect(getRequestPath(new Request("https://example.com/_.data/x"))).toBe("/_.data/x");
  });
});
