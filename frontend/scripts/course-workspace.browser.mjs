import assert from "node:assert/strict";
import { createServer } from "vite";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4197";
const server = await createServer({
  root: root,
  configLoader: "runner",
  cacheDir: "artifacts/course-workspace/.vite",
  define: { "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify("") },
  server: { host: "127.0.0.1", port: 4197, strictPort: true, hmr: false },
});
await server.listen();
const checks = [],
  errors = [],
  requests = [];
let browser,
  failSave = false,
  failPrograms = false;
const stamp = "2026-10-14T00:00:00Z";
const programs = Array.from({ length: 104 }, (_, i) => ({
  id: 104 - i,
  name: "Program " + (104 - i),
  status:
    i === 101
      ? "Archived"
      : i === 102
        ? "Completed"
        : i === 100
          ? "Draft"
          : "Active",
}));
const makeClass = (id, courseId = 1) => ({
  id,
  courseId,
  courseName: "Alpha",
  programId: 1,
  programName: "Program 1",
  programStatus: "Active",
  courseStatus: "Active",
  name: "Class " + id,
  capacity: 30,
  status: "Upcoming",
  startDate: null,
  endDate: null,
  mentor: null,
  mentorId: null,
  mentorName: null,
  scheduleSlots: [],
  schedulePattern: null,
  activeEnrollmentsCount: 0,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 0,
  upcomingSessions: [],
  hasDeliveryStarted: false,
  canGenerateSessions: false,
  canRebuildSessions: false,
  canReassignMentor: true,
  canDeletePermanently: true,
  createdAt: stamp,
  updatedAt: stamp,
});
const makeCourse = (
  id,
  name,
  status = "Active",
  classesCount = 0,
  programId = 1,
  programStatus = "Active",
) => ({
  id,
  name,
  status,
  programId,
  programName: "Program " + programId,
  programStatus,
  programStartDate: "2026-01-01",
  programEndDate: "2027-12-31",
  level: "Beginner",
  goal: "Learn to communicate clearly",
  description: "Reusable curriculum description",
  classesCount,
  classes: Array.from({ length: Math.min(4, classesCount) }, (_, i) =>
    makeClass(i + 1, id),
  ),
  totalCapacity: classesCount * 30,
  activeEnrollmentsCount: 0,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  operationalClassesCount: classesCount,
  assignedMentorsCount: 0,
  scheduledClassesCount: 0,
  classesMissingMentorCount: classesCount ? 1 : 0,
  classesMissingScheduleCount: classesCount ? 2 : 0,
  readinessIssues: [],
  createdAt: stamp,
  updatedAt: stamp,
});
const courses = new Map([
  [1, makeCourse(1, "Alpha", "Active", 6)],
  [2, makeCourse(2, "Beta")],
  [3, makeCourse(3, "Archived course", "Archived")],
  [4, makeCourse(4, "Preparation course", "Active", 1, 4, "Draft")],
  [5, makeCourse(5, "Closed program course", "Active", 0, 2, "Completed")],
]);
const classes = new Map();
const paged = (items, url) => {
  const pageNumber = Number(url.searchParams.get("pageNumber") || 1),
    pageSize = Number(url.searchParams.get("pageSize") || 20);
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    pageNumber,
    pageSize,
    totalCount: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
};
async function open(routePath, width = 1440) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width, height: 1000 },
    reducedMotion: "reduce",
  });
  await page.addInitScript(() => {
    window.localStorage.setItem("helix.ui.language.v1", "en");
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/hubs/**", (r) => r.abort());
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push(req.method() + " " + endpoint + url.search);
    const conflict = (message) =>
      route.fulfill({ status: 409, json: { message } });
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "course-fixture",
          user: {
            id: 99,
            fullName: "Coordinator Test",
            email: "fixture@example.test",
            role: "Coordinator",
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/programs")
      return failPrograms
        ? route.fulfill({
            status: 503,
            json: { message: "Programs unavailable" },
          })
        : route.fulfill({ json: paged(programs, url) });
    if (endpoint === "/api/courses") {
      if (req.method() === "POST") {
        if (failSave) return conflict("Please retry creating this course.");
        const input = req.postDataJSON(),
          item = { ...makeCourse(10, input.name), ...input };
        courses.set(10, item);
        return route.fulfill({ status: 201, json: item });
      }
      const search = (url.searchParams.get("search") || "").toLowerCase();
      return route.fulfill({
        json: paged(
          [...courses.values()]
            .sort((a, b) => b.id - a.id)
            .filter(
              (c) =>
                (!url.searchParams.get("programId") ||
                  String(c.programId) === url.searchParams.get("programId")) &&
                (!url.searchParams.get("status") ||
                  c.status === url.searchParams.get("status")) &&
                c.name.toLowerCase().includes(search),
            ),
          url,
        ),
      });
    }
    const match = endpoint.match(
      /^\/api\/courses\/(\d+)(?:\/(archive|restore|duplicate))?$/,
    );
    if (match) {
      const id = Number(match[1]),
        item = courses.get(id);
      if (!item)
        return route.fulfill({
          status: 404,
          json: { message: "Course not found." },
        });
      if (match[2] === "duplicate") {
        const created = {
          ...makeCourse(11, req.postDataJSON().newName),
          programId: req.postDataJSON().targetProgramId,
        };
        courses.set(11, created);
        return route.fulfill({
          status: 201,
          json: {
            createdCourseId: 11,
            createdName: created.name,
            targetProgramId: created.programId,
            classesCreatedCount: 0,
            weeklySchedulesCopiedCount: 0,
            assignmentsCopiedCount: 0,
            materialsCopiedCount: 0,
          },
        });
      }
      if (match[2]) {
        item.status = match[2] === "archive" ? "Archived" : "Active";
        return route.fulfill({ json: { success: true } });
      }
      if (req.method() === "DELETE") {
        courses.delete(id);
        return route.fulfill({ json: { success: true } });
      }
      if (req.method() === "PUT") Object.assign(item, req.postDataJSON());
      return route.fulfill({ json: item });
    }
    if (/^\/api\/attendance\/courses\/\d+\/policy$/.test(endpoint))
      return route.fulfill({
        json: {
          courseId: Number(endpoint.split("/")[4]),
          courseName: "Course",
          maxAbsences: null,
          updatedAt: null,
        },
      });
    if (endpoint === "/api/classes/available-mentors")
      return route.fulfill({ json: [] });
    if (endpoint === "/api/classes") {
      if (req.method() === "POST") {
        const input = req.postDataJSON(),
          item = { ...makeClass(50, input.courseId), ...input };
        classes.set(50, item);
        return route.fulfill({ status: 201, json: item });
      }
      return route.fulfill({ json: paged([...classes.values()], url) });
    }
    if (endpoint === "/api/classes/50")
      return route.fulfill({ json: classes.get(50) });
    if (endpoint.includes("unread"))
      return route.fulfill({ json: { count: 0, unreadCount: 0 } });
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(origin + routePath);
  await page.getByRole("heading", { name: "Courses", exact: true }).waitFor();
  return page;
}
const inspector = (page) =>
  page.locator('[data-testid="course-inspector"]:visible');
const check = (text) => checks.push(text);
try {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_BROWSER_EXECUTABLE ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  courses.set(90, {
    ...makeCourse(90, "Description regression"),
    description: "First line\nSecond line\nThird line\nFourth line",
  });
  for (const width of [390, 1280]) {
    const regression = await open(
      "/coordinator/courses/90?search=Description",
      width,
    );
    await inspector(regression).waitFor();
    await inspector(regression)
      .getByRole("button", { name: "Show more", exact: true })
      .click();
    assert.equal(
      await inspector(regression)
        .getByRole("button", { name: "Show less", exact: true })
        .getAttribute("aria-expanded"),
      "true",
    );
    await inspector(regression)
      .getByRole("button", { name: "Close inspector panel", exact: true })
      .click();
    await inspector(regression).waitFor({ state: "hidden" });
    await regression.waitForFunction(
      () => document.activeElement?.getAttribute("data-course-id") === "90",
    );
    await regression.close();
  }
  courses.delete(90);
  check(
    "Multiline descriptions expand and closing restores visible row focus on desktop/mobile",
  );
  const page = await open(
    "/coordinator/courses?programId=1&search=Alpha&status=Active",
  );
  await page.getByRole("button", { name: "Alpha", exact: true }).waitFor();
  assert.equal(await inspector(page).count(), 0);
  await page.getByRole("button", { name: "Alpha", exact: true }).focus();
  await page.keyboard.press("Enter");
  await inspector(page).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("search"), "Alpha");
  assert.equal(new URL(page.url()).searchParams.get("programId"), "1");
  assert.equal(
    await page.locator('[data-testid="course-inspector"]').count(),
    1,
  );
  check("Keyboard selection preserves filters and mounts one inspector");
  await inspector(page)
    .getByText("Showing 4 of 6 classes.", { exact: true })
    .waitFor();
  assert.equal(
    await inspector(page)
      .getByRole("link", { name: "View all 6 classes", exact: true })
      .getAttribute("href"),
    "/coordinator/classes?courseId=1",
  );
  assert.doesNotMatch(
    await page
      .locator('header[aria-labelledby="courses-page-heading"]')
      .innerText(),
    /All ready|setup gaps|\d+ Active/,
  );
  await inspector(page)
    .getByText("Learn to communicate clearly", { exact: true })
    .waitFor();
  assert.equal(
    await inspector(page)
      .getByRole("link", { name: /^Class \d/ })
      .count(),
    4,
  );
  assert.match(
    await inspector(page)
      .getByRole("link", { name: "Review mentors →" })
      .getAttribute("href"),
    /setupIssue=Mentor/,
  );
  check("Bounded Class preview and learning goal are explicit");
  await page.goBack();
  await inspector(page).waitFor({ state: "hidden" });
  await page.goForward();
  await inspector(page).waitFor();
  await inspector(page)
    .getByRole("button", { name: "Close inspector panel" })
    .click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/coordinator/courses" &&
      url.searchParams.get("search") === "Alpha",
  );
  check("Back/Forward and close keep directory context");
  await page
    .getByRole("button", { name: "Create course", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Program", exact: true })
    .selectOption("1");
  assert.ok(
    requests.some(
      (r) => r.includes("/api/programs?") && r.includes("pageNumber=2"),
    ),
  );
  assert.equal(
    await dialog
      .getByRole("combobox", { name: "Program" })
      .getByRole("option", { name: "Program 2", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await dialog
      .getByRole("textbox", { name: "Learning goal" })
      .getAttribute("maxlength"),
    "500",
  );
  await dialog
    .getByRole("textbox", { name: "Learning goal" })
    .fill("g".repeat(501));
  assert.equal(
    (await dialog.getByRole("textbox", { name: "Learning goal" }).inputValue())
      .length,
    500,
  );
  await dialog
    .getByRole("textbox", { name: "Course name", exact: true })
    .fill("Created course");
  failSave = true;
  await dialog
    .getByRole("button", { name: "Create course", exact: true })
    .click();
  await dialog
    .getByText("Please retry creating this course.", { exact: true })
    .waitFor();
  assert.equal(
    await dialog
      .getByRole("textbox", { name: "Course name", exact: true })
      .inputValue(),
    "Created course",
  );
  failSave = false;
  await dialog
    .getByRole("button", { name: "Create course", exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === "/coordinator/courses/10");
  await inspector(page)
    .getByRole("heading", { name: "Created course", exact: true })
    .waitFor();
  assert.equal(new URL(page.url()).searchParams.get("search"), "Alpha");
  check(
    "Create loads all Program options, blocks closed parents, enforces 500 and retries safely",
  );
  await inspector(page)
    .getByRole("button", { name: "Edit course", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Course name", exact: true })
    .fill("Updated course");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await inspector(page)
    .getByRole("heading", { name: "Updated course", exact: true })
    .waitFor();
  check("Edit refreshes the selected Course");
  await inspector(page)
    .getByRole("button", { name: "Actions for Updated course", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Duplicate course", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Duplicate course", exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === "/coordinator/courses/11");
  await inspector(page).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("search"), "Alpha");
  check("Duplicate opens the new Course without losing filters");
  await inspector(page)
    .getByRole("button", { name: "Create class", exact: true })
    .click();
  await page.getByRole("textbox", { name: /^Class name/ }).fill("New class");
  await page
    .getByRole("dialog")
    .getByLabel(/^Start date/)
    .fill("2026-11-01");
  await page
    .getByRole("dialog")
    .getByLabel(/^End date/)
    .fill("2026-12-31");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create class", exact: true })
    .click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/coordinator/classes/50/settings" &&
      url.searchParams.get("courseId") === "11",
  );
  await page
    .getByRole("link", { name: "Back to course", exact: true })
    .waitFor();
  check("Create Class proceeds to Settings with a contextual return link");
  await page.close();

  const invalid = await open("/coordinator/courses/not-an-id");
  await invalid
    .getByText("Invalid course identifier.", { exact: true })
    .waitFor();
  await invalid.close();
  const badScope = await open("/coordinator/courses?programId=not-an-id");
  await badScope
    .getByText("Invalid program identifier in the course filter.", {
      exact: true,
    })
    .waitFor();
  await badScope.close();
  check("Invalid deep links and parent scope are explicit");
  const closed = await open("/coordinator/courses/5");
  await inspector(closed).waitFor();
  assert.equal(
    await inspector(closed)
      .getByRole("button", { name: "Create class", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(
    await inspector(closed)
      .getByRole("button", { name: "Create first class", exact: true })
      .count(),
    0,
  );
  await inspector(closed)
    .getByText("Delivery closed", { exact: true })
    .waitFor();
  await closed.close();
  const draft = await open("/coordinator/courses/4");
  await inspector(draft)
    .getByRole("link", { name: "Review preparation →" })
    .waitFor();
  assert.ok(
    !(
      await inspector(draft)
        .getByRole("link", { name: "Review preparation →" })
        .getAttribute("href")
    ).includes("setupIssue"),
  );
  await draft.close();
  check("Closed delivery is locked and Draft uses preparation context");
  const preparationDirectory = await open("/coordinator/courses");
  assert.equal(
    await preparationDirectory
      .getByRole("link", { name: /^Preparation:/ })
      .getAttribute("href"),
    "/coordinator/classes?courseId=4",
  );
  await preparationDirectory.close();
  check(
    "Draft directory warnings do not apply the operational-only setup filter",
  );
  const sheet = await open("/coordinator/courses/1", 1100);
  await sheet.getByRole("dialog").waitFor();
  await inspector(sheet).waitFor();
  assert.equal(
    await sheet.locator('[data-testid="course-inspector"]').count(),
    1,
  );
  assert.equal(
    await sheet.evaluate(() => document.body.style.overflow),
    "hidden",
  );
  await inspector(sheet)
    .getByRole("button", { name: "Edit course", exact: true })
    .click();
  assert.equal(await sheet.getByRole("dialog").count(), 1);
  await sheet.getByRole("button", { name: "Cancel", exact: true }).click();
  await inspector(sheet).waitFor();
  await sheet.keyboard.press("Escape");
  await sheet.waitForURL((url) => url.pathname === "/coordinator/courses");
  check(
    "Laptop sheet traps focus, avoids stacked editors and closes on Escape",
  );
  await sheet.close();
  const lifecycle = await open("/coordinator/courses/3?status=Archived");
  await inspector(lifecycle).waitFor();
  assert.equal(
    await inspector(lifecycle)
      .getByRole("button", { name: "Edit course", exact: true })
      .count(),
    1,
  );
  await inspector(lifecycle)
    .getByRole("button", { name: "Edit course", exact: true })
    .click();
  assert.equal(
    await lifecycle
      .getByRole("dialog")
      .getByRole("combobox", { name: /Level/ })
      .isDisabled(),
    true,
  );
  await lifecycle.getByRole("button", { name: "Cancel", exact: true }).click();
  await inspector(lifecycle)
    .getByRole("button", { name: "Actions for Archived course", exact: true })
    .click();
  await lifecycle
    .getByRole("menuitem", { name: "Restore course", exact: true })
    .click();
  await lifecycle
    .getByRole("dialog")
    .getByRole("button", { name: "Restore course", exact: true })
    .click();
  await lifecycle.waitForURL(
    (url) =>
      url.pathname === "/coordinator/courses" &&
      url.searchParams.get("status") === "Archived",
  );
  await lifecycle.close();
  check("Restore clears selection excluded by the current status filter");
  const deletion = await open("/coordinator/courses/2?status=Active");
  await inspector(deletion).waitFor();
  await inspector(deletion)
    .getByRole("button", { name: "Actions for Beta", exact: true })
    .click();
  await deletion
    .getByRole("menuitem", { name: "Delete permanently", exact: true })
    .click();
  const beforeDelete = requests.length;
  await deletion
    .getByRole("dialog")
    .getByRole("button", { name: "Delete permanently", exact: true })
    .click();
  await deletion.waitForURL((url) => url.pathname === "/coordinator/courses");
  await inspector(deletion).waitFor({ state: "hidden" });
  await deletion
    .getByText("Course not found.", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await deletion.getByText("Course not found.", { exact: true }).count(),
    0,
  );
  assert.equal(
    requests
      .slice(beforeDelete)
      .filter((request) => request === "GET /api/courses/2").length,
    0,
    "Deleting must not refetch the deleted detail",
  );
  await deletion.close();
  check("Delete removes the selected route rather than reopening a 404");
  courses.clear();
  for (let id = 101; id <= 121; id++)
    courses.set(id, makeCourse(id, "Course " + id));
  const last = await open("/coordinator/courses/101?page=2&pageSize=20");
  await inspector(last).waitFor();
  await inspector(last)
    .getByRole("button", { name: "Actions for Course 101" })
    .click();
  await last
    .getByRole("menuitem", { name: "Delete permanently", exact: true })
    .click();
  await last
    .getByRole("dialog")
    .getByRole("button", { name: "Delete permanently", exact: true })
    .click();
  await last.waitForURL(
    (url) =>
      url.pathname === "/coordinator/courses" && !url.searchParams.has("page"),
  );
  await last.getByRole("button", { name: "Course 121", exact: true }).waitFor();
  await last.close();
  check("Deleting the last result clamps pagination without stale navigation");
  failPrograms = true;
  const failed = await open("/coordinator/courses?create=1");
  await failed.getByRole("dialog").getByRole("alert").waitFor();
  assert.equal(
    await failed
      .getByRole("dialog")
      .getByRole("button", { name: "Create course", exact: true })
      .isDisabled(),
    true,
  );
  failPrograms = false;
  await failed
    .getByRole("dialog")
    .getByRole("button", { name: "Try again", exact: true })
    .click();
  await failed
    .getByRole("dialog")
    .getByRole("combobox", { name: "Program", exact: true })
    .selectOption("1");
  await failed.close();
  check("Parent options failure blocks submission with retry");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, requests: requests.length }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
