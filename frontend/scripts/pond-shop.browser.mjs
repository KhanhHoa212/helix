// Routed UI fixtures only: no requests reach the pond database.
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
  priceItems,
  cappedFoodGrowth,
} from "../src/features/student/pond/pondCatalog.ts";
// Fixture responses deliberately specify the server's accepted weight changes.
const nutritionWeight = (dolphin) =>
  dolphin.weightGrams + (dolphin.storedNutritionGrams ?? 0);

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = path.resolve("artifacts/pond-shop");
await mkdir(output, { recursive: true });
const locale = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
);
const labels = locale.pond;
const text = (template, values = {}) =>
  template.replace(/{{(\w+)}}/g, (_, key) => String(values[key]));
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function fixture(
  width,
  species = "bottlenose",
  weightGrams = 19500,
  storedNutritionGrams = 0,
  stage = "baby",
  animated = false,
) {
  const context = await browser.newContext({
    viewport: { width, height: 950 },
    reducedMotion: animated ? "no-preference" : "reduce",
  });
  await installFixtures(context, "Student");
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "vi"),
  );
  const state = {
    dolphin: {
      id: 101,
      name: "Phin",
      species,
      weightGrams,
      storedNutritionGrams,
      stage,
      coinBalance: 50000,
      coinsEarnedTotal: 50000,
      checkInStreak: 1,
      checkedInToday: true,
      adoptedAt: "2026-11-14T00:00:00Z",
      equipment: structuredClone(DEFAULT_EQUIPMENT),
      hungry: false,
      dailyBurnGrams: 0,
      foodEfficiencyPercent: 80,
      feedingCycle: 0,
      dietHistory: "",
    },
    species: [...SPECIES],
    items: PREVIEW_ITEMS.map((i) => ({
      ...i,
      quantity: i.category === "food" ? 10 : i.quantity,
    })),
    nextUpgrade: stage === "ancient" ? null : UPGRADES[0],
    recentEntries: [],
    rank: 1,
    totalDolphins: 1,
    claimedRewards: [],
    decorSlots: 3,
  };
  const control = { fail: null, requests: [] };
  const response = () => ({
    ...state,
    items: priceItems(
      state.items,
      state.dolphin.weightGrams,
      new Set(),
      stage,
      species,
    ).map((item) =>
      item.category === "food"
        ? {
            ...item,
            growthGrams: cappedFoodGrowth(
              item.growthGrams,
              nutritionWeight(state.dolphin),
              stage,
            ),
          }
        : item,
    ),
  });
  await context.route("**/api/student/pond**", async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.split("/").at(-1);
    if (["buy", "equip", "feed", "digest"].includes(endpoint)) {
      const body = request.postData() ? request.postDataJSON() : {};
      control.requests.push({ endpoint, ...body });
      if (control.fail === endpoint)
        return route.fulfill({
          status: 409,
          json: { code: "DOLPHIN_POND_CHANGED", message: "Fixture conflict" },
        });
      if (endpoint === "buy") {
        await new Promise((resolve) => setTimeout(resolve, 150));
        const item = state.items.find((i) => i.key === body.itemKey);
        state.dolphin.coinBalance -= item.price * (body.quantity ?? 1);
        item.quantity = (item.quantity ?? 0) + (body.quantity ?? 1);
        item.owned = !["food", "material"].includes(item.category);
      } else if (endpoint === "equip") {
        if (body.category === "decor")
          state.dolphin.equipment.decor.push(body.itemKey);
        else state.dolphin.equipment[body.category] = body.itemKey;
      } else if (endpoint === "feed") {
        state.dolphin.weightGrams = Math.min(
          20000,
          state.dolphin.weightGrams + 500,
        );
        state.items.find((i) => i.key === body.itemKey).quantity--;
      } else {
        state.dolphin.weightGrams += 500;
        state.dolphin.storedNutritionGrams -= 500;
      }
    }
    const json =
      endpoint === "claim"
        ? { state: response(), added: [], totalAdded: 0 }
        : endpoint === "leaderboard"
          ? { top: [], me: null, totalDolphins: 1 }
          : endpoint === "ledger"
            ? { items: [], total: 0, page: 1, pageSize: 8 }
            : response();
    return route.fulfill({ json });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/student/pond`);
  await page.locator("[data-pond-shop-items]").waitFor();
  const category = (key) =>
    page
      .getByRole("group", { name: labels.shopFilter })
      .getByRole("button", { name: labels.categories[key], exact: true })
      .click();
  const toast = page.locator('[data-sonner-toast][data-visible="true"]');
  const clear = async () => {
    for (let i = 0; i < 5 && (await toast.count()); i++) {
      await toast
        .first()
        .getByRole("button", { name: locale.common.toast.dismiss })
        .click();
      await page.waitForTimeout(250);
    }
  };
  return { context, page, state, control, category, toast, clear, errors };
}

try {
  for (const width of [375, 768, 1440, 1920]) {
    const f = await fixture(width);
    for (const category of [
      "decor",
      "neck",
      "food",
      "material",
      "skin",
      "hat",
      "glasses",
      "back",
      "effect",
      "background",
    ]) {
      await f.category(category);
      if (category === "food") {
        await f.page
          .getByRole("note")
          .filter({ hasText: labels.locker.estimateHint })
          .waitFor();
        assert.equal(
          await f.page
            .locator('[data-shop-item="golden_fish"] [data-food-forecast]')
            .textContent(),
          text(labels.locker.estimate, { kg: "0.5" }),
        );
      }
      const boxes = await f.page
        .locator("[data-shop-item]")
        .evaluateAll((nodes) =>
          nodes.map((node) => ({
            width: node.getBoundingClientRect().width,
            overflow: node.scrollWidth > node.clientWidth + 1,
          })),
        );
      assert.ok(boxes.length > 0);
      assert.ok(
        boxes.every((box) => box.width <= 200 && !box.overflow),
        `Compact cards: ${category} at ${width}px`,
      );
      assert.equal(
        await f.page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        false,
      );
      if (category === "neck") {
        await f.page.locator("[data-pond-shop-items]").scrollIntoViewIfNeeded();
        await f.page.screenshot({
          path: path.join(output, `compact-${width}.png`),
        });
      }
    }
    await f.category("skin");
    await f.page
      .locator('[data-shop-item="sunset"]')
      .getByRole("button", {
        name: text(labels.showcaseOpen, { item: labels.items.sunset }),
      })
      .click();
    await f.page.getByRole("dialog").waitFor();
    await f.page.getByRole("button", { name: labels.showcaseClose }).click();
    assert.deepEqual(f.errors, []);
    await f.context.close();
    console.log(
      `All ten compact categories and skin preview ${width}px passed`,
    );
  }

  const f = await fixture(1440);
  for (const [category, key] of [
    ["food", "fish_snack"],
    ["material", "sea_pearl"],
    ["neck", "bow_tie"],
    ["skin", "sunset"],
    ["decor", "seagrass"],
  ]) {
    await f.category(category);
    const buy = f.page
      .locator(`[data-shop-item="${key}"]`)
      .getByRole("button", {
        name: text(labels.buyLabel, {
          item: labels.items[key],
          price: PREVIEW_ITEMS.find((i) => i.key === key).price,
        }),
      });
    const request = f.page.waitForResponse((r) => r.url().endsWith("/buy"));
    await buy.click();
    await request;
    await f.toast.filter({ hasText: labels.items[key] }).waitFor();
    assert.equal(
      await f.page
        .locator("[data-pond-shop-balance]")
        .getAttribute("aria-label"),
      text(labels.coinsLabel, { coins: f.state.dolphin.coinBalance }),
    );
    assert.equal(await f.toast.count(), 1);
    const box = await f.toast.boundingBox();
    assert.ok(
      box.y >= 65 && box.y < 200,
      "Feedback stays visible below the header while shopping",
    );
    await f.clear();
  }
  for (const [category, key, quantity] of [
    ["material", "sea_pearl", 10],
    ["food", "shrimp", 5],
  ]) {
    await f.category(category);
    const card = f.page.locator(`[data-shop-item="${key}"]`);
    const count = card.getByRole("spinbutton");
    const before = f.state.items.find((i) => i.key === key).quantity ?? 0;
    const balance = f.state.dolphin.coinBalance;
    const bodyWeight = f.state.dolphin.weightGrams;
    const forecast =
      category === "food"
        ? await card.locator("[data-food-forecast]").textContent()
        : null;
    await count.fill(String(quantity));
    if (category === "food")
      assert.equal(
        await card.locator("[data-food-forecast]").textContent(),
        forecast,
        "The forecast is per portion, not the selected purchase quantity",
      );
    const unitPrice = PREVIEW_ITEMS.find((i) => i.key === key).price;
    const button = card.getByRole("button", {
      name: text(labels.purchase.buyManyLabel, {
        item: labels.items[key],
        count: quantity,
        price: unitPrice * quantity,
      }),
    });
    assert.equal(await button.isDisabled(), false);
    const requestCount = f.control.requests.filter(
      (r) => r.endpoint === "buy",
    ).length;
    const response = f.page.waitForResponse((r) => r.url().endsWith("/buy"));
    await button.evaluate((el) => {
      el.click();
      el.click();
    });
    await response;
    await f.toast.filter({ hasText: labels.items[key] }).waitFor();
    assert.equal(
      f.state.items.find((i) => i.key === key).quantity,
      before + quantity,
    );
    assert.equal(f.state.dolphin.coinBalance, balance - unitPrice * quantity);
    assert.equal(
      f.state.dolphin.weightGrams,
      bodyWeight,
      "Buying stocks food and must not feed it",
    );
    if (category === "food")
      assert.equal(
        await card.locator("[data-food-forecast]").textContent(),
        forecast,
        "Newly bought and previously stocked food use the same current feeding estimate",
      );
    const requests = f.control.requests.filter((r) => r.endpoint === "buy");
    assert.equal(
      requests.length,
      requestCount + 1,
      "A double click sends one bulk purchase",
    );
    assert.equal(requests.at(-1).quantity, quantity);
    await f.page.waitForFunction(
      (id) => document.getElementById(id)?.value === "1",
      await count.getAttribute("id"),
    );
    assert.equal(
      await count.inputValue(),
      "1",
      "Successful bulk purchases reset the picker to one",
    );
    for (const invalid of ["0", "1.5", "1000", ""]) {
      await count.fill(invalid);
      assert.equal(
        await card.getByRole("button").last().isDisabled(),
        true,
        `Reject quantity ${invalid}`,
      );
    }
    await count.fill("1");
    await f.clear();
    await card.scrollIntoViewIfNeeded();
    await f.page.screenshot({
      path: path.join(output, `bulk-${category}.png`),
    });
  }
  await f.category("material");
  const retryCard = f.page.locator('[data-shop-item="sea_pearl"]');
  await retryCard.getByRole("spinbutton").fill("13");
  f.control.fail = "buy";
  const failedBalance = f.state.dolphin.coinBalance;
  await retryCard.getByRole("button").last().click();
  await f.toast.filter({ hasText: labels.errors.changed }).waitFor();
  assert.equal(
    await retryCard.getByRole("spinbutton").inputValue(),
    "13",
    "A failed purchase must preserve the requested quantity",
  );
  assert.equal(f.state.dolphin.coinBalance, failedBalance);
  f.control.fail = null;
  await f.clear();
  const expensive = f.page.locator('[data-shop-item="ocean_core"]');
  await expensive.getByRole("spinbutton").fill("999");
  assert.equal(
    await expensive.getByRole("button").last().isDisabled(),
    true,
    "Bulk price must fit the remaining balance",
  );
  await f.category("hat");
  f.control.fail = "equip";
  await f.page
    .locator('[data-shop-item="sailor_cap"]')
    .getByRole("button")
    .click();
  await f.toast.filter({ hasText: labels.notifications.equipFailed }).waitFor();
  assert.equal(
    f.state.items.find((i) => i.key === "sailor_cap").owned,
    true,
    "Purchased item stays owned after equip fails",
  );
  assert.equal(
    f.control.requests.filter(
      (r) => r.endpoint === "buy" && r.itemKey === "sailor_cap",
    ).length,
    1,
  );
  await f.clear();
  f.control.fail = "buy";
  const balance = f.state.dolphin.coinBalance;
  await f.page.locator('[data-shop-item="beanie"]').getByRole("button").click();
  await f.toast.filter({ hasText: labels.errors.changed }).waitFor();
  assert.equal(f.state.dolphin.coinBalance, balance);
  assert.equal(await f.toast.locator('[data-type="success"]').count(), 0);
  await f.clear();
  f.control.fail = null;
  const locker = f.page.getByRole("group", { name: labels.locker.title });
  await locker
    .getByRole("button", {
      name: text(labels.locker.feedOne, {
        item: labels.items.golden_fish,
        count: 10,
      }),
    })
    .click();
  await f.toast
    .filter({
      hasText: text(labels.notifications.upgradeReady, {
        name: "Phin",
        kg: "20.0",
      }),
    })
    .waitFor();
  assert.equal(f.state.dolphin.weightGrams, 20000);
  await f.page.locator("[data-pond-growth-reminder]").waitFor();
  await f.toast
    .getByRole("button", { name: labels.tabs.upgrade, exact: true })
    .click();
  assert.equal(
    await f.page
      .getByRole("tab", { name: labels.tabs.upgrade, exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  await f.page.reload();
  await f.page.locator("[data-pond-growth-reminder]").waitFor();
  assert.equal(
    await f.page
      .getByRole("group", { name: labels.locker.title })
      .getByRole("button", { name: labels.locker.full })
      .first()
      .isDisabled(),
    true,
  );
  assert.deepEqual(f.errors, []);
  await f.context.close();
  console.log(
    "Purchases, errors, partial equip failure, cap reminder, CTA and reload passed",
  );

  const h = await fixture(1280, "hector", 16000, 4000);
  await h.page
    .locator("[data-pond-growth-reminder]")
    .filter({ hasText: labels.notifications.digestReady })
    .waitFor();
  for (let i = 0; i < 8; i++) {
    await h.page
      .locator("[data-pond-summary]")
      .getByRole("button", { name: labels.feeding.digest })
      .click();
    await h.page.waitForFunction(
      (expected) =>
        document
          .querySelector('[data-pond-summary] [role="progressbar"]')
          ?.getAttribute("aria-valuetext") === `${expected}/20 kg`,
      (16.5 + i * 0.5).toFixed(1),
    );
    assert.equal(
      await h.toast.count(),
      1,
      "Rapid feeding must replace a single toast",
    );
    if (i < 7)
      assert.equal(
        await h.toast
          .filter({ hasText: labels.notifications.digestHint })
          .count(),
        0,
        "Do not keep a previous nutrition cap description when replacing the toast",
      );
  }
  await h.toast
    .filter({
      hasText: text(labels.notifications.upgradeReady, {
        name: "Phin",
        kg: "20.0",
      }),
    })
    .waitFor();
  assert.equal(h.state.dolphin.weightGrams, 20000);
  await h.page.mouse.move(0, 0);
  await h.toast.waitFor({ state: "detached", timeout: 4500 });
  await h.page.waitForTimeout(500);
  assert.equal(
    await h.toast.count(),
    0,
    "No queued feeding notifications appear afterwards",
  );
  assert.equal(
    h.control.requests.filter((r) => r.endpoint === "digest").length,
    8,
  );
  assert.deepEqual(h.errors, []);
  await h.context.close();
  console.log(
    "Eight repeated bites: one short toast, no repeated reminder or notification backlog passed",
  );

  const max = await fixture(768, "hector", 220000, 0, "ancient");
  assert.equal(
    await max.page.locator("[data-pond-growth-reminder]").count(),
    0,
    "Final unlocked level must not ask for another breakthrough",
  );
  await max.context.close();

  const a = await fixture(1280, "bottlenose", 5000, 0, "baby", true);
  a.state.dolphin.checkedInToday = false;
  await a.page.reload();
  const fish = a.page.locator("[data-pond-dolphin]");
  await fish.waitFor();
  assert.equal(
    await fish.locator(".pd-zzz").count(),
    0,
    "Daily check-in must not force a fed dolphin to sleep",
  );
  await fish.dispatchEvent("click");
  await fish.locator(".pd-twinkle").first().waitFor();
  const feedOne = a.page
    .getByRole("group", { name: labels.locker.title })
    .getByRole("button")
    .last();
  for (let i = 0; i < 6; i++) {
    const response = a.page.waitForResponse((r) => r.url().endsWith("/feed"));
    await feedOne.click();
    await response;
    assert.equal(await fish.locator(".pd-zzz").count(), 0);
    assert.equal(await fish.locator(".pd-eye").count(), 1);
  }
  await a.page.waitForFunction(
    () => document.querySelector("[data-pond-food]")?.style.opacity === "0",
    null,
    { timeout: 20000 },
  );
  await a.page.waitForTimeout(2600);
  assert.equal(
    await fish.locator(".pd-zzz").count(),
    0,
    "Stay awake after finishing the meal",
  );
  assert.equal(await fish.locator(".pd-eye").count(), 1);
  assert.equal(
    a.control.requests.filter((r) => r.endpoint === "feed").length,
    6,
  );
  assert.deepEqual(a.errors, []);
  await a.page.screenshot({ path: path.join(output, "feeding-finished.png") });
  await a.context.close();
  console.log(
    "Animated rapid feeding finishes, petting and meals keep eyes open passed",
  );
} finally {
  await browser.close();
}
