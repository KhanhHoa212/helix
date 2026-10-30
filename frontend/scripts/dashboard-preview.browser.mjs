import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport fixtures only: exercise the real UI without production data/writes.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4179";
const output = path.join(root, "artifacts", "dashboard-preview");
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4179",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const requests = [];
const errors = [];
const stamp = "2026-10-03T05:00:00Z";
let browser;
let auditPage;
let failOverview = false;
let failAgenda = false;
let failIntake = false;
let empty = false;
let overviewRequests = 0;
let failMonitoring = false;
const attendance = {
  present: 8,
  late: 1,
  absent: 1,
  excused: 0,
  unrecorded: 2,
};
const work = { missing: 2, awaitingGrade: 3, unreleased: 1, returned: 4 };
const classOperation = {
  classId: 7,
  name: "Live Foundation 01",
  courseId: 1,
  courseName: "Live Foundations",
  programId: 1,
  programName: "Live Hope English",
  status: "InProgress",
  enrollmentSeats: 12,
  capacity: 30,
  mentorName: "Live Mentor",
  missingMentor: false,
  missingSchedule: true,
  missingPeriod: false,
  sessions: 5,
  upcomingSessions: 3,
};
const overview = {
  asOfUtc: stamp,
  weekStart: "2026-09-28",
  weekEnd: "2026-10-04",
  activeProgramsCount: 3,
  draftProgramsCount: 1,
  operationalClassesCount: 14,
  assignedClassesCount: 12,
  classesNeedingSetupCount: 4,
  preparationClassesCount: 2,
  preparation: [
    {
      classId: 8,
      className: "Draft template",
      courseName: "Draft course",
      programName: "Draft plan",
      programStatus: "Draft",
      missingMentor: true,
      missingSchedule: true,
      missingPeriod: true,
    },
  ],
  sessionsThisWeek: 28,
  sessionsToday: 2,
  activeEnrollmentSeats: 186,
  weeklyActivity: [4, 6, 8, 5, 3, 2, 0].map((sessions, index) => ({
    date: new Date(Date.UTC(2026, 8, 28 + index)).toISOString().slice(0, 10),
    sessions,
  })),
  enrollmentByProgram: [{ name: "Live Hope English", seats: 186 }],
  programs: [
    {
      id: 1,
      name: "Live Hope English",
      enrolled: 186,
      capacity: 220,
      classes: 14,
    },
  ],
  attention: [
    {
      classId: 7,
      className: "Live Foundation 01",
      courseName: "Live Foundations",
      programName: "Live Hope English",
      programStatus: "Active",
      missingMentor: true,
      missingSchedule: false,
      missingPeriod: false,
    },
  ],
};
const pageOf = (items, pageSize) => ({
  items,
  pageNumber: 1,
  pageSize,
  totalCount: items.length,
  totalPages: items.length ? 1 : 0,
});
const fail = (route) =>
  route.fulfill({
    status: 503,
    json: {
      success: false,
      message: "Test data source temporarily unavailable",
      errors: [],
    },
  });

async function open(
  role = "Coordinator",
  width = 1440,
  routePath = "/coordinator/dashboard-preview",
) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width, height: 1000 },
    reducedMotion: "reduce",
  });
  await page.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await page.clock.setFixedTime(new Date(stamp));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push({ method: request.method(), url: request.url() });
    if (
      /^\/api\/coordinatordashboard\/(operations|learning|students)$/.test(
        endpoint,
      )
    ) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (failMonitoring) return fail(route);
      const query = new URL(request.url()).searchParams;
      const page = Number(query.get("pageNumber") || 1);
      const size = Number(query.get("pageSize") || 20);
      const scopedEmpty = empty || query.get("programId") === "2";
      const paged = (items) => ({
        ...pageOf(scopedEmpty ? [] : items, size),
        pageNumber: page,
        totalCount: scopedEmpty ? 0 : 21,
        totalPages: scopedEmpty ? 0 : Math.ceil(21 / size),
      });
      if (endpoint.endsWith("operations"))
        return route.fulfill({
          json: {
            asOfUtc: stamp,
            operationalClasses: scopedEmpty ? 0 : 14,
            inProgressClasses: 6,
            preparationClasses: 2,
            enrollmentSeats: scopedEmpty ? 0 : 186,
            uniqueStudents: scopedEmpty ? 0 : 160,
            capacity: scopedEmpty ? 0 : 220,
            mentorAssigned: 12,
            scheduleConfigured: 10,
            missingPeriod: 1,
            withoutSessions: 3,
            upcomingSessions: 20,
            completedSessions: 8,
            cancelledSessions: 2,
            classes: paged([
              {
                ...classOperation,
                name: page === 1 ? classOperation.name : "Live page two class",
              },
            ]),
            mentorLoad: scopedEmpty
              ? []
              : [
                  {
                    mentorId: 8,
                    name: "Live Mentor",
                    classes: 3,
                    enrollmentSeats: 70,
                  },
                ],
          },
        });
      const common = {
        asOfUtc: stamp,
        fromDate: "2026-08-10",
        toDate: "2026-10-03",
        eligibilityNote:
          "Joining after a deadline does not create a missing assignment. Re-enrollment history may be incomplete.",
      };
      if (endpoint.endsWith("students"))
        return route.fulfill({
          json: {
            ...common,
            students: paged([
              {
                studentId: 12,
                name: "Live Student",
                classId: 7,
                className: "Live Foundation 01",
                courseName: "Live Foundations",
                programName: "Live Hope English",
                attendance,
                assignments: work,
              },
            ]),
          },
        });
      return route.fulfill({
        json: {
          ...common,
          attendance: scopedEmpty
            ? { present: 0, late: 0, absent: 0, excused: 0, unrecorded: 0 }
            : attendance,
          assignments: scopedEmpty
            ? { missing: 0, awaitingGrade: 0, unreleased: 0, returned: 0 }
            : work,
          trend: Array.from(
            { length: Number(query.get("weeks") || 8) },
            (_, index) => ({
              weekStart: new Date(Date.UTC(2026, 7, 10 + index * 7))
                .toISOString()
                .slice(0, 10),
              attendance,
              assignments: work,
            }),
          ),
          classes: paged([
            {
              classId: 7,
              name: "Live Foundation 01",
              courseName: "Live Foundations",
              programName: "Live Hope English",
              attendance,
              assignments: work,
            },
          ]),
          awaitingGrade: scopedEmpty ? 0 : 3,
          unreleased: scopedEmpty ? 0 : 1,
          mentorQueue: scopedEmpty
            ? []
            : [
                {
                  mentorId: 8,
                  name: "Live Mentor",
                  awaitingGrade: 3,
                  unreleased: 1,
                },
              ],
        },
      });
    }
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "preview-test-token",
          user: {
            id: 1,
            fullName: "Preview Coordinator",
            email: "preview@example.test",
            role,
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/coordinatordashboard") {
      overviewRequests++;
      await new Promise((resolve) => setTimeout(resolve, 800));
      if (failOverview) return fail(route);
      return route.fulfill({
        json: empty
          ? {
              ...overview,
              activeProgramsCount: 0,
              draftProgramsCount: 0,
              operationalClassesCount: 0,
              assignedClassesCount: 0,
              classesNeedingSetupCount: 0,
              preparationClassesCount: 0,
              preparation: [],
              sessionsThisWeek: 0,
              sessionsToday: 0,
              activeEnrollmentSeats: 0,
              programs: [],
              attention: [],
              enrollmentByProgram: [],
              weeklyActivity: overview.weeklyActivity.map((item) => ({
                ...item,
                sessions: 0,
              })),
            }
          : overview,
      });
    }
    if (endpoint === "/api/sessions") {
      if (failAgenda) return fail(route);
      return route.fulfill({
        json: pageOf(
          empty
            ? []
            : [
                {
                  id: 11,
                  classId: 7,
                  className: "Live Foundation 01",
                  mentorId: 8,
                  mentorName: "Live Mentor",
                  sessionDate: "2026-10-03",
                  startTime: "18:00:00",
                  endTime: "19:30:00",
                  status: "Upcoming",
                  meetingLink: null,
                  createdAt: stamp,
                  updatedAt: stamp,
                },
              ],
          5,
        ),
      });
    }
    if (endpoint === "/api/student-imports") {
      if (failIntake) return fail(route);
      return route.fulfill({
        json: pageOf(
          empty
            ? []
            : [
                {
                  id: 9,
                  fileName: "Live intake.csv",
                  status: "Pending",
                  totalRecords: 12,
                  submittedById: 2,
                  submittedByName: "Live Representative",
                  createdAt: stamp,
                  updatedAt: stamp,
                },
              ],
          3,
        ),
      });
    }
    if (endpoint === "/api/programs/1")
      return route.fulfill({
        json: {
          id: 1,
          name: "Live Hope English",
          status: "Active",
          courses: [],
          coursesCount: 0,
          classesCount: 0,
          totalCapacity: 0,
          activeEnrollmentsCount: 0,
          upcomingSessionsCount: 0,
          classesMissingMentorCount: 0,
          classesMissingScheduleCount: 0,
          readinessIssues: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      });
    if (endpoint === "/api/programs")
      return route.fulfill({
        json: pageOf(
          [
            { id: 1, name: "Live Hope English", status: "Active" },
            { id: 2, name: "Other live program", status: "Active" },
          ],
          20,
        ),
      });
    if (endpoint === "/api/courses")
      return route.fulfill({
        json: pageOf(
          [
            {
              id: 1,
              name: "Live Foundations",
              programId: 1,
              programName: "Live Hope English",
              status: "Active",
              level: "Beginner",
              classesCount: 0,
              activeEnrollmentsCount: 0,
              totalCapacity: 0,
              upcomingSessionsCount: 0,
              totalSessionsCount: 0,
              classesMissingMentorCount: 0,
              classesMissingScheduleCount: 0,
              readinessIssues: [],
            },
          ],
          20,
        ),
      });
    if (endpoint.endsWith("/negotiate"))
      return route.fulfill({
        status: 503,
        body: "Hub disabled in browser audit",
      });
    return route.fulfill({ json: { count: 0, items: [] } });
  });
  await page.goto(`${origin}${routePath}`);
  return page;
}

async function assertNoOverflow(page) {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    "Dashboard must not overflow laptop viewport",
  );
}

try {
  await fs.mkdir(output, { recursive: true });
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Wait for isolated Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ||
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const page = await open();
  auditPage = page;
  await page
    .getByRole("heading", { name: "Academic operations", exact: true })
    .waitFor();
  await page
    .getByRole("status", { name: "Loading executive overview", exact: true })
    .waitFor();
  await page.getByText("186", { exact: true }).waitFor();
  await page.getByText("Live Mentor", { exact: false }).waitFor();
  await page.getByText("Live intake.csv").waitFor();
  await assertNoOverflow(page);
  await page.screenshot({ path: path.join(output, "1440-overview.png") });
  const before = overviewRequests;
  await page
    .getByLabel("Sample program", { exact: true })
    .selectOption("Hope English");
  await page
    .getByLabel("Sample course", { exact: true })
    .selectOption("Foundations");
  await page.getByLabel("Sample analytics period").selectOption("4");
  await page
    .getByText("2 fictional classes · Live widgets stay systemwide")
    .waitFor();
  assert.equal(
    overviewRequests,
    before,
    "Sample filters must not pretend to filter systemwide API",
  );
  assert.equal(
    await page
      .getByLabel("Live executive overview")
      .getByText("186", { exact: true })
      .count(),
    1,
  );
  const watchlist = page.getByRole("region", {
    name: "Academic watchlist",
    exact: true,
  });
  await watchlist.getByRole("button", { name: "Course", exact: true }).click();
  assert.equal(await watchlist.locator("tbody tr").count(), 1);
  await watchlist.getByRole("button", { name: "Program", exact: true }).click();
  assert.equal(await watchlist.locator("tbody tr").count(), 1);
  await watchlist.getByRole("button", { name: "Class", exact: true }).click();
  const evidenceTrigger = watchlist.getByRole("button", {
    name: /Foundation A2/,
  });
  await evidenceTrigger.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Design preview only.", { exact: false }).waitFor();
  await page.screenshot({ path: path.join(output, "evidence-panel.png") });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(
    await evidenceTrigger.evaluate(
      (element) => element === document.activeElement,
    ),
    "Evidence panel must restore focus",
  );
  await page
    .getByLabel("Sample program", { exact: true })
    .selectOption("Learning Pathways");
  assert.equal(
    await page.getByLabel("Sample course", { exact: true }).inputValue(),
    "",
    "Changing program resets dependent course",
  );
  await page.getByLabel("Sample program", { exact: true }).selectOption("");
  await page.getByLabel("Sample analytics period").selectOption("8");
  await page
    .getByRole("heading", { name: "Learning engagement", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(output, "1440-learning.png") });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: path.join(output, "1440-full.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await assertNoOverflow(page);
  await page.screenshot({ path: path.join(output, "1366-overview.png") });
  await page.getByRole("button", { name: "Next 7 days", exact: true }).click();
  await page
    .getByRole("region", { name: "Delivery agenda", exact: true })
    .getByText("Live Mentor", { exact: false })
    .waitFor();
  assert.ok(
    requests.some(
      (req) =>
        req.url.includes("toDate=2026-10-09") &&
        req.url.includes("notStartedOnly=true"),
    ),
  );
  assert.equal(
    await page
      .getByRole("link", { name: "Review setup", exact: false })
      .getAttribute("href"),
    "/coordinator/classes/7/setup#mentor",
  );
  assert.equal(
    await page
      .getByRole("link", { name: /Live intake.csv/ })
      .getAttribute("href"),
    "/coordinator/import-reviews/9",
  );

  assert.equal(
    await page
      .getByRole("region", { name: "Program delivery snapshot", exact: true })
      .getByRole("link", { name: /Live Hope English/ })
      .getAttribute("href"),
    "/coordinator/programs/1",
  );
  await page
    .getByLabel("Sample program", { exact: true })
    .selectOption("Hope English");
  await page
    .getByLabel("Sample course", { exact: true })
    .selectOption("Foundations");
  await page.getByLabel("Sample analytics period").selectOption("4");
  await page.waitForURL(
    (url) =>
      url.searchParams.get("sampleProgram") === "Hope English" &&
      url.searchParams.get("sampleCourse") === "Foundations" &&
      url.searchParams.get("sampleWeeks") === "4",
  );
  await page
    .getByRole("region", { name: "Program delivery snapshot", exact: true })
    .getByRole("link", { name: /Live Hope English/ })
    .click();
  await page
    .getByRole("link", { name: "Back to dashboard preview", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Sample program", { exact: true }).inputValue(),
    "Hope English",
  );
  assert.equal(
    await page.getByLabel("Sample course", { exact: true }).inputValue(),
    "Foundations",
  );
  assert.equal(
    await page.getByLabel("Sample analytics period").inputValue(),
    "4",
  );
  await page.getByRole("button", { name: "Next 7 days", exact: true }).click();
  failOverview = true;
  await page
    .getByRole("button", { name: "Refresh live data", exact: true })
    .click();
  await page
    .getByRole("region", { name: "Executive overview", exact: true })
    .getByRole("alert")
    .waitFor();
  assert.equal(await page.getByLabel("Live executive overview").count(), 0);
  await page
    .getByRole("heading", { name: "Attendance trend", exact: true })
    .waitFor();
  failOverview = false;
  await page
    .getByRole("region", { name: "Executive overview", exact: true })
    .getByRole("button", { name: "Retry live data" })
    .click();
  await page.getByLabel("Live executive overview").waitFor();
  failAgenda = true;
  failIntake = true;
  await page
    .getByRole("button", { name: "Refresh live data", exact: true })
    .click();
  await page
    .getByRole("region", { name: "Delivery agenda", exact: true })
    .getByRole("alert")
    .waitFor();
  await page
    .getByRole("region", { name: "Pending student intake", exact: true })
    .getByRole("alert")
    .waitFor();
  failAgenda = false;
  failIntake = false;
  empty = true;
  await page
    .getByRole("button", { name: "Refresh live data", exact: true })
    .click();
  await page.getByText("No upcoming sessions in the next 7 days.").waitFor();
  await page.getByText("No pending import requests.").waitFor();
  await page.getByText("No active programs to display.").waitFor();
  await page
    .getByText(
      "No setup gaps outside Draft programs. Preparation work is shown separately.",
    )
    .waitFor();
  assert.equal(
    await page
      .getByLabel("Live executive overview")
      .getByText("186", { exact: true })
      .count(),
    0,
  );
  await page.close();

  // The new destinations reuse the preview widgets, but have distinct purposes.
  empty = false;
  const quick = await open("Coordinator", 1440, "/coordinator");
  auditPage = quick;
  await quick.getByLabel("Live executive overview").waitFor();
  assert.equal(
    await quick
      .getByLabel("Live executive overview")
      .locator(":scope > a")
      .count(),
    4,
  );
  assert.equal(
    await quick
      .getByRole("heading", { name: "Attendance trend", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await quick
      .getByRole("heading", { name: "Class health signals", exact: true })
      .count(),
    0,
  );
  const attention = quick.getByRole("region", {
    name: "Needs attention",
    exact: true,
  });
  const preparation = quick.getByRole("region", {
    name: "Program preparation",
    exact: true,
  });
  await preparation.getByText("Draft template", { exact: true }).waitFor();
  assert.equal(
    await attention.getByText("Draft template", { exact: true }).count(),
    0,
  );
  await attention
    .getByText("Showing 1 of 2 classes", { exact: false })
    .waitFor();
  await preparation
    .getByText("Showing 1 of 2 Draft classes", { exact: false })
    .waitFor();
  assert.equal(
    await preparation
      .getByRole("link", { name: /Draft template.*Continue setup/ })
      .getAttribute("href"),
    "/coordinator/classes/8/setup#mentor",
  );
  await quick
    .getByRole("button", { name: "Create program", exact: true })
    .click();
  await quick
    .getByRole("dialog")
    .getByRole("heading", { name: "Create program", exact: true })
    .waitFor();
  await quick
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await assertNoOverflow(quick);
  await quick.screenshot({
    path: path.join(output, "overview-new-1440.png"),
    fullPage: true,
  });
  await quick.setViewportSize({ width: 1366, height: 768 });
  await assertNoOverflow(quick);
  await quick.screenshot({
    path: path.join(output, "overview-new-1366.png"),
    fullPage: true,
  });
  await quick
    .getByRole("region", { name: "Quick access", exact: true })
    .getByRole("link", { name: "Monitoring", exact: true })
    .click();
  await quick
    .getByRole("heading", { name: "Monitoring", exact: true })
    .waitFor();
  const monitoringNav = quick.getByRole("navigation", {
    name: "Monitoring views",
    exact: true,
  });
  assert.equal(await monitoringNav.getByRole("link").count(), 3);
  assert.equal(
    await monitoringNav
      .getByRole("link", { name: "Operations", exact: true })
      .getAttribute("aria-current"),
    "page",
  );
  await quick
    .getByRole("heading", { name: "Mentor teaching load", exact: true })
    .waitFor();
  assert.equal(
    await quick
      .getByRole("heading", { name: "Grading queue by mentor", exact: true })
      .count(),
    0,
  );
  await quick.getByLabel("Choose live program").click();
  await quick
    .getByRole("button", { name: "Live Hope English", exact: true })
    .click();
  await quick.getByLabel("Choose live course").click();
  await quick
    .getByRole("button", { name: "Live Foundations", exact: true })
    .click();
  await quick
    .getByRole("heading", { name: "Class capacity & setup", exact: true })
    .waitFor();
  const setupPanel = quick.getByRole("region", {
    name: "Class capacity & setup",
    exact: true,
  });
  await setupPanel
    .getByRole("link", { name: "Configure schedule →", exact: true })
    .waitFor();
  assert.equal(await setupPanel.getByText("Ready", { exact: true }).count(), 0);
  assert.ok(
    requests.some(
      (req) =>
        req.url.includes("/coordinatordashboard/operations?") &&
        req.url.includes("programId=1") &&
        req.url.includes("courseId=1"),
    ),
  );
  await quick.getByRole("button", { name: "Next page", exact: true }).click();
  await quick
    .getByRole("link", { name: "Live page two class", exact: true })
    .waitFor();
  assert.ok(
    requests.some(
      (req) =>
        req.url.includes("/operations?") && req.url.includes("pageNumber=2"),
    ),
  );
  await quick
    .getByRole("button", { name: "Previous page", exact: true })
    .click();
  await quick
    .getByRole("link", { name: "Live Hope English", exact: true })
    .click();
  await quick
    .getByRole("link", { name: "Back to monitoring", exact: true })
    .click();
  assert.ok(
    quick.url().includes("programId=1") && quick.url().includes("courseId=1"),
    "Real scope survives entity drill-down",
  );
  await assertNoOverflow(quick);
  await quick.screenshot({
    path: path.join(output, "monitoring-operations-1366.png"),
    fullPage: true,
  });
  await monitoringNav
    .getByRole("link", { name: "Learning", exact: true })
    .click();
  await quick.getByLabel("Live analytics period").selectOption("4");
  await quick
    .getByRole("heading", { name: "Attendance trend", exact: true })
    .waitFor();
  await quick
    .getByRole("heading", { name: "Current grading queue", exact: true })
    .waitFor();
  assert.ok(
    requests.some(
      (req) =>
        req.url.includes("/learning?") &&
        req.url.includes("weeks=4") &&
        req.url.includes("courseId=1"),
    ),
  );
  assert.equal(await quick.getByLabel("Sample analytics scope").count(), 0);
  await assertNoOverflow(quick);
  await quick.screenshot({
    path: path.join(output, "monitoring-learning-1366.png"),
    fullPage: true,
  });
  await monitoringNav
    .getByRole("link", { name: "Student support", exact: true })
    .click();
  await quick.getByText("Live Student", { exact: true }).waitFor();
  const liveEvidenceTrigger = quick.getByRole("button", {
    name: "Inspect",
    exact: true,
  });
  await liveEvidenceTrigger.click();
  await quick
    .getByRole("dialog")
    .getByText("Read-only recorded evidence.", { exact: false })
    .waitFor();
  assert.equal(
    await quick
      .getByRole("dialog")
      .getByText("Sample", { exact: true })
      .count(),
    0,
  );
  await quick.keyboard.press("Escape");
  await quick.getByRole("dialog").waitFor({ state: "hidden" });
  assert.ok(
    await liveEvidenceTrigger.evaluate(
      (element) => element === document.activeElement,
    ),
  );
  await quick
    .getByText("Illustrative Risk & Class Health design — sample only", {
      exact: true,
    })
    .click();
  await quick
    .getByLabel("Sample program", { exact: true })
    .selectOption("Hope English");
  await quick
    .getByLabel("Sample course", { exact: true })
    .selectOption("Foundations");
  assert.equal(
    await quick.getByLabel("Sample program", { exact: true }).inputValue(),
    "Hope English",
  );
  await quick
    .getByRole("heading", { name: "Class health signals", exact: true })
    .waitFor();
  await assertNoOverflow(quick);
  await quick.screenshot({
    path: path.join(output, "monitoring-students-1366.png"),
    fullPage: true,
  });
  await quick.setViewportSize({ width: 1440, height: 1000 });
  await assertNoOverflow(quick);
  await quick.screenshot({
    path: path.join(output, "monitoring-students-1440.png"),
    fullPage: true,
  });
  await quick.goBack();
  await quick
    .getByRole("heading", { name: "Attendance trend", exact: true })
    .waitFor();
  assert.equal(
    await quick.getByLabel("Live analytics period").inputValue(),
    "4",
    "Browser back preserves live period",
  );
  await quick.getByLabel("Choose live program").click();
  await quick
    .getByRole("button", { name: "Other live program", exact: true })
    .click();
  assert.ok(
    !new URL(quick.url()).searchParams.has("courseId"),
    "Live parent resets dependent course",
  );
  await quick
    .getByText("No class evidence in this scope.", { exact: true })
    .waitFor();
  await quick.goto(`${origin}/coordinator/monitoring/invalid?programId=1`);
  await quick.waitForURL("**/monitoring?programId=1");
  await quick
    .getByRole("heading", { name: "Class capacity & setup", exact: true })
    .waitFor();
  failMonitoring = true;
  await quick
    .getByRole("button", { name: "Refresh live data", exact: true })
    .click();
  await quick.getByRole("alert").waitFor();
  assert.equal(
    await quick
      .getByRole("heading", { name: "Mentor teaching load", exact: true })
      .count(),
    0,
    "Failed live data is not replaced by sample load",
  );
  failMonitoring = false;
  await quick
    .getByRole("button", { name: "Retry live data", exact: true })
    .click();
  await quick
    .getByRole("heading", { name: "Mentor teaching load", exact: true })
    .waitFor();
  empty = true;
  await quick
    .getByRole("button", { name: "Refresh live data", exact: true })
    .click();
  await quick
    .getByText("No operational classes in this scope.", { exact: true })
    .waitFor();
  await quick.close();

  const forbidden = await open("Mentor");
  await forbidden
    .getByRole("heading", { name: "Access denied", exact: true })
    .waitFor();
  await forbidden.close();
  const forbiddenMonitoring = await open(
    "Student",
    1440,
    "/coordinator/monitoring/learning",
  );
  await forbiddenMonitoring
    .getByRole("heading", { name: "Access denied", exact: true })
    .waitFor();
  await forbiddenMonitoring.close();
  assert.deepEqual(errors, []);
  assert.ok(
    !requests.some((req) => req.url.includes("sample-")),
    "Sample entity identifiers must never reach API",
  );
  assert.ok(
    !requests.some((req) =>
      /\/(attendance|assignments|grades|risk|health)(?:[/?]|$)/.test(req.url),
    ),
    "Preview must not broaden role permissions",
  );
  assert.ok(
    !requests.some(
      (req) =>
        req.method !== "GET" && !/\/(auth\/refresh|negotiate)/.test(req.url),
    ),
    "Dashboard must not mutate business data",
  );
  console.log(
    "Dashboard browser audit passed: Overview + 3 Monitoring views + legacy preview, 1440/1366 layout, Draft preparation, live/sample separation, rapid dependent filters, browser back, evidence focus, agenda, drill-down/return scope, loading/error/retry/empty, role guards and no business writes.",
  );
} catch (error) {
  if (auditPage && !auditPage.isClosed()) {
    await auditPage.screenshot({ path: path.join(output, "failure.png") });
    console.error({
      pageErrors: errors,
      pageText: (await auditPage.locator("body").innerText()).slice(0, 1800),
      requests,
    });
  }
  throw error;
} finally {
  await browser?.close();
  vite.kill();
}
