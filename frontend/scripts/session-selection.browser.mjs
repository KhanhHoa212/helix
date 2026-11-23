// Selection/navigation regression, using the real React workspace and controlled HTTP.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { installWorkspaceFixtures } from "./teaching-workspace.browser.mjs";
const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const out = "artifacts/session-selection";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true }),
  checks = [];
try {
  for (const width of [375, 1440])
    for (const [name, now, expected] of [
      ["ongoing", "2026-11-15T01:00:00Z", 915],
      ["upcoming", "2026-11-15T02:00:00Z", 917],
      ["completed", "2026-11-30T01:00:00Z", 920],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height: 950 },
        timezoneId: "America/Los_Angeles",
      });
      await context.addInitScript(() =>
        localStorage.setItem("helix.ui.language.v1", "en"),
      );
      const state = await installWorkspaceFixtures(context, {
        sessions: Array.from({ length: 20 }, (_, i) => ({
          id: 901 + i,
          classId: 13,
          className: "Communication B2",
          mentorId: 2,
          mentorName: "Workspace Mentor",
          classSessionNumber: i + 1,
          sessionDate: `2026-11-${String(i + 1).padStart(2, "0")}`,
          startTime: "07:00:00",
          endTime: "09:00:00",
          status: i === 15 ? "Cancelled" : "Upcoming",
          updatedAt: "2026-10-22T03:00:00Z",
        })),
      });
      const page = await context.newPage(),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.install({ time: Date.parse(now) });
      await page.goto(origin + "/mentor/classes");
      await page
        .getByRole("button", { name: /Open workspace/i })
        .click();
      await page.waitForURL(
        `**/mentor/classes/13/sessions/${expected}?view=session&tab=overview`,
      );
      await page
        .locator(`[data-session-overview][data-session-id="${expected}"]`)
        .waitFor();
      assert.equal(
        await page
          .getByRole("navigation", { name: "Session workspace", exact: true })
          .getByRole("button", { name: "Overview", exact: true })
          .getAttribute("aria-current"),
        "page",
      );
      if (width < 900)
        await page
          .getByRole("button", { name: "Show session slots", exact: true })
          .click();
      const panel = page.locator("#session-slots");
      await panel
        .locator(`button[data-session-id="${expected}"][aria-current="true"]`)
        .waitFor();
      assert.equal(
        await panel.locator('button[data-session-id="901"]').count(),
        0,
        "initial current lesson must open sidebar page two",
      );
      await page.screenshot({
        path: `${out}/${name}-${width}.png`,
        fullPage: true,
      });
      await page.reload();
      await page
        .locator(`[data-session-overview][data-session-id="${expected}"]`)
        .waitFor();
      await page.goto(
        origin + "/mentor/classes/13/sessions/901?view=session&tab=overview",
      );
      await page
        .locator('[data-session-overview][data-session-id="901"]')
        .waitFor();
      if (width < 900)
        await page
          .getByRole("button", { name: "Show session slots", exact: true })
          .click();
      await panel
        .getByRole("button", { name: "Next page", exact: true })
        .click();
      await page
        .locator('[data-session-overview][data-session-id="911"]')
        .waitFor();
      await panel
        .getByRole("button", { name: "Previous page", exact: true })
        .click();
      await page
        .locator('[data-session-overview][data-session-id="901"]')
        .waitFor();
      assert.deepEqual(errors, []);
      assert.deepEqual(state.writes, []);
      assert.deepEqual(state.unexpected, []);
      checks.push(
        `${width}px ${name}: class card selects ${expected}, aligns sidebar page, preserves Overview, reload and explicit links; paging remains usable`,
      );
      console.log("PASS", checks.at(-1));
      await context.close();
    }
  await writeFile(`${out}/result.json`, JSON.stringify(checks, null, 2));
} finally {
  await browser.close();
}
