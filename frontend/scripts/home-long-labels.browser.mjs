import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  LEARNING_SNAPSHOT_PATH,
  replyLearningSnapshot,
} from "./learning-snapshot-mock.mjs";

// Layout-only fixtures: no real logins, writes, or production student data.
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = "artifacts/home-long-labels";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const checks = [];
try {
  for (const kind of ["spaced", "unbroken"]) {
    const className =
      kind === "spaced"
        ? "Class TESSTClass ".repeat(45)
        : "VeryLongClassName".repeat(50);
    const context = await browser.newContext({ reducedMotion: "reduce" });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "vi"),
    );
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date("2026-11-15T10:00:00Z"));
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const session = {
      id: 1,
      classId: 1,
      className,
      mentorId: 2,
      mentorName: "Lê Hoàng Nam",
      sessionDate: "2026-11-15",
      startTime: "19:00:00",
      endTime: "21:00:00",
      status: "Upcoming",
      classSessionNumber: 1,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    };
    const empty = {
      items: [],
      pageNumber: 1,
      pageSize: 100,
      totalCount: 0,
      totalPages: 0,
    };
    await page.route("**/api/**", async function handle(route) {
      const path = new URL(route.request().url()).pathname;
      if (!path.startsWith("/api/")) return route.continue();
      if (path === LEARNING_SNAPSHOT_PATH)
        return replyLearningSnapshot(route, handle);
      let json;
      if (path === "/api/auth/refresh")
        json = {
          isAuthenticated: true,
          accessToken: "layout-fixture",
          user: {
            id: 1,
            email: "layout@example.test",
            fullName: "Student Test",
            role: "Student",
            status: "Active",
          },
        };
      else if (path === "/api/student/pond")
        json = {
          dolphin: { id: 1 },
          items: [],
          recentEntries: [],
          claimedRewards: [],
          species: [],
          totalDolphins: 1,
          decorSlots: 0,
        };
      else if (path === "/api/student/pond/check-in")
        json = {
          newLoginCoins: 0,
          studiedToday: true,
          creditedCoins: 0,
          pendingCoins: 0,
          coinBalance: 20,
        };
      else if (path === "/api/sessions")
        json = { ...empty, items: [session], totalCount: 1, totalPages: 1 };
      else if (path === "/api/assignments") json = empty;
      else if (path === "/api/student/ai-practice/context")
        json = {
          streakDays: 2,
          effectiveCefrLevel: "A1",
          weeklyActiveDays: [],
          skillSummaries: [],
        };
      else if (path === "/api/learningprofiles/me")
        json = { isCompleted: true };
      else
        return route.fulfill({
          status: 404,
          json: {
            title: "UI fixture has no data for this optional widget",
            status: 404,
          },
        });
      return route.fulfill({ json });
    });
    await page.goto(`${origin}/student`);
    try {
      await page.locator("[data-next-lesson]").waitFor();
    } catch (error) {
      await page.screenshot({ path: `${output}/failure.png` });
      console.error({
        url: page.url(),
        errors,
        body: (await page.locator("body").innerText()).slice(0, 1400),
      });
      throw error;
    }
    const toggle = page.locator(".corner-phin button[aria-expanded]");
    if ((await toggle.getAttribute("aria-expanded")) === "true")
      await toggle.click();
    await toggle.click();
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      const tile = await page.locator("[data-next-lesson]").boundingBox();
      const label = page.locator("[data-lesson-title]");
      const box = await label.boundingBox();
      assert.ok(
        box.x >= tile.x && box.x + box.width <= tile.x + tile.width + 1,
      );
      assert.ok(
        await label.evaluate(
          (n) =>
            n.clientHeight <=
            parseFloat(getComputedStyle(n).lineHeight) * 2 + 1,
        ),
      );
      assert.ok((await label.getAttribute("title")).includes(className));
      const agenda = page.locator("[data-phin-speech] li button").first();
      const agendaBox = await agenda.boundingBox();
      const agendaText = agenda.locator("span.truncate");
      const textBox = await agendaText.boundingBox();
      assert.ok(
        textBox.x >= agendaBox.x &&
          textBox.x + textBox.width <= agendaBox.x + agendaBox.width + 1,
      );
      assert.ok((await agenda.getAttribute("title")).includes(className));
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${kind} at ${width} has no page overflow`,
      );
      await page.screenshot({ path: `${output}/${kind}-${width}.png` });
      checks.push(
        `${kind} class name stays within countdown and Phin at ${width}px; full name remains available`,
      );
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ checks }, null, 2));
  console.log(`PASS: ${checks.length} long-name layout cases`);
} finally {
  await browser.close();
}
