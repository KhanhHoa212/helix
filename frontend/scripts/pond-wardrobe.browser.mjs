// Isolated HTTP fixtures; no real pond inventory is changed.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import {
  DEFAULT_EQUIPMENT,
  PREVIEW_ITEMS,
  SPECIES,
} from "../src/features/student/pond/pondCatalog.ts";

const output = path.resolve("artifacts/pond-wardrobe");
await mkdir(output, { recursive: true });
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
).pond;
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 768, 1440, 1920]) {
    for (const many of [false, true]) {
      const context = await browser.newContext({
        viewport: { width, height: 950 },
        reducedMotion: "reduce",
      });
      await installFixtures(context, "Student");
      await context.addInitScript(() =>
        localStorage.setItem("helix.ui.language.v1", "vi"),
      );
      const state = {
        dolphin: {
          id: 1,
          name: "Phin",
          species: "pink",
          weightGrams: many ? 220000 : 5000,
          stage: many ? "ancient" : "baby",
          growthLevel: many ? 5 : 1,
          equipment: structuredClone(DEFAULT_EQUIPMENT),
          coinBalance: 5000,
          coinsEarnedTotal: 5000,
          checkInStreak: 1,
          checkedInToday: true,
          adoptedAt: "2026-11-14T00:00:00Z",
          hungry: false,
          dailyBurnGrams: 0,
          foodEfficiencyPercent: 89,
        },
        species: [...SPECIES],
        items: PREVIEW_ITEMS.filter(
          (i) => !i.requiredSpecies || i.requiredSpecies === "pink",
        ).map((i) => ({
          ...i,
          owned:
            i.owned || (many && !["food", "material"].includes(i.category)),
          locked: false,
        })),
        rank: 1,
        totalDolphins: 1,
        claimedRewards: [],
        recentEntries: [],
        nextUpgrade: null,
        decorSlots: 9,
      };
      const requests = [];
      await context.route("**/api/student/pond**", async (route) => {
        const endpoint = new URL(route.request().url()).pathname
          .split("/")
          .at(-1);
        if (endpoint === "equip") {
          const body = route.request().postDataJSON();
          requests.push(body);
          if (body.category === "decor") {
            const placed = state.dolphin.equipment.decor;
            state.dolphin.equipment.decor = placed.includes(body.itemKey)
              ? placed.filter((key) => key !== body.itemKey)
              : [...placed, body.itemKey];
          } else state.dolphin.equipment[body.category] = body.itemKey;
        }
        return route.fulfill({
          json:
            endpoint === "claim"
              ? { state, added: [], totalAdded: 0 }
              : endpoint === "leaderboard"
                ? { top: [], me: null, totalDolphins: 1 }
                : endpoint === "ledger"
                  ? { items: [], total: 0, page: 1, pageSize: 8 }
                  : state,
        });
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(
        process.env.HELIX_UI_ORIGIN
          ? `${process.env.HELIX_UI_ORIGIN}/student/pond`
          : "http://127.0.0.1:5173/student/pond",
      );
      await page
        .getByRole("tab", { name: labels.tabs.wardrobe, exact: true })
        .click();
      const wardrobe = page.locator("[data-pond-wardrobe]");
      await wardrobe.scrollIntoViewIfNeeded();
      const measurements = await wardrobe
        .locator("[data-wardrobe-item]")
        .evaluateAll((items) =>
          items.map((item) => {
            const box = item.getBoundingClientRect(),
              style = getComputedStyle(item);
            return {
              width: box.width,
              height: box.height,
              border: style.borderTopWidth,
              borderStyle: style.borderTopStyle,
              ring: style.boxShadow,
              overflow: item.scrollWidth > item.clientWidth + 1,
              parentOverflow: getComputedStyle(item.parentElement).overflowX,
            };
          }),
        );
      assert.ok(measurements.length >= 2);
      assert.ok(
        measurements.every(
          (m) =>
            m.width <= 112 &&
            m.height <= 132 &&
            m.border === "2px" &&
            m.borderStyle === "solid" &&
            !m.overflow &&
            m.parentOverflow === "visible",
        ),
        `Compact, uncut cards at ${width}px`,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      if (!many) {
        const skin = await wardrobe
          .locator('[data-wardrobe-group="skin"]')
          .boundingBox();
        const background = await wardrobe
          .locator('[data-wardrobe-group="background"]')
          .boundingBox();
        assert.ok(
          Math.abs(skin.y - background.y) < 1,
          "Small default groups share a row instead of wasting vertical space",
        );
        assert.ok((await wardrobe.boundingBox()).height < 300);
      } else {
        for (const [key, category] of [
          ["sunset", "skin"],
          ["coral_reef", "background"],
          ["sailor_cap", "hat"],
          ["seagrass", "decor"],
        ]) {
          const button = wardrobe.locator(`[data-wardrobe-item="${key}"]`);
          const response = page.waitForResponse((r) =>
            r.url().endsWith("/equip"),
          );
          await button.click();
          await response;
          await page.waitForFunction(
            (key) =>
              document
                .querySelector(`[data-wardrobe-item="${key}"]`)
                ?.getAttribute("aria-pressed") === "true",
            key,
          );
          assert.equal(requests.at(-1).category, category);
          assert.equal(requests.at(-1).itemKey, key);
          if (category === "hat" || category === "decor") {
            const clear = page.waitForResponse((r) =>
              r.url().endsWith("/equip"),
            );
            await button.click();
            await clear;
            await page.waitForFunction(
              (key) =>
                document
                  .querySelector(`[data-wardrobe-item="${key}"]`)
                  ?.getAttribute("aria-pressed") === "false",
              key,
            );
          }
        }
        // A legacy response may still expose the former capacity. It must no
        // longer disable any owned item in the wardrobe.
        const decor = state.items.filter((i) => i.category === "decor");
        assert.ok(decor.length > state.decorSlots);
        for (const item of decor) {
          const button = wardrobe.locator(`[data-wardrobe-item="${item.key}"]`);
          const response = page.waitForResponse((r) =>
            r.url().endsWith("/equip"),
          );
          await button.click();
          await response;
          await page.waitForFunction(
            (key) =>
              document
                .querySelector(`[data-wardrobe-item="${key}"]`)
                ?.getAttribute("aria-pressed") === "true",
            item.key,
          );
        }
        assert.equal(state.dolphin.equipment.decor.length, decor.length);
        await page.reload();
        await page
          .getByRole("tab", { name: labels.tabs.wardrobe, exact: true })
          .click();
        assert.equal(
          await wardrobe
            .locator('[data-wardrobe-group="decor"] [aria-pressed="true"]')
            .count(),
          decor.length,
        );
      }
      await page.mouse.move(0, 0);
      await wardrobe.screenshot({
        path: path.join(output, `${many ? "full" : "default"}-${width}.png`),
      });
      assert.deepEqual(errors, []);
      console.log(
        `Wardrobe ${width}px ${many ? "full inventory and equip/unequip" : "default inventory"} passed`,
      );
      await context.close();
    }
  }
} finally {
  await browser.close();
}
