import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport only: real routes, dialogs and components; no backend writes.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4193";
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4193",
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
let failSave = false;
let failDetail = false;
const stamp = "2026-10-13T00:00:00Z";
const course = (id) => ({
  id,
  name: `Course ${id}`,
  level: "Beginner",
  status: "Active",
  classesCount: 1,
  totalCapacity: 30,
  activeEnrollmentsCount: 0,
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  classesMissingMentorCount: 1,
  classesMissingScheduleCount: 1,
});
const program = (id, name, status, courses = []) => ({
  id,
  name,
  status,
  description: "Program fixture",
  startDate: null,
  endDate: null,
  coordinatorName: "Coordinator Test",
  hopeSchoolLink: "School reference",
  coursesCount: courses.length,
  classesCount: courses.length,
  totalCapacity: courses.length * 30,
  activeEnrollmentsCount: 0,
  upcomingSessionsCount: 0,
  classesMissingMentorCount: courses.length ? 1 : 0,
  classesMissingScheduleCount: courses.length ? 1 : 0,
  createdAt: stamp,
  updatedAt: stamp,
  courses,
  readinessIssues: [],
});
const programs = new Map([
  [1, program(1, "Draft Alpha", "Draft", [course(11)])],
  [2, program(2, "Active Beta", "Active")],
  [
    3,
    program(
      3,
      "Active Gamma",
      "Active",
      Array.from({ length: 7 }, (_, i) => course(30 + i)),
    ),
  ],
]);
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
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push(`${req.method()} ${endpoint}${url.search}`);
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "program-fixture",
          user: {
            id: 99,
            fullName: "Coordinator Test",
            email: "review@example.test",
            role: "Coordinator",
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/programs") {
      if (req.method() === "POST") {
        if (failSave)
          return route.fulfill({
            status: 409,
            json: {
              success: false,
              message: "Program could not be saved.",
              errors: [],
            },
          });
        const input = req.postDataJSON(),
          created = { ...program(4, input.name, "Draft"), ...input, id: 4 };
        programs.set(4, created);
        return route.fulfill({ status: 201, json: created });
      }
      const search = (url.searchParams.get("search") || "").toLowerCase(),
        status = url.searchParams.get("status");
      return route.fulfill({
        json: paged(
          [...programs.values()]
            .sort((a, b) => b.id - a.id)
            .filter(
              (p) =>
                (!status || p.status === status) &&
                p.name.toLowerCase().includes(search),
            ),
          url,
        ),
      });
    }
    const match = endpoint.match(
      /^\/api\/programs\/(\d+)(?:\/(duplicate|archive|restore))?$/,
    );
    if (match) {
      const id = Number(match[1]),
        p = programs.get(id),
        action = match[2];
      if (!p || (failDetail && req.method() === "GET"))
        return route.fulfill({
          status: 404,
          json: { success: false, message: "Program not found.", errors: [] },
        });
      if (action === "duplicate") {
        const created = {
          ...p,
          id: 5,
          name: req.postDataJSON().newName,
          status: "Draft",
        };
        programs.set(5, created);
        return route.fulfill({
          json: {
            createdProgramId: 5,
            createdName: created.name,
            coursesCreatedCount: p.coursesCount,
            classesCreatedCount: 0,
            weeklySchedulesCopiedCount: 0,
            assignmentsCopiedCount: 0,
            materialsCopiedCount: 0,
          },
        });
      }
      if (action === "archive" || action === "restore") {
        if (action === "archive" && p.courses.length)
          return route.fulfill({
            status: 409,
            json: {
              success: false,
              message: "Resolve active courses first.",
              errors: [],
            },
          });
        p.status = action === "archive" ? "Archived" : "Draft";
        return route.fulfill({ json: { message: "Updated" } });
      }
      if (req.method() === "DELETE") {
        programs.delete(id);
        return route.fulfill({ json: { message: "Deleted" } });
      }
      if (req.method() === "PUT") Object.assign(p, req.postDataJSON());
      return route.fulfill({ json: p });
    }
    if (endpoint === "/api/courses") {
      if (req.method() === "POST") {
        const input = req.postDataJSON(),
          p = programs.get(input.programId),
          c = { ...course(12), ...input };
        p.courses.push(c);
        p.coursesCount = p.courses.length;
        return route.fulfill({ status: 201, json: c });
      }
      return route.fulfill({ json: paged([], url) });
    }
    if (endpoint.includes("unread"))
      return route.fulfill({ json: { count: 0, unreadCount: 0 } });
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(`${origin}${routePath}`);
  await page.getByRole("heading", { name: "Programs", exact: true }).waitFor();
  return page;
}
const inspector = (page) =>
  page.locator('[data-testid="program-inspector"]:visible');
const check = (name) => checks.push(name);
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
  programs.set(90, {
    ...program(90, "Description regression", "Draft"),
    description: "First line\nSecond line\nThird line\nFourth line",
  });
  for (const width of [390, 1280]) {
    const regression = await open(
      "/coordinator/programs/90?search=Description",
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
      () => document.activeElement?.getAttribute("data-program-id") === "90",
    );
    await regression.close();
  }
  programs.delete(90);
  check(
    "Multiline descriptions expand and closing restores visible row focus on desktop/mobile",
  );
  const page = await open(
    "/coordinator/programs?status=Draft&search=Draft&pageSize=10",
  );
  await page
    .getByRole("button", { name: "Draft Alpha", exact: true })
    .waitFor();
  assert.equal(await inspector(page).count(), 0);
  check("Directory does not select a program implicitly");
  assert.equal(
    await page
      .getByRole("link", { name: /^Preparation:/ })
      .getAttribute("href"),
    "/coordinator/classes?programId=1",
  );
  await page.getByRole("button", { name: "Draft Alpha", exact: true }).click();
  await inspector(page).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("search"), "Draft");
  assert.equal(new URL(page.url()).searchParams.get("status"), "Draft");
  assert.equal(new URL(page.url()).searchParams.get("pageSize"), "10");
  assert.equal(
    await page.locator('[data-testid="program-inspector"]').count(),
    1,
  );
  check("Selection retains filters and mounts a single inspector");
  assert.match(
    await inspector(page).innerText(),
    /1 mentor gaps.*1 schedule gaps/,
  );
  assert.doesNotMatch(
    await inspector(page).innerText(),
    /2 classes need setup/,
  );
  assert.ok(
    !(
      await inspector(page)
        .getByRole("link", { name: /Review preparation/ })
        .getAttribute("href")
    ).includes("setupIssue"),
  );
  check("Draft uses preparation context without an operational-only filter");
  await page.goBack();
  await page
    .getByRole("button", { name: "Draft Alpha", exact: true })
    .waitFor();
  assert.equal(await inspector(page).count(), 0);
  await page.goForward();
  await inspector(page).waitFor();
  await inspector(page)
    .getByRole("button", { name: "Close inspector panel" })
    .click();
  await page.waitForURL((url) => url.pathname === "/coordinator/programs");
  await page.reload();
  await page
    .getByRole("button", { name: "Draft Alpha", exact: true })
    .waitFor();
  assert.equal(await inspector(page).count(), 0);
  check("Back/Forward and close/reload agree with the URL");
  await page.getByRole("button", { name: "Draft Alpha", exact: true }).click();
  await inspector(page).waitFor();
  const statusFilter = page.getByRole("button", {
    name: "Program status",
    exact: true,
  });
  assert.equal(await statusFilter.isVisible(), false);
  await page
    .getByRole("group", { name: "Filter by status", exact: true })
    .getByRole("button", { name: "Active", exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === "/coordinator/programs");
  await inspector(page).waitFor({ state: "hidden" });
  assert.equal(await inspector(page).count(), 0);
  check(
    "Changing status closes selection without silently selecting another program",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await statusFilter.waitFor({ state: "visible" });
  assert.match(await statusFilter.innerText(), /Active/);
  assert.equal(
    await page.getByRole("group", { name: "Filter by status" }).isVisible(),
    false,
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("group", { name: "Filter by status" }).waitFor();
  assert.equal(await statusFilter.isVisible(), false);
  assert.equal(new URL(page.url()).searchParams.get("status"), "Active");
  check(
    "Only one status control is visible and resizing preserves the selected filter",
  );
  await page.close();

  const active = await open("/coordinator/programs/3?status=Active");
  await inspector(active).waitFor();
  assert.match(
    await inspector(active)
      .getByRole("link", { name: /Review mentors/ })
      .getAttribute("href"),
    /setupIssue=Mentor/,
  );
  assert.match(
    await inspector(active)
      .getByRole("link", { name: /Review schedules/ })
      .getAttribute("href"),
    /setupIssue=Schedule/,
  );
  const timetable = new URL(
    await inspector(active)
      .getByRole("link", { name: /Open timetable/ })
      .getAttribute("href"),
    origin,
  );
  assert.equal(timetable.pathname, "/coordinator/sessions");
  assert.equal(timetable.searchParams.get("programId"), "3");
  assert.equal(
    timetable.searchParams.get("returnTo"),
    "/coordinator/programs/3?status=Active",
  );
  check("Gateways use typed setup filters and contextual timetable routing");
  assert.equal(
    await inspector(active)
      .getByRole("link", { name: /^Course / })
      .count(),
    5,
  );
  assert.match(
    await inspector(active)
      .getByRole("link", { name: /Showing 5 of 7/ })
      .getAttribute("href"),
    /courses\?programId=3/,
  );
  check("Course preview is bounded with a scoped view-all destination");
  await active
    .getByRole("button", { name: "Create program", exact: true })
    .click();
  const dialog = active.getByRole("dialog");
  assert.equal(await active.locator("h2 h2").count(), 0);
  assert.equal(
    await dialog
      .getByRole("textbox", { name: "Program name", exact: true })
      .getAttribute("maxlength"),
    "200",
  );
  assert.equal(
    await dialog
      .getByRole("textbox", { name: "School reference", exact: true })
      .getAttribute("maxlength"),
    "255",
  );
  assert.equal(
    await dialog
      .getByRole("textbox", { name: "Description", exact: true })
      .getAttribute("maxlength"),
    "2000",
  );
  await dialog
    .getByRole("textbox", { name: "Program name", exact: true })
    .fill("New program");
  await dialog.getByLabel(/^Start date/).fill("2026-11-20");
  await dialog.getByLabel(/^End date/).fill("2026-11-01");
  assert.equal(
    await dialog
      .getByRole("button", { name: "Create program", exact: true })
      .isEnabled(),
    false,
  );
  await dialog.getByLabel(/^End date/).fill("2026-11-30");
  check("Editor validates dates and lengths without nested headings");
  failSave = true;
  await dialog
    .getByRole("button", { name: "Create program", exact: true })
    .click();
  await dialog
    .getByText("Program could not be saved.", { exact: true })
    .waitFor();
  assert.equal(
    await dialog
      .getByRole("textbox", { name: "Program name", exact: true })
      .inputValue(),
    "New program",
  );
  failSave = false;
  await dialog
    .getByRole("button", { name: "Create program", exact: true })
    .click();
  await active.waitForURL((url) => url.pathname === "/coordinator/programs/4");
  await inspector(active)
    .getByRole("heading", { name: "New program", exact: true })
    .waitFor();
  assert.equal(new URL(active.url()).searchParams.get("status"), "Active");
  check(
    "Create retries safely and opens the new program without losing filters",
  );
  await inspector(active)
    .getByRole("button", { name: "Edit program", exact: true })
    .click();
  await active
    .getByRole("textbox", { name: "Program name", exact: true })
    .fill("New program updated");
  await active
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await inspector(active)
    .getByRole("heading", { name: "New program updated", exact: true })
    .waitFor();
  check("Edit refreshes the selected inspector");
  await inspector(active)
    .getByRole("button", { name: "Add course", exact: true })
    .click();
  await active
    .getByRole("textbox", { name: "Course name", exact: true })
    .fill("Second course");
  await active
    .getByRole("button", { name: "Create course", exact: true })
    .click();
  await inspector(active)
    .getByRole("link", { name: /Second course/ })
    .waitFor();
  check("Create course refreshes the inspector");
  await inspector(active)
    .getByRole("button", {
      name: "Actions for New program updated",
      exact: true,
    })
    .click();
  await active
    .getByRole("menuitem", { name: "Duplicate program", exact: true })
    .click();
  await active
    .getByRole("dialog")
    .getByRole("button", { name: "Duplicate program", exact: true })
    .click();
  await active.waitForURL((url) => url.pathname === "/coordinator/programs/5");
  await inspector(active)
    .getByRole("heading", { name: "New program updated - Copy", exact: true })
    .waitFor();
  assert.equal(new URL(active.url()).searchParams.get("status"), "Active");
  check("Duplicate opens the created program and keeps context");
  await active.close();

  const invalid = await open("/coordinator/programs/not-an-id");
  await invalid
    .getByText("Invalid program identifier.", { exact: true })
    .waitFor();
  assert.equal(await inspector(invalid).count(), 0);
  check("Invalid deep links do not open an unrelated program");
  await invalid.close();
  const legacy = await open("/coordinator/programs/1/courses?page=999");
  await legacy.waitForURL(
    (url) =>
      url.pathname === "/coordinator/programs/1" &&
      !url.searchParams.has("page"),
  );
  await inspector(legacy)
    .getByRole("heading", { name: "Draft Alpha", exact: true })
    .waitFor();
  assert.equal(new URL(legacy.url()).hash, "#courses");
  assert.equal(await inspector(legacy).locator("#courses").count(), 1);
  check(
    "Legacy Course links retain Program selection after page normalization",
  );
  await legacy.close();
  failDetail = true;
  const failure = await open("/coordinator/programs/1");
  await failure.getByText("Program not found.", { exact: true }).waitFor();
  failDetail = false;
  await failure.getByRole("button", { name: /Try again|Retry/i }).click();
  await inspector(failure).waitFor();
  check("Inspector errors have a working retry");
  await failure.close();
  const mobile = await open("/coordinator/programs", 390);
  await mobile
    .getByRole("button", { name: "Draft Alpha", exact: true })
    .waitFor();
  assert.equal(await mobile.getByRole("dialog").count(), 0);
  await mobile
    .getByRole("button", { name: "Draft Alpha", exact: true })
    .click();
  await mobile.getByRole("dialog").waitFor();
  assert.equal(
    await mobile.evaluate(() => document.body.style.overflow),
    "hidden",
  );
  await mobile.keyboard.press("Tab");
  assert.equal(
    await mobile
      .getByRole("dialog")
      .evaluate((el) => el.contains(document.activeElement)),
    true,
  );
  await mobile.keyboard.press("Escape");
  await mobile.waitForURL((url) => url.pathname === "/coordinator/programs");
  assert.notEqual(
    await mobile.evaluate(() => document.body.style.overflow),
    "hidden",
  );
  check("Sheet opens explicitly, traps focus and closes on Escape");
  await mobile.close();
  const laptop = await open("/coordinator/programs/1", 1100);
  await laptop.getByRole("dialog").waitFor();
  assert.equal(
    await laptop.locator('[data-testid="program-inspector"]').count(),
    1,
  );
  await inspector(laptop)
    .getByRole("button", { name: "Edit program", exact: true })
    .click();
  await laptop.getByRole("dialog").waitFor();
  assert.equal(await laptop.getByRole("dialog").count(), 1);
  await laptop.getByRole("button", { name: "Cancel", exact: true }).click();
  await inspector(laptop).waitFor();
  await inspector(laptop)
    .getByRole("button", { name: "Actions for Draft Alpha", exact: true })
    .click();
  const sheetMenu = laptop.getByRole("menu");
  await sheetMenu.waitFor();
  assert.equal(
    await sheetMenu.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(rect.left + rect.width / 2, rect.top + 10),
      );
    }),
    true,
  );
  await laptop.keyboard.press("ArrowDown");
  assert.match(
    await laptop.evaluate(() => document.activeElement.textContent),
    /Archive program/,
  );
  await laptop.keyboard.press("Escape");
  await sheetMenu.waitFor({ state: "hidden" });
  assert.equal(await laptop.getByRole("dialog").count(), 1);
  check(
    "Laptop sheet menus stay above the overlay and Escape closes the menu first",
  );
  check("Laptop uses a sheet and edit does not stack dialogs");
  await laptop.close();

  const lifecycle = await open("/coordinator/programs/2");
  await inspector(lifecycle).waitFor();
  await inspector(lifecycle)
    .getByRole("button", { name: "Actions for Active Beta", exact: true })
    .click();
  await lifecycle
    .getByRole("menuitem", { name: "Archive program", exact: true })
    .click();
  await lifecycle
    .getByRole("button", { name: "Archive program", exact: true })
    .click();
  await inspector(lifecycle).getByText("Archived", { exact: true }).waitFor();
  assert.equal(
    await inspector(lifecycle)
      .getByRole("button", { name: "Add course", exact: true })
      .count(),
    0,
  );
  await inspector(lifecycle)
    .getByRole("button", { name: "Actions for Active Beta", exact: true })
    .click();
  await lifecycle
    .getByRole("menuitem", { name: "Restore as Draft", exact: true })
    .click();
  await lifecycle
    .getByRole("button", { name: "Restore as Draft", exact: true })
    .click();
  await inspector(lifecycle).getByText("Draft", { exact: true }).waitFor();
  check("Archive/restore refresh lifecycle actions");
  await inspector(lifecycle)
    .getByRole("button", { name: "Actions for Active Beta", exact: true })
    .click();
  await lifecycle
    .getByRole("menuitem", { name: "Delete permanently", exact: true })
    .click();
  await lifecycle
    .getByRole("button", { name: "Delete permanently", exact: true })
    .click();
  await lifecycle.waitForURL((url) => url.pathname === "/coordinator/programs");
  assert.equal(await inspector(lifecycle).count(), 0);
  check("Deleting selection clears its route instead of leaving a 404");
  await lifecycle.close();
  programs.clear();
  for (let id = 100; id <= 120; id++)
    programs.set(id, program(id, `Program ${id}`, "Active"));
  const pagination = await open("/coordinator/programs/100?page=2&pageSize=20");
  await inspector(pagination).waitFor();
  const banner = pagination.locator(
    'header[aria-labelledby="programs-page-heading"]',
  );
  await banner.getByText("21 programs", { exact: true }).waitFor();
  assert.doesNotMatch(
    await banner.innerText(),
    /All ready|setup gaps|\d+ Active/,
  );
  check(
    "The banner uses the full result count, without readiness claims from one page",
  );
  await inspector(pagination)
    .getByRole("button", { name: "Actions for Program 100", exact: true })
    .click();
  await pagination
    .getByRole("menuitem", { name: "Delete permanently", exact: true })
    .click();
  await pagination
    .getByRole("button", { name: "Delete permanently", exact: true })
    .click();
  await pagination.waitForURL(
    (url) =>
      url.pathname === "/coordinator/programs" && !url.searchParams.has("page"),
  );
  await pagination
    .getByRole("button", { name: "Program 120", exact: true })
    .waitFor();
  check("Delete clamps an emptied last page");
  await pagination.close();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, requests: requests.length }, null, 2));
} finally {
  await browser?.close();
  vite.kill();
}
