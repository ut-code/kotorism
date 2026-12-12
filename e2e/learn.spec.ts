import { expect, test } from "@playwright/test";

test.describe("学習教材", () => {
  test("言語の一覧から、各言語のセクション一覧に入れる", async ({ page }) => {
    await page.goto("/learn");
    await page
      .getByRole("link", { name: /中国語/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/learn\/chinese$/);
  });

  test("言語ごとの一覧から、言語一覧に戻れる", async ({ page }) => {
    await page.goto("/learn/french");
    await page.getByRole("link", { name: "言語一覧に戻る" }).click();
    await expect(page).toHaveURL(/\/learn$/);
  });

  test("各教材のページから、その言語の学習教材一覧に戻れる", async ({ page }) => {
    await page.goto("/learn/french/01");
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(page).toHaveURL(/\/learn\/french$/);
  });

  test("MDX で書かれたセクション(中国語 05)が描画される", async ({ page }) => {
    await page.goto("/learn/chinese/05");
    await expect(
      page.getByRole("heading", { level: 1, name: "文法クイズ", exact: true }),
    ).toBeVisible();
  });

  test("文法クイズの「出題する単元」は、チェックマークのない同じ高さの丸いチップで並ぶ", async ({
    page,
  }) => {
    await page.goto("/learn/french/05");
    await page.getByRole("button", { name: /^出題する単元/ }).click();
    const chips = page.locator("main").getByRole("checkbox");
    await expect(chips.first()).toBeVisible();
    const shapes = await chips.evaluateAll((elements) =>
      elements.map((chip) => ({
        height: Math.round(chip.getBoundingClientRect().height),
        round:
          parseFloat(getComputedStyle(chip).borderRadius) >=
          chip.getBoundingClientRect().height / 2,
        hasMark: chip.querySelector("input, svg") !== null,
      })),
    );
    expect(shapes.length).toBeGreaterThan(5);
    expect(new Set(shapes.map((s) => s.height)).size).toBe(1);
    expect(shapes.every((s) => s.round && !s.hasMark)).toBe(true);

    // チップを押すと選択を切り替えられる
    const negation = page.getByRole("checkbox", { name: /否定表現/ });
    await negation.uncheck();
    await expect(negation).not.toBeChecked();
    await negation.check();
    await expect(negation).toBeChecked();
  });

  test("演習を開いただけでは未着手のままで、結果画面まで進むと状態が変わる", async ({ page }) => {
    const card = page
      .locator(".group")
      .filter({ has: page.getByRole("link", { name: "文法クイズ（基本1）" }) });

    await page.goto("/learn/french/05");
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("未着手");

    await card.getByRole("link", { name: "文法クイズ（基本1）" }).click();
    await page.getByRole("button", { name: "練習を始める" }).click();
    await page.locator(".learn-content .flex.flex-col.gap-2 > button").first().click();
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("未着手");

    await card.getByRole("link", { name: "文法クイズ（基本1）" }).click();
    await page.getByRole("button", { name: "練習を始める" }).click();
    for (let question = 0; question < 10; question += 1) {
      await page.locator(".learn-content .flex.flex-col.gap-2 > button").first().click();
      await page
        .getByRole("button", { name: question === 9 ? "結果を見る" : "次の問題へ" })
        .click();
    }

    await expect(page.getByText("結果", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("取り組んだ");
  });

  test("翻訳は添削前は未着手のままで、添削後に状態が変わる", async ({ page }) => {
    const card = page.locator(".group").filter({
      has: page.getByRole("link", { name: "翻訳", exact: true }),
    });

    await page.route("**/api/translation", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }

      await route.fulfill({
        json: {
          submission: {
            id: "e2e-translation",
            language: "french",
            problemSource: "custom",
            direction: "fromJapanese",
            problemId: null,
            sourceText: "こんにちは",
            referenceTranslation: null,
            content: "Bonjour",
            feedback: { max: 10, score: 8, comment: "問題ありません。" },
            model: "e2e",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        },
      });
    });

    await page.goto("/learn/french");
    await expect(card).toContainText("未着手");
    await card.getByRole("link", { name: "翻訳", exact: true }).click();
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("未着手");

    await card.getByRole("link", { name: "翻訳", exact: true }).click();
    await page.getByRole("button", { name: "訳し始める" }).click();
    await page.getByPlaceholder("ここにフランス語で訳文を書いてください…").fill("Bonjour");
    const completionResponse = page.waitForResponse((response) => {
      if (response.url().endsWith("/api/learn") && response.request().method() === "POST") {
        return response.request().postDataJSON().intent === "completePractice";
      }
      return false;
    });
    await page.getByRole("button", { name: "AIに添削してもらう" }).click();
    expect((await completionResponse).ok()).toBe(true);
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("取り組んだ");
  });

  test("作文は添削前は未着手のままで、添削後に状態が変わる", async ({ page }) => {
    const card = page.locator(".group").filter({
      has: page.getByRole("link", { name: "作文", exact: true }),
    });

    await page.route("**/api/essay", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }

      await route.fulfill({
        json: {
          submission: {
            id: "e2e-essay",
            language: "french",
            topicSource: "custom",
            topicId: null,
            topicPrompt: "好きなことについて書いてください。",
            targetWordCount: 20,
            content: "Bonjour.",
            feedback: {
              vocabulary: { max: 5, score: 4, comment: "" },
              grammar: { max: 5, score: 4, comment: "" },
              structure: { max: 5, score: 4, comment: "" },
              content: { max: 5, score: 4, comment: "" },
              overallComment: "問題ありません。",
            },
            model: "e2e",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        },
      });
    });

    await page.goto("/learn/french");
    await expect(card).toContainText("未着手");
    await card.getByRole("link", { name: "作文", exact: true }).click();
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("未着手");

    await card.getByRole("link", { name: "作文", exact: true }).click();
    await page.getByRole("button", { name: "書き始める" }).click();
    await page.getByPlaceholder("ここにフランス語で作文を書いてください…").fill("Bonjour.");
    const completionResponse = page.waitForResponse((response) => {
      if (response.url().endsWith("/api/learn") && response.request().method() === "POST") {
        return response.request().postDataJSON().intent === "completePractice";
      }
      return false;
    });
    await page.getByRole("button", { name: "AIに添削してもらう" }).click();
    expect((await completionResponse).ok()).toBe(true);
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("取り組んだ");
  });

  test("表完成演習は誤答でも答え合わせ後に状態が変わる", async ({ page }) => {
    const card = page.locator(".group").filter({
      has: page.getByRole("link", { name: "人称代名詞・所有形容詞・冠詞・指示詞の表完成演習" }),
    });

    await page.goto("/learn/french/04");
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("未着手");

    await card
      .getByRole("link", { name: "人称代名詞・所有形容詞・冠詞・指示詞の表完成演習" })
      .click();
    await page.getByRole("textbox").first().fill("incorrect");
    const completionResponse = page.waitForResponse((response) => {
      if (response.url().endsWith("/api/learn") && response.request().method() === "POST") {
        return response.request().postDataJSON().intent === "completePractice";
      }
      return false;
    });
    await page.getByRole("button", { name: "答え合わせ" }).click();
    await expect(page.getByText(/正解:/).first()).toBeVisible();
    expect((await completionResponse).ok()).toBe(true);
    await page.getByRole("link", { name: "学習教材一覧に戻る" }).click();
    await expect(card).toContainText("取り組んだ");
  });

  test("TSX で書かれたセクション(フランス語 01)が描画される", async ({ page }) => {
    const response = await page.goto("/learn/french/01");
    expect(response?.status()).toBe(200);
    await expect(page.locator("main")).toBeVisible();
  });
});
