import { describe, expect, it } from "bun:test";

import { passwordAuthEnabled } from "./password-auth";

describe("passwordAuthEnabled", () => {
  it("PASSWORD_SIGNUP が true のときだけパスワードでの登録を許す", () => {
    expect(passwordAuthEnabled({ PASSWORD_SIGNUP: "true" })).toBe(true);
    expect(passwordAuthEnabled({ PASSWORD_SIGNUP: "1" })).toBe(false);
    expect(passwordAuthEnabled({})).toBe(false);
  });
});
