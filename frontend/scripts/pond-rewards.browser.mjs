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
assert.ok(fixture.loginEmail, "Requires the web-login reward fixture");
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
  const headers = { Authorization: `Bearer ${session.accessToken}` };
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
  assert.equal(daily.pendingCoins, 20);
  assert.equal(daily.coinBalance, null);
  checks.push(
    "A normal dashboard visit banks real login coins without opening the pond or adopting",
  );

  response = checkInResponse();
  await page.reload();
  assert.equal((await (await response).json()).newLoginCoins, 0);
  assert.equal((await readPond()).pendingLoginCoins, 20);
  checks.push("Reloading cannot duplicate today's web-login reward");

  await page.goto(`${origin}/student/pond`);
  await page
    .getByText(labels.pendingLoginCoins.replace("{{coins}}", "20"), {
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
  await page.getByRole("tab", { name: labels.tabs.earn, exact: true }).click();
  const state = await readPond();
  assert.equal(state.dolphin.coinBalance, 20);
  assert.equal(
    state.recentEntries.filter((e) => e.sourceType === "checkin").length,
    1,
  );
  checks.push("Adoption transfers the saved login reward exactly once");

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
    "/student/ai",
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
    "Earning copy matches the new rules, games are clearly deferred, and both widths fit",
  );
  await writeFile(
    `${output}/rewards-browser-report.json`,
    JSON.stringify({ checks }, null, 2),
  );
  console.log(
    `PASS: ${checks.length} real web-login reward and earning UI checks`,
  );
} finally {
  await browser.close();
}
