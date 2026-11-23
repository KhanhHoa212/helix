import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport only: the real program and course pages, no backend writes. A course opened from a program's inspector
// must open inside that program's scope (only its courses listed, its program chosen in the filter), for Coordinator and Admin.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4196";
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4196",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
    windowsHide: true,
  },
);
const checks = [];
const requests = [];
const errors = [];
let browser;
let role = "Coordinator";
const stamp = "2026-10-13T00:00:00Z";
const course = (id, programId, name) => ({
  id,
  programId,
  programName: programId === 1 ? "Program Alpha" : "Program Beta",
  name,
  level: "Beginner",
  status: "Active",
  goal: null,
  description: null,
  classesCount: 1,
  totalCapacity: 30,
  activeEnrollmentsCount: 0,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  classesMissingMentorCount: 0,
  classesMissingScheduleCount: 0,
  createdAt: stamp,
  updatedAt: stamp,
  classes: [],
  readinessIssues: [],
});
const courses = new Map(
  [
    course(11, 1, "Alpha Course One"),
    course(12, 1, "Alpha Course Two"),
    course(21, 2, "Beta Course One"),
    course(22, 2, "Beta Course Two"),
  ].map((c) => [c.id, c]),
);
const program = (id, name) => {
  const own = [...courses.values()].filter((c) => c.programId === id);
  return {
    id,
    name,
    status: "Active",
    description: null,
    startDate: null,
    endDate: null,
    coordinatorName: "Coordinator Test",
    hopeSchoolLink: null,
    coursesCount: own.length,
    classesCount: own.length,
    totalCapacity: own.length * 30,
    activeEnrollmentsCount: 0,
    upcomingSessionsCount: 0,
    classesMissingMentorCount: 0,
    classesMissingScheduleCount: 0,
    createdAt: stamp,
    updatedAt: stamp,
    courses: own,
    readinessIssues: [],
  };
};
const programs = new Map([
  [1, program(1, "Program Alpha")],
  [2, program(2, "Program Beta")],
]);
const classDetail = {
  id: 5,
  courseId: 12,
  courseName: "Alpha Course Two",
  programId: 1,
  programName: "Program Alpha",
  programStatus: "Active",
  courseStatus: "Active",
  hasDeliveryStarted: false,
  canRebuildSessions: false,
  canReassignMentor: true,
  canGenerateSessions: false,
  name: "Alpha Class",
  capacity: 30,
  status: "Upcoming",
  mentor: null,
  startDate: null,
  endDate: null,
  schedulePattern: null,
  activeEnrollmentsCount: 0,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 0,
  createdAt: stamp,
  updatedAt: stamp,
  upcomingSessions: [],
  scheduleSlots: [],
  canDeletePermanently: false,
};
const operations = (url) => ({
  asOfUtc: stamp,
  operationalClasses: 1,
  inProgressClasses: 0,
  preparationClasses: 1,
  enrollmentSeats: 0,
  uniqueStudents: 0,
  capacity: 30,
  mentorAssigned: 0,
  scheduleConfigured: 0,
  missingPeriod: 0,
  withoutSessions: 1,
  upcomingSessions: 0,
  completedSessions: 0,
  cancelledSessions: 0,
  classes: paged(
    [
      {
        classId: 5,
        name: "Alpha Class",
        courseId: 12,
        courseName: "Alpha Course Two",
        programId: 1,
        programName: "Program Alpha",
        status: "Upcoming",
        enrollmentSeats: 0,
        capacity: 30,
        mentorName: null,
        missingMentor: true,
        missingSchedule: true,
        missingPeriod: false,
        sessions: 0,
        upcomingSessions: 0,
      },
    ],
    url,
  ),
  mentorLoad: [],
});
const paged = (items, url) => {
  const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 20);
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    pageNumber,
    pageSize,
    totalCount: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
};
async function open(routePath) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  await page.addInitScript(() =>
    window.localStorage.setItem("helix.ui.language.v1", "en"),
  );
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const endpoint = url.pathname;
    // Vite serves source files such as /src/features/coordinator/api/*.ts; only the real API is mocked.
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push(`${req.method()} ${endpoint}${url.search}`);
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "scope-fixture",
          user: {
            id: 99,
            fullName: "Test User",
            email: "review@example.test",
            role,
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/programs")
      return route.fulfill({ json: paged([...programs.values()], url) });
    const programMatch = endpoint.match(/^\/api\/programs\/(\d+)$/);
    if (programMatch)
      return route.fulfill({ json: programs.get(Number(programMatch[1])) });
    if (endpoint === "/api/courses") {
      const wanted = url.searchParams.get("programId");
      return route.fulfill({
        json: paged(
          [...courses.values()]
            .sort((a, b) => b.id - a.id)
            .filter((c) => !wanted || String(c.programId) === wanted),
          url,
        ),
      });
    }
    const courseMatch = endpoint.match(/^\/api\/courses\/(\d+)$/);
    if (courseMatch)
      return route.fulfill({ json: courses.get(Number(courseMatch[1])) });
    if (endpoint === "/api/classes/5")
      return route.fulfill({ json: classDetail });
    if (endpoint === "/api/coordinatordashboard/operations")
      return route.fulfill({ json: operations(url) });
    if (endpoint.includes("unread"))
      return route.fulfill({ json: { count: 0, unreadCount: 0 } });
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(`${origin}${routePath}`);
  return page;
}
const check = (name) => checks.push(name);
async function courseFromProgram(base, label) {
  const page = await open(`${base}/programs/1`);
  const inspector = page.locator('[data-testid="program-inspector"]:visible');
  await inspector.waitFor();
  await inspector.getByText("Alpha Course Two", { exact: true }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === `${base}/courses/12` &&
      url.searchParams.get("programId") === "1",
  );
  // The list is this program's courses only, and the clicked course's detail is open beside it.
  await page
    .getByRole("button", { name: "Alpha Course One", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Beta Course One", exact: true })
      .count(),
    0,
    `${label}: another program's course is listed`,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Beta Course Two", exact: true })
      .count(),
    0,
    `${label}: another program's course is listed`,
  );
  await page
    .locator('[data-testid="course-inspector"]:visible')
    .getByText("Alpha Course Two", { exact: true })
    .waitFor();
  assert.ok(
    requests.some((r) => /^GET \/api\/courses\?.*programId=1/.test(r)),
    `${label}: the course list was not requested for the program`,
  );
  // Selecting another course of the list keeps the scope.
  await page
    .getByRole("button", { name: "Alpha Course One", exact: true })
    .click();
  await page.waitForURL(
    (url) =>
      url.pathname === `${base}/courses/11` &&
      url.searchParams.get("programId") === "1",
  );
  await page.close();
}
async function expectScopedCourse(page, base, label) {
  await page.waitForURL(
    (url) =>
      url.pathname === `${base}/courses/12` &&
      url.searchParams.get("programId") === "1",
  );
  await page
    .getByRole("button", { name: "Alpha Course One", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Beta Course One", exact: true })
      .count(),
    0,
    `${label}: another program's course is listed`,
  );
}
try {
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_BROWSER_EXECUTABLE ||
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
  });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(ready, "Vite did not start");

  await courseFromProgram("/coordinator", "Coordinator");
  check(
    "A Coordinator opening a course from a program lands in that program's course list with the course detail open",
  );

  // The class page's breadcrumb knows the program too.
  const classPage = await open("/coordinator/classes/5");
  await classPage
    .getByRole("navigation", { name: /breadcrumb/i })
    .getByRole("link", { name: "Alpha Course Two", exact: true })
    .click();
  await expectScopedCourse(classPage, "/coordinator", "Class breadcrumb");
  await classPage.close();
  check("The class page's breadcrumb opens the course inside its program");

  // So does the course name in the monitoring operations list.
  const monitoring = await open("/coordinator/monitoring/operations");
  await monitoring
    .getByRole("link", { name: "Alpha Course Two", exact: true })
    .click();
  await expectScopedCourse(monitoring, "/coordinator", "Monitoring");
  await monitoring.close();
  check("The monitoring operations list opens the course inside its program");

  role = "Admin";
  await courseFromProgram("/admin/academic", "Admin");
  check("An Admin gets the same program scope on the admin academic routes");

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, requests: requests.length }, null, 2));
} finally {
  await browser?.close();
  vite.kill();
}
