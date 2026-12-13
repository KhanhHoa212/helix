import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

// Synthetic display states only. The product always reads its real authenticated API.
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = "artifacts/pond-ranking-page";
await mkdir(output, { recursive: true });
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
).pond;
const equipment = {
  skin: "natural",
  background: "lagoon",
  hat: null,
  glasses: null,
  neck: null,
  back: null,
  effect: null,
  decor: [],
};
const species = [
  "bottlenose",
  "irrawaddy",
  "pink",
  "spinner",
  "hector",
  "orca",
];
const top = Array.from({ length: 10 }, (_, i) => ({
  rank: i + 1,
  isMe: false,
  studentName: `Học viên ${i + 1}`,
  dolphinName: i === 0 ? "Phin Đại Dương" : "Bạn đồng hành " + (i + 1),
  species: species[i % 6],
  stage: "adult",
  weightGrams: 160000 - i * 10000,
  storedNutritionGrams: i === 0 ? 5000 : 0,
  equipment: { ...equipment, hat: i === 0 ? "crown" : null },
  coinsEarnedTotal: 1000,
}));
const me = { ...top[9], rank: 12, isMe: true, dolphinName: "Cá của tôi" };
const dolphin = {
  id: 1,
  name: "Cá của tôi",
  species: "bottlenose",
  weightGrams: 5000,
  stage: "baby",
  coinBalance: 20,
  coinsEarnedTotal: 20,
  checkInStreak: 1,
  checkedInToday: true,
  adoptedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  equipment,
  hungry: false,
  dailyBurnGrams: 150,
  foodEfficiencyPercent: 90,
  growthLevel: 1,
  storedNutritionGrams: 0,
  upgradeAttempts: 0,
  feedingCycle: 0,
  diet: [],
};
const state = {
  dolphin,
  items: [],
  recentEntries: [],
  claimedRewards: [],
  species,
  totalDolphins: 12,
  decorSlots: 0,
  rank: 12,
};
const browser = await chromium.launch({ channel: "chrome", headless: true });
const checks = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    localStorage.setItem("helix.ui.language.v1", "vi");
    sessionStorage.setItem("helix_learning_profile_dismissed", "true");
  });
  const page = await context.newPage();
  let scenario = "ten";
  let authenticated = true;
  let boardRequests = 0;
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/auth/refresh")
      return route.fulfill({
        json: authenticated
          ? {
              isAuthenticated: true,
              accessToken: "ranking-fixture",
              user: {
                id: 1,
                email: "ranking@example.test",
                fullName: "Student Ranking",
                role: "Student",
                status: "Active",
              },
            }
          : { isAuthenticated: false },
      });
    if (path === "/api/learningprofiles/me")
      return route.fulfill({ json: { isCompleted: true } });
    if (path === "/api/student/pond") return route.fulfill({ json: state });
    if (path === "/api/student/pond/check-in")
      return route.fulfill({
        json: {
          newLoginCoins: 0,
          studiedToday: true,
          creditedCoins: 0,
          pendingCoins: 0,
          coinBalance: 20,
        },
      });
    if (path === "/api/student/pond/claim")
      return route.fulfill({ json: { added: [], totalAdded: 0, state } });
    if (path === "/api/student/pond/leaderboard") {
      boardRequests++;
      assert.equal(url.searchParams.get("take"), "10");
      if (scenario === "error")
        return route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
      const entries =
        scenario === "empty"
          ? []
          : scenario === "one"
            ? [{ ...top[0], isMe: true }]
            : top;
      return route.fulfill({
        json: {
          top: entries,
          me: entries.length ? (scenario === "one" ? entries[0] : me) : null,
          totalDolphins: entries.length ? 12 : 0,
        },
      });
    }
    return route.fulfill({
      status: 404,
      json: { title: "Optional fixture widget", status: 404 },
    });
  });
  await page.goto(`${origin}/student/pond`);
  const link = page.getByRole("link", {
    name: labels.ranking.open,
    exact: true,
  });
  await link.waitFor();
  assert.equal(
    await page
      .locator(
        ".pond-page [data-ranking-podium], .pond-page [data-ranking-list], .pond-page [data-pond-ranking] ol",
      )
      .count(),
    0,
  );
  assert.equal(
    boardRequests,
    0,
    "No leaderboard fetch is needed merely to show its link",
  );
  await link.click();
  await page.waitForURL("**/student/pond/leaderboard");
  const ranking = page.locator("[data-pond-leaderboard-page]");
  await ranking.locator("[data-ranking-podium]").waitFor();
  assert.deepEqual(
    await ranking
      .locator("[data-podium-place]")
      .evaluateAll((ns) => ns.map((n) => Number(n.dataset.podiumPlace))),
    [2, 1, 3],
  );
  assert.equal(await ranking.locator("[data-ranking-list] > li").count(), 7);
  assert.equal(
    await ranking.locator("[data-podium-place] svg.pond-dolphin").count(),
    3,
  );
  for (const place of [1, 2, 3])
    assert.ok(
      (await ranking.locator(`[data-podium-place="${place}"] svg`).count()) > 0,
      `Rank ${place} renders its dolphin`,
    );
  assert.match(
    await ranking.locator("[data-ranking-score]").nth(1).innerText(),
    /^165(?:[.,]0)?\s?kg$/,
  );
  await ranking.locator("[data-ranking-outside]").waitFor();
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    const podium = ranking.locator("[data-ranking-podium]");
    const one = await podium.locator('[data-podium-place="1"]').boundingBox();
    const two = await podium.locator('[data-podium-place="2"]').boundingBox();
    const three = await podium.locator('[data-podium-place="3"]').boundingBox();
    assert.ok(
      one.y < two.y && two.y < three.y,
      "Rank 1 is highest, then rank 2, then rank 3",
    );
    await page.screenshot({
      path: `${output}/top-ten-${width}.png`,
      fullPage: true,
    });
  }
  checks.push(
    "A single pond link opens a protected full page: three actual dolphins on a 2–1–3 podium and exactly seven remaining rows, fitting four widths",
  );
  await ranking
    .locator("[data-ranking-list] > li")
    .first()
    .getByRole("button")
    .click();
  assert.equal(
    await ranking
      .locator("[data-ranking-list] > li")
      .first()
      .getByRole("button")
      .getAttribute("aria-expanded"),
    "true",
  );
  await page.reload();
  await ranking.locator("[data-ranking-podium]").waitFor();
  const old = boardRequests;
  await ranking
    .getByRole("button", { name: labels.ranking.refresh, exact: true })
    .click();
  await page.waitForFunction(
    () =>
      !document.querySelector("[data-pond-leaderboard-page] header button")
        ?.disabled,
  );
  assert.ok(boardRequests > old);
  await ranking
    .getByRole("link", { name: labels.ranking.back, exact: true })
    .click();
  await page.locator("[data-pond-scene]").waitFor();
  checks.push(
    "Rows retain gear details; reload, refresh and the return-to-pond link work",
  );
  for (const variant of ["one", "empty", "error"]) {
    scenario = variant;
    await page.goto(`${origin}/student/pond/leaderboard`);
    if (variant === "one") {
      await ranking.locator("[data-ranking-podium]").waitFor();
      assert.equal(await ranking.locator("[data-ranking-score]").count(), 1);
      assert.equal(await ranking.locator("[data-ranking-list]").count(), 0);
      await page.screenshot({
        path: `${output}/one-dolphin.png`,
        fullPage: true,
      });
    } else if (variant === "empty") {
      await ranking
        .getByRole("heading", { name: labels.ranking.empty, exact: true })
        .waitFor();
      assert.equal(await ranking.locator("[data-podium-place]").count(), 0);
    } else {
      await ranking.getByRole("alert").waitFor();
      scenario = "ten";
      await ranking.getByRole("alert").getByRole("button").click();
      await ranking.locator("[data-ranking-podium]").waitFor();
    }
  }
  checks.push(
    "One owner, an empty board and a failed request all have honest states; retry restores the real page flow",
  );
  authenticated = false;
  await page.reload();
  await page.waitForURL("**/login");
  assert.equal(await ranking.count(), 0);
  checks.push("Unauthenticated direct visits redirect to login");
  assert.deepEqual(errors, []);
  await writeFile(`${output}/report.json`, JSON.stringify({ checks }, null, 2));
  console.log(`PASS: ${checks.length} ranking-page scenarios`);
} finally {
  await browser.close();
}
