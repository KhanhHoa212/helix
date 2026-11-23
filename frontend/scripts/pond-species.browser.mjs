import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import {
  SPECIES,
  SPECIES_PROFILES,
} from "../src/features/student/pond/pondCatalog.ts";

const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/en.json", "utf8"),
).pond;
const output = path.resolve("artifacts/pond-species");
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function setup(width, language = "en") {
  const context = await browser.newContext({
    viewport: { width, height: 1050 },
    reducedMotion: "reduce",
  });
  await installFixtures(context, "Student");
  await context.addInitScript(
    (lang) => localStorage.setItem("helix.ui.language.v1", lang),
    language,
  );
  let requests = 0;
  await context.route("**/api/student/pond**", (route) => {
    requests++;
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/student/pond?preview=1`);
  await page.getByRole("radiogroup").waitFor();
  return { context, page, errors, requests: () => requests };
}

try {
  for (const width of [375, 1080, 1440]) {
    const { context, page, errors, requests } = await setup(width, "vi");
    const group = page.getByRole("radiogroup");
    assert.equal(await group.getByRole("radio").count(), 6);
    assert.equal(
      /\d+\s?%/.test(await group.innerText()),
      false,
      "Selection must show feeding styles",
    );
    const silhouettes = await group
      .locator("svg.pond-dolphin")
      .evaluateAll((nodes) =>
        nodes.map((svg) =>
          svg.querySelector("clipPath path")?.getAttribute("d"),
        ),
      );
    assert.equal(new Set(silhouettes).size, 6);
    await group.getByRole("radio").first().focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await group.getByRole("radio").nth(1).isChecked(), true);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await group.screenshot({
      path: path.join(output, `selection-${width}.png`),
      animations: "disabled",
    });
    assert.equal(requests(), 0);
    assert.deepEqual(errors, []);
    console.log(`Species selection ${width}px and keyboard navigation passed`);
    await context.close();
  }

  const expectedFirstWeight = {
    bottlenose: 9889,
    irrawaddy: 5000,
    pink: 5000,
    spinner: 5000,
    hector: 5500,
    orca: 5000,
  };
  for (const [index, species] of SPECIES.entries()) {
    const { context, page, errors, requests } = await setup(1080);
    await page.getByRole("radio").nth(index).locator("..").click();
    const style = SPECIES_PROFILES[index].growthStyle;
    await page
      .getByText(labels.feeding.styles[style].body, { exact: true })
      .waitFor();
    await page.getByPlaceholder(labels.namePlaceholder).fill(`Test ${species}`);
    await page.getByRole("button", { name: labels.adopt, exact: true }).click();
    await page
      .getByRole("button", { name: labels.previewCoins, exact: true })
      .click();
    const meal = (key) =>
      page
        .locator("li")
        .filter({ hasText: labels.items[key] })
        .getByRole("button")
        .last();
    await meal("golden_fish").click();
    await page.waitForTimeout(120);
    const summary = page.locator("[data-pond-summary]");
    const weight = summary.getByRole("progressbar", {
      name: labels.upgrade.weightLabel,
    });
    assert.equal(
      Number(await weight.getAttribute("aria-valuenow")),
      Math.round((expectedFirstWeight[species] / 20000) * 100),
    );
    if (species !== "bottlenose")
      await summary.getByText(labels.feeding.stored, { exact: true }).waitFor();
    if (species === "hector") {
      const keepEating = summary.getByRole("button", {
        name: labels.feeding.digest,
        exact: true,
      });
      for (let bite = 0; bite < 12 && (await keepEating.count()); bite++) {
        await keepEating.click();
        await page.waitForTimeout(50);
      }
      assert.equal(await keepEating.count(), 0);
      assert.equal(
        Number(await weight.getAttribute("aria-valuenow")),
        Math.round((9889 / 20000) * 100),
      );
    }
    await meal("shrimp").click();
    await page.waitForTimeout(100);
    await meal("fish_snack").click();
    await page.waitForTimeout(100);
    if (["irrawaddy", "pink", "spinner"].includes(species))
      assert.ok(Number(await weight.getAttribute("aria-valuenow")) > 25);
    if (species === "irrawaddy" || species === "pink")
      assert.equal(
        await summary.getByText(labels.feeding.stored, { exact: true }).count(),
        0,
      );
    await summary.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, `care-${species}.png`) });
    assert.equal(requests(), 0);
    assert.deepEqual(errors, []);
    console.log(
      `${species} feeding pattern passed with zero pond API requests`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
