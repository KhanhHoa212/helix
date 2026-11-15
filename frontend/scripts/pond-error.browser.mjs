// Isolated HTTP failures: a live outage must never become a fake playable pond.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import {
  DEFAULT_EQUIPMENT,
  PREVIEW_ITEMS,
  SPECIES,
} from "../src/features/student/pond/pondCatalog.ts";

const locale = JSON.parse(
  await readFile("src/shared/i18n/locales/en.json", "utf8"),
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const status of [403, 404, 500, 503]) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 950 },
    });
    await installFixtures(context, "Student");
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    let failed = true;
    let mutations = 0;
    await context.route("**/api/student/pond**", (route) => {
      if (route.request().method() !== "GET") mutations++;
      return route.fulfill(
        failed
          ? { status, json: { message: "Unavailable" } }
          : {
              json: {
                dolphin: null,
                items: PREVIEW_ITEMS,
                species: SPECIES,
                equipment: DEFAULT_EQUIPMENT,
                claimedRewards: [],
                recentEntries: [],
                rank: null,
                totalDolphins: 0,
                decorSlots: 17,
              },
            },
      );
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      `${process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173"}/student/pond?preview=1`,
    );
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page.getByText(locale.pond.previewBadge, { exact: true }).count(),
      0,
    );
    assert.equal(
      await page.locator(".pond-page").getByRole("textbox").count(),
      0,
    );
    assert.equal(mutations, 0);
    assert.equal(
      await page
        .getByRole("button", { name: locale.pond.previewCoins, exact: true })
        .count(),
      0,
    );
    failed = false;
    await page
      .getByRole("button", { name: locale.common.actions.retry, exact: true })
      .click();
    await page.getByText(locale.pond.adoptTitle, { exact: true }).waitFor();
    assert.equal(await page.getByRole("alert").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      `Pond HTTP ${status}: visible error, no fake preview, retry recovery passed`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
