// Pond actions show at once while a slow server confirms them; a refusal rolls the view back.
// Intercepted APIs only: the fake server answers each pond command after SERVER_DELAY_MS.
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import path from "node:path";
import assert from "node:assert/strict";
import { PREVIEW_ITEMS } from "../src/features/student/pond/pondCatalog.ts";

const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4203";
const SERVER_DELAY_MS = 2000;
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4203",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
const now = new Date().toISOString();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freshState() {
  return {
    dolphin: {
      id: 1,
      name: "Phin",
      species: "bottlenose",
      weightGrams: 5000,
      stage: "baby",
      coinBalance: 1000,
      coinsEarnedTotal: 1000,
      checkInStreak: 1,
      checkedInToday: true,
      adoptedAt: now,
      updatedAt: now,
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
      hungry: false,
      dailyBurnGrams: 150,
      foodEfficiencyPercent: 90,
      growthLevel: 1,
      upgradeAttempts: 0,
      storedNutritionGrams: 0,
      feedingCycle: 0,
      dietHistory: "",
    },
    species: ["bottlenose"],
    items: PREVIEW_ITEMS.map((i) => ({
      ...i,
      locked:
        Boolean(i.requiredStage && i.requiredStage !== "baby") ||
        Boolean(i.requiredSpecies && i.requiredSpecies !== "bottlenose"),
    })),
    recentEntries: [],
    rank: 1,
    totalDolphins: 1,
    claimedRewards: [],
    decorSlots: 3,
    nextUpgrade: null,
    pendingLoginCoins: 0,
  };
}

async function openPond(width, server) {
  const context = await browser.newContext({
    viewport: { width, height: 950 },
  });
  await context.addInitScript(() => {
    localStorage.setItem("helix.ui.language.v1", "en");
    sessionStorage.setItem("helix_learning_profile_dismissed", "true");
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const u = new URL(request.url());
    if (!u.pathname.startsWith("/api/")) return route.continue();
    if (u.pathname === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "mock",
          user: {
            id: 2,
            role: "Student",
            fullName: "S",
            email: "s@example.invalid",
            status: "Active",
          },
        },
      });
    if (u.pathname === "/api/student/pond" && request.method() === "GET")
      return route.fulfill({ json: server.state });
    if (u.pathname === "/api/student/pond/claim")
      return route.fulfill({ json: { totalAdded: 0, state: server.state } });
    if (u.pathname === "/api/student/pond/check-in")
      return route.fulfill({
        json: {
          newLoginCoins: 0,
          studiedToday: true,
          creditedCoins: 0,
          pendingCoins: 0,
          coinBalance: server.state.dolphin.coinBalance,
          streak: 1,
          streakDay: 1,
          chestSkin: null,
          chestCoins: 0,
        },
      });
    const command = u.pathname.replace("/api/student/pond/", "");
    if (command === "buy" || command === "equip") {
      const body = request.postDataJSON();
      server.log.push({ command, at: Date.now(), body });
      await sleep(SERVER_DELAY_MS);
      if (server.refuse?.(command, body))
        return route.fulfill({
          status: 409,
          json: {
            message: "Not enough coins yet.",
            code: "POND_NOT_ENOUGH_COINS",
          },
        });
      const s = structuredClone(server.state);
      if (command === "buy") {
        const item = s.items.find((i) => i.key === body.itemKey);
        s.dolphin.coinBalance -= item.price * body.quantity;
        if (item.category === "food" || item.category === "material")
          item.quantity += body.quantity;
        else {
          item.owned = true;
          item.quantity = 1;
        }
      } else {
        s.dolphin.equipment[body.category] = body.itemKey;
      }
      server.state = s;
      return route.fulfill({ json: s });
    }
    return route.fulfill({
      json: {
        items: [],
        totalCount: 0,
        pageNumber: 1,
        pageSize: 20,
        totalPages: 1,
      },
    });
  });
  await page.goto(`${origin}/student/pond`);
  await page
    .getByLabel("1000 coins", { exact: true })
    .first()
    .waitFor({ timeout: 60000 });
  return { page, context, errors };
}

let browser;
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await sleep(250);
  }
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });

  // 1. Buying a hat: coins, ownership and the outfit change at once; the server confirms later.
  for (const width of [1280, 390]) {
    const server = { state: freshState(), log: [] };
    const { page, context, errors } = await openPond(width, server);
    await page.getByRole("button", { name: "Hats", exact: true }).click();
    const buy = page
      .getByRole("button", { name: "Buy Sailor cap for 80 coins" })
      .first();
    await buy.scrollIntoViewIfNeeded();
    const clicked = Date.now();
    await buy.click();
    await page
      .getByLabel("920 coins", { exact: true })
      .first()
      .waitFor({ timeout: 1500 });
    const shownAfter = Date.now() - clicked;
    assert.ok(shownAfter < 600, `coins updated after ${shownAfter} ms`);
    // Both commands go out without waiting for each other's reply to be shown.
    await sleep(SERVER_DELAY_MS * 2 + 800);
    assert.deepEqual(
      server.log.map((r) => r.command),
      ["buy", "equip"],
    );
    assert.equal(server.state.dolphin.equipment.hat, "sailor_cap");
    await page
      .getByLabel("920 coins", { exact: true })
      .first()
      .waitFor({ timeout: 1000 });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        scenario: "buy shows at once",
        width,
        uiUpdateMs: shownAfter,
        serverMs: SERVER_DELAY_MS,
        requests: server.log.map((r) => r.command),
      }),
    );
    await context.close();
  }

  // 2. Several quick purchases: every click shows at once, the server receives them in order.
  {
    const server = { state: freshState(), log: [] };
    const { page, context, errors } = await openPond(1280, server);
    const clicked = Date.now();
    for (const [category, label, after] of [
      ["Hats", "Buy Sailor cap for 80 coins", "920"],
      ["Glasses", "Buy Round glasses for 70 coins", "850"],
      ["Neckwear", "Buy Bow tie for 70 coins", "780"],
    ]) {
      await page.getByRole("button", { name: category, exact: true }).click();
      await page.getByRole("button", { name: label }).first().click();
      await page
        .getByLabel(`${after} coins`, { exact: true })
        .first()
        .waitFor({ timeout: 1500 });
    }
    const allShown = Date.now() - clicked;
    assert.ok(allShown < 1500, `three purchases shown after ${allShown} ms`);
    await sleep(SERVER_DELAY_MS * 6 + 1000);
    assert.deepEqual(
      server.log.map((r) => r.body.itemKey ?? r.body.category),
      [
        "sailor_cap",
        "sailor_cap",
        "round_glasses",
        "round_glasses",
        "bow_tie",
        "bow_tie",
      ],
    );
    assert.equal(server.state.dolphin.coinBalance, 780);
    await page
      .getByLabel("780 coins", { exact: true })
      .first()
      .waitFor({ timeout: 1000 });
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        scenario: "three quick purchases",
        allShownMs: allShown,
        serverTotalMs: SERVER_DELAY_MS * 6,
      }),
    );
    await context.close();
  }

  // 3. The server refuses: the view returns to the server's numbers and says why.
  {
    const server = {
      state: freshState(),
      log: [],
      refuse: (command) => command === "buy",
    };
    const { page, context, errors } = await openPond(1280, server);
    await page.getByRole("button", { name: "Hats", exact: true }).click();
    await page
      .getByRole("button", { name: "Buy Sailor cap for 80 coins" })
      .first()
      .click();
    await page
      .getByLabel("920 coins", { exact: true })
      .first()
      .waitFor({ timeout: 1500 });
    await page
      .getByText("Not enough coins yet.")
      .first()
      .waitFor({ timeout: SERVER_DELAY_MS * 3 });
    await page
      .getByLabel("1000 coins", { exact: true })
      .first()
      .waitFor({ timeout: 2000 });
    assert.equal(server.state.dolphin.equipment.hat, null);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        scenario: "refused purchase rolls back",
        coinsAfter: 1000,
        toast: "Not enough coins yet.",
      }),
    );
    await context.close();
  }
  // 4. Wardrobe: wearing an owned item shows at once and is saved in the background.
  {
    const start = freshState();
    start.items = start.items.map((i) =>
      i.key === "sailor_cap" ? { ...i, owned: true, quantity: 1 } : i,
    );
    const server = { state: start, log: [] };
    const { page, context, errors } = await openPond(1280, server);
    await page.getByText("Wardrobe", { exact: true }).first().click();
    const cap = page.getByRole("button", { name: "Sailor cap" }).first();
    await cap.waitFor();
    const clicked = Date.now();
    await cap.click();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("button[aria-pressed]")].some(
          (b) =>
            b.textContent.includes("Sailor cap") &&
            b.getAttribute("aria-pressed") === "true",
        ),
      null,
      { timeout: 1500 },
    );
    const shownAfter = Date.now() - clicked;
    assert.ok(shownAfter < 600, `outfit updated after ${shownAfter} ms`);
    await sleep(SERVER_DELAY_MS + 800);
    assert.deepEqual(
      server.log.map((r) => [r.command, r.body.itemKey]),
      [["equip", "sailor_cap"]],
    );
    assert.equal(server.state.dolphin.equipment.hat, "sailor_cap");
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        scenario: "wardrobe wear shows at once",
        uiUpdateMs: shownAfter,
        serverMs: SERVER_DELAY_MS,
      }),
    );
    await context.close();
  }
} finally {
  await browser?.close();
  vite.kill();
}
