import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic HTTP fixtures exercise real React forms/navigation; no production writes.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4178";
const output = path.join(root, "artifacts", "coordinator-workspace");
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4178",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const checks = [];
const pageErrors = [];
const requests = [];
const writes = [];
let browser;
let failCreate = true;
let failMentors = false;
let failRoster = false;
let failSessions = false;
let failSessionSave = false;
let failDashboard = false;
const stamp = "2026-10-02T08:00:00Z";
const mentor = {
  id: 7,
  fullName: "Test Mentor",
  email: "mentor@example.test",
  assignedClassesCount: 1,
  isAvailable: true,
};
const course = {
  id: 2,
  name: "Foundation",
  programId: 1,
  programName: "Hope English",
  programStatus: "Active",
  level: "Beginner",
  status: "Active",
  classesCount: 21,
};
const classes = new Map(
  Array.from({ length: 21 }, (_, index) => [
    index + 1,
    {
      id: index + 1,
      name: `Class ${index + 1}`,
      courseId: 2,
      courseName: "Foundation",
      programId: 1,
      programName: "Hope English",
      programStatus: "Active",
      courseStatus: "Active",
      hasDeliveryStarted: false,
      canReassignMentor: true,
      canGenerateSessions: false,
      canRebuildSessions: false,
      capacity: 30,
      status: "Upcoming",
      startDate: "2026-10-05",
      endDate: "2026-10-30",
      mentor: null,
      mentorId: null,
      mentorName: null,
      schedulePattern: null,
      scheduleSlots: [],
      activeEnrollmentsCount: 0,
      sessionsCount: 0,
      upcomingSessionsCount: 0,
      completedSessionsCount: 0,
      cancelledSessionsCount: 0,
      nonCancelledSessionsCount: 0,
      upcomingSessions: [],
      createdAt: stamp,
      updatedAt: stamp,
      canDeletePermanently: true,
    },
  ]),
);
const sessions = [];
const overview = {
  asOfUtc: stamp,
  weekStart: "2026-09-28",
  weekEnd: "2026-10-04",
  activeProgramsCount: 1,
  draftProgramsCount: 0,
  operationalClassesCount: 21,
  assignedClassesCount: 0,
  classesNeedingSetupCount: 21,
  preparationClassesCount: 0,
  preparation: [],
  sessionsThisWeek: 0,
  sessionsToday: 0,
  activeEnrollmentSeats: 0,
  weeklyActivity: Array.from({ length: 7 }, (_, day) => ({
    date: `2026-${day < 3 ? `09-${28 + day}` : `10-0${day - 2}`}`,
    sessions: 0,
  })),
  enrollmentByProgram: [],
  programs: [
    { id: 1, name: "Hope English", classes: 21, enrolled: 0, capacity: 630 },
  ],
  attention: [
    {
      classId: 1,
      className: "Class 1",
      courseName: "Foundation",
      programName: "Hope English",
      programStatus: "Active",
      status: "Upcoming",
      hasDeliveryStarted: false,
      missingMentor: true,
      missingSchedule: true,
      missingPeriod: false,
    },
  ],
  attentionCounts: { all: 21, mentor: 21, schedule: 21, period: 0 },
};
const pageOf = (items, url) => {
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
const failure = (route, message) =>
  route.fulfill({ status: 409, json: { success: false, message, errors: [] } });

async function open(routePath) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push(`${req.method()} ${endpoint}${url.search}`);
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "workspace-test",
          user: {
            id: 1,
            fullName: "Coordinator Test",
            email: "coordinator@example.test",
            role: "Coordinator",
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/classes/available-mentors")
      return failMentors
        ? failure(route, "Mentor availability unavailable")
        : route.fulfill({ json: [mentor] });
    if (endpoint === "/api/sessions/options")
      return route.fulfill({
        json: {
          classes: [],
          mentors: [
            { id: mentor.id, name: mentor.fullName },
            { id: 8, name: "Substitute Mentor" },
          ],
        },
      });
    if (endpoint === "/api/coordinatordashboard")
      return failDashboard
        ? failure(route, "Overview unavailable")
        : route.fulfill({ json: overview });
    if (endpoint === "/api/courses")
      return route.fulfill({ json: pageOf([course], url) });
    if (endpoint === "/api/programs")
      return route.fulfill({
        json: pageOf([{ id: 1, name: "Hope English", status: "Active" }], url),
      });
    if (endpoint === "/api/attendance/courses/2/policy")
      return route.fulfill({
        json: {
          courseId: 2,
          courseName: course.name,
          maxAbsences: null,
          updatedAt: null,
        },
      });
    if (endpoint === "/api/courses/2")
      return route.fulfill({
        json: {
          ...course,
          totalCapacity: 630,
          activeEnrollmentsCount: 0,
          sessionsCount: 0,
          upcomingSessionsCount: 0,
          operationalClassesCount: 21,
          assignedMentorsCount: 0,
          scheduledClassesCount: 0,
          classesMissingMentorCount: 21,
          classesMissingScheduleCount: 21,
          readinessIssues: [
            {
              classId: 2,
              className: "Class 2",
              missingMentor: true,
              missingSchedule: true,
            },
          ],
          classes: [...classes.values()]
            .filter((item) => item.courseId === course.id)
            .slice(0, 4),
        },
      });
    if (endpoint === "/api/classes" && req.method() === "GET") {
      const search = url.searchParams.get("search") || "";
      const items = [...classes.values()].filter((item) =>
        item.name.toLowerCase().includes(search.toLowerCase()),
      );
      return route.fulfill({ json: pageOf(items, url) });
    }
    if (endpoint === "/api/classes" && req.method() === "POST") {
      const input = req.postDataJSON();
      writes.push({ action: "create", ...input });
      if (failCreate) return failure(route, "Course cannot receive this class");
      const created = {
        ...classes.get(1),
        ...input,
        id: 22,
        scheduleSlots: [],
      };
      classes.set(22, created);
      return route.fulfill({ status: 201, json: created });
    }
    const match = endpoint.match(
      /^\/api\/classes\/(\d+)(?:\/(assign-mentor|generate-sessions))?$/,
    );
    if (match) {
      const item = classes.get(Number(match[1]));
      if (!item)
        return route.fulfill({
          status: 404,
          json: { message: "Class not found" },
        });
      if (req.method() === "GET") return route.fulfill({ json: item });
      const input = req.postDataJSON();
      writes.push({ action: match[2] || "update", id: item.id, ...input });
      if (match[2] === "assign-mentor")
        Object.assign(item, {
          mentor,
          mentorId: 7,
          mentorName: mentor.fullName,
        });
      else if (match[2] === "generate-sessions") {
        const generated = {
          id: 40,
          classId: item.id,
          className: item.name,
          mentorId: 7,
          mentorName: mentor.fullName,
          sessionDate: "2026-10-05",
          startTime: "19:00:00",
          endTime: "20:00:00",
          status: "Upcoming",
          updatedAt: stamp,
        };
        sessions.push(generated);
        Object.assign(item, {
          sessionsCount: 1,
          nonCancelledSessionsCount: 1,
          upcomingSessionsCount: 1,
          upcomingSessions: [generated],
        });
        return route.fulfill({ json: [generated] });
      } else
        Object.assign(item, input, {
          schedulePattern: input.scheduleSlots?.length
            ? "Mon (19:00–20:00)"
            : null,
        });
      item.canGenerateSessions =
        !item.hasDeliveryStarted &&
        Boolean(
          item.mentor &&
            item.startDate &&
            item.endDate &&
            item.scheduleSlots?.length,
        );
      item.canRebuildSessions = item.canGenerateSessions;
      return route.fulfill({ json: item });
    }
    if (endpoint === "/api/sessions" && req.method() === "GET")
      return failSessions
        ? failure(route, "Session list unavailable")
        : route.fulfill({
            json: pageOf(
              sessions.filter(
                (session) =>
                  String(session.classId) === url.searchParams.get("classId"),
              ),
              url,
            ),
          });
    if (endpoint === "/api/sessions" && req.method() === "POST") {
      if (failSessionSave)
        return failure(route, "Mentor has a conflicting session");
      return route.fulfill({
        status: 201,
        json: {
          id: 41,
          ...req.postDataJSON(),
          status: "Upcoming",
          updatedAt: stamp,
        },
      });
    }
    if (
      /^\/api\/sessions\/\d+\/schedule$/.test(endpoint) &&
      req.method() === "PUT"
    ) {
      const id = Number(endpoint.split("/")[3]);
      const input = req.postDataJSON();
      writes.push({ action: "edit-session", id, ...input });
      const session = sessions.find((item) => item.id === id);
      Object.assign(session, input, { updatedAt: stamp });
      return route.fulfill({ json: session });
    }
    if (/^\/api\/classes\/\d+\/archive$/.test(endpoint))
      return route.fulfill({
        status: 409,
        json: {
          message:
            "Cannot archive: ongoing or future sessions remain. Cancel them explicitly first.",
        },
      });
    if (endpoint === "/api/enrollments")
      return failRoster
        ? failure(route, "Roster unavailable")
        : route.fulfill({ json: pageOf([], url) });
    return route.fulfill({
      status: 404,
      json: { message: `Unexpected test endpoint: ${endpoint}` },
    });
  });
  await page.goto(origin + routePath);
  return page;
}

try {
  await fs.mkdir(output, { recursive: true });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Vite boot */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ||
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const page = await open("/coordinator/classes?programId=1");
  await page.getByRole("button", { name: "New class", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /^Course/ }).selectOption("2");
  await dialog
    .getByRole("textbox", { name: /^Class name/ })
    .fill("New delivery class");
  await dialog.getByRole("button", { name: "Save class" }).click();
  await dialog
    .getByRole("alert")
    .getByText("Course cannot receive this class")
    .waitFor();
  assert.equal(
    await dialog.getByRole("textbox", { name: /^Class name/ }).inputValue(),
    "New delivery class",
  );
  failCreate = false;
  await dialog.getByRole("button", { name: "Save class" }).click();
  await page.waitForURL("**/classes/22/setup?programId=1");
  checks.push(
    "Global create has Course options, inline errors, retained input and navigates to new Class Setup with scope",
  );

  await page
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: "Sessions", exact: true })
    .click();
  await page.waitForURL("**/classes/22/sessions?programId=1");
  await page.reload();
  await page.getByText("No sessions yet", { exact: true }).waitFor();
  await page.goBack();
  await page.waitForURL("**/classes/22/setup?programId=1");
  checks.push(
    "Tabs survive refresh and browser Back without losing Program scope",
  );

  await page.goto(origin + "/coordinator/classes/1/mentor?programId=1");
  await page.getByRole("dialog", { name: "Assign mentor" }).waitFor();
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: /^Mentor/ })
    .selectOption("7");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save assignment" })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Configure schedule", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save schedule", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Generate sessions", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Generate sessions", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: /Sessions/ })
    .click();
  await page.getByText("Mon, 05 Oct 2026", { exact: true }).first().waitFor();
  const headerBounds = await page.evaluate(() => ({
    classTop: document.querySelector("h1")?.getBoundingClientRect().top,
    shellBottom: document.querySelector("header")?.getBoundingClientRect()
      .bottom,
    documentScroll: window.scrollY,
  }));
  assert.ok(
    headerBounds.classTop >= headerBounds.shellBottom,
    "Targeted Setup scrolling must not hide Class identity beneath navigation.",
  );
  assert.equal(headerBounds.documentScroll, 0);
  checks.push(
    "Class identity remains visible after Setup section handoff; scrolling stays inside the workspace",
  );
  assert.deepEqual(
    writes.filter((write) => write.id === 1).map((write) => write.action),
    ["assign-mentor", "update", "generate-sessions"],
  );
  checks.push(
    "Mentor → save recurring schedule → generate dated Sessions uses separate existing APIs and refreshes the workspace",
  );
  failSessionSave = true;
  await page.getByRole("button", { name: "Add session", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add session", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("alert")
    .getByText("Mentor has a conflicting session")
    .waitFor();
  checks.push(
    "Session conflict is visible inside the dialog, not behind its overlay",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await page.screenshot({ path: path.join(output, "sessions-1440.png") });
  await page.setViewportSize({ width: 1280, height: 800 });
  const laptopBounds = await page
    .getByRole("button", { name: "Add session", exact: true })
    .boundingBox();
  assert.ok(
    laptopBounds &&
      laptopBounds.x >= 0 &&
      laptopBounds.x + laptopBounds.width <= 1280,
  );
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.screenshot({ path: path.join(output, "sessions-1280.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  checks.push(
    "Desktop and laptop Class workspaces keep session actions inside the visible viewport",
  );

  await page.getByRole("button", { name: "Edit class", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit class" });
  await editor
    .getByRole("textbox", { name: /^Class name/ })
    .fill("Updated delivery class");
  assert.equal(
    await editor.getByRole("button", { name: "Save class" }).isEnabled(),
    true,
  );
  await editor.getByRole("button", { name: "Save class" }).click();
  await editor.waitFor({ state: "hidden" });
  await page
    .getByRole("heading", { name: "Updated delivery class", exact: true })
    .waitFor();
  checks.push(
    "Editing a Class with an assigned mentor is not blocked by the disabled mentor-options query",
  );

  const courseOrigin =
    "/coordinator/courses/2?programId=1&search=Foundation&status=Active#classes";
  const coursePage = await open(courseOrigin);
  await coursePage
    .locator('[data-testid="course-inspector"]')
    .getByRole("link", { name: "Class 2", exact: true })
    .click();
  await coursePage.waitForURL("**/classes/2?courseId=2");
  await coursePage
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: "Setup", exact: true })
    .click();
  await coursePage
    .getByRole("button", { name: "Assign mentor", exact: true })
    .click();
  await coursePage.getByRole("dialog", { name: "Assign mentor" }).waitFor();
  await coursePage
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await coursePage
    .getByRole("link", { name: "Back to course", exact: true })
    .click();
  await coursePage.waitForURL(origin + courseOrigin);
  await coursePage
    .locator('[data-testid="course-inspector"]')
    .getByRole("heading", { name: "Foundation", exact: true })
    .waitFor();
  assert.ok(
    requests.some(
      (req) => req.includes("/api/classes?") && req.includes("courseId=2"),
    ),
  );
  checks.push(
    "Course Inspector opens Class setup, scopes the directory and retains Program/search/status/section when returning",
  );

  await page.goto(origin + "/coordinator/classes?programId=1");
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/classes?") &&
        response.url().includes("pageNumber=2"),
    ),
    page.getByRole("button", { name: "Next page", exact: true }).click(),
  ]);
  assert.equal(new URL(page.url()).searchParams.get("page"), "2");
  await page.getByLabel("Search classes", { exact: true }).fill("Class 1");
  await page.waitForURL(
    (url) =>
      url.searchParams.get("search") === "Class 1" &&
      !url.searchParams.has("page"),
  );
  assert.equal(new URL(page.url()).searchParams.get("page"), null);
  assert.ok(
    requests.some(
      (req) =>
        req.includes("/api/classes?") &&
        req.includes("programId=1") &&
        req.includes("pageNumber=2"),
    ),
  );
  checks.push(
    "Class navigator sends Program scope to the API, paginates instead of silently capping results and resets page on search",
  );

  failRoster = true;
  const roster = await open("/coordinator/classes/1/students");
  await roster.getByText("Roster unavailable", { exact: true }).waitFor();
  assert.equal(
    await roster.getByText("No students enrolled yet", { exact: true }).count(),
    0,
  );
  checks.push("Roster failure is not presented as an empty roster");
  failSessions = true;
  const failedSessions = await open("/coordinator/classes/2/sessions");
  await failedSessions
    .getByText("Session list unavailable", { exact: true })
    .waitFor();
  assert.equal(
    await failedSessions.getByText("No sessions yet", { exact: true }).count(),
    0,
  );
  checks.push("Session API failure is not masked by Class empty state");
  failMentors = true;
  const failedMentors = await open("/coordinator/classes/2/mentor");
  await failedMentors
    .getByRole("dialog")
    .getByText("Mentor availability unavailable", { exact: true })
    .waitFor();
  assert.ok(
    await failedMentors
      .getByRole("dialog")
      .getByRole("button", { name: "Save assignment" })
      .isDisabled(),
  );
  checks.push(
    "Failed mentor availability blocks submission with an explicit retry state",
  );

  // Backend flags, not a guessed frontend date/status, lock class-wide changes.
  failSessions = false;
  failSessionSave = false;
  const startedClass = classes.get(1);
  Object.assign(startedClass, {
    status: "InProgress",
    hasDeliveryStarted: true,
    canReassignMentor: false,
    canGenerateSessions: false,
    canRebuildSessions: false,
    canDeletePermanently: false,
  });
  const started = await open("/coordinator/classes/1/setup");
  await started.getByText(/Delivery has started\. The class mentor/).waitFor();
  assert.equal(
    await started
      .getByRole("button", { name: "Reassign", exact: true })
      .count(),
    0,
  );
  await started
    .getByRole("navigation", { name: "Class workspace" })
    .getByRole("button", { name: /Sessions/ })
    .click();
  assert.equal(
    await started
      .getByRole("button", { name: "Rebuild sessions", exact: true })
      .count(),
    0,
  );
  assert.ok(
    await started
      .getByRole("button", { name: "Add session", exact: true })
      .isEnabled(),
  );
  await started.getByRole("button", { name: "Actions for 2026-10-05" }).click();
  await started
    .getByRole("menuitem", { name: "Edit session / mentor" })
    .click();
  const sessionDialog = started.getByRole("dialog", {
    name: "Edit upcoming session",
  });
  await sessionDialog
    .getByRole("combobox", { name: "Mentor for this session" })
    .selectOption("8");
  await sessionDialog.getByRole("button", { name: "Save changes" }).click();
  await sessionDialog.waitFor({ state: "hidden" });
  assert.equal(
    writes.findLast((write) => write.action === "edit-session").mentorId,
    8,
  );
  assert.equal(startedClass.mentorId, 7);
  checks.push(
    "Started delivery locks bulk generation/rebuild/reassign but allows an individual session mentor change without changing the class mentor",
  );
  await started
    .getByRole("button", { name: "More actions", exact: true })
    .click();
  await started
    .getByRole("menuitem", { name: "Archive class", exact: true })
    .click();
  await started
    .getByRole("dialog")
    .getByRole("button", { name: "Archive class", exact: true })
    .click();
  await started
    .getByRole("dialog")
    .getByRole("alert")
    .getByText(/Cannot archive: ongoing/)
    .waitFor();
  assert.equal(sessions[0].status, "Upcoming");
  checks.push(
    "Archive conflicts stay inside the confirmation dialog and do not silently cancel sessions",
  );

  // Dashboard checks are retained for the full audit; --academic-only isolates this feature.
  if (!process.argv.includes("--academic-only")) {
    const dashboard = await open("/coordinator");
    await dashboard.getByRole("heading", { name: "Action Center" }).waitFor();
    assert.equal(await dashboard.getByText("322", { exact: true }).count(), 0);
    await dashboard
      .locator("#action-center")
      .getByRole("link", { name: "Assign mentor", exact: true })
      .click();
    await dashboard.waitForURL("**/classes/1/setup#mentor");
    checks.push(
      "Dashboard uses API counts and its attention action opens the specific Class setup section",
    );
    failDashboard = true;
    const failedDashboard = await open("/coordinator");
    await failedDashboard
      .getByRole("region", { name: "Action center", exact: true })
      .getByRole("alert")
      .waitFor();
    checks.push(
      "Dashboard failures are visible instead of fallback fake statistics",
    );
  }

  assert.deepEqual(pageErrors, []);
  await fs.writeFile(
    path.join(output, "result.json"),
    JSON.stringify({ checks, pageErrors }, null, 2),
  );
  console.log(JSON.stringify({ status: "passed", checks }, null, 2));
} catch (error) {
  for (const [index, page] of (
    browser?.contexts().flatMap((context) => context.pages()) || []
  ).entries()) {
    await page
      .screenshot({ path: path.join(output, `failure-${index}.png`) })
      .catch(() => {});
    await fs.writeFile(
      path.join(output, `failure-${index}.txt`),
      await page
        .locator("body")
        .innerText()
        .catch(() => "Unavailable"),
    );
  }
  throw error;
} finally {
  await browser?.close();
  vite.kill();
}
