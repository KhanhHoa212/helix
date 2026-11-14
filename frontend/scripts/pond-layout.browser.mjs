import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";

const output = path.resolve("artifacts/pond-layout");
await mkdir(output, { recursive: true });
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 1050 },
    });
    await installFixtures(context, "Student");
    const dolphin = {
      id: 1,
      name: "Phin của Hào — người bạn đại dương",
      species: "bottlenose",
      weightGrams: 5000,
      stage: "baby",
      coinBalance: 9999999,
      coinsEarnedTotal: 9999999,
      checkInStreak: 30,
      checkedInToday: true,
      adoptedAt: "2026-11-14T00:00:00Z",
      equipment: {
        hat: null,
        glasses: null,
        neck: null,
        back: null,
        skin: "ocean",
        background: "lagoon",
        effect: null,
        decor: [],
      },
      hungry: true,
      dailyBurnGrams: 0,
      foodEfficiencyPercent: 89,
    };
    const state = {
      dolphin,
      species: ["bottlenose"],
      items: [],
      recentEntries: [],
      rank: 1,
      totalDolphins: 1,
      claimedRewards: [],
      decorSlots: 3,
    };
    await context.route("**/api/student/pond**", (route) => {
      const endpoint = new URL(route.request().url()).pathname;
      const json = endpoint.endsWith("/claim")
        ? { state, added: [], totalAdded: 0 }
        : endpoint.endsWith("/leaderboard")
          ? { top: [], me: null, totalDolphins: 1 }
          : state;
      return route.fulfill({ json });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/student/pond`);
    await page.locator("[data-pond-summary]").waitFor();
    const summary = await page.locator("[data-pond-summary]").boundingBox();
    const scene = await page.locator("[data-pond-scene]").boundingBox();
    assert.ok(
      summary && scene && summary.y + summary.height <= scene.y,
      `Information overlaps pond at ${width}px`,
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    assert.equal(overflow, false, `Horizontal overflow at ${width}px`);
    await page.locator("[data-pond-summary]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, `pond-${width}.png`) });
    await page.getByRole("button", { name: /Hạng 1\/1|#1 of 1/ }).click();
    await page
      .getByRole("tab", { name: /Bảng xếp hạng|Leaderboard/ })
      .getAttribute("aria-selected")
      .then((value) => assert.equal(value, "true"));
    assert.deepEqual(errors, []);
    console.log(`Pond layout ${width}px passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
