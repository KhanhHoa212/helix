// Routed UI fixtures only: the earn tab, the streak week, the weekly chest toast and the
// cards that open the vocabulary game and AI practice. No request reaches the database.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import {
  DEFAULT_EQUIPMENT,
  PREVIEW_ITEMS,
  SPECIES,
  UPGRADES,
} from "../src/features/student/pond/pondCatalog.ts";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = path.resolve("artifacts/pond-earn");
await mkdir(output, { recursive: true });
const locale = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
);
const labels = locale.pond;
const browser = await chromium.launch({ channel: "chrome", headless: true });

for (const width of [1440, 390]) {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
    reducedMotion: "reduce",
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
      weightGrams: 12000,
      storedNutritionGrams: 0,
      stage: "baby",
      coinBalance: 480,
      coinsEarnedTotal: 900,
      checkInStreak: 7,
      checkedInToday: true,
      adoptedAt: "2026-11-01T00:00:00Z",
      equipment: structuredClone(DEFAULT_EQUIPMENT),
      hungry: false,
      dailyBurnGrams: 0,
      foodEfficiencyPercent: 80,
      feedingCycle: 0,
      dietHistory: "",
    },
    species: [...SPECIES],
    items: PREVIEW_ITEMS,
    nextUpgrade: UPGRADES[0],
    recentEntries: [
      {
        sourceType: "checkin-chest",
        amount: 0,
        detail: "sunset",
        createdAt: "2026-11-15T01:00:00Z",
      },
      {
        sourceType: "checkin",
        amount: 50,
        detail: "7",
        createdAt: "2026-11-15T01:00:00Z",
      },
    ],
    rank: 1,
    totalDolphins: 1,
    claimedRewards: [],
    decorSlots: 17,
  };
  const claims = [];
  await context.route("**/api/student/pond**", async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split("/").at(-1);
    if (endpoint === "claim") claims.push(Date.now());
    const json =
      endpoint === "check-in"
        ? {
            newLoginCoins: 50,
            studiedToday: true,
            creditedCoins: 50,
            pendingCoins: 0,
            coinBalance: 480,
            streak: 7,
            streakDay: 7,
            chestSkin: "sunset",
            chestCoins: 0,
          }
        : endpoint === "claim"
          ? { state, added: [], totalAdded: 0 }
          : endpoint === "leaderboard"
            ? { top: [], me: null, totalDolphins: 1 }
            : endpoint === "ledger"
              ? { items: state.recentEntries, total: 2, page: 1, pageSize: 8 }
              : state;
    return route.fulfill({ json });
  });
  await context.route("**/api/student/vocab**", (route) =>
    route.fulfill({
      json: {
        lists: [],
        wordsRemembered: 0,
        wordsSeen: 0,
        totalWords: 690,
        coinsToday: 0,
        pendingCoins: 0,
        hasDolphin: true,
        coinBalance: 480,
        rules: {
          studyCoinsPerMinute: 2,
          maxStudyMinutesPerLessonPerDay: 30,
          coinsPerCorrect: 3,
          passPercent: 80,
          passBonus: 10,
          perfectBonus: 10,
          maxTestCoins: 50,
        },
      },
    }),
  );

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/student/pond`);
  await page.getByRole("tab", { name: "Cách kiếm xu" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Nhận xu", exact: true }).count(),
    0,
    "Collect coins button is gone",
  );
  await page.waitForTimeout(400);
  assert.ok(
    claims.length >= 1,
    "entering the pond collects coins automatically",
  );
  await page.screenshot({ path: path.join(output, `${width}-toast.png`) });

  await page.getByRole("tab", { name: "Cách kiếm xu" }).click();
  const panel = page.getByRole("tabpanel");
  await panel.getByText(labels.earn.streakTitle).waitFor();
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(output, `${width}-earn.png`),
    fullPage: true,
  });

  await panel
    .getByRole("link", { name: new RegExp(labels.earn.vocab) })
    .click();
  await page.waitForURL("**/student/vocab");
  assert.deepEqual(errors, []);
  await context.close();
}
await browser.close();
console.log(`Earn tab screenshots saved to ${output}`);
