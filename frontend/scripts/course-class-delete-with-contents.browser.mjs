import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport only: the real courses page, class workspace and delete dialog, no backend writes. Covers who is offered
// "Delete with all content" for a course and a class, what the dialog shows for each kind (rows that do not apply are hidden,
// the red warning appears only when something is still running), that the typed name gates the button, how a server refusal is
// shown, and where the person lands afterwards.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4197";
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4197",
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
const bodies = [];
const errors = [];
let browser;
let role = "Coordinator";
let refuseNextDelete = false;
const stamp = "2026-10-13T00:00:00Z";

const course = (id, name, classesCount) => ({
  id,
  programId: 1,
  programName: "Program Alpha",
  programStatus: "Active",
  name,
  level: "Beginner",
  status: "Active",
  goal: null,
  description: null,
  classesCount,
  totalCapacity: classesCount * 30,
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
    course(11, "Alpha Course", 2),
    course(12, "Quiet Course", 1),
    course(13, "Empty Course", 0),
  ].map((c) => [c.id, c]),
);
const classDetail = {
  id: 5,
  courseId: 11,
  courseName: "Alpha Course",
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
// What is still running decides the red warning; the finished fixture has none.
const impact = (kind, id, name, running) => ({
  kind,
  id,
  name,
  courses: kind === "Program" ? 1 : 0,
  classes: kind === "Class" ? 1 : 2,
  enrolledStudents: 14,
  sessions: 9,
  attendanceRecords: 120,
  assignments: 4,
  submissions: 31,
  submittedStudentWork: 27,
  assessmentsDetached: 2,
  questionBanksDetached: 1,
  materialsKept: 6,
  operationalClasses: running ? 1 : 0,
  upcomingSessions: running ? 3 : 0,
  activeEnrollments: running ? 12 : 0,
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
async function open(routePath, width = 1440) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width, height: 1000 },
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
    requests.push(`${req.method()} ${endpoint}`);
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "delete-fixture",
          user: {
            id: 99,
            fullName: "Test User",
            email: "review@example.test",
            role,
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/courses")
      return route.fulfill({
        json: paged(
          [...courses.values()].sort((a, b) => b.id - a.id),
          url,
        ),
      });
    const courseMatch = endpoint.match(
      /^\/api\/courses\/(\d+)(?:\/(deletion-impact|delete-with-contents))?$/,
    );
    if (courseMatch) {
      const id = Number(courseMatch[1]);
      const c = courses.get(id);
      if (courseMatch[2] === "deletion-impact")
        return route.fulfill({
          json: impact("Course", id, c.name, id === 11),
        });
      if (courseMatch[2] === "delete-with-contents")
        return deleteResponse(route, req, "Course", id, c.name, () =>
          courses.delete(id),
        );
      return route.fulfill({ json: c });
    }
    const classMatch = endpoint.match(
      /^\/api\/classes\/5(?:\/(deletion-impact|delete-with-contents))?$/,
    );
    if (classMatch) {
      if (classMatch[1] === "deletion-impact")
        return route.fulfill({
          json: impact("Class", 5, classDetail.name, true),
        });
      if (classMatch[1] === "delete-with-contents")
        return deleteResponse(
          route,
          req,
          "Class",
          5,
          classDetail.name,
          () => {},
        );
      return route.fulfill({ json: classDetail });
    }
    if (endpoint === "/api/coordinatordashboard/operations")
      return route.fulfill({ json: paged([], url) });
    if (endpoint.includes("unread"))
      return route.fulfill({ json: { count: 0, unreadCount: 0 } });
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(`${origin}${routePath}`);
  return page;
}
function deleteResponse(route, req, kind, id, name, remove) {
  const body = req.postDataJSON();
  bodies.push({ kind, id, body });
  if (refuseNextDelete) {
    refuseNextDelete = false;
    return route.fulfill({
      status: 409,
      json: {
        success: false,
        message: "The record changed while it was being deleted.",
        code: "ACADEMIC_DELETE_CHANGED",
        errors: [],
      },
    });
  }
  if (body.confirmName !== name)
    return route.fulfill({
      status: 409,
      json: {
        success: false,
        message: "Name mismatch",
        code: "ACADEMIC_DELETE_CONFIRMATION_MISMATCH",
      },
    });
  remove();
  return route.fulfill({
    json: {
      success: true,
      message: "deleted",
      impact: impact(kind, id, name, false),
    },
  });
}
const check = (name) => checks.push(name);
const menuItem = (page, name) => {
  const item = page.getByRole("menuitem", { name, exact: true });
  const waitFor = item.waitFor.bind(item);
  // A failed wait names what the open menu does offer, which is the first thing to know.
  item.waitFor = async (options) => {
    try {
      return await waitFor({ timeout: 8000, ...options });
    } catch (error) {
      const offered = await page.getByRole("menuitem").allInnerTexts();
      throw new Error(
        `No "${name}" in the menu; it offers: ${JSON.stringify(offered)} at ${page.url()}`,
        { cause: error },
      );
    }
  };
  return item;
};
async function openCourseMenu(page, name) {
  await page
    .getByRole("button", { name: `Actions for ${name}`, exact: true })
    .click();
}
async function openClassMenu(page) {
  await page.getByRole("button", { name: "More actions", exact: true }).click();
}
async function expectCourseList(page) {
  await page
    .getByRole("heading", { name: "Courses", exact: true })
    .waitFor({ timeout: 15000 });
  await page
    .getByRole("button", { name: "Alpha Course", exact: true })
    .waitFor();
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

  // ---------------------------------------------------------------------------------------------------------- courses
  // 1. A Coordinator is offered the action for a course with classes and for an empty one, and never the Admin-only delete.
  const list = await open("/coordinator/courses");
  await expectCourseList(list);
  for (const name of ["Alpha Course", "Empty Course"]) {
    await openCourseMenu(list, name);
    await menuItem(list, "Delete with all content").waitFor();
    assert.equal(await menuItem(list, "Delete permanently").count(), 0);
    await list.keyboard.press("Escape");
  }
  check(
    "A Coordinator is offered Delete with all content for a course with classes and an empty one, not the Admin-only plain delete",
  );

  // 2. The dialog for a course: no course row, a class row, the red warning for what is still running, name-gated button.
  await openCourseMenu(list, "Alpha Course");
  await menuItem(list, "Delete with all content").click();
  const dialog = list.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: "Delete course and all its content?" })
    .waitFor();
  await dialog.getByText("Students enrolled", { exact: true }).waitFor();
  const text = await dialog.innerText();
  assert.match(text, /Classes\s*2/);
  assert.match(text, /Students enrolled\s*14/);
  assert.match(text, /Submissions and grades.*27 with student work\s*31/s);
  assert.match(text, /Assessments\s*2/);
  assert.equal(
    await dialog.getByText("Courses", { exact: true }).count(),
    0,
    "a course dialog must not list a course count",
  );
  const warning = dialog.getByTestId("delete-all-in-use");
  await warning.waitFor();
  const warningText = await warning.innerText();
  assert.match(warningText, /1 class upcoming or in progress/);
  assert.match(warningText, /3 sessions still to come/);
  assert.match(warningText, /12 active enrollments/);
  const confirm = dialog.getByRole("button", {
    name: "Delete permanently",
    exact: true,
  });
  assert.equal(await confirm.isDisabled(), true);
  const input = dialog.getByRole("textbox");
  await input.fill("alpha course");
  assert.equal(
    await confirm.isDisabled(),
    true,
    "wrong case keeps it disabled",
  );
  await input.fill("Alpha Course");
  assert.equal(await confirm.isDisabled(), false);
  check(
    "The course dialog hides the course row, warns in red about what is running, and the exact typed name enables the button",
  );

  // 3. A refusal keeps the dialog and the typed name, with the course-specific message; the retry deletes and drops the row.
  refuseNextDelete = true;
  await confirm.click();
  await dialog
    .getByText("The course changed while it was being deleted.", {
      exact: false,
    })
    .waitFor();
  assert.equal(await input.inputValue(), "Alpha Course");
  assert.ok(courses.has(11));
  await confirm.click();
  await dialog.waitFor({ state: "detached" });
  await list
    .getByText(
      "Course “Alpha Course” and its content were permanently deleted.",
    )
    .waitFor();
  assert.equal(
    await list
      .getByRole("button", { name: "Alpha Course", exact: true })
      .count(),
    0,
  );
  assert.ok(requests.includes("POST /api/courses/11/delete-with-contents"));
  assert.deepEqual(bodies.at(-1), {
    kind: "Course",
    id: 11,
    body: { confirmName: "Alpha Course" },
  });
  await list.close();
  check(
    "A refusal keeps the course dialog open with its own message; confirming deletes the course and removes its row",
  );

  // 4. A finished course shows no red warning.
  const quiet = await open("/coordinator/courses");
  await quiet.getByRole("heading", { name: "Courses", exact: true }).waitFor();
  await openCourseMenu(quiet, "Quiet Course");
  await menuItem(quiet, "Delete with all content").click();
  const quietDialog = quiet.getByRole("dialog");
  await quietDialog.getByText("Students enrolled", { exact: true }).waitFor();
  assert.equal(await quietDialog.getByTestId("delete-all-in-use").count(), 0);
  await quiet.close();
  check("A course with nothing running shows no red warning");

  // 5. An Admin keeps the plain delete for an empty course and gets the new action for one with classes.
  role = "Admin";
  const admin = await open("/admin/academic/courses");
  await admin
    .getByRole("heading", { name: "Courses", exact: true })
    .waitFor({ timeout: 15000 });
  await openCourseMenu(admin, "Quiet Course");
  await menuItem(admin, "Delete with all content").waitFor();
  assert.equal(await menuItem(admin, "Delete permanently").count(), 0);
  await admin.keyboard.press("Escape");
  await openCourseMenu(admin, "Empty Course");
  await menuItem(admin, "Delete permanently").waitFor();
  assert.equal(await menuItem(admin, "Delete with all content").count(), 0);
  await admin.close();
  check(
    "An Admin gets the plain delete for an empty course and Delete with all content for one with classes",
  );

  // ---------------------------------------------------------------------------------------------------------- classes
  // 6. A Coordinator is offered the action on a class that cannot be deleted plainly, archived ones included.
  role = "Coordinator";
  const classPage = await open("/coordinator/classes/5");
  await classPage
    .getByRole("button", { name: "More actions", exact: true })
    .waitFor({ timeout: 15000 });
  await openClassMenu(classPage);
  await menuItem(classPage, "Delete with all content").waitFor();
  assert.equal(await menuItem(classPage, "Delete permanently").count(), 0);
  await classPage.keyboard.press("Escape");
  classDetail.status = "Archived";
  await classPage.reload();
  await openClassMenu(classPage);
  await menuItem(classPage, "Delete with all content").waitFor();
  assert.equal(
    await menuItem(classPage, "Deletion blocked by class history").count(),
    0,
    "the disabled 'blocked' item must give way to the real action",
  );
  await classPage.keyboard.press("Escape");
  classDetail.status = "Upcoming";
  await classPage.reload();
  check(
    "A Coordinator is offered Delete with all content on a class, archived or not, in place of the disabled blocked item",
  );

  // 7. The class dialog hides the course and class rows; a refusal keeps it open; confirming goes back to the class list.
  await openClassMenu(classPage);
  await menuItem(classPage, "Delete with all content").click();
  const classDialog = classPage.getByRole("dialog");
  await classDialog
    .getByRole("heading", { name: "Delete class and all its content?" })
    .waitFor();
  await classDialog.getByText("Students enrolled", { exact: true }).waitFor();
  for (const hidden of ["Courses", "Classes"])
    assert.equal(
      await classDialog.getByText(hidden, { exact: true }).count(),
      0,
      `a class dialog must not list a ${hidden} row`,
    );
  await classDialog.getByTestId("delete-all-in-use").waitFor();
  const classConfirm = classDialog.getByRole("button", {
    name: "Delete permanently",
    exact: true,
  });
  const classInput = classDialog.getByRole("textbox");
  await classInput.fill("Alpha Class");
  assert.equal(await classConfirm.isDisabled(), false);
  refuseNextDelete = true;
  await classConfirm.click();
  await classDialog
    .getByText("The class changed while it was being deleted.", {
      exact: false,
    })
    .waitFor();
  assert.equal(await classInput.inputValue(), "Alpha Class");
  await classConfirm.click();
  await classPage.waitForURL((url) => url.pathname === "/coordinator/classes");
  await classPage
    .getByText("Class “Alpha Class” and its content were permanently deleted.")
    .waitFor();
  assert.ok(requests.includes("POST /api/classes/5/delete-with-contents"));
  check(
    "The class dialog hides the course and class rows, keeps itself open on a refusal, and returns to the class list after deleting",
  );

  // 8. The class dialog fits a phone without horizontal scrolling.
  await classPage.close();
  const phone = await open("/coordinator/classes/5", 390);
  await phone
    .getByRole("button", { name: "More actions", exact: true })
    .waitFor({ timeout: 15000 });
  await openClassMenu(phone);
  await menuItem(phone, "Delete with all content").click();
  await phone
    .getByRole("dialog")
    .getByText("Library materials", { exact: true })
    .waitFor();
  assert.equal(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    "no horizontal scroll",
  );
  await phone.close();
  check("The class dialog has no horizontal scroll at 390px");

  // 9. An Admin keeps the plain delete for an unused class and gets the new action for one with history.
  role = "Admin";
  classDetail.canDeletePermanently = true;
  const adminUnused = await open("/admin/academic/classes/5");
  await adminUnused
    .getByRole("button", { name: "More actions", exact: true })
    .waitFor({ timeout: 15000 });
  await openClassMenu(adminUnused);
  await menuItem(adminUnused, "Delete permanently").waitFor();
  assert.equal(
    await menuItem(adminUnused, "Delete with all content").count(),
    0,
  );
  await adminUnused.close();
  classDetail.canDeletePermanently = false;
  const adminUsed = await open("/admin/academic/classes/5");
  await adminUsed
    .getByRole("button", { name: "More actions", exact: true })
    .waitFor({ timeout: 15000 });
  await openClassMenu(adminUsed);
  await menuItem(adminUsed, "Delete with all content").waitFor();
  assert.equal(await menuItem(adminUsed, "Delete permanently").count(), 0);
  await adminUsed.close();
  check(
    "An Admin gets the plain delete for an unused class and Delete with all content for one with history",
  );

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, requests: requests.length }, null, 2));
} finally {
  await browser?.close();
  vite.kill();
}
