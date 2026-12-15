import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

async function countLogs(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open("ryo-learning");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("logs")) return resolve(0);
          const c = db.transaction("logs").objectStore("logs").count();
          c.onsuccess = () => resolve(c.result);
        };
      }),
  );
}

test.describe("スマートフォン", () => {
  test("ホーム：横スクロールが出ず、下部タブとクイック検索がある", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("start-study")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "メインメニュー" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByLabel("用語検索").fill("減価償却");
    await page.getByLabel("用語検索").press("Enter");
    await expect(page).toHaveURL(/\/dictionary\?q=/);
    await expect(page.getByTestId("search-results")).toContainText("減価償却");
  });

  test("暗記カード：めくって自己評価すると記録が保存され、再読込後も残る", async ({ page }) => {
    await page.goto("/study/run?mode=type&type=flashcard");
    const card = page.getByTestId("flashcard");
    await expect(card).toBeVisible();
    await expect(page.getByText("1/")).toBeVisible();
    await card.click();
    await page.locator('[data-grade="3"]').click();
    await expect(page.getByText(/^2\//)).toBeVisible();
    await page.getByTestId("flashcard").click();
    await page.locator('[data-grade="1"]').click();
    await expect(page.getByText(/^3\//)).toBeVisible();
    expect(await countLogs(page)).toBe(2);
    await page.reload();
    expect(await countLogs(page)).toBe(2);
    // 中断した学習は「前回の続き」から再開できる
    await page.goto("/");
    await expect(page.getByTestId("start-study")).toContainText("前回の続き");
    await page.getByTestId("start-study").click();
    await expect(page.getByText(/^3\//)).toBeVisible();
  });

  test("仕訳問題：入力して採点すると正解表が出る", async ({ page }) => {
    await page.goto("/study/run?mode=type&type=journal");
    const accounts = page.getByLabel("勘定科目");
    await expect(accounts.first()).toBeVisible();
    const rows = await accounts.count();
    expect(rows).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 2; i++) {
      await accounts.nth(i).selectOption({ index: 1 });
      await page.getByLabel("金額").nth(i).fill("10000");
      // 簿記3級の仕訳は消費税区分の欄がない
      if (await page.getByLabel("消費税区分").count()) await page.getByLabel("消費税区分").nth(i).selectOption({ index: 1 });
    }
    await page.getByRole("button", { name: "採点する" }).click();
    await expect(page.getByText(/部分点 \d+%/)).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await page.locator("[data-grade]").first().click();
    await expect(page.getByText(/^2\//)).toBeVisible();
    expect(await countLogs(page)).toBe(1);
  });

  test("数値問題：日本語表記で回答でき、正解と差が表示される", async ({ page }) => {
    await page.goto("/study/run?mode=type&type=numeric");
    const input = page.locator('input[inputmode="decimal"]');
    await expect(input).toBeVisible();
    await input.fill("1万");
    await page.getByRole("button", { name: "回答" }).click();
    await expect(page.getByText(/正解：/)).toBeVisible();
    await expect(page.getByRole("group", { name: "理解度" })).toBeVisible();
  });

  test("目標・通知の設定が保存され、カレンダー登録ファイルを作れる", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("radio", { name: "20問" }).click();
    await page.getByLabel("復習通知の時刻").fill("21:15");
    // 端末保存（IndexedDB）は非同期のため、書き込み完了を待ってから再読込する
    await page.getByLabel("復習通知の時刻").blur();
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByRole("radio", { name: "20問" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByLabel("復習通知の時刻")).toHaveValue("21:15");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /カレンダーに登録/ }).click();
    const ics = readFileSync((await (await dl).path())!, "utf8");
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).toContain("T211500");
  });

  test("バックアップの書き出しと復元", async ({ page, browser }) => {
    await page.goto("/study/run?mode=type&type=flashcard");
    await page.getByTestId("flashcard").click();
    await page.locator('[data-grade="4"]').click();
    await expect(page.getByText(/^2\//)).toBeVisible();
    await page.goto("/settings");
    const dl = page.waitForEvent("download");
    await page.getByTestId("export").click();
    const file = (await (await dl).path())!;
    expect(JSON.parse(readFileSync(file, "utf8")).data.logs).toHaveLength(1);

    const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p2 = await other.newPage();
    await p2.goto("/settings");
    await p2.getByTestId("import-file").setInputFiles(file);
    await expect(p2.getByText(/復元しました：学習記録 1 件追加/)).toBeVisible();
    expect(await countLogs(p2)).toBe(1);
    await other.close();
  });

  test("ログイン画面：サーバー未設定時はローカルモードを案内する", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("ローカルモードで動作しています")).toBeVisible();
    await page.getByRole("button", { name: "学習をはじめる" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("AI未設定時は外部APIを呼ばず、AIアプリ連携（追加料金なし）を使う", async ({ page, request }) => {
    const s = await request.get("/api/ai/status");
    expect((await s.json()).configured).toBe(false);
    const r = await request.post("/api/ai/tutor", { data: {}, headers: { origin: "http://127.0.0.1:3100", "sec-fetch-site": "same-origin" } });
    expect(r.status()).toBe(503);
    const x = await request.post("/api/ai/tutor", { data: {}, headers: { origin: "https://evil.example.net", "sec-fetch-site": "cross-site" } });
    expect(x.status()).toBe(403);
    await page.goto("/practice");
    await page.getByRole("link").filter({ hasText: "扶養" }).first().click();
    // API未設定時は、契約中の Claude / ChatGPT アプリへ質問文を渡す（追加料金なし）
    await expect(page.getByTestId("handoff-mode")).toBeVisible();
    await expect(page.getByRole("button", { name: "AIに評価してもらう" })).toHaveCount(0);
    await page.getByLabel("あなたの説明").fill("所得税では給与収入が一定額以下なら配偶者控除の対象になります。");
    const claude = page.getByRole("link", { name: "Claudeで開く" });
    await expect(claude).toHaveAttribute("href", /^https:\/\/claude\.ai\/new/);
    await expect(page.getByRole("link", { name: "ChatGPTで開く" })).toHaveAttribute("href", /^https:\/\/chatgpt\.com\//);
    await page.getByRole("button", { name: "質問文を表示" }).click();
    await expect(page.getByLabel("質問文")).toHaveValue(/配偶者控除の対象になります/);
    await page.getByRole("button", { name: "模範解答で自己採点" }).click();
    await expect(page.getByRole("group", { name: "理解度" })).toBeVisible();
  });

  test("AIアプリ連携：用語の質問文を作り、貼り付けた教材案を確認待ちに登録できる", async ({ page }) => {
    await page.goto("/dictionary");
    await page.getByRole("link").filter({ hasText: "減価償却" }).first().click();
    await expect(page.getByTestId("handoff-mode")).toBeVisible();
    await page.getByRole("button", { name: "もっとやさしく" }).click();
    await expect(page.getByRole("link", { name: "Claudeで開く" })).toHaveAttribute("href", /claude\.ai\/new\?q=/);

    await page.goto("/manage");
    await page.getByRole("tab", { name: "AI教材生成" }).click();
    await page.getByLabel("テーマ").fill("役員給与の基本");
    await page.getByRole("button", { name: /依頼文を作る/ }).click();
    await expect(page.getByTestId("ai-handoff")).toBeVisible();
    const item = {
      term: "E2E連携テスト用語", reading: "いーつーいー", summary: "連携テスト用の定義です。", detail: "連携テスト用の詳しい解説です。".repeat(3),
      purpose: "目的です。", example: "例：100万円の場合。", usage: "決算で使います。", pitfalls: "注意点です。", related: [], sources: [],
      fiscalYear: null, level: 1, uncertain: [],
      question: { type: "truefalse", prompt: "E2E連携テスト用語は定義どおりである。", explanation: "そのとおりです。", answerText: "", answerBool: true, choices: [] },
    };
    await page.getByLabel(/AIの回答を貼り付け/).fill("```json\n" + JSON.stringify({ items: [item] }) + "\n```");
    await page.getByRole("button", { name: "確認待ちに登録" }).click();
    await expect(page.getByText(/1件の教材案を確認待ちに追加しました/)).toBeVisible();
    await expect(page.getByText(/AIアプリで作成：役員給与の基本/)).toBeVisible();
  });

  test("目標達成後に「もう1セット」で続けられ、生命保険は別枠で模擬テストができる", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("radio", { name: "50問" })).toBeVisible();
    await page.getByRole("radio", { name: "5問" }).click();
    await page.waitForTimeout(300);
    // 暗記カードで5問解いて今日の目標を達成する
    await page.goto("/study/run?mode=type&type=flashcard");
    for (let i = 1; i <= 5; i++) {
      await expect(page.getByText(new RegExp(`^${i}/`))).toBeVisible();
      await page.getByTestId("flashcard").click();
      await page.locator('[data-grade="3"]').click();
    }
    await expect(page.getByTestId("session-done")).toBeVisible();
    await expect(page.getByTestId("one-more")).toBeVisible();
    await page.goto("/");
    await expect(page.getByTestId("start-study")).toContainText("もう1セット（5問）");
    await page.goto("/study/run?mode=auto");
    await expect(page.getByText(/今日の目標（5問）は達成済み/)).toBeVisible();
    await page.getByTestId("one-more").click();
    await expect(page.getByText(/^1\/5/)).toBeVisible();

    await page.goto("/study");
    await expect(page.getByTestId("exam-lifeins")).toBeVisible();
    await expect(page.getByTestId("exam-taxplan")).toBeVisible();
    await expect(page.getByTestId("exam-boki3")).toBeVisible();
    await page.getByTestId("exam-lifeins").getByRole("link", { name: /模擬テスト（30問）/ }).click();
    await expect(page.getByText(/^1\/30/)).toBeVisible();
  });

  test("簿記3級の仕訳問題は消費税区分なしで入力・採点できる", async ({ page }) => {
    await page.goto("/study/run?mode=term&term=b3-genkin");
    await expect(page.getByText(/残高より3,000円少なかった/)).toBeVisible();
    await expect(page.getByLabel("消費税区分")).toHaveCount(0);
    const accounts = page.getByLabel("勘定科目");
    const amounts = page.getByLabel("金額");
    await accounts.nth(0).selectOption("現金過不足");
    await amounts.nth(0).fill("3000");
    await accounts.nth(1).selectOption("現金");
    await amounts.nth(1).fill("3000");
    await page.getByRole("button", { name: "採点する" }).click();
    await expect(page.getByText(/正解/).first()).toBeVisible();
  });

  test("ふりがな：難しい言葉に読みが付き、自分で読みを追加・非表示にできる", async ({ page }) => {
    await page.goto("/settings");
    const box = page.getByTestId("furigana-settings");
    await expect(box.locator("rt", { hasText: "あんぶん" })).toBeVisible();
    await page.getByLabel("読みを追加する言葉").fill("算入");
    await page.getByLabel("読み", { exact: true }).fill("サンニュウ");
    await box.getByRole("button", { name: "追加" }).click();
    await expect(box.getByText("「算入（さんにゅう）」を追加しました。")).toBeVisible();
    await expect(box.locator("p rt", { hasText: "さんにゅう" })).toBeVisible();
    await box.getByRole("radio", { name: "なし" }).click();
    await expect(box.locator("p rt")).toHaveCount(0);
    await box.getByRole("radio", { name: "最初の1回" }).click();
    await page.goto("/term/li-shikumi");
    await expect(page.locator("rt").first()).toBeVisible();
  });

  test("セキュリティヘッダー", async ({ request }) => {
    const r = await request.get("/");
    const h = r.headers();
    expect(h["content-security-policy"]).toContain("default-src 'self'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect((await request.get("/api/cron/news")).status()).toBe(401);
  });

  test("オフライン：一度開いた画面で学習・辞典が使え、記録が保存される", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload(); // SW の管理下に入る
    await page.goto("/dictionary");
    await expect(page.getByLabel("用語を検索")).toBeVisible();
    await page.goto("/study/run?mode=type&type=flashcard");
    await expect(page.getByTestId("flashcard")).toBeVisible();
    await page.goto("/");
    await context.setOffline(true);
    await expect(page.getByRole("status")).toContainText("オフライン");
    await page.goto("/study/run?mode=type&type=flashcard");
    await page.getByTestId("flashcard").click();
    await page.locator('[data-grade="3"]').click();
    await expect(page.getByText(/^2\//)).toBeVisible();
    expect(await countLogs(page)).toBe(1);
    await page.goto("/dictionary");
    await page.getByLabel("用語を検索").fill("仕訳");
    await expect(page.getByTestId("search-results")).toBeVisible();
    await context.setOffline(false);
  });

  test("教材の追加：個人情報は拒否し、正しい内容は保存して辞典に出る", async ({ page }) => {
    await page.goto("/manage/edit");
    await page.getByLabel("用語", { exact: true }).fill("テスト勘定");
    await page.getByLabel("読み仮名（ひらがな）").fill("てすとかんじょう");
    await page.getByLabel("簡潔な定義").fill("E2E テスト用の勘定科目です。連絡先 090-1234-5678");
    for (const l of ["詳しい解説", "制度の目的", "具体的な金額例（架空の数字で）", "実務での使用場面", "間違えやすいポイント"]) await page.getByLabel(l).fill(`${l}の説明文です。`);
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByText(/電話番号|個人情報|マイナンバー/).first()).toBeVisible();
    await page.getByLabel("簡潔な定義").fill("E2E テスト用の勘定科目です。");
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page).toHaveURL(/\/term\/my-/);
    await expect(page.getByRole("heading", { name: "テスト勘定" })).toBeVisible();
    await page.goto("/dictionary?q=てすとかんじょう");
    await expect(page.getByTestId("search-results")).toContainText("テスト勘定");
  });
});
