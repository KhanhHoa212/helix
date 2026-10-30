// Exercises real routed components with isolated HTTP fixtures; never contacts a real database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4238";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4238",
    "--strictPort",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const stamp = "2026-10-17T03:00:00Z";
const source = {
  id: 1,
  name: "Foundation A1",
  courseId: 2,
  courseName: "English Foundation",
  programId: 1,
  programName: "Hope English",
  status: "Upcoming",
  programStatus: "Draft",
  courseStatus: "Active",
  capacity: 20,
  mentor: null,
  startDate: null,
  endDate: null,
  scheduleSlots: [],
  schedulePattern: null,
  sessionsCount: 0,
  nonCancelledSessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  upcomingSessions: [],
  activeEnrollmentsCount: 2,
  hasDeliveryStarted: false,
  canGenerateSessions: false,
  canReassignMentor: true,
  canRebuildSessions: false,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
};
const students = [
  {
    id: 10,
    studentId: 3,
    studentName: "Returned Student",
    averageScore: 85,
    returnedAssignmentsCount: 2,
    attendedSessionsCount: 2,
    totalRecordedSessionsCount: 2,
    unrecordedSessionsCount: 2,
    legacyAttendanceRecordsCount: 1,
    submittedAssignmentsCount: 1,
    totalClassAssignmentsCount: 3,
    missingAssignmentsCount: 1,
    upcomingAssignmentsCount: 1,
  },
  {
    id: 11,
    studentId: 4,
    studentName: "Unreleased Student",
    averageScore: null,
    returnedAssignmentsCount: 0,
    attendedSessionsCount: 0,
    totalRecordedSessionsCount: 0,
    unrecordedSessionsCount: 0,
    submittedAssignmentsCount: 1,
    totalClassAssignmentsCount: 1,
    missingAssignmentsCount: 0,
  },
].map((row) => ({
  ...row,
  studentEmail: `${row.studentId}@example.test`,
  studentStatus: "Active",
  status: "Active",
  classId: 1,
  className: source.name,
  enrolledAt: stamp,
}));
const material = {
  id: 9,
  title: "External reading",
  description: "Instructions, not a URL",
  fileType: "Link",
  skillAreaId: 1,
  skillAreaName: "Reading",
  level: "All",
  classId: 1,
  uploadedBy: 7,
  createdAt: stamp,
};
const paged = (items) => ({
  items,
  pageNumber: 1,
  pageSize: 20,
  totalCount: items.length,
  totalPages: Math.ceil(items.length / 20),
});
let browser;
let failMaterials = true;
let failLink = false;
let accessReads = 0;
const errors = [];
const checks = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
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
  assert(ready, "Review Vite server did not start");
  browser = await chromium.launch({ channel: "chrome", headless: true });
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
    if (path.endsWith("unread-count"))
      return route.fulfill({ json: { count: 0 } });
    if (path === "/api/classes")
      return route.fulfill({ json: paged([source]) });
    if (path === "/api/classes/1") return route.fulfill({ json: source });
    if (path === "/api/courses")
      return route.fulfill({
        json: paged([
          { id: 2, name: source.courseName, programId: 1, status: "Active" },
        ]),
      });
    if (path === "/api/enrollments")
      return route.fulfill({ json: paged(students) });
    if (path === "/api/sessions" || path === "/api/assignments")
      return route.fulfill({ json: paged([]) });
    if (path === "/api/materials") {
      assert.equal(url.searchParams.get("classId"), "1");
      assert.equal(url.searchParams.get("unassignedOnly"), "true");
      return failMaterials
        ? route.fulfill({
            status: 503,
            json: { message: "Materials are temporarily unavailable." },
          })
        : route.fulfill({ json: paged([material]) });
    }
    if (path === "/api/materials/9/access-url") {
      accessReads++;
      return failLink
        ? route.fulfill({
            status: 403,
            json: { message: "Material access was revoked." },
          })
        : route.fulfill({
            json: { url: "https://example.test/reading", expiresInMinutes: 15 },
          });
    }
    return route.fulfill({ json: paged([]) });
  });
  await page.goto(origin + "/coordinator/classes/1/students");
  const returned = page
    .getByRole("row")
    .filter({ hasText: "Returned Student" });
  await returned.waitFor();
  assert.match(await returned.innerText(), /Returned grades:\s*85%/);
  assert.match(await returned.innerText(), /2\/2 recorded sessions/);
  assert.match(await returned.innerText(), /2 unrecorded \(1 legacy\)/);
  assert.match(await returned.innerText(), /1 missing/);
  assert.match(await returned.innerText(), /1 not due yet/);
  const unreleased = page
    .getByRole("row")
    .filter({ hasText: "Unreleased Student" });
  assert.match(await unreleased.innerText(), /No recorded attendance/);
  assert.doesNotMatch(await unreleased.innerText(), /Returned grades:|0%/);
  checks.push(
    "Roster shows recorded coverage, separates missing/not due and only displays returned grades",
  );

  await page
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: "Sessions", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "No sessions yet", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: /General Class Resource Bank/ })
    .click();
  await page
    .getByText("Materials are temporarily unavailable.", { exact: true })
    .waitFor();
  failMaterials = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page.getByText("External reading", { exact: true }).waitFor();
  checks.push(
    "Class resources remain accessible before generating sessions and support error retry",
  );

  await page.evaluate(() => {
    window.__openedMaterialTabs = [];
    window.open = () => {
      const tab = {
        opener: {},
        location: { href: "about:blank" },
        closed: false,
        close() {
          this.closed = true;
        },
      };
      window.__openedMaterialTabs.push(tab);
      return tab;
    };
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.waitForFunction(
    () =>
      window.__openedMaterialTabs[0]?.location.href ===
      "https://example.test/reading",
  );
  assert.equal(accessReads, 1);
  assert.equal(
    await page.evaluate(() => window.__openedMaterialTabs[0].opener),
    null,
  );
  checks.push(
    "Link opens the authorized API URL, never its description; new tab has no opener",
  );

  failLink = true;
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page
    .getByText("Material access was revoked.", { exact: true })
    .waitFor();
  assert(await page.evaluate(() => window.__openedMaterialTabs[1].closed));
  checks.push(
    "Revoked file access surfaces an error and closes the reserved tab",
  );
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, pageErrors: errors }, null, 2));
} finally {
  await browser?.close();
  server.kill();
}
