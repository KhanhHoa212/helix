// Requires the disposable Helix.PondAcceptance --verify --serve fixture and Vite :5178.
// Real HTTP, real PostgreSQL; no API interception and no shared student is modified.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5178";
const output = "artifacts/pond-live";
await mkdir(output, { recursive: true });
const fixture = JSON.parse(await readFile(`${output}/fixture.json`, "utf8"));
assert.match(fixture.schema, /^helix_pond_verify_[0-9a-f]{32}$/);
assert.equal(fixture.api, "http://127.0.0.1:5258");
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
).pond;
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "vi"),
  );
  const login = await context.request.post(`${origin}/api/auth/login`, {
    data: { email: fixture.loginEmail, password: fixture.password },
  });
  assert.equal(login.status(), 200);
  const session = await login.json();
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const post = async (endpoint, data) => {
    const r = await context.request.post(
      `${origin}/api/student/pond/${endpoint}`,
      { headers, data },
    );
    assert.equal(r.status(), 200, endpoint);
    return r.json();
  };
  const read = async () => {
    const r = await context.request.get(`${origin}/api/student/pond`, {
      headers,
    });
    assert.equal(r.status(), 200);
    return r.json();
  };
  await post("check-in");
  let before = await read();
  if (!before.dolphin)
    before = await post("adopt", { species: "bottlenose", name: "Meal test" });
  assert.equal(before.dolphin.weightGrams, 5000);
  const page = await context.newPage();
  const errors = [],
    feeds = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.url().endsWith("/pond/feed")) feeds.push(request);
  });
  await page.goto(`${origin}/student/pond`);
  await page.locator('[data-shop-item="fish_snack"]').waitFor();
  const card = page.locator('[data-shop-item="fish_snack"]');
  await card.getByRole("spinbutton").fill("1");
  const purchase = page.waitForResponse(
    (r) => r.url().endsWith("/pond/buy") && r.request().method() === "POST",
  );
  const started = Date.now();
  await card.getByRole("button", { name: /Mua/ }).click();
  assert.equal((await purchase).status(), 200);
  const purchaseMs = Date.now() - started;
  await page.waitForFunction(
    () =>
      document.querySelector('[data-shop-item="fish_snack"] input')?.value ===
      "1",
  );
  const stocked = await read();
  assert.equal(stocked.dolphin.weightGrams, before.dolphin.weightGrams);
  assert.equal(stocked.items.find((i) => i.key === "fish_snack").quantity, 1);
  const locker = page.getByRole("group", { name: labels.locker.title });
  await locker.scrollIntoViewIfNeeded();
  await locker
    .getByRole("button")
    .first()
    .evaluate((button) => {
      button.click();
      button.click();
      button.click();
    });
  assert.equal(
    await page.locator("[data-pond-food]").count(),
    1,
    "inventory limits the burst to one portion",
  );
  assert.equal(feeds.length, 0, "dropping does not send a feed command");
  await page.screenshot({ path: `${output}/falling-food-live.png` });
  await page.waitForFunction(
    () => document.querySelectorAll("[data-pond-food]").length === 0,
    { timeout: 60000 },
  );
  const start = Date.now();
  let after;
  do {
    after = await read();
    if (after.items.find((i) => i.key === "fish_snack").quantity === 0) break;
    assert.ok(Date.now() - start < 60000);
    await page.waitForTimeout(250);
  } while (true);
  assert.equal(feeds.length, 1);
  assert.ok(after.dolphin.weightGrams > before.dolphin.weightGrams);
  assert.equal(
    after.dolphin.coinBalance,
    stocked.dolphin.coinBalance,
    "feeding cannot mint or spend coins",
  );
  assert.equal(
    await page
      .locator("[data-sonner-toast]")
      .filter({ hasText: /Cá tăng|dinh dưỡng|Đã cho/ })
      .count(),
    0,
  );
  await page.reload();
  await page.locator("[data-pond-scene]").waitFor();
  const persisted = await read();
  assert.equal(persisted.dolphin.weightGrams, after.dolphin.weightGrams);
  assert.equal(persisted.items.find((i) => i.key === "fish_snack").quantity, 0);
  assert.deepEqual(errors, []);
  await writeFile(
    `${output}/feeding-browser-report.json`,
    JSON.stringify(
      {
        realApi: true,
        realPostgreSql: true,
        apiInterception: false,
        purchaseMs,
        portions: feeds.length,
        beforeGrams: before.dolphin.weightGrams,
        afterGrams: after.dolphin.weightGrams,
        persisted: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS real purchase + one collision-driven feeds + persisted stock/weight + no feeding toast",
  );
  await context.close();
} finally {
  await browser.close();
}
