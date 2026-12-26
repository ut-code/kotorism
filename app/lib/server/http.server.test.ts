import { describe, expect, it } from "bun:test";

import { RecordNotFoundError } from "./db/rows.server";
import { notFound } from "./http.server";

describe("見つからないときのエラー", () => {
  it("notFound は 404 の Not Found を投げる", async () => {
    const response = (() => {
      try {
        notFound();
      } catch (error) {
        return error as Response;
      }
    })();
    expect(response?.status).toBe(404);
    expect(await response?.text()).toBe("Not Found");
  });

  it("行が無いときのエラーには、そのことを書く", () => {
    expect(new RecordNotFoundError().message).toBe("Record not found");
  });
});
