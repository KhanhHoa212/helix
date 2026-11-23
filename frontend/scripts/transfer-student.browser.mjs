// Routed Coordinator UI with synthetic HTTP responses; never uses a real account/database.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { join } from "node:path";
import { tmpdir } from "node:os";

const origin = "http://127.0.0.1:4234";
const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  configLoader: "runner",
  cacheDir: "artifacts/transfer-student/.vite",
  define: { "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify("") },
  server: { host: "127.0.0.1", port: 4234, strictPort: true, hmr: false },
});
await server.listen();
const stamp = "2026-10-17T03:00:00Z";
const baseClass = {
  id: 1,
  name: "Foundation A1",
  courseId: 2,
  courseName: "English Foundation",
  programId: 1,
  programName: "Hope English",
  status: "Upcoming",
  courseStatus: "Active",
  programStatus: "Draft",
  capacity: 20,
  mentorId: 7,
  mentorName: "Mentor A",
  mentor: { id: 7, fullName: "Mentor A" },
  startDate: "2026-12-01",
  endDate: "2027-01-30",
  scheduleSlots: [],
  schedulePattern: null,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 0,
  upcomingSessions: [],
  activeEnrollmentsCount: 1,
  hasDeliveryStarted: false,
  canReassignMentor: true,
  canGenerateSessions: false,
  canRebuildSessions: false,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
};
const student = {
  id: 10,
  studentId: 3,
  studentName: "test\\",
  studentEmail: "student@example.test",
  studentStatus: "Active",
  classId: 1,
  className: "Foundation A1",
  status: "Active",
  enrolledAt: stamp,
};
const candidate = (id) => ({
  id,
  name: `Foundation B${id}`,
  mentorName: "Mentor B",
  capacity: 20,
  activeEnrollmentsCount: 12,
  startDate: "2026-12-01",
  endDate: "2027-01-30",
  schedulePattern: null,
  scheduleSlots: [
    { dayOfWeek: "Monday", startTime: "18:00:00", endTime: "19:00:00" },
  ],
});
const paged = (items, url) => {
  const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 20);
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    pageNumber,
    pageSize,
    totalCount: items.length,
    totalPages: Math.ceil(items.length / pageSize),
  };
};
let browser;
const errors = [];
const checks = [];
async function open(mode = "normal") {
  const state = {
    mode,
    posts: 0,
    reads: 0,
    targets: Array.from({ length: 12 }, (_, i) => candidate(i + 2)),
    transferred: false,
    rosterPages: [],
  };
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*microsoft_signalr*.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: 'export const LogLevel={Warning:3,Error:4,Critical:5};export const HubConnectionState={Disconnected:"Disconnected",Connected:"Connected"};export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {state:HubConnectionState.Disconnected,on(){},onreconnected(){},start(){this.state=HubConnectionState.Connected;return Promise.resolve()},stop(){this.state=HubConnectionState.Disconnected;return Promise.resolve()}}}}',
    }),
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (!path.startsWith("/api/")) return route.continue();
    const source = {
      ...baseClass,
      ...(mode === "last-page" ? { capacity: 30 } : {}),
      activeEnrollmentsCount:
        mode === "last-page"
          ? state.transferred
            ? 20
            : 21
          : state.transferred
            ? 0
            : 1,
      ...(mode === "started"
        ? { status: "InProgress", hasDeliveryStarted: true }
        : {}),
      ...(mode === "closed" ? { programStatus: "Completed" } : {}),
    };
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
            email: "coordinator@example.test",
          },
        },
      });
    if (path.endsWith("unread-count"))
      return route.fulfill({ json: { count: 0 } });
    if (path === "/api/classes")
      return route.fulfill({ json: paged([source], url) });
    if (path === "/api/classes/1") return route.fulfill({ json: source });
    if (path === "/api/courses")
      return route.fulfill({
        json: paged(
          [
            {
              id: 2,
              name: "English Foundation",
              programId: 1,
              status: "Active",
            },
          ],
          url,
        ),
      });
    if (path === "/api/enrollments/transfer-targets") {
      state.reads++;
      assert.equal(url.searchParams.get("sourceClassId"), "1");
      assert.equal(url.searchParams.get("studentId"), "3");
      if (state.mode === "error")
        return route.fulfill({
          status: 503,
          json: { message: "Target classes temporarily unavailable." },
        });
      const term = (url.searchParams.get("search") || "").toLowerCase();
      const rows =
        state.mode === "empty"
          ? []
          : state.targets.filter((c) => c.name.toLowerCase().includes(term));
      return route.fulfill({ json: paged(rows, url) });
    }
    if (path === "/api/enrollments/transfer") {
      state.posts++;
      const body = req.postDataJSON();
      assert.deepEqual(body, {
        studentId: 3,
        sourceClassId: 1,
        targetClassId: 2,
      });
      if (state.mode === "conflict") {
        state.targets = state.targets.filter((c) => c.id !== 2);
        return route.fulfill({
          status: 409,
          json: { message: "The target class is full." },
        });
      }
      await new Promise((r) => setTimeout(r, 100));
      state.transferred = true;
      return route.fulfill({ status: 204 });
    }
    if (path === "/api/enrollments" && mode === "last-page") {
      state.rosterPages.push(Number(url.searchParams.get("pageNumber") || 1));
      const rows = Array.from({ length: 20 }, (_, index) => ({
        ...student,
        id: 100 + index,
        studentId: 100 + index,
        studentName: `Learner ${index + 1}`,
        studentEmail: `learner${index + 1}@example.test`,
        status: "Active",
        studentStatus: "Active",
      }));
      if (!state.transferred)
        rows.push({ ...student, status: "Active", studentStatus: "Active" });
      return route.fulfill({ json: paged(rows, url) });
    }
    if (path === "/api/enrollments") {
      const row = {
        ...student,
        status: state.transferred ? "Transferred" : "Active",
        studentStatus: mode === "inactive" ? "Inactive" : "Active",
      };
      const requestedStatus = url.searchParams.get("status");
      return route.fulfill({
        json: paged(
          requestedStatus && requestedStatus !== row.status ? [] : [row],
          url,
        ),
      });
    }
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(origin + "/coordinator/classes/1/students");
  await page
    .getByText("Class roster", { exact: true })
    .waitFor({ timeout: 15000 })
    .catch(async (error) => {
      console.error({
        errors,
        text: await page.locator("body").innerText(),
        url: page.url(),
      });
      throw error;
    });
  await page
    .getByRole("button", { name: "Transfer", exact: true })
    .first()
    .waitFor();
  return { page, state };
}
async function dialog(page) {
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  const d = page.getByRole("dialog", { name: "Transfer student", exact: true });
  await d.waitFor();
  return d;
}
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Vite startup */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  assert(ready, "Vite server did not start");
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  {
    const { page, state } = await open();
    const d = await dialog(page);
    await d.getByRole("radio").first().waitFor();
    assert.equal(
      await d
        .getByRole("heading", { name: "Transfer student", exact: true })
        .count(),
      1,
    );
    assert(await d.getByText("test\\", { exact: true }).isVisible());
    assert(
      await d
        .getByText("Course: English Foundation", { exact: true })
        .isVisible(),
    );
    assert(
      await d.getByText("8 seats left", { exact: true }).first().isVisible(),
    );
    assert(
      await d
        .getByText("Mon (18:00 - 19:00)", { exact: true })
        .first()
        .isVisible(),
    );
    assert(
      await d
        .getByRole("button", { name: "Transfer student", exact: true })
        .isDisabled(),
    );
    await d.getByRole("radio").first().check();
    await d.getByRole("button", { name: "Next page", exact: true }).click();
    await d.getByRole("radio", { name: /Foundation B12/ }).waitFor();
    assert.equal(await d.getByRole("radio").count(), 2);
    assert(
      await d
        .getByRole("button", { name: "Transfer student", exact: true })
        .isDisabled(),
    );
    const search = d.getByRole("textbox", {
      name: "Search by class or mentor…",
    });
    await search.fill("Foundation B2");
    await d
      .getByRole("navigation", { name: "Pagination" })
      .waitFor({ state: "hidden" });
    await d.getByRole("radio", { name: /Foundation B2\b/ }).waitFor();
    assert.equal(await d.getByRole("radio").count(), 1);
    await d.getByRole("radio").check();
    await d
      .getByRole("button", { name: "Transfer student", exact: true })
      .evaluate((button) => {
        button.click();
        button.click();
      });
    await d.waitFor({ state: "hidden" });
    await page.getByText("0/20 students", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Transferred", exact: true }).click();
    await page
      .getByRole("table")
      .getByText("Transferred", { exact: true })
      .waitFor();
    assert.equal(state.posts, 1);
    checks.push(
      "Stable title, student context, schedule/capacity, server paging/search, selection reset and refreshed roster/occupancy",
    );
    await page.close();
  }
  {
    const { page } = await open("empty");
    const d = await dialog(page);
    await d
      .getByRole("heading", { name: "No eligible target classes" })
      .waitFor();
    assert.equal(
      await d.getByRole("navigation", { name: "Pagination" }).count(),
      0,
    );
    assert(
      await d
        .getByRole("button", { name: "Transfer student", exact: true })
        .isDisabled(),
    );
    await d.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Transfer", exact: true }).click();
    await page.keyboard.press("Escape");
    await d.waitFor({ state: "hidden" });
    checks.push(
      "Empty candidates explain eligibility without misleading pagination; cancel/reopen/Escape work",
    );
    await page.close();
  }
  {
    const { page, state } = await open("error");
    const d = await dialog(page);
    await d
      .getByText("Target classes temporarily unavailable.", { exact: true })
      .waitFor();
    state.mode = "normal";
    await d.getByRole("button", { name: "Try again", exact: true }).click();
    await d.getByRole("radio").first().waitFor();
    checks.push("Target loading failure supports retry");
    await page.close();
  }
  {
    const { page, state } = await open("conflict");
    const d = await dialog(page);
    await d.getByRole("radio").first().check();
    await d
      .getByRole("button", { name: "Transfer student", exact: true })
      .click();
    await d.getByText("The target class is full.", { exact: true }).waitFor();
    await d.getByRole("radio", { name: /Foundation B3\b/ }).waitFor();
    assert.equal(
      await d.getByRole("radio", { name: /Foundation B2\b/ }).count(),
      0,
    );
    assert(
      await d
        .getByRole("button", { name: "Transfer student", exact: true })
        .isDisabled(),
    );
    assert.equal(state.posts, 1);
    await d.screenshot({
      path: join(tmpdir(), "helix-transfer-dialog-review.png"),
    });
    checks.push(
      "Capacity conflict stays in dialog, clears stale selection and refreshes eligible candidates",
    );
    await page.close();
  }
  for (const mode of ["started", "closed", "inactive"]) {
    const { page, state } = await open(mode);
    assert(
      await page
        .getByRole("button", { name: "Transfer", exact: true })
        .isDisabled(),
    );
    assert.equal(state.reads, 0);
    checks.push(`${mode} source/student cannot start transfer`);
    await page.close();
  }
  {
    const { page, state } = await open("last-page");
    await page
      .getByRole("button", { name: "Next page", exact: true })
      .last()
      .click();
    await page.getByText(student.studentName, { exact: true }).waitFor();
    const d = await dialog(page);
    await d.getByRole("radio").first().check();
    const reloadedFirstPage = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/enrollments" &&
        url.searchParams.get("pageNumber") === "1"
      );
    });
    await d
      .getByRole("button", { name: "Transfer student", exact: true })
      .click();
    await d.waitFor({ state: "hidden" });
    await reloadedFirstPage;
    await page.getByText("Learner 1", { exact: true }).waitFor();
    assert(state.rosterPages.includes(2));
    assert.equal(state.rosterPages.at(-1), 1);
    assert.equal(state.posts, 1);
    checks.push(
      "Transferring the last student on page two clamps the roster back to page one",
    );
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, pageErrors: errors }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
