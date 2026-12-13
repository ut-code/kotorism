import { expect, test } from "@playwright/test";

import { createNotebook } from "./helpers";

test("全体共有した単語帳が一覧に表示され、編集を許可すると編集ページへ進める", async ({ page }) => {
  const title = `全体共有の確認 ${Date.now()}`;
  const notebookUrl = await createNotebook(page, title);

  await page.getByRole("button", { name: "共有", exact: true }).click();
  await page.getByRole("checkbox", { name: "全体共有する" }).check();
  await page.getByRole("checkbox", { name: "ログインユーザーが共有元を編集できる" }).check();
  await page.getByRole("button", { name: "全体共有の設定を保存" }).click();
  await expect(page.getByRole("status")).toHaveText("設定を保存しました。");

  await page.goto("/community-notebooks");
  const sharedNotebook = page.getByRole("link", { name: new RegExp(title) });
  await expect(sharedNotebook).toContainText("ログインユーザー編集可");
  await sharedNotebook.click();
  await page.getByRole("link", { name: "編集する" }).click();

  await expect(page).toHaveURL(notebookUrl);
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
});
