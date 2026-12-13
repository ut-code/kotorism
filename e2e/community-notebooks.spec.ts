import { expect, test } from "@playwright/test";

import { createNotebook } from "./helpers";

test("全体共有を検索・絞り込み、お気に入りからすばやく開ける", async ({ page, browser }) => {
  const suffix = Date.now();
  const title = `全体共有の確認 ${suffix}`;
  const notebookUrl = await createNotebook(page, title);

  await page.getByLabel("入力補助の言語").selectOption("french");
  await page.getByRole("button", { name: "共有", exact: true }).click();
  await page.getByRole("checkbox", { name: "全体共有する" }).check();
  await page.getByRole("checkbox", { name: "ログインユーザーが共有元を編集できる" }).check();
  await page.getByRole("button", { name: "全体共有の設定を保存" }).click();
  await expect(page.getByRole("status")).toHaveText("設定を保存しました。");

  const newerTitle = `新着順の確認 ${suffix}`;
  const newerNotebookUrl = await createNotebook(page, newerTitle);
  const newerShareUrl = newerNotebookUrl.replace("/my-notebooks/", "/share/");
  await page.getByLabel("入力補助の言語").selectOption("german");
  await page.getByRole("button", { name: "共有", exact: true }).click();
  await page.getByRole("checkbox", { name: "全体共有する" }).check();
  await page.getByRole("button", { name: "全体共有の設定を保存" }).click();
  await expect(page.getByRole("status")).toHaveText("設定を保存しました。");

  const privateTitle = `非共有のお気に入り ${suffix}`;
  await createNotebook(page, privateTitle);
  await page.goto("/my-notebooks");
  const ownNotebookRow = page.locator("li").filter({ hasText: privateTitle });
  await ownNotebookRow.getByRole("button", { name: "お気に入りに追加" }).click();
  await expect(ownNotebookRow.getByRole("button", { name: "お気に入りから外す" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.goto("/community-notebooks");
  await page.getByRole("searchbox", { name: "単語帳名で検索" }).fill(title);
  await page.getByRole("combobox", { name: "言語" }).selectOption("french");
  await page.getByRole("button", { name: "絞り込む" }).click();

  let sharedNotebook = page.getByRole("link", { name: new RegExp(title) });
  await expect(sharedNotebook).toContainText("ログインユーザー編集可");
  await expect(sharedNotebook).toContainText("フランス語");
  await page.getByRole("button", { name: "お気に入りに追加" }).click();
  await expect(page.getByRole("button", { name: "お気に入りから外す" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.goto("/community-notebooks");
  await page.getByRole("combobox", { name: "並び順" }).selectOption("popular");
  await page.getByRole("button", { name: "絞り込む" }).click();
  const listedNotebooks = page.locator("main ul").getByRole("link");
  await expect(listedNotebooks.first()).toContainText(title);
  await expect(listedNotebooks.first()).toContainText("お気に入り 1件");

  await page.getByRole("combobox", { name: "並び順" }).selectOption("newest");
  await page.getByRole("button", { name: "絞り込む" }).click();
  await expect(listedNotebooks.first()).toContainText(newerTitle);

  await page.goto("/my-notebooks");
  await page.getByRole("link", { name: "お気に入り一覧" }).click();
  await expect(page).toHaveURL(/\/my-notebooks\/favorites$/);
  sharedNotebook = page.getByRole("link", { name: new RegExp(title) });
  await expect(sharedNotebook).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(privateTitle) })).toBeVisible();

  const otherContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const otherPage = await otherContext.newPage();
    await otherPage.goto("/login");
    const otherUser = `e2e_community_${suffix}`;
    const registration = await otherPage.request.post("/api/auth/sign-up/email", {
      headers: { Origin: new URL(otherPage.url()).origin },
      data: {
        name: otherUser,
        email: `${otherUser}@example.test`,
        password: "password-1234",
      },
    });
    expect(registration.ok()).toBe(true);
    await otherPage.goto("/community-notebooks");
    await expect(otherPage.getByRole("link", { name: new RegExp(title) })).toBeVisible();
    await otherPage.goto("/my-notebooks/favorites");
    await expect(otherPage.getByText("お気に入りはまだありません。")).toBeVisible();

    await otherPage.goto("/community-notebooks");
    await otherPage.getByRole("link", { name: new RegExp(newerTitle) }).click();
    await expect(otherPage.getByText("共有された単語帳（閲覧専用）")).toBeVisible();
    await otherPage.getByRole("button", { name: "自分の単語帳にコピー" }).click();
    const copyTitle = `${newerTitle}（コピー）`;
    await expect(otherPage).toHaveURL(/\/my-notebooks\/[^/?]+$/);
    await expect(otherPage.getByRole("button", { name: copyTitle })).toBeVisible();
    const copiedTable = otherPage.getByRole("table").first();
    await copiedTable.getByRole("button", { name: "表に単語を追加" }).click();
    await copiedTable.getByRole("textbox", { name: "見出し語" }).fill("copy-only");
    await copiedTable.getByRole("textbox", { name: "意味" }).fill("手元だけ");
    await otherPage.keyboard.press("Enter");
    await expect(copiedTable.getByRole("cell", { name: "copy-only", exact: true })).toBeVisible();

    await otherPage.goto(newerShareUrl);
    await expect(otherPage.getByRole("heading", { name: newerTitle })).toBeVisible();
    await expect(otherPage.getByText("まだ単語がありません。")).toBeVisible();
  } finally {
    await otherContext.close();
  }

  const sharedFavoriteRow = page.locator("main li").filter({ hasText: title });
  await sharedFavoriteRow.getByRole("button", { name: "お気に入りから外す" }).click();
  await expect(sharedFavoriteRow).toHaveCount(0);
  await expect(page.getByRole("link", { name: new RegExp(privateTitle) })).toBeVisible();

  await page.goto("/community-notebooks");
  sharedNotebook = page.getByRole("link", { name: new RegExp(title) });
  await sharedNotebook.click();
  await page.getByRole("link", { name: "編集する" }).click();

  await expect(page).toHaveURL(notebookUrl);
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
});
