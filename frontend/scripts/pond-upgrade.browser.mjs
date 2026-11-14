// Exercises the routed React UI against isolated HTTP fixtures.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import {
  DEFAULT_EQUIPMENT,
  PREVIEW_ITEMS,
  SPECIES_PROFILES,
  UPGRADES,
  STAGE_ORDER,
} from "../src/features/student/pond/pondCatalog.ts";

const output = path.resolve("artifacts/pond-upgrade");
await mkdir(output, { recursive: true });
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const scenario of [
    { width: 1440, success: true, lostResponse: false, language: "vi" },
    { width: 375, success: false, lostResponse: false, language: "vi" },
    { width: 768, success: true, lostResponse: true, language: "en" },
    {
      width: 1280,
      success: true,
      lostResponse: false,
      language: "en",
      animated: true,
    },
    {
      width: 1280,
      success: false,
      lostResponse: false,
      language: "en",
      animated: true,
    },
    {
      width: 1024,
      success: true,
      lostResponse: false,
      language: "en",
      animated: true,
      skipSlowResult: true,
    },
    {
      width: 1100,
      success: false,
      lostResponse: false,
      language: "en",
      animated: true,
      muted: true,
    },
    {
      width: 900,
      success: false,
      lostResponse: false,
      language: "en",
      audioUnavailable: true,
    },
    {
      width: 1280,
      success: true,
      lostResponse: false,
      language: "en",
      initialLevel: 4,
    },
  ]) {
    if (process.env.POND_PREVIEW_ONLY === "1") break;
    if (
      process.env.POND_AUDIO_ONLY === "1" &&
      (!scenario.animated || scenario.muted || scenario.skipSlowResult)
    )
      continue;
    const {
      width,
      success,
      lostResponse,
      language,
      animated = false,
      skipSlowResult = false,
      initialLevel = 1,
      muted = false,
      audioUnavailable = false,
    } = scenario;
    const attemptedRule = UPGRADES[initialLevel - 1];
    const context = await browser.newContext({
      viewport: { width, height: width === 375 ? 600 : 1000 },
      reducedMotion: animated ? "no-preference" : "reduce",
    });
    await installFixtures(context, "Student");
    await context.addInitScript(
      (lang) => localStorage.setItem("helix.ui.language.v1", lang),
      language,
    );
    await context.addInitScript(
      ({ muted, unavailable }) => {
        if (muted) localStorage.setItem("helix.pond.sound.v1", "off");
        const NativeContext = window.AudioContext;
        window.__pondAudio = {
          contexts: [],
          peak: {},
          energy: {},
          blocks: {},
          starts: [],
        };
        if (unavailable) {
          window.AudioContext = class {
            constructor() {
              throw new Error("Fixture audio unavailable");
            }
          };
          return;
        }
        window.AudioContext = class extends NativeContext {
          constructor(...args) {
            super(...args);
            this.meter = this.createAnalyser();
            this.meter.fftSize = 256;
            window.__pondAudio.contexts.push(this);
          }
          createDynamicsCompressor() {
            const node = super.createDynamicsCompressor();
            const connect = node.connect.bind(node);
            node.connect = (destination, ...args) => {
              if (destination === this.destination) connect(this.meter);
              return connect(destination, ...args);
            };
            return node;
          }
          createOscillator() {
            const node = super.createOscillator();
            const start = node.start.bind(node);
            node.start = (...args) => {
              window.__pondAudio.starts.push(
                document.querySelector("[data-breakthrough-phase]")?.dataset
                  .breakthroughPhase,
              );
              return start(...args);
            };
            return node;
          }
        };
        setInterval(() => {
          const phase = document.querySelector("[data-breakthrough-phase]")
            ?.dataset.breakthroughPhase;
          if (!phase) return;
          for (const audio of window.__pondAudio.contexts) {
            if (audio.state !== "running") continue;
            const buffer = new Float32Array(audio.meter.fftSize);
            audio.meter.getFloatTimeDomainData(buffer);
            const peak = Math.max(...buffer.map(Math.abs));
            const energy =
              buffer.reduce((sum, sample) => sum + sample * sample, 0) /
              buffer.length;
            window.__pondAudio.energy[phase] =
              (window.__pondAudio.energy[phase] ?? 0) + energy;
            window.__pondAudio.blocks[phase] =
              (window.__pondAudio.blocks[phase] ?? 0) + 1;
            window.__pondAudio.peak[phase] = Math.max(
              window.__pondAudio.peak[phase] ?? 0,
              peak,
            );
          }
        }, 20);
      },
      { muted, unavailable: audioUnavailable },
    );
    const state = {
      dolphin: {
        id: 101,
        name: "Phin đại dương",
        species: "orca",
        weightGrams: attemptedRule.weightGrams,
        stage: STAGE_ORDER[initialLevel - 1],
        growthLevel: initialLevel,
        growthPercent: 100,
        upgradeAttempts: 0,
        coinBalance: 5000,
        coinsEarnedTotal: 5000,
        checkInStreak: 3,
        checkedInToday: true,
        adoptedAt: "2026-11-14T00:00:00Z",
        equipment: {
          ...DEFAULT_EQUIPMENT,
          skin: "polar_night",
          hat: "polar_crown",
        },
        hungry: false,
        dailyBurnGrams: 450,
        foodEfficiencyPercent: 67,
      },
      species: SPECIES_PROFILES.map((s) => s.key),
      speciesProfiles: SPECIES_PROFILES,
      items: PREVIEW_ITEMS.map((i) => ({
        ...i,
        quantity:
          attemptedRule.ingredients.find(
            (ingredient) => ingredient.itemKey === i.key,
          )?.quantity ?? 0,
        growthGrams: i.category === "food" ? 0 : i.growthGrams,
      })),
      nextUpgrade: attemptedRule,
      recentEntries: [],
      rank: 1,
      totalDolphins: 1,
      claimedRewards: [],
      decorSlots: 3,
    };
    const requests = [];
    let storedResult = null;
    await context.route("**/api/student/pond**", async (route) => {
      const request = route.request();
      const endpoint = new URL(request.url()).pathname;
      if (endpoint.endsWith("/upgrade")) {
        const body = request.postDataJSON();
        requests.push(body);
        if (!storedResult) {
          const outcome = {
            success,
            fromLevel: initialLevel,
            toLevel: success ? initialLevel + 1 : initialLevel,
            successPercent: attemptedRule.successPercent,
          };
          for (const ingredient of attemptedRule.ingredients)
            state.items.find((i) => i.key === ingredient.itemKey).quantity -=
              ingredient.quantity;
          state.dolphin.growthLevel = outcome.toLevel;
          state.dolphin.stage = STAGE_ORDER[outcome.toLevel - 1];
          state.dolphin.upgradeAttempts = 1;
          state.decorSlots = success ? 5 : 3;
          state.nextUpgrade = UPGRADES[outcome.toLevel - 1];
          storedResult = structuredClone({ outcome, state });
          if (lostResponse) return route.abort("failed");
        }
        if (skipSlowResult)
          await new Promise((resolve) => setTimeout(resolve, 4500));
        return route.fulfill({ json: storedResult });
      }
      return route.fulfill({
        json: endpoint.endsWith("/claim")
          ? { state, added: [], totalAdded: 0 }
          : endpoint.endsWith("/leaderboard")
            ? { top: [], me: null, totalDolphins: 1 }
            : state,
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/student/pond`);
    const fishInPond = page.locator(
      '[data-pond-scene] svg[aria-label="Phin đại dương"]',
    );
    const beforeWidth = Number(await fishInPond.getAttribute("width"));
    const tab = page.getByRole("tab", { name: /Đột phá|Forge/, exact: true });
    await tab.click();
    await page.getByRole("button", { name: /Vào xưởng|Enter forge/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await dialog.getByRole("img", { name: "Phin đại dương" }).waitFor();
    const skinColor = await dialog
      .getByRole("img", { name: "Phin đại dương" })
      .evaluate((svg) => svg.style.color);
    const sound = dialog.getByRole("button", {
      name:
        muted || audioUnavailable
          ? /Enable sound effects|Bật âm thanh hiệu ứng/
          : /Mute effects|Tắt âm thanh hiệu ứng/,
      exact: true,
    });
    await sound.waitFor();
    assert.equal(
      await sound.getAttribute("aria-pressed"),
      String(!muted && !audioUnavailable),
    );
    if (muted) {
      await sound.click();
      await dialog
        .getByRole("button", { name: "Mute effects", exact: true })
        .click();
      assert.equal(
        await page.evaluate(() => localStorage.getItem("helix.pond.sound.v1")),
        "off",
      );
      await dialog
        .getByRole("button", { name: "Close forge", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Enter forge", exact: true })
        .click();
      assert.equal(
        await dialog
          .getByRole("button", { name: "Enable sound effects", exact: true })
          .getAttribute("aria-pressed"),
        "false",
      );
    }
    const readyBox = await dialog.boundingBox();
    await page.screenshot({ path: path.join(output, `forge-${width}.png`) });
    const started = Date.now();
    await dialog
      .getByRole("button", {
        name: /Đập búa|Strike|Kiểm tra lại lượt thử|Recover attempt/,
        exact: true,
      })
      .click();
    if (animated) {
      assert.equal(
        await dialog.locator(".pond-breakthrough-beat-number").count(),
        0,
      );
      await dialog.locator('[data-breakthrough-phase="charging"]').waitFor();
      assert.equal(
        await dialog.getByRole("button", { name: "Close forge" }).isDisabled(),
        true,
      );
      if (skipSlowResult) {
        await dialog.locator('[data-breakthrough-phase="beat1"]').waitFor();
        await dialog.getByRole("button", { name: "Skip animation" }).click();
        await dialog.locator('[data-breakthrough-phase="waiting"]').waitFor();
        assert.equal(
          await dialog
            .getByRole("heading", { name: "BREAKTHROUGH SUCCESSFUL" })
            .count(),
          0,
        );
        assert.equal(requests.length, 1);
      } else {
        for (const phase of ["beat1", "beat2", "beat3", "impact"]) {
          await dialog
            .locator(`[data-breakthrough-phase="${phase}"]`)
            .waitFor();
          if (phase === "beat2" || phase === "impact")
            await page.screenshot({
              path: path.join(
                output,
                `${phase}-${success ? "success" : "failure"}-${width}.png`,
              ),
            });
        }
      }
    }
    if (lostResponse) {
      const retry = dialog.getByRole("button", {
        name: /Kiểm tra lại lượt thử|Recover attempt/,
        exact: true,
      });
      await retry.waitFor();
      // Refresh after losing the response. Recovery must still work with spent materials.
      await page.reload();
      await tab.click();
      await page
        .getByRole("button", {
          name: /Kiểm tra lượt trước|Recover last attempt/,
        })
        .click();
      await dialog
        .getByRole("button", {
          name: /Đập búa|Strike|Kiểm tra lại lượt thử|Recover attempt/,
          exact: true,
        })
        .click();
    }
    await dialog
      .getByRole("heading", {
        name: success
          ? /ĐỘT PHÁ THÀNH CÔNG|BREAKTHROUGH SUCCESSFUL/
          : /ĐỘT PHÁ THẤT BẠI|BREAKTHROUGH FAILED/,
      })
      .waitFor();
    if (animated && !skipSlowResult)
      assert.ok(
        Date.now() - started >= 8700,
        "The full reveal should build suspense for about nine seconds",
      );
    if (animated && !muted) {
      await page.waitForFunction(
        (result) => (window.__pondAudio.peak[result] ?? 0) > 0.005,
        success ? "success" : "failure",
      );
      const measured = await page.evaluate(() => ({
        peak: window.__pondAudio.peak,
        rms: Object.fromEntries(
          Object.entries(window.__pondAudio.energy).map(([phase, energy]) => [
            phase,
            Math.sqrt(energy / window.__pondAudio.blocks[phase]),
          ]),
        ),
        starts: window.__pondAudio.starts,
      }));
      const label = (process.env.POND_AUDIO_LABEL || "current").replace(
        /[^a-z0-9_-]/gi,
        "",
      );
      await writeFile(
        path.join(
          output,
          `audio-${label}-${success ? "success" : "failure"}-${width}.json`,
        ),
        JSON.stringify(measured, null, 2),
      );
      assert.ok(
        measured.peak.charging > 0.005,
        "Sound must start from Strike without a separate unmute click",
      );
      assert.ok(
        measured.rms.charging >= 0.08,
        "The sustained charge must have audible body, not just a short quiet peak",
      );
      assert.ok(
        Object.values(measured.peak).every((value) => value < 0.95),
        "The mix must retain headroom below clipping",
      );
      if (!skipSlowResult)
        assert.ok(
          measured.peak.impact > 0.005,
          "Hammer impact must produce actual audio samples",
        );
    } else if (muted || audioUnavailable) {
      assert.equal(
        await page.evaluate(() => window.__pondAudio.starts.length),
        0,
      );
    }
    const resultBox = await dialog.boundingBox();
    assert.ok(
      Math.abs(resultBox.height - readyBox.height) < 2,
      "Revealing the result should not resize the dialog",
    );
    if (animated && !skipSlowResult) {
      const overlay = dialog.locator(".pond-breakthrough-after");
      assert.equal(await overlay.count(), 1);
      const effect = await dialog
        .locator(
          success
            ? ".pond-breakthrough-fish-wrap"
            : ".pond-breakthrough-fish-drift",
        )
        .evaluate((el) => getComputedStyle(el).animationDuration);
      assert.equal(effect, success ? "2.8s" : "2.4s");
    }
    assert.equal(
      await dialog
        .locator('[data-breakthrough-dolphin="101"]')
        .getAttribute("data-species"),
      "orca",
    );
    assert.equal(
      await dialog
        .locator('[data-breakthrough-dolphin="101"]')
        .getAttribute("data-stage"),
      STAGE_ORDER[success ? initialLevel : initialLevel - 1],
    );
    assert.equal(
      await dialog
        .getByRole("img", { name: "Phin đại dương" })
        .evaluate((svg) => svg.style.color),
      skinColor,
    );
    assert.equal(
      await dialog
        .locator(".pond-breakthrough-topline")
        .getByText(`${attemptedRule.successPercent}%`, { exact: true })
        .count(),
      1,
      "Show the odds of this attempt after the state advances to the next level",
    );
    const afterWidth = Number(await fishInPond.getAttribute("width"));
    assert.equal(afterWidth > beforeWidth, success);
    assert.equal(await dialog.locator(".pd-crying").count(), success ? 0 : 1);
    assert.equal(
      await dialog.locator(".pond-breakthrough-fireworks").count(),
      success ? 1 : 0,
    );
    assert.equal(requests.length, lostResponse ? 2 : 1);
    if (lostResponse)
      assert.deepEqual(
        requests[0],
        requests[1],
        "Retry must reuse the original id and expected level",
      );
    assert.equal(state.items.find((i) => i.key === "sea_pearl").quantity, 0);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      false,
    );
    const close = dialog.getByRole("button", {
      name: /Trở về hồ|Back to pond/,
    });
    await close.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, `result-${width}.png`) });
    if (animated && !skipSlowResult)
      await page.screenshot({
        path: path.join(
          output,
          `cinematic-${success ? "success" : "failure"}-${width}.png`,
        ),
      });
    await close.click();
    assert.equal(
      await page.evaluate(() =>
        window.__pondAudio.contexts.every((ctx) => ctx.state !== "running"),
      ),
      true,
      "Closing the forge stops audio",
    );
    await page.getByRole("tab", { name: /Cửa hàng|Shop/, exact: true }).click();
    await page
      .getByRole("button", { name: /Nguyên liệu|Materials/, exact: true })
      .click();
    await page
      .getByText(/Trong kho 0|In inventory 0/)
      .first()
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      `Forge ${width}px ${success ? "success" : "failure"}${lostResponse ? " with lost-response recovery" : ""}${animated ? " with staged animation" : ""}${skipSlowResult ? " and skipped animation waiting for real response" : ""} passed`,
    );
    await context.close();
  }
  if (process.env.POND_AUDIO_ONLY !== "1") {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    await installFixtures(context, "Student");
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    let pondRequests = 0;
    await context.route("**/api/student/pond**", (route) => {
      pondRequests++;
      return route.abort();
    });
    const page = await context.newPage();
    const labels = JSON.parse(
      await readFile("src/shared/i18n/locales/en.json", "utf8"),
    ).pond;
    await page.goto(`${origin}/student/pond?preview=1`);
    await page
      .getByPlaceholder(labels.namePlaceholder)
      .fill("Local preview Phin");
    await page.getByRole("button", { name: labels.adopt, exact: true }).click();
    await page
      .getByRole("button", { name: labels.previewCoins, exact: true })
      .click();
    const food = page
      .locator('[data-shop-item="golden_fish"]')
      .getByRole("button")
      .last();
    for (let count = 0; count < 4; count++) {
      await food.click();
      await page.waitForTimeout(100);
    }
    const locker = page.getByRole("group", { name: labels.locker.title });
    for (let count = 0; count < 4; count++) {
      await locker.getByRole("button").first().click();
      await page.waitForTimeout(100);
    }
    assert.equal(
      await locker
        .getByRole("button", { name: labels.locker.empty, exact: true })
        .count(),
      1,
      "The four purchased portions should have been consumed",
    );
    await page
      .getByRole("button", { name: labels.previewCoins, exact: true })
      .click();
    await page
      .getByRole("button", { name: labels.categories.material, exact: true })
      .click();
    const material = page
      .locator('[data-shop-item="sea_pearl"]')
      .getByRole("button")
      .last();
    for (let count = 0; count < 3; count++) {
      await material.click();
      await page.waitForTimeout(100);
    }
    await page
      .getByRole("tab", { name: labels.tabs.upgrade, exact: true })
      .click();
    await page
      .getByRole("button", { name: labels.upgrade.open, exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: labels.upgrade.strike, exact: true })
      .click();
    await page
      .getByRole("heading", { name: /BREAKTHROUGH (SUCCESSFUL|FAILED)/ })
      .waitFor();
    assert.equal(
      pondRequests,
      0,
      "Explicit local preview must never call a pond API",
    );
    console.log(
      "Explicit local preview adoption, feeding, materials and upgrade passed with zero pond API requests",
    );
    await context.close();
  }
} finally {
  await browser.close();
}
