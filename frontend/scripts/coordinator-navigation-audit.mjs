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

const classRecord = {
  id: 21,
  courseId: 11,
  courseName: "Audit course",
  programId: 1,
  programName: "Audit program",
  name: "Audit class",
  capacity: 30,
  status: "Upcoming",
  startDate: "2026-10-01",
  endDate: "2026-12-31",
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
  classes: [classRecord],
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

const errors = [];
// Directory path that answers 500 (null = none); pendingDirectory holds /api/courses open.
let failurePath = null;
let empty = false;
let pendingDirectory;
let currentRole = "Coordinator";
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
            id: currentRole === "Admin" ? 2 : 1,
            email:
              currentRole === "Admin"
                ? "admin@example.com"
                : "audit@example.com",
            fullName:
              currentRole === "Admin" ? "Audit Admin" : "Audit Coordinator",
            role: currentRole,
            status: "Active",
          },
        },
      });

    if (pathname === "/api/programs/1") return route.fulfill({ json: program });
    if (pathname === "/api/courses/11") return route.fulfill({ json: course });
    if (pathname === "/api/classes/21")
      return route.fulfill({ json: classRecord });
    if (pathname === "/api/classes/21/students")
      return route.fulfill({ json: pageResponse([], url, 0) });
    if (pathname === "/api/classes/21/sessions")
      return route.fulfill({ json: pageResponse([], url, 0) });
    if (pathname === "/api/classes/available-mentors")
      return route.fulfill({ json: [] });
    if (pathname === "/api/auditlogs")
      return route.fulfill({
        json: pageResponse(
          [
            {
              id: 501,
              action: "Class.Created",
              entityType: "Class",
              entityId: "21",
              entityName: "Audit class",
              actorUserId: 2,
              actorName: "Audit Admin",
              actorEmail: "admin@example.com",
              details: "Course #11 · Name: Audit class",
              ipAddress: "127.0.0.1",
              createdAt: "2026-10-07T02:00:00Z",
            },
          ],
          url,
          1,
        ),
      });
    if (pathname === "/api/users/107")
      return route.fulfill({
        json: {
          id: 107,
          fullName: "Audit edit target",
          email: "edit-target@example.com",
          phone: null,
          role: "Student",
          status: "Active",
          avatarUrl: null,
          createdAt: "2026-10-01T00:00:00Z",
          updatedAt: "2026-10-01T00:00:00Z",
        },
      });
    if (pathname === "/api/users") {
      const pageNumber = Number(url.searchParams.get("pageNumber")) || 1;
      const user = {
        id: 100 + pageNumber,
        fullName: `Audit user page ${pageNumber}`,
        email: `user${pageNumber}@example.com`,
        phone: null,
        role: "Student",
        status: "Active",
        avatarUrl: null,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      };
      return route.fulfill({ json: pageResponse([user], url, 25) });
    }

    if (["/api/programs", "/api/courses", "/api/classes"].includes(pathname)) {
      if (pathname === "/api/courses" && pendingDirectory)
        await pendingDirectory;
      if (pathname === failurePath)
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

  // ── 1. Coordinator Programs & Navigation Checks ──
  await go("/coordinator/programs?search=Audit&page=2");
  const nav = page.getByRole("navigation", {
    name: "Primary navigation",
    exact: true,
  });
  const operationsItem = nav
    .locator('[data-nav-item="true"]')
    .filter({ hasText: "Operations" });
  await operationsItem.hover();
  await nav.getByRole("link", { name: /^Classes/i }).waitFor();
  assert.equal(
    await nav.getByRole("link", { name: "Academic Structure" }).count(),
    0,
  );
  assert.equal(await nav.getByRole("link", { name: "Enrollment" }).count(), 0);
  assert.equal(await nav.getByRole("link", { name: /^Classes/i }).count(), 1);

  await page.locator('[data-program-id="1"]').first().click();
  await page.waitForURL((url) =>
    url.pathname.includes("/coordinator/programs/1"),
  );
  await page.locator('[data-testid="program-inspector"]').waitFor();
  assert.equal(
    await page.getByRole("navigation", { name: "Program workspace" }).count(),
    0,
  );
  await page
    .locator('[data-testid="program-inspector"]')
    .getByRole("button", { name: "Close inspector" })
    .click();
  assert.ok(page.url().includes("search=Audit&page=2"));
  check("canonical program entry and preserved directory context");

  // ── 2. Legacy Program Tab Redirects ──
  await go("/coordinator/programs/1/courses?page=2");
  await page.waitForURL(`${origin}/coordinator/programs/1?page=2#courses`);
  await page
    .locator('[data-testid="program-inspector"]')
    .getByRole("link", { name: /Audit course/i })
    .waitFor();
  assert.equal(
    await page.locator('[data-testid="program-inspector"]').count(),
    1,
  );
  check("legacy program tab redirects with page and child anchor");

  // ── 3. Course Inspector to Class Navigation & Return ──
  await go("/coordinator/courses/11/classes");
  await page.waitForURL(`${origin}/coordinator/courses/11#classes`);
  await page.locator('[data-testid="course-inspector"]').waitFor();
  await page.getByRole("link", { name: "Audit class", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("navigation", { name: "Course workspace" }).count(),
    0,
  );
  await page.getByRole("link", { name: "Audit class", exact: true }).click();
  await page.waitForURL((url) =>
    url.pathname.includes("/coordinator/classes/21"),
  );
  await page.getByRole("link", { name: "Back to course" }).click();
  await page.waitForURL((url) =>
    url.pathname.includes("/coordinator/courses/11"),
  );
  check("course navigation to class workspace and return");

  // The course workspace is an inspector over the paginated course directory.
  await go("/coordinator/courses");
  await page.getByText("Audit course", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page
    .getByText("Audit course page two", { exact: true })
    .first()
    .waitFor();
  assert.ok(page.url().includes("page=2"));
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByText("Audit course page two", { exact: true })
    .first()
    .waitFor();
  await page.locator('[data-course-id="11"]').first().click();
  await page.locator('[data-testid="course-inspector"]').waitFor();
  await page
    .locator('[data-testid="course-inspector"]')
    .getByRole("button", { name: "Close inspector" })
    .click();
  await page.waitForURL((url) => url.pathname === "/coordinator/courses");
  assert.ok(page.url().includes("page=2"));
  await page
    .getByText("Audit course page two", { exact: true })
    .first()
    .waitFor();
  check("course directory pagination survives reload and inspector round-trip");

  // ── 4. Legacy Structure Selection Redirects ──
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

  // ── 5. Workspace Create & Edit Dialogs ──
  await go("/coordinator/programs/1");
  await page
    .locator('[data-testid="program-inspector"]')
    .getByRole("button", { name: "Edit program" })
    .click();
  await page
    .getByRole("dialog")
    .getByText("Edit program", { exact: true })
    .first()
    .waitFor();
  assert.ok(page.url().includes("/coordinator/programs/1"));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();

  await page
    .locator('[data-testid="program-inspector"]')
    .getByRole("button", { name: "Add course" })
    .click();
  await page
    .getByRole("dialog")
    .getByText("Create course", { exact: true })
    .first()
    .waitFor();
  assert.ok(page.url().includes("/coordinator/programs/1"));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();

  await go("/coordinator/courses/11");
  await page
    .locator('[data-testid="course-inspector"]')
    .getByRole("button", { name: "Edit course" })
    .click();
  await page
    .getByRole("dialog")
    .getByText("Edit course", { exact: true })
    .first()
    .waitFor();
  assert.ok(page.url().includes("/coordinator/courses/11"));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();

  await page
    .locator('[data-testid="course-inspector"]')
    .getByRole("button", { name: "Create class" })
    .click();
  await page
    .getByRole("dialog")
    .getByText("Create class", { exact: true })
    .first()
    .waitFor();
  assert.ok(page.url().includes("/coordinator/courses/11"));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();

  await go("/coordinator/classes/21");
  await page.getByRole("button", { name: "Edit class" }).click();
  await page
    .getByRole("dialog")
    .getByText("Edit class", { exact: true })
    .first()
    .waitFor();
  assert.ok(page.url().includes("/coordinator/classes/21"));
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  check("workspace create and edit actions preserve entity context");

  // ── 6. Global Directories URL Compatibility ──
  await go("/coordinator/programs?edit=1");
  await page
    .getByRole("dialog")
    .getByText("Edit program", { exact: true })
    .first()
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
    .first()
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
    .first()
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.waitForURL(`${origin}/coordinator/courses`);
  check("global directories reuse editors and preserve legacy action URLs");

  // ── 7. Loading, Error, Retry & Empty States ──
  let releaseDirectory;
  pendingDirectory = new Promise((resolve) => {
    releaseDirectory = resolve;
  });
  await page.goto(`${origin}/coordinator/courses`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("status", { name: "Loading content" }).first().waitFor();
  assert.equal(
    await page.getByText("No courses yet", { exact: true }).count(),
    0,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
  releaseDirectory();
  pendingDirectory = undefined;
  await page.locator('[data-course-id="11"]').first().waitFor();
  check("loading skeleton does not show empty state or overflow on laptop");

  failurePath = "/api/programs";
  await go("/coordinator/programs");
  await page.getByText("Directory request failed", { exact: true }).waitFor();
  failurePath = null;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.locator('[data-program-id="1"]').first().waitFor();

  failurePath = "/api/courses";
  await go("/coordinator/courses");
  await page.getByText("Directory request failed", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("No courses yet", { exact: true }).count(),
    0,
  );
  failurePath = null;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.locator('[data-course-id="11"]').first().waitFor();

  empty = true;
  await go("/coordinator/courses");
  await page.getByText("No courses yet", { exact: true }).waitFor();
  empty = false;
  check("directory errors/retry are distinct from empty states");

  // ── 8. Admin Academic Workspace Regression Suite (§7.1) ──
  currentRole = "Admin";

  const assertNoCoordinatorLinks = async (context) => {
    const links = await page.$$eval("a[href]", (elements) =>
      elements.map((el) => el.getAttribute("href")).filter(Boolean),
    );
    const forbidden = links.filter((href) => href.startsWith("/coordinator"));
    assert.equal(
      forbidden.length,
      0,
      `Admin page ${context} contains forbidden Coordinator links: ${forbidden.join(", ")}`,
    );
  };

  // 8A. Admin Programs Directory & Inspector
  await go("/admin/academic/programs?search=Audit&page=2");
  await assertNoCoordinatorLinks("/admin/academic/programs");
  await page.locator('[data-program-id="1"]').first().click();
  await page.waitForURL((url) =>
    url.pathname.includes("/admin/academic/programs/1"),
  );
  await page.locator('[data-testid="program-inspector"]').waitFor();
  await assertNoCoordinatorLinks("/admin/academic/programs/1");
  await page
    .locator('[data-testid="program-inspector"]')
    .getByRole("button", { name: "Close inspector" })
    .click();
  await page.waitForURL((url) =>
    url.pathname.includes("/admin/academic/programs"),
  );
  await assertNoCoordinatorLinks("/admin/academic/programs results");
  check("admin canonical program entry and preserved directory context");

  // 8B. Admin Program Detail & Tab Redirection
  await go("/admin/academic/programs/1/courses?page=2");
  await page.waitForURL(`${origin}/admin/academic/programs/1?page=2#courses`);
  await page.locator('[data-testid="program-inspector"]').waitFor();
  await assertNoCoordinatorLinks("/admin/academic/programs/1#courses");
  check("admin legacy program tab redirects within /admin/academic");

  // 8C. Admin Courses & Navigation to Class Workspace
  await go("/admin/academic/courses/11/classes");
  await page.waitForURL(`${origin}/admin/academic/courses/11#classes`);
  await page.locator('[data-testid="course-inspector"]').waitFor();
  await assertNoCoordinatorLinks("/admin/academic/courses/11#classes");
  await page.getByRole("link", { name: "Audit class", exact: true }).click();
  await page.waitForURL((url) =>
    url.pathname.includes("/admin/academic/classes/21"),
  );
  await assertNoCoordinatorLinks("/admin/academic/classes/21");
  await page.getByRole("link", { name: "Back to course" }).click();
  await page.waitForURL((url) =>
    url.pathname.includes("/admin/academic/courses/11"),
  );
  check("admin course directory to class workspace and return");

  // 8D. Admin Class Settings & TimetableSlotSelect (Bug #1 regression)
  // The admin class workspace keeps legacy sub-paths working by redirecting to its views.
  await go("/admin/academic/classes/21/settings");
  await page.waitForURL(
    (url) =>
      url.pathname === "/admin/academic/classes/21" &&
      url.searchParams.get("view") === "setup",
  );
  await assertNoCoordinatorLinks("/admin/academic/classes/21?view=setup");
  // No school slots are mocked: the slot picker must explain, not link to /coordinator.
  await page
    .getByRole("button", { name: "Configure schedule", exact: true })
    .click();
  const scheduleDialog = page.getByRole("dialog");
  await scheduleDialog
    .getByText(/contact an Academic Coordinator/i)
    .first()
    .waitFor();
  assert.equal(
    await scheduleDialog.locator('a[href^="/coordinator"]').count(),
    0,
  );
  await scheduleDialog.getByRole("button", { name: "Cancel" }).click();
  check(
    "admin class settings shows no coordinator links or unauthorized timetable config links",
  );

  // 8E. Legacy Admin Class Route Redirect
  await go("/admin/classes/21");
  await page.waitForURL(
    (url) =>
      url.pathname === "/admin/academic/classes/21" &&
      url.searchParams.get("view") === "students",
  );
  await assertNoCoordinatorLinks("/admin/academic/classes/21?view=students");
  check(
    "admin legacy class route redirects to the class workspace students view",
  );

  // 8F. Legacy Admin Enrollment route now opens the class workspace.
  await go("/admin/academic/enrollment");
  await page.waitForURL(`${origin}/admin/academic/classes`);
  await assertNoCoordinatorLinks("/admin/academic/classes");
  check("admin legacy enrollment route redirects to /admin/academic/classes");

  // 8G. Admin list state lives in the URL; an out-of-range page is clamped.
  await go("/admin/users?status=Active&page=2");
  await page.getByText("Audit user page 2", { exact: true }).first().waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("Audit user page 2", { exact: true }).first().waitFor();
  assert.ok(page.url().includes("status=Active"));
  assert.ok(page.url().includes("page=2"));
  // 25 users at the default page size of 10 = 3 pages.
  await go("/admin/users?page=9");
  await page.waitForURL((url) => url.searchParams.get("page") === "3");
  await page.getByText("Audit user page 3", { exact: true }).first().waitFor();
  await go("/admin/users/new");
  await page.waitForURL((url) => url.pathname === "/admin/users");
  check("admin user list keeps filters/page in the URL and clamps the page");

  // 8H. A legacy edit URL opens that user's edit modal, then leaves a clean list URL.
  await go("/admin/users/107/edit");
  // EditUserModal is a portal without role="dialog": locate it by its content.
  const editDialog = page.locator("body");
  await editDialog
    .getByText("Edit User Account", { exact: true })
    .first()
    .waitFor();
  // The description names the account id, so the modal opened for user #107.
  await editDialog.getByText(/#107/).first().waitFor();
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("input")].some(
        (input) => input.value === "Audit edit target",
      ),
    ),
  );
  await page.waitForURL(
    (url) =>
      url.pathname === "/admin/users" && url.searchParams.get("edit") === "107",
  );
  await editDialog.getByRole("button", { name: "Cancel" }).first().click();
  await page.waitForURL(
    (url) => url.pathname === "/admin/users" && !url.searchParams.has("edit"),
  );
  check("legacy admin edit URL opens the edit modal for that user");

  // 8I. Audit details link straight to the record they describe.
  await go("/admin/audit");
  await page.getByRole("button", { name: /View/ }).first().click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Open related page" })
    .click();
  await page.waitForURL((url) => url.pathname === "/admin/academic/classes/21");
  check("audit details open the audited class in the admin workspace");

  // 8J. The table row offers the same link without opening the details first.
  await go("/admin/audit");
  await page.getByRole("button", { name: "Open related page" }).first().click();
  await page.waitForURL((url) => url.pathname === "/admin/academic/classes/21");
  check("audit table row opens the audited class directly");

  // ── 9. Viewport Responsiveness & Layout Checks ──
  for (const width of [1280, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      "/coordinator/programs",
      "/coordinator/courses",
      "/coordinator/programs/1",
      "/coordinator/courses/11",
      "/admin/academic/programs",
      "/admin/academic/courses",
      "/admin/academic/classes/21",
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
