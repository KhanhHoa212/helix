// Real authenticated API and disposable PostgreSQL schema; never reset a real student's dolphin.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5178";
const output = "artifacts/pond-live";
const fixture = JSON.parse(await readFile(`${output}/fixture.json`, "utf8"));
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
).pond;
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
    data: { email: fixture.loginEmail, password: fixture.password },
  });
  assert.equal(login.status(), 200);
  const auth = await login.json();
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const getPond = async () => {
    const r = await context.request.get(`${origin}/api/student/pond`, {
      headers,
    });
    assert.equal(r.status(), 200);
    return r.json();
  };
  const initial = await getPond();
  assert.ok(
    initial.dolphin,
    "Run the login reward browser check first to adopt this disposable student's dolphin",
  );
  if (initial.items.find((i) => i.key === "fish_snack").quantity < 1) {
    const stock = await context.request.post(`${origin}/api/student/pond/buy`, {
      headers,
      data: { itemKey: "fish_snack", quantity: 1 },
    });
    assert.equal(stock.status(), 200);
  }
  const before = await getPond();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const changeRequests = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/pond/change") && r.method() === "POST")
      changeRequests.push(r);
  });
  await page.goto(`${origin}/student/pond`);
  await page.locator("[data-pond-ranking]").waitFor();
  const rankBox = await page.locator("[data-pond-ranking]").boundingBox();
  const sceneBox = await page.locator("[data-pond-scene]").boundingBox();
  assert.ok(
    rankBox.y + rankBox.height <= sceneBox.y,
    "Ranking is above the pond",
  );
  await page
    .getByRole("link", { name: labels.ranking.open, exact: true })
    .click();
  await page.waitForURL("**/student/pond/leaderboard");
  const ranking = page.locator("[data-pond-leaderboard-page]");
  await ranking.locator("[data-ranking-podium]").waitFor();
  assert.equal(await ranking.locator("[data-podium-place]").count(), 3);
  assert.deepEqual(
    await ranking
      .locator("[data-podium-place]")
      .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.podiumPlace))),
    [2, 1, 3],
  );
  assert.equal(await ranking.locator("[data-ranking-list] > li").count(), 7);
  await ranking.locator("[data-ranking-outside]").waitFor();
  checks.push(
    "Header ranking link opens a separate top-ten page with a three-place podium, seven remaining rows and own rank",
  );
  await ranking
    .getByRole("link", { name: labels.ranking.back, exact: true })
    .click();
  await page.locator("[data-pond-scene]").waitFor();
  let dialog;

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page
      .getByRole("button", { name: labels.change.open, exact: true })
      .click();
    dialog = page.getByRole("dialog", {
      name: labels.change.title,
      exact: true,
    });
    await dialog.getByText(labels.change.body, { exact: true }).waitFor();
    const bounds = await dialog.boundingBox();
    assert.ok(
      bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= width + 1 &&
        bounds.y + bounds.height <= 901,
    );
    const outerScroll = await page.evaluate(() => scrollY);
    await dialog
      .getByRole("button", { name: labels.change.cancel, exact: true })
      .scrollIntoViewIfNeeded();
    assert.equal(
      await page.evaluate(() => scrollY),
      outerScroll,
      "Scrolling the form cannot move the page behind it",
    );
    await dialog.screenshot({ path: `${output}/change-${width}.png` });
    await dialog
      .getByRole("button", { name: labels.change.cancel, exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  assert.equal(changeRequests.length, 0);
  assert.equal((await getPond()).dolphin.species, before.dolphin.species);
  checks.push(
    "Change dialog fits three viewport widths, contains its scrolling, and cancelling sends no reset request",
  );

  await page
    .getByRole("button", { name: labels.change.open, exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: labels.change.title, exact: true });
  const species = before.dolphin.species === "orca" ? "pink" : "orca";
  await dialog.getByText(labels.species[species].name, { exact: true }).click();
  assert.equal(
    await dialog.locator(`input[type="radio"][value="${species}"]`).isChecked(),
    true,
  );
  await dialog.getByLabel(labels.nameLabel).fill("Reset Phin");
  const changed = page.waitForResponse(
    (r) => r.url().endsWith("/pond/change") && r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: labels.change.confirm, exact: true })
    .click();
  assert.equal((await changed).status(), 200);
  await dialog.waitFor({ state: "hidden" });
  await page.reload();
  await page.locator("[data-pond-scene]").waitFor();
  const after = await getPond();
  assert.equal(after.dolphin.species, species);
  assert.equal(after.dolphin.weightGrams, 5000);
  assert.equal(after.dolphin.growthLevel, 1);
  assert.equal(after.dolphin.storedNutritionGrams, 0);
  assert.equal(after.dolphin.coinBalance, before.dolphin.coinBalance);
  assert.equal(after.dolphin.coinsEarnedTotal, before.dolphin.coinsEarnedTotal);
  assert.equal(after.dolphin.adoptedAt, before.dolphin.adoptedAt);
  assert.equal(
    after.items.find((i) => i.key === "fish_snack").quantity,
    before.items.find((i) => i.key === "fish_snack").quantity,
  );
  assert.equal(
    after.recentEntries.filter((e) => e.sourceType === "change").length,
    1,
  );
  checks.push(
    "Confirmed change persists after reload: 5kg/level 1, same wallet, food, adoption history and one zero-coin change receipt",
  );

  await page
    .getByRole("button", { name: labels.change.open, exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: labels.change.title, exact: true });
  const feed = await context.request.post(`${origin}/api/student/pond/feed`, {
    headers,
    data: { itemKey: "fish_snack" },
  });
  assert.equal(feed.status(), 200);
  const stale = page.waitForResponse(
    (r) => r.url().endsWith("/pond/change") && r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: labels.change.confirm, exact: true })
    .click();
  assert.equal((await stale).status(), 409);
  await dialog.getByRole("alert").waitFor();
  await dialog
    .getByRole("button", { name: labels.change.reload, exact: true })
    .click();
  assert.equal((await getPond()).dolphin.species, species);
  assert.equal(
    (await getPond()).recentEntries.filter((e) => e.sourceType === "change")
      .length,
    1,
  );
  assert.deepEqual(errors, []);
  checks.push(
    "Stale change confirmation after another tab feeds is rejected and can refresh without losing the newer fish state",
  );

  await page
    .getByRole("button", { name: labels.change.open, exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: labels.change.title, exact: true });
  await page.route(
    "**/api/student/pond/change",
    async (route) => {
      const committed = await route.fetch();
      assert.equal(committed.status(), 200);
      await route.abort("failed"); // Commit really happened; only its response is lost.
    },
    { times: 1 },
  );
  await dialog
    .getByRole("button", { name: labels.change.confirm, exact: true })
    .click();
  await dialog.getByText(labels.change.recover, { exact: true }).waitFor();
  const committed = await getPond();
  const extraFood = await context.request.post(
    `${origin}/api/student/pond/buy`,
    { headers, data: { itemKey: "fish_snack", quantity: 1 } },
  );
  assert.equal(extraFood.status(), 200);
  const laterFeed = await context.request.post(
    `${origin}/api/student/pond/feed`,
    { headers, data: { itemKey: "fish_snack" } },
  );
  assert.equal(laterFeed.status(), 200);
  const laterGrowth = await getPond();
  assert.ok(laterGrowth.dolphin.weightGrams > committed.dolphin.weightGrams);
  const recovered = page.waitForResponse(
    (r) => r.url().endsWith("/pond/change") && r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: labels.change.confirm, exact: true })
    .click();
  assert.equal((await recovered).status(), 200);
  await dialog.waitFor({ state: "hidden" });
  const finalState = await getPond();
  assert.equal(finalState.dolphin.weightGrams, laterGrowth.dolphin.weightGrams);
  assert.equal(finalState.dolphin.coinBalance, laterGrowth.dolphin.coinBalance);
  assert.equal(
    finalState.recentEntries.filter((e) => e.sourceType === "change").length,
    2,
  );
  checks.push(
    "Lost response recovery reuses its request ID and preserves feeding done after the original server commit",
  );
  await writeFile(
    `${output}/change-browser-report.json`,
    JSON.stringify({ checks }, null, 2),
  );
  console.log(
    `PASS: ${checks.length} real species-change/ranking browser checks`,
  );
} finally {
  await browser.close();
}
