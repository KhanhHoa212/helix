// Routed overview fixture: completed paint must never reach a future lesson.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = "artifacts/voyage-progress";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const [width, kind] of [
    [1440, "today"],
    [390, "today"],
    [1440, "rescheduled"],
    [390, "rescheduled"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    await installFixtures(context, "Student");
    const dates =
      kind === "today"
        ? ["2026-11-10", "2026-11-11", "2026-11-17", "2026-11-18", "2026-11-19"]
        : [
            "2026-11-10",
            "2026-11-11",
            "2026-11-19",
            "2026-11-12",
            "2026-11-13",
          ];
    const sessions = dates.map((sessionDate, index) => ({
      id: index + 1,
      classId: 1,
      className: "Route test",
      classSessionNumber: index + 1,
      mentorId: 7,
      mentorName: "Mentor",
      sessionDate,
      startTime: "17:00:00",
      endTime: "19:00:00",
      status: index === 2 ? "Upcoming" : "Done",
      updatedAt: "2026-11-01T00:00:00Z",
    }));
    await context.route("**/api/student/pond**", (route) =>
      route.fulfill({
        json: route.request().url().endsWith("check-in")
          ? {
              creditedCoins: 0,
              newLoginCoins: 0,
              studiedToday: true,
              pendingCoins: 0,
              coinBalance: 0,
            }
          : {
              dolphin: { id: 1 },
              items: [],
              species: [],
              recentEntries: [],
              claimedRewards: [],
              decorSlots: 0,
              totalDolphins: 1,
            },
      }),
    );
    await context.route("**/api/sessions?*", (route) =>
      route.fulfill({
        json: {
          items: sessions,
          pageNumber: 1,
          pageSize: 100,
          totalCount: 5,
          totalPages: 1,
        },
      }),
    );
    await context.route("**/api/assignments?*", (route) =>
      route.fulfill({
        json: {
          items: [],
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
        },
      }),
    );
    await context.route("**/api/student/ai-practice/context", (route) =>
      route.fulfill({
        json: {
          streakDays: 0,
          effectiveCefrLevel: "A1",
          weeklyActiveDays: [],
          skillSummaries: [],
        },
      }),
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-11-17T05:00:00Z"));
    await page.goto(`${origin}/student`);
    await page.locator('[data-voyage-stop="current"]').waitFor();
    const result = await page
      .locator("[data-voyage-progress]")
      .evaluate((path) => {
        const current = path
          .closest("ol")
          .querySelector('[data-voyage-stop="current"]');
        const center = parseFloat(current.style.left);
        const length = path.getTotalLength();
        const samples = Array.from(
          { length: 501 },
          (_, index) => path.getPointAtLength((length * index) / 500).x,
        );
        return {
          segments: path.getAttribute("d").split("M").length - 1,
          paintsFuture: samples.some((x) => Math.abs(x - center) < 20),
        };
      });
    if (kind === "rescheduled") {
      assert.equal(
        result.segments,
        2,
        "rescheduled future gaps break the painted line",
      );
      assert.equal(
        result.paintsFuture,
        false,
        "no painting through a future day",
      );
      assert.equal(await page.locator('[data-voyage-stop="done"]').count(), 4);
    } else {
      assert.equal(result.segments, 1);
      assert.equal(
        result.paintsFuture,
        true,
        "Tuesday is included before its lesson starts",
      );
      const lastX = await page
        .locator("[data-voyage-progress]")
        .evaluate((path) => path.getPointAtLength(path.getTotalLength()).x);
      const currentX = await page
        .locator('[data-voyage-stop="current"]')
        .evaluate((stop) => parseFloat(stop.style.left));
      assert.equal(
        lastX,
        currentX,
        "paint ends exactly at Tuesday, not Wednesday",
      );
      const mascot = await page.locator(".voyage-phin").boundingBox();
      const stop = await page
        .locator('[data-voyage-stop="current"] button')
        .boundingBox();
      assert.ok(
        Math.abs(mascot.x + mascot.width / 2 - stop.x - stop.width / 2) < 2,
        "Phin is centered over Tuesday",
      );
      assert.equal(
        await page.locator('[data-voyage-stop="done"]').count(),
        2,
        "today's unended lesson remains current, not completed",
      );
    }
    await page.locator("#voyage-title").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${output}/${width}-${kind}.png` });
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    "PASS desktop/mobile journey: Tuesday included, Wednesday excluded, Phin centered, rescheduled gaps preserved",
  );
} finally {
  await browser.close();
}
