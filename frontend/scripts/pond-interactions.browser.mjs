// Delayed HTTP fixtures exercise real buttons/physics without changing anyone's pond.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import {
  DEFAULT_EQUIPMENT,
  PREVIEW_ITEMS,
  SPECIES,
  UPGRADES,
} from "../src/features/student/pond/pondCatalog.ts";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const out = "artifacts/pond-interactions";
await mkdir(out, { recursive: true });
const { pond: labels } = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const checks = [];
const until = async (test, message, timeout = 30000) => {
  const start = Date.now();
  while (!(await test())) {
    assert.ok(Date.now() - start < timeout, message);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};
try {
  for (const reduced of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: reduced ? 390 : 1440, height: 1000 },
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    await installFixtures(context, "Student");
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "vi"),
    );
    const state = {
      dolphin: {
        id: 101,
        name: "Phin",
        species: "bottlenose",
        weightGrams: 5000,
        storedNutritionGrams: 0,
        stage: "baby",
        coinBalance: 99000,
        coinsEarnedTotal: 900,
        checkInStreak: 1,
        checkedInToday: true,
        adoptedAt: "2026-11-01T00:00:00Z",
        equipment: structuredClone(DEFAULT_EQUIPMENT),
        hungry: false,
        dailyBurnGrams: 0,
        foodEfficiencyPercent: 100,
        feedingCycle: 0,
        dietHistory: "",
      },
      species: [...SPECIES],
      items: structuredClone(PREVIEW_ITEMS).map((item) => ({
        ...item,
        quantity: item.category === "food" ? 8 : item.quantity,
      })),
      nextUpgrade: UPGRADES[0],
      recentEntries: [],
      rank: 1,
      totalDolphins: 1,
      claimedRewards: [],
      decorSlots: 17,
    };
    const requests = [],
      errors = [];
    let releaseBuy,
      releaseFeed,
      rejectFeed = false,
      capOnNext = false;
    const snapshot = () => structuredClone(state);
    await context.route("**/api/student/pond**", async (route) => {
      const endpoint = new URL(route.request().url()).pathname
        .split("/")
        .at(-1);
      requests.push(endpoint);
      if (endpoint === "buy") {
        const body = route.request().postDataJSON();
        if (body.itemKey === "sea_pearl")
          await new Promise((resolve) => {
            releaseBuy = resolve;
          });
        const item = state.items.find((item) => item.key === body.itemKey);
        item.quantity += body.quantity;
        state.dolphin.coinBalance -= item.price * body.quantity;
      }
      if (endpoint === "feed") {
        if (releaseFeed !== false)
          await new Promise((resolve) => {
            releaseFeed = resolve;
          });
        if (rejectFeed)
          return route.fulfill({
            status: 409,
            json: { code: "POND_ITEM_NOT_OWNED", message: "Not owned" },
          });
        const body = route.request().postDataJSON();
        state.items.find((item) => item.key === body.itemKey).quantity--;
        state.dolphin.weightGrams = capOnNext
          ? 20000
          : state.dolphin.weightGrams + 500;
        if (capOnNext)
          for (const item of state.items.filter((i) => i.category === "food"))
            item.growthGrams = 0;
      }
      const json =
        endpoint === "claim"
          ? { state: snapshot(), totalAdded: 0, added: [] }
          : endpoint === "check-in"
            ? {
                creditedCoins: 0,
                newLoginCoins: 0,
                studiedToday: true,
                pendingCoins: 0,
                coinBalance: state.dolphin.coinBalance,
                streak: 1,
                streakDay: 1,
              }
            : endpoint === "leaderboard"
              ? { top: [], me: null, totalDolphins: 1 }
              : endpoint === "ledger"
                ? { items: [], total: 0, page: 1, pageSize: 8 }
                : snapshot();
      return route.fulfill({ json });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/student/pond`);
    await page.locator("[data-pond-scene]").waitFor();
    assert.equal(
      await page
        .getByRole("link", { name: labels.games.title, exact: true })
        .getAttribute("href"),
      "/student/games",
    );
    assert.equal(
      await page
        .getByText(labels.dealsTitle.replace("{{percent}}", "30"), {
          exact: true,
        })
        .count(),
      0,
    );
    await until(() => requests.includes("claim"), "entry claim");
    await page
      .getByRole("button", { name: labels.categories.material, exact: true })
      .click();
    const buyPearl = page.getByRole("button", { name: /Mua Ngọc biển/ });
    await buyPearl.click();
    await until(() => !!releaseBuy, "purchase starts");
    assert.equal(
      await page
        .getByRole("button", { name: /Mua/ })
        .filter({ hasText: labels.buying })
        .count(),
      1,
      "only the purchased item spins",
    );
    const crystal = page.getByRole("button", { name: /Mua Tinh thạch/ });
    assert.equal(
      await crystal.isEnabled(),
      true,
      "other items stay interactive",
    );
    await crystal.click();
    assert.equal(
      requests.filter((r) => r === "buy").length,
      1,
      "writes queue instead of racing snapshots",
    );
    releaseBuy();
    await until(
      () => requests.filter((r) => r === "buy").length === 2,
      "second queued purchase starts",
    );
    await until(
      async () => (await page.locator('[aria-busy="true"]').count()) === 0,
      "purchase finishes",
    );
    assert.equal(
      requests.filter((r) => r === "claim").length,
      1,
      "materials make no extra bonus request",
    );
    assert.equal(
      await page.getByRole("spinbutton").first().inputValue(),
      "1",
      "purchase resets quantity",
    );
    checks.push(
      `${reduced ? "mobile/reduced" : "desktop"}: independent pending purchase, queued writes, no bonus call`,
    );

    const locker = page.getByRole("group", { name: labels.locker.title });
    await locker.scrollIntoViewIfNeeded();
    // Fire three genuine DOM click handlers in one frame, before any collision.
    await locker
      .getByRole("button")
      .first()
      .evaluate((button) => {
        button.click();
        button.click();
        button.click();
      });
    assert.equal(await page.locator("[data-pond-food]").count(), 3);
    assert.equal(
      requests.filter((r) => r === "feed").length,
      0,
      "dropping food does not call feed",
    );
    assert.equal(state.dolphin.weightGrams, 5000);
    await until(
      () => typeof releaseFeed === "function",
      "fish reaches food",
      45000,
    );
    assert.equal(
      state.dolphin.weightGrams,
      5000,
      "no growth until authenticated response",
    );
    const firstRelease = releaseFeed;
    releaseFeed = false;
    firstRelease();
    await until(
      () =>
        requests.filter((r) => r === "feed").length === 3 &&
        state.dolphin.weightGrams === 6500,
      "each collision consumes once",
      60000,
    );
    await until(
      async () => (await page.locator("[data-pond-food]").count()) === 0,
      "all portions eaten",
    );
    assert.equal(state.items.find((i) => i.key === "fish_snack").quantity, 5);
    assert.equal(
      await page
        .locator("[data-sonner-toast]")
        .filter({ hasText: /Cá tăng|dinh dưỡng|Đã cho/ })
        .count(),
      0,
      "no routine feeding toast",
    );
    assert.equal(
      requests.filter((r) => r === "claim").length,
      1,
      "feeding makes no bonus call",
    );
    checks.push(
      `${reduced ? "mobile/reduced" : "desktop"}: three physical drops, delayed authoritative growth, no double consume/toasts`,
    );

    // Uneaten food is never charged, even if the page is closed/reloaded.
    const feedsBefore = requests.filter((r) => r === "feed").length;
    await locker
      .getByRole("button")
      .first()
      .evaluate((button) => button.click());
    await page.reload();
    await page.locator("[data-pond-scene]").waitFor();
    assert.equal(requests.filter((r) => r === "feed").length, feedsBefore);
    assert.equal(state.items.find((i) => i.key === "fish_snack").quantity, 5);
    assert.equal(await page.locator("[data-pond-food]").count(), 0);
    checks.push("reload returns uneaten food to storage");

    if (reduced) {
      rejectFeed = true;
      const errorLocker = page.getByRole("group", {
        name: labels.locker.title,
      });
      await errorLocker.scrollIntoViewIfNeeded();
      await errorLocker
        .getByRole("button")
        .first()
        .evaluate((button) => {
          button.click();
          button.click();
          button.click();
        });
      await until(
        () => requests.filter((r) => r === "feed").length === feedsBefore + 1,
        "one failed meal",
        45000,
      );
      await until(
        async () => (await page.locator("[data-pond-food]").count()) === 0,
        "error returns remaining food",
      );
      await page.waitForTimeout(300);
      assert.equal(
        requests.filter((r) => r === "feed").length,
        feedsBefore + 1,
        "failure stops the queued meals",
      );
      assert.equal(state.items.find((i) => i.key === "fish_snack").quantity, 5);
      rejectFeed = false;
      checks.push(
        "failed meal reconciles inventory and stops the remaining queue",
      );
    }
    // A burst cannot reserve more portions than the real inventory.
    await page
      .getByRole("group", { name: labels.locker.title })
      .getByRole("button")
      .first()
      .evaluate((button) => {
        for (let i = 0; i < 100; i++) button.click();
      });
    assert.equal(await page.locator("[data-pond-food]").count(), 5);
    await page.reload();
    await page.locator("[data-pond-scene]").waitFor();
    const beforeCap = requests.filter((r) => r === "feed").length;
    checks.push("100 rapid clicks reserve at most the owned five portions");

    capOnNext = true;
    const newLocker = page.getByRole("group", { name: labels.locker.title });
    await newLocker.scrollIntoViewIfNeeded();
    await newLocker
      .getByRole("button")
      .first()
      .evaluate((button) => {
        button.click();
        button.click();
        button.click();
      });
    await until(
      () => state.dolphin.weightGrams === 20000,
      "cap reached",
      45000,
    );
    await page.locator("[data-pond-growth-reminder]").waitFor();
    await until(
      async () => (await page.locator("[data-pond-food]").count()) === 0,
      "cap returns extras",
    );
    await page.waitForTimeout(400);
    assert.equal(
      requests.filter((r) => r === "feed").length,
      beforeCap + 1,
      "excess portions are not spent after cap",
    );
    assert.equal(state.items.find((i) => i.key === "fish_snack").quantity, 4);
    assert.deepEqual(errors, []);
    await page.screenshot({
      path: `${out}/${reduced ? "mobile" : "desktop"}.png`,
    });
    checks.push(
      "cap reminder appears, remaining portions returned without extra requests",
    );
    await context.close();
  }
  await writeFile(`${out}/result.json`, JSON.stringify(checks, null, 2));
  console.log(`PASS ${checks.length} pond interaction scenarios`);
} finally {
  await browser.close();
}
