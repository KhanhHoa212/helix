// Saved-plan UI regression with isolated synthetic HTTP fixtures. No real users or database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4239";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4239",
    "--strictPort",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const stamp = "2026-10-17T03:00:00+00:00";
const nextStamp = "2026-10-17T03:01:00+00:00";
const base = {
  id: 1,
  name: "Foundation A1",
  courseId: 2,
  courseName: "English Foundation",
  programId: 1,
  programStartDate: "2026-01-01",
  programEndDate: "2027-12-31",
  programName: "Hope English",
  status: "Upcoming",
  programStatus: "Draft",
  courseStatus: "Active",
  capacity: 20,
  mentorId: 50,
  mentorName: "Mentor A",
  mentor: { id: 50, fullName: "Mentor A", email: "mentor@example.test" },
  startDate: "2026-12-07",
  endDate: "2026-12-13",
  schedulePattern: null,
  scheduleSlots: [
    { dayOfWeek: "Monday", startTime: "18:00:00", endTime: "19:30:00" },
    { dayOfWeek: "Thursday", startTime: "19:30:00", endTime: "21:00:00" },
  ],
  sessionsCount: 0,
  nonCancelledSessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  upcomingSessions: [],
  activeEnrollmentsCount: 0,
  hasDeliveryStarted: false,
  canGenerateSessions: true,
  canReassignMentor: true,
  canRebuildSessions: true,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
};
const session = (id) => ({
  id,
  classId: 1,
  className: base.name,
  mentorId: 50,
  mentorName: "Mentor A",
  sessionDate: id % 2 ? "2026-12-07" : "2026-12-10",
  startTime: "18:00:00",
  endTime: "19:30:00",
  status: "Upcoming",
  updatedAt: stamp,
});
const paged = (items) => ({
  items,
  pageNumber: 1,
  pageSize: 20,
  totalCount: items.length,
  totalPages: Math.ceil(items.length / 20),
});
let browser;
const errors = [];
const checks = [];
async function open(mode) {
  const state = {
    source: { ...base },
    rows: [],
    posts: 0,
    previewReads: 0,
    blocked: mode === "blocked",
    failPreview: mode === "preview-error",
    conflict: mode === "generate-stale",
  };
  if (!mode.startsWith("generate")) {
    state.rows = [session(1), session(2)];
    state.source = {
      ...base,
      sessionsCount: 2,
      nonCancelledSessionsCount: 2,
      upcomingSessionsCount: 2,
      upcomingSessions: state.rows,
    };
  }
  if (mode === "started")
    state.source = {
      ...state.source,
      hasDeliveryStarted: true,
      canRebuildSessions: false,
      canGenerateSessions: false,
    };
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.localStorage.setItem("helix.ui.language.v1", "en");
  });
  await page.route("**/*microsoft_signalr*.js*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export const LogLevel={Warning:3};export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
    }),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/timetable/configuration")
      return route.fulfill({
        json: {
          version: "00000000-0000-0000-0000-000000000001",
          slots: [
            { number: 1, startTime: "18:00:00", endTime: "19:30:00" },
            { number: 2, startTime: "19:30:00", endTime: "21:00:00" },
          ],
        },
      });
    if (path === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 7,
            role: "Coordinator",
            status: "Active",
            fullName: "Coordinator Test",
            email: "review@example.test",
          },
        },
      });
    if (path.endsWith("unread-count"))
      return route.fulfill({ json: { count: 0 } });
    if (path === "/api/classes")
      return route.fulfill({ json: paged([state.source]) });
    if (path === "/api/classes/1") return route.fulfill({ json: state.source });
    if (path === "/api/courses")
      return route.fulfill({
        json: paged([
          { id: 2, name: base.courseName, programId: 1, status: "Active" },
        ]),
      });
    if (path === "/api/classes/available-mentors")
      return route.fulfill({ json: [] });
    if (path === "/api/sessions")
      return route.fulfill({ json: paged(state.rows) });
    if (path === "/api/classes/1/schedule-preview") {
      state.previewReads++;
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (state.failPreview)
        return route.fulfill({
          status: 503,
          json: { message: "Schedule preview unavailable." },
        });
      return route.fulfill({
        json: {
          expectedClassUpdatedAt: state.source.updatedAt,
          expectedSessionsVersion: "A".repeat(64),
          replacedSessionsCount: 2,
          plannedSessionsCount: 2,
          linkedMaterialsCount: 0,
          linkedAssignmentsCount: state.blocked ? 1 : 0,
          canRebuild: !state.blocked && mode !== "unchanged",
          hasChanges: mode !== "unchanged",
          preservesSessionIds: mode === "unchanged",
          retainedCancelledSessionsCount: 0,
          blockedReason: state.blocked
            ? "Upcoming sessions have linked assignments. Manage them individually."
            : null,
          firstSessions: [session(1), session(2)],
        },
      });
    }
    if (path === "/api/classes/1/generate-sessions") {
      state.posts++;
      const body = route.request().postDataJSON();
      assert.deepEqual(Object.keys(body).sort(), [
        "expectedClassUpdatedAt",
        "meetingLink",
        "notes",
      ]);
      assert.equal(body.expectedClassUpdatedAt, state.source.updatedAt);
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (state.conflict) {
        state.source = { ...state.source, updatedAt: nextStamp };
        return route.fulfill({
          status: 409,
          json: {
            message: "The class setup changed. Review the saved schedule.",
          },
        });
      }
      state.rows = [session(1), session(2)];
      state.source = {
        ...state.source,
        updatedAt: nextStamp,
        sessionsCount: 2,
        nonCancelledSessionsCount: 2,
        upcomingSessionsCount: 2,
        upcomingSessions: state.rows,
      };
      return route.fulfill({ json: state.rows });
    }
    if (path === "/api/sessions/1/cancel") {
      const body = route.request().postDataJSON();
      assert.equal(body.reason, "School holiday");
      assert.equal(body.expectedUpdatedAt, stamp);
      state.posts++;
      state.rows = state.rows.map((row) =>
        row.id === 1 ? { ...row, status: "Cancelled" } : row,
      );
      state.source = {
        ...state.source,
        nonCancelledSessionsCount: 1,
        upcomingSessionsCount: 1,
        cancelledSessionsCount: 1,
      };
      return route.fulfill({ json: state.rows[0] });
    }
    if (path === "/api/classes/1/rebuild-sessions") {
      state.posts++;
      assert.equal(
        route.request().postDataJSON().expectedClassUpdatedAt,
        stamp,
      );
      assert.equal(
        route.request().postDataJSON().expectedSessionsVersion,
        "A".repeat(64),
      );
      const body = route.request().postDataJSON();
      assert.equal(
        body.schedule.startDate,
        mode === "replace-success" ? "2027-01-04" : base.startDate,
      );
      assert.equal(
        body.schedule.endDate,
        mode === "replace-success" ? "2027-01-10" : base.endDate,
      );
      assert.equal(body.schedule.slots.length, 2);
      if (mode === "replace-success") {
        assert.equal(body.schedule.slots[0].startTime, "19:30");
        assert.equal(body.schedule.slots[0].endTime, "21:00");
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (mode === "race") {
        state.blocked = true;
        return route.fulfill({
          status: 409,
          json: {
            message: "Rebuild is blocked: content was linked after preview.",
          },
        });
      }
      state.rows = [session(3), session(4)];
      state.source = {
        ...state.source,
        updatedAt: nextStamp,
        sessionsCount: 2,
        nonCancelledSessionsCount: 2,
        cancelledSessionsCount: 0,
        upcomingSessions: state.rows,
      };
      return route.fulfill({
        json: { deletedSessionsCount: 2, createdSessionsCount: 2 },
      });
    }
    return route.fulfill({ json: paged([]) });
  });
  await page.goto(
    origin +
      (mode.startsWith("generate")
        ? "/coordinator/classes/1/settings#generate"
        : "/coordinator/classes/1/sessions"),
  );
  return { page, state };
}
async function rebuildDialog(page) {
  await page
    .getByRole("button", { name: "Rebuild sessions", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Review and replace timetable",
    exact: true,
  });
  await dialog.waitFor();
  return dialog;
}
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Vite starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(ready);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  {
    const { page, state } = await open("generate-success");
    const dialog = page.getByRole("dialog", {
      name: "Generate sessions from recurring schedule",
      exact: true,
    });
    await dialog.waitFor();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Add slot", exact: true })
        .count(),
      0,
    );
    for (const input of await dialog
      .locator('input[type="date"],input[type="time"],select')
      .all())
      assert(await input.isDisabled());
    await dialog
      .getByRole("button", { name: "Generate sessions", exact: true })
      .evaluate((button) => {
        button.click();
        button.click();
      });
    await dialog.waitFor({ state: "hidden" });
    assert.equal(state.posts, 1);
    checks.push(
      "Generate reviews saved dates/slots read-only, sends only version/options, blocks double submission and refreshes",
    );
    await page.close();
  }
  {
    const { page, state } = await open("generate-stale");
    const dialog = page.getByRole("dialog", {
      name: "Generate sessions from recurring schedule",
      exact: true,
    });
    await dialog
      .getByRole("button", { name: "Generate sessions", exact: true })
      .click();
    await dialog
      .getByText("The class setup changed. Review the saved schedule.", {
        exact: true,
      })
      .waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('[role="dialog"] button')].some(
        (button) =>
          button.textContent === "Generate sessions" && button.disabled,
      ),
    );
    assert.equal(state.posts, 1);
    checks.push(
      "Stale generation stays in dialog, refreshes class and requires a fresh review",
    );
    await page.close();
  }
  {
    const { page, state } = await open("blocked");
    const dialog = await rebuildDialog(page);
    await dialog
      .getByText(
        "Upcoming sessions have linked assignments. Manage them individually.",
        { exact: true },
      )
      .waitFor();
    assert(
      await dialog
        .getByRole("button", { name: "Replace timetable", exact: true })
        .isDisabled(),
    );
    assert.equal(state.posts, 0);
    checks.push(
      "Rebuild displays linked-content impact and cannot submit a blocked plan",
    );
    await page.close();
  }
  {
    const { page, state } = await open("race");
    const dialog = await rebuildDialog(page);
    await dialog
      .getByRole("button", { name: "Replace timetable", exact: true })
      .click();
    await dialog
      .getByText("Rebuild is blocked: content was linked after preview.", {
        exact: true,
      })
      .waitFor();
    await dialog
      .getByText(
        "Upcoming sessions have linked assignments. Manage them individually.",
        { exact: true },
      )
      .waitFor();
    assert(
      await dialog
        .getByRole("button", { name: "Replace timetable", exact: true })
        .isDisabled(),
    );
    assert.equal(state.posts, 1);
    assert(state.previewReads >= 2);
    checks.push(
      "Content race reloads impact after 409 and keeps the existing schedule untouched",
    );
    await page.close();
  }
  {
    const { page, state } = await open("preview-error");
    const dialog = await rebuildDialog(page);
    await dialog
      .getByText("Schedule preview unavailable.", { exact: true })
      .waitFor();
    assert(
      await dialog
        .getByRole("button", { name: "Replace timetable", exact: true })
        .isDisabled(),
    );
    state.failPreview = false;
    await dialog
      .getByRole("button", { name: "Retry preview", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Replace timetable", exact: true })
      .evaluate(async (button) => {
        while (button.disabled)
          await new Promise((resolve) => setTimeout(resolve, 10));
        button.click();
        button.click();
      });
    await dialog.waitFor({ state: "hidden" });
    assert.equal(state.posts, 1);
    checks.push(
      "Preview failure supports retry; successful rebuild submits once and closes",
    );
    await page.close();
  }
  {
    const { page, state } = await open("started");
    await page
      .getByRole("heading", { name: "Sessions", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByText(
          "Delivery has started. Rebuild and bulk generation are locked.",
          { exact: false },
        )
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Rebuild sessions", exact: true })
        .count(),
      0,
    );
    assert.equal(state.previewReads, 0);
    checks.push(
      "Started delivery hides the info banner without exposing bulk rebuild",
    );
    await page.close();
  }
  {
    const { page, state } = await open("replace-success");
    const dialog = await rebuildDialog(page);
    assert.equal(await dialog.locator('input[type="time"]').count(), 0);
    await dialog
      .getByRole("combobox", { name: "School time slot", exact: true })
      .first()
      .selectOption("2");
    await dialog.getByLabel("Start date", { exact: false }).fill("2027-01-04");
    await dialog.getByLabel("End date", { exact: false }).fill("2027-01-10");
    await dialog
      .getByRole("button", { name: "Replace timetable", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(state.posts, 1);
    assert.equal(state.source.cancelledSessionsCount, 0);
    assert.equal(state.source.sessionsCount, 2);
    checks.push(
      "Replacement sends proposed period and weekly slots atomically, without accumulating cancelled rows",
    );
    await page.close();
  }
  {
    const { page, state } = await open("unchanged");
    const dialog = await rebuildDialog(page);
    await dialog
      .getByText(
        "The timetable already matches this plan. No replacement is needed.",
        { exact: false },
      )
      .waitFor();
    assert(
      await dialog
        .getByRole("button", { name: "Replace timetable", exact: true })
        .isDisabled(),
    );
    assert.equal(state.posts, 0);
    checks.push("An identical timetable is a no-op and cannot be submitted");
    await page.close();
  }
  {
    const { page, state } = await open("cancel-success");
    await page
      .getByRole("button", { name: "Actions for 2026-12-07", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Cancel session", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Cancel session?",
      exact: true,
    });
    const confirm = dialog.getByRole("button", {
      name: "Cancel session",
      exact: true,
    });
    assert(await confirm.isDisabled());
    await dialog
      .getByLabel("Cancellation reason", { exact: false })
      .fill("School holiday");
    await confirm.click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(state.posts, 1);
    assert.equal(state.source.cancelledSessionsCount, 1);
    checks.push(
      "Explicit cancellation requires a reason and keeps the session in history",
    );
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, pageErrors: errors }, null, 2));
} finally {
  await browser?.close();
  server.kill();
}
