// Context-driven workspace regression against synthetic HTTP; no database or learning-data writes.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4241";
const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  configLoader: "runner",
  cacheDir: "artifacts/class-workspace/.vite",
  define: { "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify("") },
  server: { host: "127.0.0.1", port: 4241, strictPort: true, hmr: false },
});
await server.listen();
const stamp = "2026-10-17T03:00:00Z";
const mentor = {
  id: 50,
  fullName: "Class mentor",
  email: "mentor@example.test",
};
const base = {
  courseId: 2,
  courseName: "English Foundation",
  programId: 1,
  programStartDate: "2026-01-01",
  programEndDate: "2027-12-31",
  programName: "Hope English",
  status: "Upcoming",
  programStatus: "Active",
  courseStatus: "Active",
  capacity: 20,
  mentorId: 50,
  mentorName: mentor.fullName,
  mentor,
  startDate: "2026-12-07",
  endDate: "2026-12-31",
  schedulePattern: null,
  scheduleSlots: [
    { dayOfWeek: "Monday", startTime: "19:00:00", endTime: "20:30:00" },
  ],
  sessionsCount: 0,
  nonCancelledSessionsCount: 0,
  upcomingSessionsCount: 0,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  upcomingSessions: [],
  activeEnrollmentsCount: 0,
  hasDeliveryStarted: false,
  canGenerateSessions: true,
  canReassignMentor: true,
  canRebuildSessions: true,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
};
const session = (classId, id = 1) => ({
  id,
  classId,
  className: "Foundation Running",
  mentorId: 51,
  mentorName: "Covering mentor",
  sessionDate: "2026-12-07",
  startTime: "19:00:00",
  endTime: "20:30:00",
  title: "Reading strategies",
  status: "Upcoming",
  materialsCount: 0,
  assignmentsCount: 0,
  createdAt: stamp,
  updatedAt: stamp,
});
const classes = [
  {
    ...base,
    id: 1,
    name: "Foundation Draft",
    programStatus: "Draft",
    mentor: null,
    mentorId: null,
    mentorName: null,
    startDate: null,
    endDate: null,
    scheduleSlots: [],
    canGenerateSessions: false,
  },
  { ...base, id: 2, name: "Foundation Configured" },
  {
    ...base,
    id: 3,
    name: "Foundation Running",
    status: "InProgress",
    hasDeliveryStarted: true,
    sessionsCount: 2,
    nonCancelledSessionsCount: 2,
    upcomingSessionsCount: 1,
    completedSessionsCount: 1,
    upcomingSessions: [session(3)],
    activeEnrollmentsCount: 5,
    canGenerateSessions: false,
    canReassignMentor: false,
    canRebuildSessions: false,
  },
  {
    ...base,
    id: 4,
    name: "Foundation Completed",
    status: "Completed",
    hasDeliveryStarted: true,
    sessionsCount: 2,
    nonCancelledSessionsCount: 2,
    completedSessionsCount: 2,
    canGenerateSessions: false,
    canReassignMentor: false,
    canRebuildSessions: false,
  },
  {
    ...base,
    id: 5,
    name: "Foundation Parent Closed",
    programStatus: "Completed",
    canGenerateSessions: false,
    canReassignMentor: false,
    canRebuildSessions: false,
  },
  {
    ...base,
    id: 6,
    name: "Foundation Individual",
    scheduleSlots: [],
    sessionsCount: 1,
    nonCancelledSessionsCount: 1,
    upcomingSessionsCount: 1,
    upcomingSessions: [session(6)],
    canGenerateSessions: false,
  },
  ...Array.from({ length: 7 }, (_, index) => ({
    ...base,
    id: index + 7,
    name: `Navigator class ${index + 7}`,
    ...(index === 2 ? { mentorAvailable: false, setupIssues: ["Mentor"] } : {}),
  })),
];
const courseOptions = Array.from({ length: 21 }, (_, index) => ({
  id: index + 2,
  name: index === 0 ? base.courseName : `Course option ${index + 2}`,
  programId: 1,
  programName: base.programName,
  status: "Active",
}));
const paged = (items, url) => {
  const pageNumber = Number(url?.searchParams.get("pageNumber") || 1);
  const pageSize = Number(url?.searchParams.get("pageSize") || 20);
  return {
    items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    pageNumber,
    pageSize,
    totalCount: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
};
let browser;
let page;
let mentorReads = 0;
let mentorWrites = 0;
let delayDirectory = false;
let failDirectory = false;
const errors = [];
const checks = [];
const unexpectedWrites = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Starting Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(ready, "Vite failed to start");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => {
    window.localStorage.setItem("helix.ui.language.v1", "en");
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*microsoft_signalr*.js*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: 'export const LogLevel={Warning:3,Error:4,Critical:5};export const HubConnectionState={Disconnected:"Disconnected",Connected:"Connected"};export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {state:HubConnectionState.Disconnected,on(){},onreconnected(){},start(){this.state=HubConnectionState.Connected;return Promise.resolve()},stop(){this.state=HubConnectionState.Disconnected;return Promise.resolve()}}}}',
    }),
  );
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/timetable/configuration")
      return route.fulfill({
        json: {
          version: "fixture-v1",
          slots: [{ number: 1, startTime: "19:00:00", endTime: "20:30:00" }],
        },
      });
    if (path === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 7,
            role: "Coordinator",
            status: "Active",
            fullName: "Coordinator Test",
            email: "review@example.test",
          },
        },
      });
    if (path === "/api/classes/1/assign-mentor") {
      mentorWrites++;
      assert.equal(route.request().postDataJSON().mentorId, 50);
      Object.assign(classes[0], {
        mentor,
        mentorId: 50,
        mentorName: mentor.fullName,
        updatedAt: "2026-10-17T03:01:00Z",
      });
      return route.fulfill({ json: classes[0] });
    }
    if (route.request().method() !== "GET") unexpectedWrites.push(path);
    if (path.endsWith("unread-count"))
      return route.fulfill({ json: { count: 0 } });
    if (path === "/api/classes/available-mentors") {
      mentorReads++;
      return route.fulfill({
        json: [
          {
            ...mentor,
            name: mentor.fullName,
            isAvailable: true,
            assignedClassesCount: 1,
          },
        ],
      });
    }
    if (path === "/api/classes") {
      if (delayDirectory)
        await new Promise((resolve) => setTimeout(resolve, 500));
      if (failDirectory)
        return route.fulfill({
          status: 503,
          json: { message: "Directory unavailable" },
        });
      const search = url.searchParams.get("search")?.toLowerCase() || "";
      return route.fulfill({
        json: paged(
          classes.filter(
            (c) =>
              c.name.toLowerCase().includes(search) &&
              (!url.searchParams.get("courseId") ||
                c.courseId === Number(url.searchParams.get("courseId"))),
          ),
          url,
        ),
      });
    }
    if (/^\/api\/classes\/\d+$/.test(path))
      return route.fulfill({
        json: classes.find((c) => c.id === Number(path.split("/").at(-1))),
      });
    if (path === "/api/courses")
      return route.fulfill({
        json: paged(courseOptions, url),
      });
    if (/^\/api\/courses\/\d+$/.test(path))
      return route.fulfill({
        json: courseOptions.find(
          (course) => course.id === Number(path.split("/").at(-1)),
        ),
      });
    if (path === "/api/sessions") {
      const id = Number(url.searchParams.get("classId"));
      return route.fulfill({
        json: paged(id === 3 || id === 6 ? [session(id)] : [], url),
      });
    }
    if (
      path === "/api/enrollments" ||
      path === "/api/assignments" ||
      path === "/api/materials"
    )
      return route.fulfill({ json: paged([], url) });
    return route.fulfill({ json: paged([], url) });
  });
  const nav = () => page.getByRole("navigation", { name: "Class workspace" });
  const section = (id) => page.locator(`[data-setup-section="${id}"]`);
  const toggle = (id) => section(id).locator("h3 > button");
  await page.goto(
    origin + "/coordinator/classes/1?courseId=2&search=Foundation",
  );
  await page
    .getByRole("heading", { name: "Prepare this class", exact: true })
    .waitFor();
  assert.match(
    await page.getByRole("region", { name: "Class preparation" }).innerText(),
    /not an operational incident/,
  );
  assert.equal(
    await page.getByRole("region", { name: "Delivery progress" }).count(),
    0,
  );
  const header = page.locator("header[aria-label='Class identity']");
  assert.doesNotMatch(await header.innerText(), /No mentor|Class mentor/);
  assert((await header.boundingBox()).height < 250);
  await page
    .getByRole("region", { name: "Class preparation" })
    .getByRole("button", { name: "Set delivery period", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Edit class", exact: true }).waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await nav().getByRole("button", { name: "Settings", exact: true }).click();
  assert.equal(await toggle("period").getAttribute("aria-expanded"), "true");
  assert.equal(await toggle("mentor").getAttribute("aria-expanded"), "true");
  assert.equal(mentorReads, 0);
  await section("mentor")
    .getByRole("button", { name: "Assign mentor", exact: true })
    .click();
  const mentorDialog = page.getByRole("dialog", {
    name: "Assign mentor",
    exact: true,
  });
  // The mentor field is the shared dropdown, not a native select.
  await mentorDialog
    .getByRole("button", { name: "Mentor", exact: true })
    .click();
  await page.getByRole("option", { name: /Class mentor/ }).click();
  await mentorDialog
    .getByRole("button", { name: "Save assignment", exact: true })
    .click();
  await section("mentor")
    .getByText("Class mentor", { exact: true })
    .last()
    .waitFor();
  assert.equal(mentorWrites, 1);
  checks.push(
    "Draft setup stays neutral, missing sections expand, period/mentor actions use existing dialogs and saved data refreshes",
  );

  await page.getByRole("button", { name: /^Foundation Configured/ }).click();
  await page
    .getByRole("heading", { name: "Foundation Configured", exact: true })
    .waitFor();
  assert.match(
    page.url(),
    /\/classes\/2\/settings\?courseId=2&search=Foundation$/,
  );
  assert.equal(await toggle("period").getAttribute("aria-expanded"), "false");
  assert.equal(await toggle("sessions").getAttribute("aria-expanded"), "true");
  await page.goBack();
  await page
    .getByRole("heading", { name: "Foundation Draft", exact: true })
    .waitFor();
  assert.match(
    page.url(),
    /\/classes\/1\/settings\?courseId=2&search=Foundation$/,
  );
  await page
    .getByRole("textbox", { name: "Search classes", exact: true })
    .fill("does-not-match");
  await page
    .getByText(
      "The selected class is outside this page or filter. Its workspace remains open.",
      { exact: true },
    )
    .waitFor();
  await page
    .getByRole("heading", { name: "Foundation Draft", exact: true })
    .waitFor();
  checks.push(
    "Switching classes preserves tab/search/course scope; browser Back works and filtered-out selection remains explicit",
  );

  await page.goto(origin + "/coordinator/classes/1/students");
  const directory = page.getByRole("region", {
    name: "Class directory",
    exact: true,
  });
  const notice = directory.getByRole("status", {
    name: "Selected class visibility",
    exact: true,
  });
  const outsideMessage =
    "The selected class is outside this page or filter. Its workspace remains open.";
  await directory
    .getByRole("button", { name: "Next page", exact: true })
    .waitFor();
  assert.equal(await directory.locator("button button").count(), 0);
  const warningBadge = directory
    .getByRole("listitem")
    .filter({ hasText: "Navigator class 9" })
    .getByRole("button", { name: /^Setup needs review:/ });
  const beforeWarning = page.url();
  await warningBadge.click();
  await directory.getByRole("tooltip").waitFor();
  assert.equal(
    page.url(),
    beforeWarning,
    "Inspecting a warning must not select its class",
  );
  await warningBadge.press("Escape");
  await directory.getByRole("tooltip").waitFor({ state: "hidden" });
  delayDirectory = true;
  await directory
    .getByRole("button", { name: "Next page", exact: true })
    .click();
  await notice
    .getByText(
      "Updating the class list. The selected workspace remains open.",
      { exact: true },
    )
    .waitFor();
  await notice.getByText(outsideMessage, { exact: true }).waitFor();
  assert.match(page.url(), /\/classes\/1\/students\?page=2$/);
  await header
    .getByRole("heading", { name: "Foundation Draft", exact: true })
    .waitFor();
  await directory.getByRole("button", { name: /^Navigator class 11/ }).click();
  await header
    .getByRole("heading", { name: "Navigator class 11", exact: true })
    .waitFor();
  assert.equal(await notice.count(), 0);
  await directory
    .getByRole("button", { name: "Previous page", exact: true })
    .click();
  await notice.getByText(outsideMessage, { exact: true }).waitFor();
  await directory.getByRole("button", { name: /^Navigator class 10/ }).focus();
  const noticeBox = await notice.boundingBox();
  const directoryBox = await directory.boundingBox();
  assert(
    noticeBox.y >= directoryBox.y &&
      noticeBox.y + noticeBox.height <= directoryBox.y + directoryBox.height,
  );
  await page.reload();
  await notice.getByText(outsideMessage, { exact: true }).waitFor();
  await header
    .getByRole("heading", { name: "Navigator class 11", exact: true })
    .waitFor();
  await page.goBack();
  await header
    .getByRole("heading", { name: "Foundation Draft", exact: true })
    .waitFor();
  delayDirectory = false;
  failDirectory = true;
  await directory
    .getByRole("textbox", { name: "Search classes", exact: true })
    .fill("directory-failure");
  await notice
    .getByText(
      "The class list could not be loaded. The selected workspace remains open.",
      { exact: true },
    )
    .waitFor();
  failDirectory = false;
  await directory
    .getByRole("button", { name: "Try again", exact: true })
    .click();
  await notice.getByText(outsideMessage, { exact: true }).waitFor();
  await directory
    .getByRole("textbox", { name: "Search classes", exact: true })
    .fill("");
  await notice.waitFor({ state: "hidden" });
  checks.push(
    "Directory paging, loading, scrolling, reload, Back and failed-list retry retain the selected class/tab and show only confirmed membership notices",
  );

  await page.goto(origin + "/coordinator/classes/2/setup?courseId=2#sessions");
  await page.waitForURL("**/classes/2/settings?courseId=2#sessions");
  assert.equal(await toggle("sessions").getAttribute("aria-expanded"), "true");
  await nav().getByRole("button", { name: "Overview", exact: true }).click();
  await page
    .getByRole("button", { name: "Review & generate sessions", exact: true })
    .click();
  await page
    .getByRole("dialog", {
      name: "Generate sessions from recurring schedule",
      exact: true,
    })
    .waitFor();
  assert.match(page.url(), /\/settings\?courseId=2#generate$/);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  checks.push(
    "Legacy Setup links normalize to Settings with query/hash; next-step CTA opens saved-plan generation review",
  );

  await page.goto(origin + "/coordinator/classes/3");
  const progress = page.getByRole("region", { name: "Delivery progress" });
  await progress.waitFor();
  assert.equal(
    await progress.getByRole("progressbar").getAttribute("aria-valuenow"),
    "50",
  );
  assert.match(
    await page.getByRole("region", { name: "Next session" }).innerText(),
    /Covering mentor/,
  );
  if (process.env.HELIX_CLASS_CAPTURE)
    await page.screenshot({
      path: `${process.env.HELIX_CLASS_CAPTURE}-overview.png`,
    });
  await nav().getByRole("button", { name: "Settings", exact: true }).click();
  for (const id of ["period", "mentor", "schedule", "sessions"])
    assert.equal(await toggle(id).getAttribute("aria-expanded"), "false");
  await toggle("mentor").focus();
  await page.keyboard.press("Enter");
  await section("mentor")
    .getByText("Class-level reassignment is locked after teaching starts.", {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await section("mentor")
      .getByRole("button", { name: "Reassign", exact: true })
      .count(),
    0,
  );
  await toggle("schedule").click();
  await section("schedule")
    .getByText(
      "Teaching has started. The weekly template is locked; add or reschedule future sessions individually.",
      { exact: true },
    )
    .waitFor();
  await toggle("sessions").click();
  assert.equal(
    await section("sessions")
      .getByRole("button", { name: "Generate sessions", exact: true })
      .count(),
    0,
  );
  if (process.env.HELIX_CLASS_CAPTURE)
    await page.screenshot({
      path: `${process.env.HELIX_CLASS_CAPTURE}-settings.png`,
    });
  await section("mentor")
    .getByRole("button", {
      name: "Change an individual session instructor →",
      exact: true,
    })
    .click();
  await page.waitForURL("**/classes/3/sessions");
  checks.push(
    "Delivery Overview uses real session progress; Settings collapses completed configuration, supports keyboard and explains mentor, bulk and template locks",
  );

  await page.goto(origin + "/coordinator/classes/4");
  await page.getByRole("region", { name: "Class history overview" }).waitFor();
  assert.match(
    await page
      .getByRole("region", { name: "Class history overview" })
      .innerText(),
    /Scheduled end date/,
  );
  assert.equal(
    await header
      .getByRole("button", { name: "Edit class", exact: true })
      .count(),
    0,
  );
  await header
    .getByRole("button", { name: "More actions", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Archive class", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  await nav().getByRole("button", { name: "Settings", exact: true }).click();
  await toggle("mentor").click();
  assert.equal(
    await section("mentor")
      .getByRole("button", { name: /Reassign|Remove mentor/ })
      .count(),
    0,
  );
  await page.goto(origin + "/coordinator/classes/5/settings");
  await page
    .getByText(
      "The parent program is completed. Configuration is retained for reference.",
      { exact: true },
    )
    .waitFor();
  checks.push(
    "Finished/closed-parent classes use reference-only configuration and factual history labels, while completed-class Archive remains available",
  );

  await page.goto(origin + "/coordinator/classes/6");
  await page
    .getByRole("heading", { name: "Timetable prepared", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Configure weekly template", exact: true })
      .count(),
    0,
  );
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
    await nav().getByRole("button", { name: "Settings", exact: true }).click();
    await toggle("schedule").click();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
    await nav().getByRole("button", { name: "Overview", exact: true }).click();
  }
  checks.push(
    "Individual-session classes are not falsely blocked by missing templates; Overview/Settings fit laptop and mobile widths",
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(origin + "/coordinator/classes/3/sessions");
  const sessionRow = page
    .getByRole("listitem")
    .filter({ hasText: "Reading strategies" });
  await sessionRow.waitFor();
  assert(
    (await sessionRow.boundingBox()).height < 130,
    "Laptop session row should fit a compact two-line layout",
  );
  await sessionRow.getByRole("button", { name: /Actions for/ }).click();
  await page
    .getByRole("menuitem", { name: "Edit session / mentor", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  checks.push("Laptop rows stay compact without hiding session actions");

  await page.getByRole("button", { name: "More courses", exact: true }).click();
  await page
    .getByRole("button", { name: "Filter classes by course", exact: true })
    .click();
  await page
    .getByRole("option", {
      name: "Course option 22 · Hope English",
      exact: true,
    })
    .click();
  await page.getByText("No classes found", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Previous courses", exact: true })
    .click();
  await page.waitForFunction(() => {
    const trigger = document.querySelector(
      '[aria-label="Filter classes by course"]',
    );
    return trigger?.textContent?.includes("Course option 22 · Hope English");
  });
  await page.reload();
  await page.waitForFunction(() =>
    document
      .querySelector('[aria-label="Filter classes by course"]')
      ?.textContent?.includes("Course option 22 · Hope English"),
  );
  checks.push(
    "Selected Course name survives empty results, option paging and reloading a deep link",
  );
  assert.deepEqual(unexpectedWrites, []);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      { checks, pageErrors: errors, mentorWrites, unexpectedWrites },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    JSON.stringify(
      {
        url: page?.url(),
        body: await page
          ?.locator("body")
          .innerText()
          .then((text) => text.slice(0, 7000)),
        checks,
        errors,
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
