// Requires Helix.PondAcceptance --verify --serve and a Vite proxy to port 5258.
// No API interception: only the disposable schema's accounts and pond are modified.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5178";
const output = "artifacts/pond-live";
await mkdir(output, { recursive: true });
const fixture = JSON.parse(await readFile(`${output}/fixture.json`, "utf8"));
const locale = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
);
const labels = locale.pond;
const text = (template, values) =>
  template.replace(/{{(\w+)}}/g, (_, key) => values[key]);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const checks = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "vi"),
  );
  const login = await context.request.post(`${origin}/api/auth/login`, {
    data: { email: fixture.email, password: fixture.password },
  });
  assert.equal(login.status(), 200, "Real login must succeed");
  const session = await login.json();
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const getPond = async () => {
    const response = await context.request.get(`${origin}/api/student/pond`, {
      headers,
    });
    assert.equal(response.status(), 200);
    return response.json();
  };
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/student/pond?preview=1`);
  await page
    .getByRole("link", { name: labels.ranking.open, exact: true })
    .click();
  await page.waitForURL("**/student/pond/leaderboard");
  const rankingPage = page.locator("[data-pond-leaderboard-page]");
  await rankingPage.locator("[data-ranking-podium]").waitFor();
  assert.equal(await rankingPage.locator("[data-podium-place]").count(), 3);
  assert.equal(
    await rankingPage.locator("[data-ranking-list] > li").count(),
    7,
  );
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: `${output}/ranking-${width}.png`,
      fullPage: true,
    });
  }
  await rankingPage
    .getByRole("link", { name: labels.ranking.back, exact: true })
    .click();
  await page.locator("[data-pond-scene]").waitFor();
  await page.screenshot({ path: `${output}/ranking-header.png` });
  checks.push(
    "The compact ranking link opens a real top-ten page; the three-place podium fits mobile and desktop",
  );
  await page
    .getByRole("tab", { name: labels.tabs.wardrobe, exact: true })
    .click();
  assert.equal(
    await page.getByText(labels.previewBadge, { exact: true }).count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("button", { name: labels.previewCoins, exact: true })
      .count(),
    0,
  );
  const wardrobe = page.locator("[data-pond-wardrobe]");
  const decorations = wardrobe.locator(
    '[data-wardrobe-group="decor"] [data-wardrobe-item]',
  );
  assert.equal(await decorations.count(), 17);
  assert.equal(
    await wardrobe
      .locator('[data-wardrobe-group="decor"] [aria-pressed="true"]')
      .count(),
    17,
  );
  const kelp = wardrobe.locator('[data-wardrobe-item="kelp"]');
  let response = page.waitForResponse(
    (r) => r.url().endsWith("/pond/equip") && r.request().method() === "PUT",
  );
  await kelp.click();
  assert.equal((await response).status(), 200);
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-wardrobe-item="kelp"]')
        ?.getAttribute("aria-pressed") === "false",
  );
  await page.reload();
  await page
    .getByRole("tab", { name: labels.tabs.wardrobe, exact: true })
    .click();
  assert.equal(await kelp.getAttribute("aria-pressed"), "false");
  response = page.waitForResponse(
    (r) => r.url().endsWith("/pond/equip") && r.request().method() === "PUT",
  );
  await kelp.click();
  assert.equal((await response).status(), 200);
  assert.equal((await getPond()).dolphin.equipment.decor.length, 17);
  checks.push(
    "Real login/refresh and all 17 decorations; remove/re-equip persists after reload",
  );

  await page.getByRole("tab", { name: labels.tabs.shop, exact: true }).click();
  // Populate the vocabulary cache, then spend coins and revisit it through SPA links.
  await page.getByRole("tab", { name: labels.tabs.earn, exact: true }).click();
  await page.locator('a[href="/student/vocab"]').first().click();
  const vocabWallet = page.locator(
    'a[href="/student/pond"][aria-live="polite"]',
  );
  await vocabWallet.waitFor();
  await vocabWallet.click();
  await page.locator("[data-pond-scene]").waitFor();
  await page.getByRole("tab", { name: labels.tabs.shop, exact: true }).click();
  const shrimp = page.locator('[data-shop-item="shrimp"]');
  await shrimp.scrollIntoViewIfNeeded();
  const before = await getPond();
  const food = before.items.find((item) => item.key === "shrimp");
  await shrimp.getByRole("spinbutton").fill("3");
  const purchase = page.waitForResponse(
    (r) => r.url().endsWith("/pond/buy") && r.request().method() === "POST",
  );
  await shrimp
    .getByRole("button", {
      name: text(labels.purchase.buyManyLabel, {
        count: 3,
        item: labels.items.shrimp,
        price: food.price * 3,
      }),
      exact: true,
    })
    .click();
  assert.equal((await purchase).status(), 200);
  await page.waitForFunction(
    () =>
      document.querySelector('[data-shop-item="shrimp"] input')?.value === "1",
  );
  const after = await getPond();
  assert.equal(
    after.items.find((item) => item.key === "shrimp").quantity,
    food.quantity + 3,
  );
  assert.equal(
    after.dolphin.coinBalance,
    before.dolphin.coinBalance - food.price * 3,
  );
  assert.equal(
    after.dolphin.weightGrams,
    before.dolphin.weightGrams,
    "Buying food only stocks it",
  );
  assert.ok(await page.locator("[data-pond-shop-balance]").count());
  checks.push(
    "Live bulk purchase spends exact coins, stores food, resets quantity to one and shows shop balance",
  );
  await page.getByRole("tab", { name: labels.tabs.earn, exact: true }).click();
  await page.locator('a[href="/student/vocab"]').first().click();
  await vocabWallet.waitFor();
  assert.ok(
    (await vocabWallet.getAttribute("aria-label")).includes(
      String(after.dolphin.coinBalance),
    ),
    "Vocabulary wallet immediately reflects the real pond purchase",
  );
  await vocabWallet.click();
  await page.locator("[data-pond-scene]").waitFor();
  checks.push(
    "Vocabulary and pond share the exact server wallet across immediate SPA navigation after spending",
  );

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await page
      .getByRole("tab", { name: labels.tabs.wardrobe, exact: true })
      .click();
    await wardrobe.scrollIntoViewIfNeeded();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: `${output}/wardrobe-${width}.png`,
      fullPage: true,
    });
    await page
      .locator(".pond-tank")
      .screenshot({ path: `${output}/pond-${width}.png` });
  }
  checks.push(
    "Real inventory and all decor render without horizontal overflow at 375/768/1440px",
  );
  await page.setViewportSize({ width: 1440, height: 950 });
  await page
    .getByRole("tab", { name: labels.tabs.upgrade, exact: true })
    .click();
  await page
    .getByRole("button", { name: labels.upgrade.open, exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  const upgradeBefore = await getPond();
  const upgrade = page.waitForResponse(
    (r) => r.url().endsWith("/pond/upgrade") && r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: labels.upgrade.strike, exact: true })
    .click();
  const upgradeResponse = await upgrade;
  assert.equal(upgradeResponse.status(), 200);
  const result = await upgradeResponse.json();
  await dialog
    .getByText(
      result.outcome.success ? labels.upgrade.success : labels.upgrade.failure,
      { exact: true },
    )
    .waitFor();
  await dialog.screenshot({ path: `${output}/upgrade-result.png` });
  const persisted = await getPond();
  assert.equal(persisted.dolphin.growthLevel, result.outcome.toLevel);
  assert.equal(
    persisted.dolphin.upgradeAttempts,
    upgradeBefore.dolphin.upgradeAttempts + 1,
  );
  assert.equal(
    persisted.dolphin.weightGrams,
    upgradeBefore.dolphin.weightGrams,
  );
  for (const ingredient of upgradeBefore.nextUpgrade.ingredients) {
    assert.equal(
      persisted.items.find((item) => item.key === ingredient.itemKey).quantity,
      upgradeBefore.items.find((item) => item.key === ingredient.itemKey)
        .quantity - ingredient.quantity,
    );
  }
  await page.reload();
  await page
    .getByRole("tab", { name: labels.tabs.upgrade, exact: true })
    .waitFor();
  assert.equal((await getPond()).dolphin.growthLevel, result.outcome.toLevel);
  assert.deepEqual(errors, []);
  checks.push(
    "Cinematic real upgrade shows the server outcome and keeps level, weight and materials after reload",
  );
  await writeFile(
    `${output}/browser-report.json`,
    JSON.stringify(
      { realApi: true, apiInterception: false, checks, errors },
      null,
      2,
    ),
  );
  console.log(checks.join("\n"));
  await context.close();
} finally {
  await browser.close();
  const response = await fetch(`${fixture.api}/__pond-verification/finish`, {
    method: "POST",
    headers: { "X-Finish-Key": fixture.finishKey },
  });
  assert.equal(response.status, 200);
}
