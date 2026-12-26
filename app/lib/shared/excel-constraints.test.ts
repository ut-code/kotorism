import { describe, expect, it } from "bun:test";

import { EXCEL_UPLOAD_SIZE_ERROR, MAX_EXCEL_UPLOAD_SIZE } from "./excel-constraints";

describe("Excel の大きさの上限", () => {
  it("断るときのメッセージに、上限の大きさを書く", () => {
    expect(EXCEL_UPLOAD_SIZE_ERROR).toContain(`${MAX_EXCEL_UPLOAD_SIZE / 1024 / 1024} MB`);
  });
});
