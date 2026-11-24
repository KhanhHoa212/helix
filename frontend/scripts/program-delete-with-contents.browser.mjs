import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport only: the real programs page and dialog, no backend writes. Covers who is offered "Delete with all
// content", what the confirmation dialog shows, that the typed name gates the button, and how a server refusal is shown.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4195";
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4195",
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
let refuseNextDelete = false;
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
  classesMissingMentorCount: 0,
  classesMissingScheduleCount: 0,
});
const program = (id, name, status, courses = []) => ({
  id,
  name,
  status,
  description: "Program fixture",
  startDate: null,
  endDate: null,
  coordinatorName: "Coordinator Test",
  hopeSchoolLink: null,
  coursesCount: courses.length,
  classesCount: courses.length,
  totalCapacity: courses.length * 30,
  activeEnrollmentsCount: 0,
  upcomingSessionsCount: 0,
  classesMissingMentorCount: 0,
  classesMissingScheduleCount: 0,
  createdAt: stamp,
  updatedAt: stamp,
  courses,
  readinessIssues: [],
});
const programs = new Map([
  [1, program(1, "Draft Alpha", "Draft", [course(11)])],
  [2, program(2, "Empty Beta", "Active")],
]);
const impact = (id) => ({
  kind: "Program",
  id,
  name: programs.get(id)?.name ?? "",
  courses: 1,
  classes: 2,
  enrolledStudents: 14,
  sessions: 9,
  attendanceRecords: 120,
  assignments: 4,
  submissions: 31,
  submittedStudentWork: 27,
  assessmentsDetached: 2,
  questionBanksDetached: 1,
  materialsKept: 6,
  operationalClasses: 0,
  upcomingSessions: 0,
  activeEnrollments: 0,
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
async function open(width = 1440, home = "/coordinator/programs") {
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
    if (endpoint === "/api/programs")
      return route.fulfill({
        json: paged(
          [...programs.values()].sort((a, b) => b.id - a.id),
          url,
        ),
      });
    const match = endpoint.match(
      /^\/api\/programs\/(\d+)(?:\/(deletion-impact|delete-with-contents))?$/,
    );
    if (match) {
      const id = Number(match[1]);
      const p = programs.get(id);
      if (match[2] === "deletion-impact")
        return route.fulfill({ json: impact(id) });
      if (match[2] === "delete-with-contents") {
        const body = req.postDataJSON();
        if (refuseNextDelete) {
          refuseNextDelete = false;
          return route.fulfill({
            status: 409,
            json: {
              success: false,
              message: "The program changed while it was being deleted.",
              code: "ACADEMIC_DELETE_CHANGED",
              errors: [],
            },
          });
        }
        if (body.confirmName !== p.name)
          return route.fulfill({
            status: 409,
            json: {
              success: false,
              message: "Name mismatch",
              code: "ACADEMIC_DELETE_CONFIRMATION_MISMATCH",
            },
          });
        const removed = impact(id);
        programs.delete(id);
        return route.fulfill({
          json: { success: true, message: "deleted", impact: removed },
        });
      }
      return route.fulfill({ json: p });
    }
    if (endpoint.includes("unread"))
      return route.fulfill({ json: { count: 0, unreadCount: 0 } });
    return route.fulfill({ json: paged([], url) });
  });
  await page.goto(`${origin}${home}`);
  try {
    await page
      .getByRole("heading", { name: "Programs", exact: true })
      .waitFor({ timeout: 15000 });
  } catch (error) {
    console.error("URL:", page.url());
    console.error(
      "BODY:",
      (await page.locator("body").innerText()).slice(0, 600),
    );
    console.error("ERRORS:", errors);
    throw error;
  }
  return page;
}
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

  // 1. A Coordinator is offered the action for a program with content and for an empty one (they cannot use the plain delete).
  const page = await open();
  await page
    .getByRole("button", { name: "Actions for Draft Alpha", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Delete with all content", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("menuitem", { name: "Delete permanently", exact: true })
      .count(),
    0,
  );
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Actions for Empty Beta", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Delete with all content", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  check(
    "A Coordinator is offered Delete with all content, and not the Admin-only plain delete",
  );

  // 2. The dialog shows what goes and what is kept; the typed name gates the button.
  await page
    .getByRole("button", { name: "Actions for Draft Alpha", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Delete with all content", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: "Delete program and all its content?" })
    .waitFor();
  await dialog.getByText("Students enrolled", { exact: true }).waitFor();
  const text = await dialog.innerText();
  for (const expected of [
    /Courses\s*1/,
    /Classes\s*2/,
    /Students enrolled\s*14/,
    /Attendance records\s*120/,
    /Submissions and grades.*27 with student work\s*31/s,
    /Assessments\s*2/,
    /Question banks\s*1/,
    /Library materials\s*6/,
  ])
    assert.match(text, expected);
  // Nothing is running in this fixture, so the red warning is absent.
  assert.equal(await dialog.getByTestId("delete-all-in-use").count(), 0);
  const confirm = dialog.getByRole("button", {
    name: "Delete permanently",
    exact: true,
  });
  assert.equal(await confirm.isDisabled(), true);
  const input = dialog.getByRole("textbox");
  await input.fill("draft alpha");
  assert.equal(
    await confirm.isDisabled(),
    true,
    "a name in the wrong case must not enable the button",
  );
  await input.fill("Draft Alpha");
  assert.equal(await confirm.isDisabled(), false);
  check(
    "The dialog lists what is deleted and kept, and the exact typed name enables the button",
  );

  // 3. A refusal keeps the dialog and the typed name, and shows the tailored message.
  refuseNextDelete = true;
  await confirm.click();
  await dialog.getByText("Nothing was removed", { exact: false }).waitFor();
  assert.equal(await input.inputValue(), "Draft Alpha");
  assert.ok(programs.has(1));
  check("A server refusal keeps the dialog open with a clear message");

  // 4. Retrying deletes it, sends the typed name, closes the dialog and drops the row.
  await confirm.click();
  await dialog.waitFor({ state: "detached" });
  await page
    .getByText(
      "Program “Draft Alpha” and its content were permanently deleted.",
    )
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Draft Alpha", exact: true })
      .count(),
    0,
  );
  assert.ok(requests.includes("POST /api/programs/1/delete-with-contents"));
  check(
    "A confirmed delete closes the dialog, shows the result and removes the program from the list",
  );

  // 5. The dialog fits a phone without horizontal scrolling.
  await page.close();
  programs.set(3, program(3, "Phone Gamma", "Draft", [course(31)]));
  const phone = await open(390);
  await phone
    .getByRole("button", { name: "Actions for Phone Gamma", exact: true })
    .click();
  await phone
    .getByRole("menuitem", { name: "Delete with all content", exact: true })
    .click();
  const phoneDialog = phone.getByRole("dialog");
  await phoneDialog.getByText("Library materials", { exact: true }).waitFor();
  assert.equal(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    "no horizontal scroll",
  );
  await phone.close();
  check("The dialog has no horizontal scroll at 390px");

  // 6. An Admin keeps the plain delete for an empty program and gets the new action for one with content.
  role = "Admin";
  programs.set(4, program(4, "Admin Delta", "Draft", [course(41)]));
  const admin = await open(1440, "/admin/academic/programs");
  await admin
    .getByRole("button", { name: "Actions for Admin Delta", exact: true })
    .click();
  await admin
    .getByRole("menuitem", { name: "Delete with all content", exact: true })
    .waitFor();
  assert.equal(
    await admin
      .getByRole("menuitem", { name: "Delete permanently", exact: true })
      .count(),
    0,
  );
  await admin.keyboard.press("Escape");
  await admin
    .getByRole("button", { name: "Actions for Empty Beta", exact: true })
    .click();
  await admin
    .getByRole("menuitem", { name: "Delete permanently", exact: true })
    .waitFor();
  assert.equal(
    await admin
      .getByRole("menuitem", { name: "Delete with all content", exact: true })
      .count(),
    0,
  );
  await admin.close();
  check(
    "An Admin gets the plain delete for an empty program and Delete with all content for one with content",
  );

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, requests: requests.length }, null, 2));
} finally {
  await browser?.close();
  vite.kill();
}
