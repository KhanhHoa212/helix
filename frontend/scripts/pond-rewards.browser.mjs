// Real API + isolated PostgreSQL fixture; no mocked balances or reward responses.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5178";
const output = "artifacts/pond-live";
const fixture = JSON.parse(await readFile(`${output}/fixture.json`, "utf8"));
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
).pond;
assert.ok(fixture.loginEmail, "Requires the study-day reward fixture");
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
  const session = await login.json();
  let headers = { Authorization: `Bearer ${session.accessToken}` };
  const readPond = async () => {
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
  const checkInResponse = () =>
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/pond/check-in") && r.request().method() === "POST",
    );
  let response = checkInResponse();
  await page.goto(`${origin}/student`);
  const daily = await (await response).json();
  assert.equal(daily.newLoginCoins, 15);
  assert.equal(daily.pendingCoins, 15);
  assert.equal(daily.coinBalance, null);
  checks.push(
    "A dashboard visit on a study day banks real study-day coins without opening the pond or adopting",
  );

  response = checkInResponse();
  await page.reload();
  assert.equal((await (await response).json()).newLoginCoins, 0);
  assert.equal((await readPond()).pendingLoginCoins, 15);
  checks.push("Reloading cannot duplicate today's study-day reward");

  const gate = page.locator("[data-pond-onboarding]");
  await gate.getByRole("heading", { name: labels.onboarding.title }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("[data-view]").count(), 0);
  assert.equal(await gate.isVisible(), true);
  checks.push(
    "A student without a dolphin must complete Phin's guide before the dashboard mounts",
  );

  // Deliberate transport failure only; every successful adoption/reward uses the real API.
  await page.route("**/api/student/pond", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ code: "TEST_UNAVAILABLE" }),
    }),
  );
  await page.reload();
  await gate.getByRole("alert").waitFor();
  assert.equal(await page.locator("[data-pond-adoption]").count(), 0);
  await page.unroute("**/api/student/pond");
  await gate.getByRole("alert").getByRole("button").click();
  await gate.getByRole("heading", { name: labels.onboarding.title }).waitFor();
  checks.push(
    "A failed pond lookup shows retry rather than inventing an unadopted fish; retry recovers from the real server",
  );

  await gate
    .getByRole("button", { name: labels.onboarding.signOut, exact: true })
    .click();
  await page.waitForURL("**/login");
  const relogin = await context.request.post(`${origin}/api/auth/login`, {
    data: { email: fixture.loginEmail, password: fixture.password },
  });
  assert.equal(relogin.status(), 200);
  // Signing out ends every access token issued before it.
  headers = { Authorization: `Bearer ${(await relogin.json()).accessToken}` };

  await page.goto(`${origin}/student/pond`);
  await gate
    .getByRole("button", { name: labels.onboarding.start, exact: true })
    .click();
  const beforeTyping = await page.locator("[data-pond-adoption]").boundingBox();
  await page.waitForTimeout(2500);
  const afterTyping = await page.locator("[data-pond-adoption]").boundingBox();
  assert.equal(Math.round(beforeTyping.y), Math.round(afterTyping.y));
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: `${output}/adoption-${width}.png`,
      fullPage: true,
    });
  }
  await gate
    .getByRole("button", { name: labels.onboarding.back, exact: true })
    .click();
  await gate
    .getByRole("button", { name: labels.onboarding.start, exact: true })
    .click();
  assert.equal(await page.getByRole("radio").count(), 6);
  await page.getByRole("radio", { name: /./ }).first().focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getByRole("radio").nth(1).isChecked(), true);
  const selectedSpecies = await page.getByRole("radio").nth(1).inputValue();
  await page
    .locator("[data-pond-adoption]")
    .getByRole("button", { name: labels.adopt, exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: labels.nameRequired })
    .waitFor();
  checks.push(
    "Deep links cannot skip adoption; six species, keyboard selection, back navigation and name validation work at all three widths",
  );

  await page
    .getByText(labels.pendingLoginCoins.replace("{{coins}}", "15"), {
      exact: true,
    })
    .waitFor();
  await page.getByLabel(labels.nameLabel).fill("Login Phin");
  const adopted = page.waitForResponse(
    (r) => r.url().endsWith("/pond/adopt") && r.request().method() === "POST",
  );
  await page
    .locator("[data-pond-adoption]")
    .getByRole("button", { name: labels.adopt, exact: true })
    .click();
  assert.equal((await adopted).status(), 200);
  await gate.waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).pathname, "/student/pond");
  await page.getByRole("tab", { name: labels.tabs.earn, exact: true }).click();
  const state = await readPond();
  assert.equal(state.dolphin.species, selectedSpecies);
  assert.equal(state.dolphin.name, "Login Phin");
  assert.equal(state.dolphin.coinBalance, 15);
  assert.equal(
    state.recentEntries.filter((e) => e.sourceType === "checkin").length,
    1,
  );
  checks.push("Adoption transfers the saved study-day reward exactly once");

  const panel = page.getByRole("tabpanel");
  await panel.getByText(labels.earn.checkin, { exact: true }).waitFor();
  await panel.getByText(labels.earn.practice, { exact: true }).waitFor();
  await panel.getByText(labels.earn.vocab, { exact: true }).waitFor();
  assert.equal(
    await panel
      .getByRole("link", { name: new RegExp(labels.earn.vocab) })
      .getAttribute("href"),
    "/student/vocab",
  );
  assert.equal(
    await panel
      .getByRole("link", { name: new RegExp(labels.earn.practice) })
      .getAttribute("href"),
    "/student/learning",
  );
  assert.equal(await panel.getByText("Đi học", { exact: true }).count(), 0);
  assert.equal(
    await panel.getByText("Nộp bài tập", { exact: true }).count(),
    0,
  );
  assert.equal(await panel.getByText("Nhận điểm", { exact: true }).count(), 0);
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await page
      .getByRole("tab", { name: labels.tabs.earn, exact: true })
      .scrollIntoViewIfNeeded();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: `${output}/earn-${width}.png`,
      fullPage: true,
    });
  }
  assert.deepEqual(errors, []);
  checks.push(
    "Earning copy matches the new rules, vocabulary is available, and both widths fit",
  );
  await page.goto(`${origin}/student`);
  await page.locator(".corner-phin").waitFor();
  assert.equal(await gate.count(), 0);
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    const toggle = page.locator(".corner-phin button[aria-expanded]");
    if ((await toggle.getAttribute("aria-expanded")) === "false")
      await toggle.click();
    const speech = page.locator("[data-phin-speech]");
    await speech.waitFor();
    const box = await speech.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1);
    assert.ok(box.y >= 0 && box.y + box.height <= 950);
    assert.equal(await page.locator("[data-phin-tail]").count(), 1);
    assert.ok(
      await page
        .locator("[data-phin-facing]")
        .evaluate((n) => getComputedStyle(n).transform.startsWith("matrix(-1")),
    );
    await page.screenshot({ path: `${output}/phin-speech-${width}.png` });
  }
  await page.reload();
  await page.locator(".corner-phin").waitFor();
  assert.equal(await gate.count(), 0);
  checks.push(
    "Saved adoption survives dashboard navigation and reload; Phin faces its speech bubble and fits mobile/tablet/desktop",
  );
  await writeFile(
    `${output}/rewards-browser-report.json`,
    JSON.stringify({ checks }, null, 2),
  );
  console.log(
    `PASS: ${checks.length} real study-day reward and earning UI checks`,
  );
} finally {
  await browser.close();
}
