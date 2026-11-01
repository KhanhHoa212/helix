// Real timetable UI, synthetic HTTP responses; no database changes.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const role of ["Mentor", "Student", "Coordinator"]) {
    for (const width of [375, 1440]) {
      const context = await browser.newContext({
        locale: "en-GB",
        viewport: { width, height: 950 },
      });
      await context.addInitScript(() =>
        localStorage.setItem("helix.ui.language.v1", "en"),
      );
      const state = await installFixtures(context, role);
      state.cancelledSessionId = 4;
      if (role === "Coordinator") {
        await context.route("**/api/sessions/options", (route) =>
          route.fulfill({
            json: { classes: [], mentors: [] },
          }),
        );
      }
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const path =
        role === "Coordinator"
          ? "/coordinator/sessions"
          : `/${role.toLowerCase()}/timetable`;
      await page.goto(`${origin}${path}?week=2026-10-19`);
      await page
        .getByRole("button", { name: /Foundation B2, Session 1, 2026-10-23,/ })
        .filter({ visible: true })
        .waitFor();
      assert.equal(
        await page.getByRole("button", { name: /Writing lesson/ }).count(),
        0,
      );
      const requests = state.requests.filter(
        (url) => url.pathname === "/api/sessions",
      );
      assert.ok(requests.length > 0);
      assert.ok(
        requests.every(
          (url) => url.searchParams.get("excludeCancelled") === "true",
        ),
      );
      await page
        .getByRole("button", { name: "Table View", exact: true })
        .click();
      if (width >= 768)
        await page
          .getByRole("row")
          .filter({ hasText: "Foundation B2" })
          .waitFor();
      else
        await page
          .getByRole("button", {
            name: /Foundation B2, Session 1, 2026-10-23,/,
          })
          .filter({ visible: true })
          .waitFor();
      assert.equal(
        await page
          .getByRole("row")
          .filter({ hasText: "Foundation B2" })
          .filter({ visible: true })
          .count(),
        width >= 768 ? 1 : 0,
      );
      assert.equal(
        await page
          .getByRole("row")
          .filter({ hasText: "Writing lesson" })
          .count(),
        0,
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(state.writes, []);
      await context.close();
      console.log(
        `PASS ${role} ${width}px: cancelled slot absent in calendar and table; server-side filter requested.`,
      );
    }
  }
} finally {
  await browser.close();
}
