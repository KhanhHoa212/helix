import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

// Transport fixtures only. The real Overview, routing and workspace components are rendered.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4186";
const output = path.join(root, "artifacts", "action-center");
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4186",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
    windowsHide: true,
  },
);
const stamp = "2026-10-11T05:00:00Z";
let mode = "populated";
let failSetup = false;
let failImports = false;
let failAgenda = false;
let agendaMode = "empty";
let countsState = "live";
let browser;
const errors = [];
const requests = [];
const issues = Array.from({ length: 9 }, (_, index) => ({
  classId: index + 1,
  className: `Class ${index + 1}`,
  courseName: "Academic English",
  programName: "Hope English 2026",
  programStatus: "Active",
  status: index === 0 ? "InProgress" : "Upcoming",
  hasDeliveryStarted: index === 0,
  missingMentor: index < 6,
  missingSchedule: index === 6 || index === 7,
  missingPeriod: index === 0 || index === 8,
}));
const paged = (items, totalCount = items.length) => ({
  items,
  totalCount,
  totalPages: Math.ceil(totalCount / 20),
  pageNumber: 1,
  pageSize: 20,
});
const agendaSessions = [
  {
    id: 101,
    classId: 1,
    className: "Academic Writing A1",
    mentorId: 7,
    mentorName: "Test Mentor",
    sessionDate: "2026-10-12",
    startTime: "19:00:00",
    endTime: "20:00:00",
    status: "Upcoming",
    title: null,
    meetingLink: null,
    createdAt: stamp,
    updatedAt: stamp,
  },
  {
    id: 102,
    classId: 2,
    className: "Communication B1",
    mentorId: 7,
    mentorName: "Test Mentor",
    sessionDate: "2026-10-14",
    startTime: "18:00:00",
    endTime: "19:30:00",
    status: "Upcoming",
    title: "Speaking practice",
    meetingLink: "https://example.test/meeting",
    createdAt: stamp,
    updatedAt: stamp,
  },
];
const detail = (issue) => ({
  id: issue.classId,
  name: issue.className,
  courseId: 1,
  courseName: issue.courseName,
  courseStatus: "Active",
  programId: 1,
  programName: issue.programName,
  programStatus: "Active",
  status: issue.status,
  hasDeliveryStarted: issue.hasDeliveryStarted,
  canReassignMentor: !issue.hasDeliveryStarted,
  canGenerateSessions: false,
  canRebuildSessions: false,
  mentor: issue.missingMentor
    ? null
    : { id: 7, fullName: "Test Mentor", email: "mentor@example.test" },
  mentorId: issue.missingMentor ? null : 7,
  capacity: 30,
  activeEnrollmentsCount: 0,
  startDate: issue.missingPeriod ? null : "2026-10-20",
  endDate: "2026-12-31",
  schedulePattern: issue.missingSchedule ? null : "Monday · 19:00–20:00",
  scheduleSlots: issue.missingSchedule
    ? null
    : [{ dayOfWeek: "Monday", startTime: "19:00:00", endTime: "20:00:00" }],
  sessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 0,
  upcomingSessions: [],
  createdAt: stamp,
  updatedAt: stamp,
  canDeletePermanently: true,
});
function overview(filter) {
  const attention =
    mode === "populated"
      ? issues.filter(
          (i) => i.missingMentor || i.missingPeriod || i.missingSchedule,
        )
      : [];
  const selected = attention.filter((i) =>
    filter === "Mentor"
      ? i.missingMentor
      : filter === "Schedule"
        ? i.missingSchedule
        : filter === "Period"
          ? i.missingPeriod
          : true,
  );
  return {
    asOfUtc: stamp,
    weekStart: "2026-10-05",
    weekEnd: "2026-10-11",
    activeProgramsCount: 3,
    draftProgramsCount: 1,
    operationalClassesCount: mode === "no-classes" ? 0 : 11,
    assignedClassesCount: 5,
    classesNeedingSetupCount: attention.length + 2,
    preparationClassesCount: 2,
    preparation: [],
    sessionsToday: 0,
    sessionsThisWeek: 6,
    activeEnrollmentSeats: 0,
    weeklyActivity: [],
    enrollmentByProgram: [],
    programs: [],
    attention: selected.slice(0, 5),
    attentionCounts:
      countsState === "missing"
        ? undefined
        : countsState === "inconsistent"
          ? { all: 11, mentor: 3, period: 2, schedule: 2 }
          : {
              all: attention.length,
              mentor: attention.filter((i) => i.missingMentor).length,
              period: attention.filter((i) => i.missingPeriod).length,
              schedule: attention.filter((i) => i.missingSchedule).length,
            },
  };
}
async function open(routePath = "/coordinator") {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1100 },
    reducedMotion: "reduce",
  });
  await page.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await page.clock.setFixedTime(new Date(stamp));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/hubs/**", (route) =>
    route.fulfill({
      status: 503,
      json: { message: "Realtime is not part of this transport fixture." },
    }),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push(url.toString());
    const fail = () =>
      route.fulfill({
        status: 503,
        json: {
          success: false,
          message: "Test source temporarily unavailable",
          errors: [],
        },
      });
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "action-center-fixture",
          user: {
            id: 1,
            fullName: "Nguyễn Thị Mai",
            email: "coordinator@example.test",
            role: "Coordinator",
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/coordinatordashboard") {
      await new Promise((r) => setTimeout(r, 250));
      if (failSetup) return fail();
      return route.fulfill({
        json: overview(url.searchParams.get("setupIssue")),
      });
    }
    if (endpoint === "/api/student-imports") {
      if (failImports) return fail();
      const imports =
        mode === "ready-with-imports"
          ? [
              {
                id: 1,
                fileName: "students.csv",
                totalRecords: 12,
                submittedByName: "Hope Representative",
                createdAt: stamp,
                status: "Pending",
              },
            ]
          : [];
      return route.fulfill({ json: paged(imports) });
    }
    if (endpoint === "/api/sessions") {
      if (failAgenda) return fail();
      const todayOnly =
        url.searchParams.get("fromDate") === url.searchParams.get("toDate");
      const items =
        agendaMode === "empty"
          ? []
          : agendaMode === "today"
            ? [{ ...agendaSessions[0], sessionDate: "2026-10-11" }]
            : todayOnly
              ? []
              : agendaSessions;
      return route.fulfill({ json: paged(items, items.length ? 8 : 0) });
    }
    if (endpoint === "/api/classes/available-mentors")
      return route.fulfill({
        json: [
          {
            id: 7,
            fullName: "Test Mentor",
            email: "mentor@example.test",
            assignedClassesCount: 0,
            isAvailable: true,
          },
        ],
      });
    if (
      endpoint === "/api/classes/2/assign-mentor" &&
      route.request().method() === "POST"
    ) {
      issues[1].missingMentor = false;
      return route.fulfill({ json: detail(issues[1]) });
    }
    if (/^\/api\/classes\/\d+$/.test(endpoint))
      return route.fulfill({
        json: detail(issues[Number(endpoint.split("/").pop()) - 1]),
      });
    if (endpoint === "/api/classes") {
      const filter = url.searchParams.get("setupIssue");
      const items = issues.filter(
        (i) =>
          !filter ||
          filter === "All" ||
          (filter === "Mentor"
            ? i.missingMentor
            : filter === "Period"
              ? i.missingPeriod
              : i.missingSchedule),
      );
      return route.fulfill({ json: paged(items.map(detail)) });
    }
    if (endpoint === "/api/courses")
      return route.fulfill({
        json: paged([
          {
            id: 1,
            name: "Academic English",
            programId: 1,
            status: "Active",
            classesCount: 9,
          },
        ]),
      });
    if (endpoint.endsWith("/negotiate")) return fail();
    if (endpoint === "/api/notifications/unread-count")
      return route.fulfill({ json: { count: 0 } });
    return route.fulfill({ json: paged([]) });
  });
  await page.goto(`${origin}${routePath}`);
  try {
    await page
      .getByRole("heading", { name: "Action Center", exact: true })
      .waitFor();
  } catch (error) {
    console.error(
      "Fixture page failed to render",
      page.url(),
      errors,
      requests,
      await page.locator("body").innerText(),
      (await page.content()).slice(0, 1200),
    );
    throw error;
  }
  return page;
}

try {
  await fs.mkdir(output, { recursive: true });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Isolated Vite is starting. */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ||
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });
  const page = await open();
  let center = page.locator("#action-center");
  await center.getByText("Showing 5 of 9 affected classes").waitFor();
  assert.equal(await center.getByRole("listitem").count(), 5);
  assert.equal(
    await center.getByRole("button", { name: "Filter setup gaps" }).count(),
    1,
  );
  await center.getByRole("button", { name: "Filter setup gaps" }).click();
  assert.equal(
    await page
      .getByRole("option", { name: "Mentor issues (6)", exact: true })
      .count(),
    1,
  );
  await page.keyboard.press("Escape");
  assert.equal(
    await center.getByRole("group", { name: "Filter setup gaps" }).count(),
    0,
  );
  await center.getByText("Delivery started", { exact: true }).waitFor();
  await center.getByText("Also missing mentor", { exact: true }).waitFor();
  assert.equal(
    await center
      .getByText("Delivery started · Urgent", { exact: true })
      .count(),
    0,
  );
  assert.equal(
    await center.getByText("No sessions", { exact: true }).count(),
    0,
  );
  assert.equal(
    await center
      .getByRole("link", { name: "Review class", exact: true })
      .count(),
    1,
  );
  await center.screenshot({ path: path.join(output, "populated.png") });
  const setupAction = center
    .getByRole("link", { name: "Assign mentor", exact: true })
    .first();
  const setupSize = await setupAction.boundingBox();
  assert.equal(setupSize.width, 156);
  assert.equal(setupSize.height, 32);
  await setupAction.hover();
  await page.waitForFunction(
    (element) =>
      getComputedStyle(element).backgroundColor === "rgb(240, 249, 255)",
    await setupAction.elementHandle(),
  );
  await setupAction.evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
  });
  const setupHover = await setupAction.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      background: style.backgroundColor,
      border: style.borderColor,
      color: style.color,
    };
  });

  const quickAccess = page.getByRole("region", {
    name: "Quick access",
    exact: true,
  });
  const shortcuts = quickAccess.getByRole("navigation", {
    name: "Coordinator shortcuts",
    exact: true,
  });
  assert.equal(await shortcuts.getByRole("link").count(), 3);
  for (const [label, href] of [
    ["Weekly timetable", "/coordinator/sessions"],
    ["Manage classes", "/coordinator/classes"],
    ["Monitoring", "/coordinator/monitoring"],
  ]) {
    assert.equal(
      await shortcuts
        .getByRole("link", { name: label, exact: true })
        .getAttribute("href"),
      href,
    );
  }
  assert.equal(
    await quickAccess.getByRole("button").count(),
    0,
    "Quick access must not duplicate the header's create action",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "New Program", exact: true })
      .count(),
    1,
  );
  assert.equal(
    await page
      .getByRole("region", { name: "Monitoring analytics banner", exact: true })
      .count(),
    0,
  );
  await shortcuts
    .getByRole("link", { name: "Weekly timetable", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  const manageClasses = shortcuts.getByRole("link", {
    name: "Manage classes",
    exact: true,
  });
  assert.equal(
    await manageClasses.evaluate(
      (element) => element === document.activeElement,
    ),
    true,
  );
  await quickAccess.screenshot({
    path: path.join(output, "quick-access-1440.png"),
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
  assert.ok(
    await center.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
    "Action Center must not overflow on a laptop",
  );
  await center.screenshot({
    path: path.join(output, "action-center-1280.png"),
  });
  assert.ok(
    await quickAccess.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
    "Quick access must fit on a laptop",
  );
  await quickAccess.screenshot({
    path: path.join(output, "quick-access-1280.png"),
  });
  await manageClasses.click();
  await page.waitForURL("**/coordinator/classes");
  await page.goBack();
  await page.waitForURL("**/coordinator");
  await page.setViewportSize({ width: 1440, height: 1100 });
  await center.getByText("Showing 5 of 9 affected classes").waitFor();

  await center.getByRole("button", { name: "Filter setup gaps" }).click();
  await page.getByRole("option", { name: /Missing schedule/ }).click();
  await center.getByText("Showing 2 of 2 matching classes").waitFor();
  await center.getByRole("link", { name: "Class 7", exact: true }).waitFor();
  assert.equal(
    await center
      .getByRole("link", { name: "Configure schedule", exact: true })
      .count(),
    2,
  );
  await center
    .getByRole("link", { name: "View all affected classes", exact: true })
    .click();
  await page.waitForURL("**/coordinator/classes?setupIssue=Schedule");
  await page.getByText("Missing schedule", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Class 7/ }).waitFor();
  assert.ok(
    requests.some(
      (url) =>
        new URL(url).pathname === "/api/classes" &&
        new URL(url).searchParams.get("setupIssue") === "Schedule",
    ),
  );
  await page.getByRole("button", { name: /Class 7/ }).click();
  await page
    .getByRole("link", { name: "Back to overview", exact: true })
    .click();
  await page.waitForURL("**/coordinator?setupIssue=Schedule");
  center = page.locator("#action-center");
  await center.getByText("Showing 2 of 2 matching classes").waitFor();
  await center.getByRole("button", { name: "Filter setup gaps" }).click();
  await page.getByRole("option", { name: /All setup gaps/ }).click();
  await center.getByText("Showing 5 of 9 affected classes").waitFor();
  await center
    .getByRole("link", { name: "Assign mentor", exact: true })
    .first()
    .click();
  await page.waitForURL("**/coordinator/classes/2/settings#mentor");
  const mentorDialog = page.getByRole("dialog");
  await mentorDialog.waitFor();
  // The mentor field is the shared dropdown, not a native select.
  await mentorDialog
    .getByRole("button", { name: "Mentor", exact: true })
    .click();
  await page.getByRole("option", { name: /Test Mentor/ }).click();
  await mentorDialog
    .getByRole("button", { name: "Save assignment", exact: true })
    .click();
  await mentorDialog.waitFor({ state: "hidden" });
  await page
    .getByRole("link", { name: "Back to overview", exact: true })
    .click();
  center = page.locator("#action-center");
  await center.getByText("Showing 5 of 8 affected classes").waitFor();
  assert.equal(
    await center.getByRole("link", { name: "Class 2", exact: true }).count(),
    0,
  );
  await page.close();

  // Missing/invalid full-scope totals must never become counts of five preview rows.
  for (const state of ["missing", "inconsistent"]) {
    countsState = state;
    const unknown = await open();
    const queue = unknown.locator("#action-center");
    await queue
      .getByText("Setup totals unavailable", { exact: true })
      .waitFor();
    assert.match(
      await queue.getByRole("tab", { name: /Class setup/ }).innerText(),
      /Class setup\s*—$/,
      "The category badge must not present preview length as the full queue total",
    );
    await queue
      .getByText("Showing 5 affected classes", { exact: true })
      .waitFor();
    await queue.getByRole("button", { name: "Filter setup gaps" }).click();
    assert.equal(
      await unknown
        .getByRole("option", { name: "Mentor issues", exact: true })
        .count(),
      1,
    );
    await unknown.keyboard.press("Escape");
    assert.equal(
      await queue.getByText("No class setup gaps detected").count(),
      0,
    );
    await unknown.close();
  }
  countsState = "live";

  mode = "ready-with-imports";
  const ready = await open();
  center = ready.locator("#action-center");
  await center
    .getByText("No class setup gaps detected", { exact: true })
    .waitFor();
  await center
    .getByRole("button", { name: "Review 1 pending import", exact: true })
    .click();
  await center
    .getByRole("heading", { name: "Roster awaiting review" })
    .waitFor();
  // Shared tabs support keyboard navigation without changing shared implementations.
  await center.getByRole("tab", { name: /Import reviews/ }).focus();
  await ready.keyboard.press("ArrowLeft");
  assert.equal(
    await center
      .getByRole("tab", { name: /Class setup/ })
      .getAttribute("aria-selected"),
    "true",
  );
  await ready.close();

  mode = "ready";
  const filteredEmpty = await open("/coordinator?setupIssue=Mentor");
  const emptyQueue = filteredEmpty.locator("#action-center");
  await emptyQueue
    .getByText("No classes match this filter", { exact: true })
    .waitFor();
  await emptyQueue.getByRole("button", { name: "Filter setup gaps" }).click();
  await filteredEmpty.getByRole("option", { name: /All setup gaps/ }).click();
  await emptyQueue
    .getByText("No class setup gaps detected", { exact: true })
    .waitFor();
  await filteredEmpty.close();
  countsState = "missing";
  const unknownEmpty = await open();
  await unknownEmpty.locator("#action-center").getByRole("alert").waitFor();
  assert.equal(
    await unknownEmpty
      .locator("#action-center")
      .getByText("No class setup gaps detected")
      .count(),
    0,
  );
  await unknownEmpty.close();
  countsState = "live";
  const clear = await open();
  center = clear.locator("#action-center");
  await center
    .getByText("No class setup gaps detected", { exact: true })
    .waitFor();
  await center.screenshot({ path: path.join(output, "clear.png") });
  const box = await center.boundingBox();
  assert.ok(
    box.height >= 170 && box.height < 320,
    "Clear state must stay compact, not stretch to sidebar height",
  );
  await clear.close();

  mode = "no-classes";
  const none = await open();
  await none
    .locator("#action-center")
    .getByText("No operational classes to check", { exact: true })
    .waitFor();
  assert.equal(
    await none
      .locator("#action-center")
      .getByText("No class setup gaps detected")
      .count(),
    0,
  );
  await none.close();

  failSetup = true;
  failImports = true;
  const failed = await open();
  center = failed.locator("#action-center");
  await center.getByRole("alert").waitFor();
  assert.equal(
    await center.getByText("No class setup gaps detected").count(),
    0,
  );
  await center.getByRole("tab", { name: /Import reviews/ }).click();
  await center.getByRole("alert").waitFor();
  assert.equal(await center.getByText("No pending import reviews").count(), 0);
  failImports = false;
  await center.getByRole("button", { name: "Try again", exact: true }).click();
  await center
    .getByText("No pending import reviews", { exact: true })
    .waitFor();
  await center.getByRole("tab", { name: /Class setup/ }).click();
  failSetup = false;
  await center.getByRole("button", { name: "Try again", exact: true }).click();
  await center
    .getByText("No operational classes to check", { exact: true })
    .waitFor();
  await failed.close();

  // Delivery Agenda: real hook/component, mocked transport only.
  agendaMode = "upcoming";
  const agendaPage = await open();
  let agenda = agendaPage.getByRole("region", {
    name: "Delivery agenda",
    exact: true,
  });
  await agenda
    .getByText("No remaining sessions today", { exact: true })
    .waitFor();
  await agenda
    .getByRole("list", { name: "Next scheduled session", exact: true })
    .waitFor();
  assert.ok(
    (await agenda.boundingBox()).height < 350,
    "Empty today plus next preview must remain compact",
  );
  assert.equal(
    await agenda.getByText("Standard session", { exact: true }).count(),
    0,
  );
  await agenda
    .getByRole("link", { name: "Open timetable", exact: true })
    .waitFor();
  await agenda.screenshot({
    path: path.join(output, "agenda-empty-today.png"),
  });
  await agenda
    .getByRole("group", { name: "Agenda timeframe" })
    .getByRole("button", { name: "Next 7 days", exact: true })
    .click();
  await agenda
    .getByRole("list", { name: "Upcoming sessions", exact: true })
    .waitFor();
  assert.equal(await agenda.getByRole("listitem").count(), 2);
  await agenda.getByText("Mon, 12 Oct", { exact: true }).waitFor();
  await agenda.getByText("19:00–20:00", { exact: true }).waitFor();
  await agenda.getByText("Speaking practice", { exact: true }).waitFor();
  assert.equal(
    await agenda
      .getByRole("link", { name: "View sessions for Academic Writing A1" })
      .getAttribute("href"),
    "/coordinator/classes/1/sessions",
  );
  const meeting = agenda.getByRole("link", {
    name: "Join meeting for Communication B1",
  });
  assert.equal(
    await meeting.getAttribute("href"),
    "https://example.test/meeting",
  );
  assert.equal(await meeting.getAttribute("target"), "_blank");
  const sessionAction = agenda.getByRole("link", {
    name: "View sessions for Academic Writing A1",
  });
  await agendaPage.bringToFront();
  for (const action of [sessionAction, meeting]) {
    const size = await action.boundingBox();
    assert.equal(
      size.width,
      setupSize.width,
      "Agenda actions must share the Action Center width",
    );
    assert.equal(
      size.height,
      setupSize.height,
      "Agenda actions must share the Action Center height",
    );
    // Settle the scroll before positioning the pointer. Other audit pages and
    // viewport changes must not turn a CSS check into a background-tab timeout.
    await action.evaluate((element) =>
      element.scrollIntoView({ behavior: "instant", block: "center" }),
    );
    await action.hover();
    await agendaPage
      .waitForFunction(
        (element) =>
          element.matches(":hover") &&
          getComputedStyle(element).backgroundColor === "rgb(240, 249, 255)",
        await action.elementHandle(),
      )
      .catch(async (error) => {
        console.error(
          "Agenda hover diagnostics",
          await action.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              classes: element.className,
              hover: element.matches(":hover"),
              background: style.backgroundColor,
              visibility: document.visibilityState,
              hit: document.elementFromPoint(
                rect.x + rect.width / 2,
                rect.y + rect.height / 2,
              )?.outerHTML,
            };
          }),
        );
        throw error;
      });
    await action.evaluate(async (element) => {
      await Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      );
    });
    const hover = await action.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        background: style.backgroundColor,
        border: style.borderColor,
        color: style.color,
      };
    });
    assert.deepEqual(
      hover,
      setupHover,
      "Action Center and Delivery Agenda must share the same hover treatment",
    );
  }
  await agenda
    .getByText("Showing 2 of 8 sessions in this window", { exact: true })
    .waitFor();
  await agenda.screenshot({
    path: path.join(output, "agenda-next-7-days.png"),
  });
  await agendaPage.setViewportSize({ width: 1280, height: 1000 });
  const agendaBox = await agenda.boundingBox();
  const ctaBox = await meeting.boundingBox();
  assert.ok(
    ctaBox.x + ctaBox.width <= agendaBox.x + agendaBox.width,
    "Agenda CTA must fit on a laptop",
  );
  assert.ok(
    await agenda.evaluate((el) => el.scrollWidth <= el.clientWidth),
    "Agenda must not overflow on laptop",
  );
  await agendaPage.close();

  agendaMode = "empty";
  const emptyAgenda = await open();
  agenda = emptyAgenda.getByRole("region", {
    name: "Delivery agenda",
    exact: true,
  });
  await agenda
    .getByText("No remaining sessions today", { exact: true })
    .waitFor();
  await agenda
    .getByRole("group", { name: "Agenda timeframe" })
    .getByRole("button", { name: "Next 7 days", exact: true })
    .click();
  await agenda
    .getByText("No upcoming sessions in the next 7 days", { exact: true })
    .waitFor();
  await agenda
    .getByRole("link", { name: "Open timetable", exact: true })
    .waitFor();
  assert.ok(
    (await agenda.boundingBox()).height < 280,
    "Empty week must not become a large centered block",
  );
  await emptyAgenda.close();

  const beforeToday = requests.length;
  agendaMode = "today";
  const todayAgenda = await open();
  agenda = todayAgenda.getByRole("region", {
    name: "Delivery agenda",
    exact: true,
  });
  await agenda
    .getByRole("list", { name: "Upcoming sessions", exact: true })
    .waitFor();
  await agenda.getByText("Today", { exact: true }).waitFor();
  assert.equal(
    requests.slice(beforeToday).filter((entry) => {
      const url = new URL(entry);
      return (
        url.pathname === "/api/sessions" &&
        url.searchParams.get("fromDate") !== url.searchParams.get("toDate")
      );
    }).length,
    0,
    "Do not fetch a preview when today has sessions",
  );
  await todayAgenda.close();

  failAgenda = true;
  const errorAgenda = await open();
  agenda = errorAgenda.getByRole("region", {
    name: "Delivery agenda",
    exact: true,
  });
  await agenda.getByRole("alert").waitFor();
  assert.equal(
    await agenda
      .getByText("No remaining sessions today", { exact: true })
      .count(),
    0,
  );
  await agenda
    .getByRole("link", { name: "Open timetable", exact: true })
    .waitFor();
  failAgenda = false;
  await agenda.getByRole("button", { name: "Try again", exact: true }).click();
  await agenda
    .getByRole("list", { name: "Upcoming sessions", exact: true })
    .waitFor();
  await errorAgenda.close();
  assert.deepEqual(errors, []);
  console.log(
    "Overview browser audit passed: Action Center regression and Delivery Agenda dates, actions, compact empty/preview, counts, laptop layout, error/retry states.",
  );
} finally {
  await browser?.close();
  vite.kill();
}
