// Real routed components, synthetic HTTP only. No database, R2, screenshots or persistent files.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4240";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4240",
    "--strictPort",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const stamp = "2026-10-17T03:00:00Z";
const session = (id, status = "Upcoming") => ({
  id,
  classId: 1,
  className: "Foundation A1",
  mentorId: 51,
  mentorName: "Covering mentor",
  sessionDate: "2026-12-07",
  startTime: "19:00:00",
  endTime: "20:30:00",
  status,
  title: `Reading session ${id}`,
  notes: "Mentor notes preserved",
  materialsCount: 1,
  assignmentsCount: id === 1 ? 61 : 1,
  createdAt: stamp,
  updatedAt: stamp,
});
const rows = [
  session(1),
  session(2),
  session(3, "Done"),
  session(4, "Cancelled"),
  session(5),
];
const source = {
  id: 1,
  name: "Foundation A1",
  courseId: 2,
  courseName: "English Foundation",
  programId: 1,
  programName: "Hope English",
  status: "InProgress",
  programStatus: "Active",
  courseStatus: "Active",
  capacity: 20,
  mentorId: 50,
  mentorName: "Default mentor",
  mentor: { id: 50, fullName: "Default mentor", email: "mentor@example.test" },
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  scheduleSlots: [
    { dayOfWeek: "Monday", startTime: "19:00:00", endTime: "20:30:00" },
  ],
  sessionsCount: 5,
  nonCancelledSessionsCount: 4,
  upcomingSessionsCount: 3,
  completedSessionsCount: 1,
  cancelledSessionsCount: 1,
  upcomingSessions: rows.slice(0, 2),
  activeEnrollmentsCount: 3,
  hasDeliveryStarted: true,
  canGenerateSessions: false,
  canReassignMentor: false,
  canRebuildSessions: false,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
};
const second = {
  ...source,
  id: 2,
  name: "Second class",
  status: "Completed",
  sessionsCount: 1,
  completedSessionsCount: 1,
  upcomingSessions: [],
};
const assignment = (id, sessionId) => ({
  id,
  classId: 1,
  className: source.name,
  sessionId,
  sessionTitle: sessionId ? `Reading session ${sessionId}` : null,
  title: `Writing task ${id}`,
  instructions: `Read the passage.\nWrite a paragraph for task ${id}.`,
  skillAreaId: 1,
  skillAreaName: "Writing",
  deadline: "2026-12-07T12:00:00Z",
  status: id === 101 ? "Draft" : "Published",
  maxScore: 10,
  allowLateSubmission: false,
  allowResubmission: true,
  maxResubmissionCount: 2,
  hasInteractiveExercise: false,
  submissionCount: 3,
  pendingGradingCount: 1,
  createdAt: stamp,
  updatedAt: stamp,
});
const linked = Array.from({ length: 61 }, (_, i) => assignment(101 + i, 1));
const general = Array.from({ length: 61 }, (_, i) =>
  assignment(1001 + i, null),
);
const materials = Array.from({ length: 61 }, (_, i) => ({
  id: 2001 + i,
  title: `Reading material ${2001 + i}`,
  fileType: "Pdf",
  fileSize: 1024,
  skillAreaId: 1,
  skillAreaName: "Reading",
  level: "All",
  classId: 1,
  uploadedBy: 50,
  createdAt: stamp,
}));
const paged = (items, url) => {
  const pageNumber = Number(url?.searchParams.get("pageNumber") || 1);
  const pageSize = Number(url?.searchParams.get("pageSize") || 20);
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    pageNumber,
    pageSize,
    totalCount: items.length,
    totalPages: Math.ceil(items.length / pageSize),
  };
};
const errors = [];
const checks = [];
let browser;
let page;
let attachmentReads = 0;
let detailReads = 0;
let denyAccess = false;
let failAssignments = true;
const writes = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Starting Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(ready, "Vite failed to start");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1000 },
    timezoneId: "UTC",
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
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (!path.startsWith("/api/")) return route.continue();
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
    if (route.request().method() !== "GET") writes.push(path);
    if (path.endsWith("unread-count"))
      return route.fulfill({ json: { count: 0 } });
    if (path === "/api/classes")
      return route.fulfill({ json: paged([source, second], url) });
    if (path === "/api/classes/1") return route.fulfill({ json: source });
    if (path === "/api/classes/2") return route.fulfill({ json: second });
    if (path === "/api/courses")
      return route.fulfill({
        json: paged(
          [{ id: 2, name: source.courseName, programId: 1, status: "Active" }],
          url,
        ),
      });
    if (path === "/api/sessions") {
      const status = url.searchParams.get("status");
      let filtered =
        url.searchParams.get("classId") === "2"
          ? [{ ...session(6, "Done"), classId: 2 }]
          : rows;
      if (status) filtered = filtered.filter((s) => s.status === status);
      if (url.searchParams.get("notEndedOnly") === "true") {
        assert.equal(status, "Upcoming");
        filtered = filtered.filter((s) => s.id <= 2);
      }
      return route.fulfill({ json: paged(filtered, url) });
    }
    if (/\/sessions\/\d+\/materials$/.test(path))
      return route.fulfill({
        json: [{ material: materials[0], displayOrder: 1 }],
      });
    if (path === "/api/materials") {
      assert.equal(url.searchParams.get("unassignedOnly"), "true");
      return route.fulfill({ json: paged(materials, url) });
    }
    if (path === "/api/assignments") {
      assert.equal(url.searchParams.get("classId"), "1");
      const id = Number(url.searchParams.get("assignmentId"));
      if (id) {
        detailReads++;
        return route.fulfill({
          json: paged(
            [...linked, ...general].filter((a) => a.id === id),
            url,
          ),
        });
      }
      if (url.searchParams.has("sessionId")) {
        if (failAssignments)
          return route.fulfill({
            status: 503,
            json: { message: "Assignments temporarily unavailable." },
          });
        const sid = Number(url.searchParams.get("sessionId"));
        return route.fulfill({
          json: paged(sid === 1 ? linked : [assignment(101, sid)], url),
        });
      }
      assert.equal(url.searchParams.get("unassignedOnly"), "true");
      return route.fulfill({ json: paged(general, url) });
    }
    if (/\/assignments\/\d+\/attachments$/.test(path)) {
      attachmentReads++;
      return route.fulfill({
        json: [
          {
            id: 20,
            assignmentId: Number(path.split("/")[3]),
            fileName: "worksheet.pdf",
            createdAt: stamp,
          },
        ],
      });
    }
    if (path.endsWith("/attachments/20/access-url"))
      return denyAccess
        ? route.fulfill({
            status: 403,
            json: { message: "Attachment access was revoked." },
          })
        : route.fulfill({ json: "https://files.example.test/signed" });
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(origin + "/coordinator/classes/1");
  await page.getByText("Instructor:", { exact: true }).waitFor();
  const instructor = page
    .getByText("Instructor:", { exact: true })
    .locator("..");
  assert.match(await instructor.innerText(), /Covering mentor/);
  assert.doesNotMatch(await instructor.innerText(), /Default mentor/);
  checks.push(
    "Next Session displays actual session mentor rather than class default",
  );
  await page
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: /^Sessions/ })
    .click();
  const tabs = page.getByRole("tablist", { name: "Filter sessions by status" });
  assert.equal(
    await tabs
      .getByRole("tab", { name: "Current & upcoming" })
      .getAttribute("aria-selected"),
    "true",
  );
  await page.getByText("Reading session 2", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Reading session 3", { exact: true }).count(),
    0,
  );
  assert.equal(attachmentReads, 0);
  assert.equal(detailReads, 0);
  checks.push(
    "Current/upcoming is the default, history stays out of the operational list, no per-row content requests",
  );
  const firstRow = page
    .getByRole("listitem")
    .filter({ hasText: "Reading session 1" });
  await firstRow
    .getByRole("button", { name: "Academic details", exact: true })
    .click();
  await page
    .getByText("Assignments temporarily unavailable.", { exact: true })
    .waitFor();
  failAssignments = false;
  await firstRow
    .getByRole("button", { name: "Try again", exact: true })
    .click();
  const linkedList = firstRow.getByRole("region", {
    name: "Session assignments",
  });
  await linkedList.getByRole("button", { name: /Writing task 101/ }).waitFor();
  assert.equal(await linkedList.getByRole("article").count(), 10);
  assert.equal(attachmentReads, 0);
  assert.equal(detailReads, 0);
  await linkedList.getByRole("button", { name: /Writing task 101/ }).click();
  await linkedList.getByText("worksheet.pdf", { exact: true }).waitFor();
  assert.equal(attachmentReads, 1);
  assert.equal(detailReads, 1);
  assert.match(await linkedList.innerText(), /Read the passage\./);
  assert.match(await linkedList.innerText(), /07 Dec 2026, 19:00/); // Browser is UTC; deadline stays Vietnam-local.
  assert.match(
    await linkedList.innerText(),
    /Draft — not published to students/,
  );
  assert.equal(
    await linkedList
      .getByRole("button", { name: /Edit|Publish|Delete|Grade/ })
      .count(),
    0,
  );
  denyAccess = true;
  await page.evaluate(() => {
    window.__attachmentTabs = [];
    window.open = () => {
      const tab = {
        opener: {},
        location: { href: "about:blank" },
        closed: false,
        close() {
          this.closed = true;
        },
      };
      window.__attachmentTabs.push(tab);
      return tab;
    };
  });
  await linkedList
    .getByRole("button", { name: "Open attachment", exact: true })
    .click();
  await linkedList
    .getByRole("alert")
    .filter({ hasText: "Attachment access was revoked." })
    .waitFor();
  denyAccess = false;
  assert(await page.evaluate(() => window.__attachmentTabs[0].closed));
  await linkedList
    .getByRole("button", { name: "Open attachment", exact: true })
    .click();
  await page.waitForFunction(
    () =>
      window.__attachmentTabs[1]?.location.href ===
      "https://files.example.test/signed",
  );
  assert.equal(
    await page.evaluate(() => window.__attachmentTabs[1].opener),
    null,
  );
  await linkedList.getByRole("button", { name: "Go to page 7" }).click();
  await linkedList.getByRole("button", { name: /Writing task 161/ }).waitFor();
  checks.push(
    "Assignment instructions, VN deadline, Draft notice and authorized attachment access are read-only; errors retry and all 61 assignments are reachable",
  );

  await page
    .getByRole("button", { name: /General Class Resource Bank/ })
    .click();
  const bank = page.getByRole("region", { name: "Class-wide materials" });
  await bank.getByRole("button", { name: "Go to page 7" }).click();
  await bank.getByText("Reading material 2061", { exact: true }).waitFor();
  await page
    .getByRole("tab", { name: "Class-wide assignments", exact: true })
    .click();
  const generalList = page.getByRole("region", {
    name: "Class-wide assignments",
  });
  await generalList.getByRole("button", { name: "Go to page 7" }).click();
  await generalList.getByRole("button", { name: /Writing task 1061/ }).click();
  await generalList
    .getByText("Class-wide assignment · not linked to a session", {
      exact: true,
    })
    .waitFor();
  checks.push(
    "Class-wide materials and assignments paginate independently and are separate from session content",
  );
  await tabs.getByRole("tab", { name: "Completed (1)", exact: true }).click();
  const completed = page
    .getByRole("listitem")
    .filter({ hasText: "Reading session 3" });
  await completed
    .getByRole("button", { name: "Academic details", exact: true })
    .click();
  await completed
    .getByText("Mentor notes preserved", { exact: true })
    .waitFor();
  await tabs.getByRole("tab", { name: "Cancelled (1)", exact: true }).click();
  const cancelled = page
    .getByRole("listitem")
    .filter({ hasText: "Reading session 4" });
  await cancelled
    .getByRole("button", { name: "Academic details", exact: true })
    .click();
  await cancelled.getByRole("button", { name: /Writing task 101/ }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
  checks.push(
    "Completed/Cancelled content remains readable and the workspace does not overflow mobile",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: /^Second class/ }).click();
  await page
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: /^Sessions/ })
    .click();
  await page.getByRole("tab", { name: "All (1)", exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("tab", { name: "All (1)", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  await page.getByText("Reading session 6", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Writing task 1061", { exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("region", { name: "Class-wide assignments" }).count(),
    0,
  );
  await page
    .getByRole("tab", { name: "Current & upcoming", exact: true })
    .click();
  await page
    .getByText("No current or upcoming sessions.", { exact: true })
    .waitFor();
  await page
    .getByRole("button", {
      name: "View all sessions and history →",
      exact: true,
    })
    .click();
  await page.getByText("Reading session 6", { exact: true }).waitFor();
  checks.push(
    "Finished class defaults to history and class changes reset resource/selection state",
  );
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, pageErrors: errors, writes }, null, 2));
} catch (error) {
  console.error(
    JSON.stringify(
      {
        url: page?.url(),
        body: await page
          ?.locator("body")
          .innerText()
          .then((text) => text.slice(0, 6500)),
        errors,
        checks,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
