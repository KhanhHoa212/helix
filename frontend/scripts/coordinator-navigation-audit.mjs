import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

// Isolated browser regression: no live account, writes or backend required.
const origin = "http://127.0.0.1:4176";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4176",
    "--strictPort",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const course = {
  id: 11,
  programId: 1,
  programName: "Audit program",
  name: "Audit course",
  level: "Elementary",
  status: "Active",
  goal: "Practice English",
  description: null,
  classesCount: 25,
  totalCapacity: 750,
  activeEnrollmentsCount: 1,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  operationalClassesCount: 25,
  classesMissingMentorCount: 1,
  classesMissingScheduleCount: 1,
  assignedMentorsCount: 24,
  scheduledClassesCount: 24,
  readinessIssues: [],
  classes: [],
};
const program = {
  id: 1,
  name: "Audit program",
  description: null,
  status: "Active",
  coursesCount: 25,
  classesCount: 25,
  totalCapacity: 750,
  activeEnrollmentsCount: 1,
  upcomingSessionsCount: 0,
  classesMissingMentorCount: 0,
  classesMissingScheduleCount: 0,
  courses: [course],
  readinessIssues: [],
};
const classRecord = {
  id: 21,
  courseId: 11,
  courseName: "Audit course",
  programId: 1,
  programName: "Audit program",
  name: "Audit class",
  capacity: 30,
  status: "Upcoming",
  mentorId: null,
  mentorName: null,
  activeEnrollmentsCount: 1,
  scheduleSlots: [],
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  mentor: null,
  upcomingSessions: [],
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 0,
};
const errors = [];
let failure = false;
let empty = false;
let pendingDirectory;
let browser;
let auditPage;
const pageResponse = (items, url, totalCount = 25) => {
  const pageSize = Number(url.searchParams.get("pageSize")) || 20;
  return {
    items,
    totalCount,
    pageSize,
    pageNumber: Number(url.searchParams.get("pageNumber")) || 1,
    totalPages: Math.ceil(totalCount / pageSize),
  };
};
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready, "Vite starts");
  browser = await chromium.launch({
    headless: true,
    executablePath:
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 900 },
  });
  auditPage = page;
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    if (!pathname.startsWith("/api/")) return route.continue();
    if (pathname === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "audit-token",
          user: {
            id: 1,
            email: "audit@example.com",
            fullName: "Audit Coordinator",
            role: "Coordinator",
            status: "Active",
          },
        },
      });
    if (pathname === "/api/programs/1") return route.fulfill({ json: program });
    if (pathname === "/api/courses/11") return route.fulfill({ json: course });
    if (pathname === "/api/classes/21")
      return route.fulfill({ json: classRecord });
    if (pathname === "/api/classes/available-mentors")
      return route.fulfill({ json: [] });
    if (["/api/programs", "/api/courses", "/api/classes"].includes(pathname)) {
      if (pathname === "/api/classes" && pendingDirectory)
        await pendingDirectory;
      if (failure && pathname !== "/api/programs")
        return route.fulfill({
          status: 500,
          json: { message: "Directory request failed" },
        });
      const secondPage = url.searchParams.get("pageNumber") === "2";
      const record =
        pathname === "/api/programs"
          ? program
          : pathname === "/api/courses"
            ? course
            : classRecord;
      const items = empty
        ? []
        : [
            {
              ...record,
              name: secondPage ? `${record.name} page two` : record.name,
            },
          ];
      return route.fulfill({ json: pageResponse(items, url, empty ? 0 : 25) });
    }
    if (/^\/api\/(programs|courses|classes)\/\d+$/.test(pathname))
      return route.fulfill({
        status: 404,
        json: { message: "Entity not found" },
      });
    return route.fulfill({ json: pageResponse([], url, 0) });
  });
  const go = (path) =>
    page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
  const check = (label) => console.log(`PASS ${label}`);

  await go("/coordinator/programs?search=Audit&page=2");
  const nav = page.getByRole("navigation", {
    name: "Primary navigation",
    exact: true,
  });
  await nav.getByRole("link", { name: "Classes", exact: true }).waitFor();
  assert.equal(
    await nav.getByRole("link", { name: "Academic Structure" }).count(),
    0,
  );
  assert.equal(await nav.getByRole("link", { name: "Enrollment" }).count(), 0);
  assert.equal(
    await nav.getByRole("link", { name: "Classes", exact: true }).count(),
    1,
  );
  assert.ok(
    await page
      .getByRole("button", { name: "Search", exact: true })
      .isDisabled(),
  );
  await page.getByRole("link", { name: "Open Program" }).click();
  await page.waitForURL(`${origin}/coordinator/programs/1`);
  await page
    .getByRole("heading", { name: "Courses in this program" })
    .waitFor();
  assert.equal(
    await page.getByRole("navigation", { name: "Program workspace" }).count(),
    0,
  );
  await page.getByRole("link", { name: "Back to results" }).click();
  assert.ok(page.url().includes("search=Audit&page=2"));
  check("canonical program entry and preserved directory context");

  await go("/coordinator/programs/1/courses?page=2");
  await page.waitForURL(`${origin}/coordinator/programs/1?page=2#courses`);
  await page
    .getByRole("link", { name: "Open Audit course page two", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("heading", { name: "Courses in this program" })
      .count(),
    1,
  );
  check("legacy program tab redirects with page and child anchor");

  await go("/coordinator/courses/11/classes");
  await page.waitForURL(`${origin}/coordinator/courses/11#classes`);
  await page.getByRole("link", { name: "Audit class", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("navigation", { name: "Course workspace" }).count(),
    0,
  );
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page
    .getByRole("link", { name: "Audit class page two", exact: true })
    .waitFor();
  assert.ok(page.url().includes("page=2"));
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByRole("link", { name: "Audit class page two", exact: true })
    .waitFor();
  await page
    .getByRole("link", { name: "Audit class page two", exact: true })
    .click();
  await page.getByRole("link", { name: "Back to course" }).click();
  assert.ok(page.url().includes("/courses/11?page=2"));
  check(
    "single course directory supports pagination, reload and return from class",
  );

  await go("/coordinator/structure?programId=1&courseId=11&classId=21");
  await page.waitForURL(`${origin}/coordinator/classes/21`);
  check("legacy explorer resolves deepest valid selection");
  await go("/coordinator/structure?programId=2&courseId=11&classId=21");
  await page
    .getByText(
      "This class does not belong to the selected course or program.",
      { exact: true },
    )
    .waitFor();
  assert.ok(page.url().includes("/structure"));
  await go("/coordinator/structure?classId=-1");
  await page
    .getByText("Invalid academic identifier in this link.", { exact: true })
    .waitFor();
  await go("/coordinator/structure?classId=999");
  await page.getByText("Entity not found", { exact: true }).waitFor();
  await go("/coordinator/structure");
  await page.waitForURL(`${origin}/coordinator/programs`);
  check("invalid, mismatched, missing and empty legacy selections are handled");

  await go("/coordinator/programs/1");
  await page.getByRole("button", { name: "Edit program" }).click();
  await page
    .getByRole("dialog")
    .getByText("Edit program", { exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/coordinator/programs/1`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.getByRole("button", { name: "Create course" }).first().click();
  await page
    .getByRole("dialog")
    .getByText("Create course", { exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/coordinator/programs/1`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();

  await go("/coordinator/courses/11");
  await page.getByRole("button", { name: "Edit course" }).click();
  await page
    .getByRole("dialog")
    .getByText("Edit course", { exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/coordinator/courses/11`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.getByRole("button", { name: "Create class" }).first().click();
  await page
    .getByRole("dialog")
    .getByText("Create class", { exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/coordinator/courses/11`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();

  await go("/coordinator/classes/21");
  await page.getByRole("button", { name: "Edit class" }).click();
  await page
    .getByRole("dialog")
    .getByText("Edit class", { exact: true })
    .waitFor();
  assert.equal(page.url(), `${origin}/coordinator/classes/21`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  check("workspace create and edit actions preserve entity context");

  await go("/coordinator/programs?edit=1");
  await page
    .getByRole("dialog")
    .getByText("Edit program", { exact: true })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.waitForURL(`${origin}/coordinator/programs`);

  await go("/coordinator/courses?programId=1&create=1");
  const courseCreateDialog = page.getByRole("dialog");
  await courseCreateDialog
    .getByText("Create course", { exact: true })
    .waitFor();
  assert.equal(
    await courseCreateDialog.getByLabel("Program").inputValue(),
    "1",
  );
  await courseCreateDialog.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL(`${origin}/coordinator/courses?programId=1`);

  await go("/coordinator/courses?edit=11");
  await page
    .getByRole("dialog")
    .getByText("Edit course", { exact: true })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.waitForURL(`${origin}/coordinator/courses`);

  await go("/coordinator/classes?courseId=11&create=1");
  const classCreateDialog = page.getByRole("dialog");
  await classCreateDialog.getByText("Create class", { exact: true }).waitFor();
  assert.equal(await classCreateDialog.getByLabel("Course").inputValue(), "11");
  await classCreateDialog.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL(`${origin}/coordinator/classes?courseId=11`);

  await go("/coordinator/classes?edit=21");
  await page
    .getByRole("dialog")
    .getByText("Edit class", { exact: true })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.waitForURL(`${origin}/coordinator/classes`);
  check("global directories reuse editors and preserve legacy action URLs");

  let releaseDirectory;
  pendingDirectory = new Promise((resolve) => {
    releaseDirectory = resolve;
  });
  await page.goto(`${origin}/coordinator/courses/11`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("status", { name: "Loading classes" }).waitFor();
  assert.equal(
    await page.getByText("No classes in this course", { exact: true }).count(),
    0,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
  releaseDirectory();
  pendingDirectory = undefined;
  await page.getByRole("link", { name: "Audit class", exact: true }).waitFor();
  check("loading skeleton does not show empty state or overflow on laptop");

  failure = true;
  await go("/coordinator/courses/11");
  await page.getByText("Directory request failed", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("No classes in this course", { exact: true }).count(),
    0,
  );
  failure = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("link", { name: "Audit class", exact: true }).waitFor();
  empty = true;
  await go("/coordinator/courses/11");
  await page.getByText("No classes in this course", { exact: true }).waitFor();
  await go("/coordinator/programs/1");
  await page.getByText("No courses in this program", { exact: true }).waitFor();
  empty = false;
  check("directory errors/retry are distinct from empty states");

  for (const width of [1280, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      "/coordinator/programs",
      "/coordinator/courses",
      "/coordinator/programs/1",
      "/coordinator/courses/11",
    ]) {
      await go(path);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
        `No page overflow at ${width}: ${path}`,
      );
    }
  }
  assert.deepEqual(errors, []);
  check("desktop/laptop layouts and no uncaught browser errors");
} catch (error) {
  console.error({
    url: auditPage?.url(),
    errors,
    body: await auditPage?.locator("body").innerText(),
  });
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
