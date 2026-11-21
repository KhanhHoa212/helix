// Class page actions show at once while a slow server confirms them; a refusal rolls back.
// Intercepted APIs only: synthetic data, nothing is written anywhere.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url);
const origin = "http://127.0.0.1:4221";
const SERVER_DELAY_MS = 2000;
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4221",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: "ignore",
  },
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stamp = "2026-10-14T08:00:00Z";
const classes = Array.from({ length: 21 }, (_, i) => ({
  id: i + 1,
  name: `Class ${i + 1}`,
  courseId: 2,
  courseName: "Foundation English",
  programId: 1,
  programName: "Hope English",
  programStatus: "Active",
  courseStatus: "Active",
  status: "Upcoming",
  capacity: 30,
  mentorId: 7,
  mentorName: "Test Mentor",
  mentor: { id: 7, fullName: "Test Mentor", email: "mentor@example.test" },
  startDate: "2026-12-01",
  endDate: "2027-03-01",
  scheduleSlots: [],
  schedulePattern: null,
  activeEnrollmentsCount: 10,
  sessionsCount: 105,
  upcomingSessionsCount: 105,
  completedSessionsCount: 0,
  cancelledSessionsCount: 0,
  nonCancelledSessionsCount: 105,
  upcomingSessions: [],
  hasDeliveryStarted: false,
  canReassignMentor: true,
  canGenerateSessions: false,
  canRebuildSessions: false,
  canDeletePermanently: false,
  createdAt: stamp,
  updatedAt: stamp,
}));
const sessions = Array.from({ length: 105 }, (_, i) => ({
  id: i + 40,
  classId: 1,
  className: "Class 1",
  mentorId: 7,
  mentorName: "Test Mentor",
  title: `Reading session ${i + 1}`,
  sessionDate: "2026-12-01",
  startTime: "17:00:00",
  endTime: "18:00:00",
  status: "Upcoming",
  updatedAt: stamp,
}));
const materialFixtures = ["Pdf", "Docx", "Video", "Link"].map(
  (fileType, index) => ({
    id: index + 1,
    title:
      index === 0
        ? "Reading comprehension ".repeat(10).trim()
        : `Lesson ${fileType}`,
    description:
      "An accessible resource description that must remain readable on narrow workspaces. ".repeat(
        3,
      ),
    fileType,
    skillAreaId: 1,
    skillAreaName: "Reading",
    level: "Beginner",
    classId: 1,
    uploadedBy: 7,
    createdAt: stamp,
  }),
);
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

const assignment = (id, title, status) => ({
  id,
  classId: 1,
  className: "Class 1",
  title,
  instructions: "",
  skillAreaId: 1,
  skillAreaName: "Reading",
  deadline: "2026-12-20T10:00:00Z",
  maxScore: 10,
  status,
  isPastDue: false,
  allowLateSubmission: false,
  latePenaltyPercent: 0,
  allowResubmission: false,
  maxResubmissionCount: 0,
  maxSubmissionFiles: 1,
  createdAt: stamp,
  updatedAt: stamp,
  sessionId: null,
  submissionCount: 0,
  pendingGradingCount: 0,
  hasInteractiveExercise: false,
});
const state = {
  assignments: [
    assignment(11, "Essay to delete", "Draft"),
    assignment(12, "Quiz to publish", "Draft"),
    assignment(13, "Refused publish", "Draft"),
  ],
  materials: materialFixtures.map((m) => ({
    ...m,
    isAttachedToClass: false,
    updatedAt: stamp,
  })),
  log: [],
};

let browser;
const errors = [];
async function open(route) {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await page.route("https://fonts.googleapis.com/**", (r) =>
    r.fulfill({ contentType: "text/css", body: "" }),
  );
  await page.route("**/api/**", async (r) => {
    const url = new URL(r.request().url());
    const endpoint = url.pathname;
    const method = r.request().method();
    if (!endpoint.startsWith("/api/")) return r.continue();
    if (endpoint.startsWith("/api/hubs")) return r.abort();
    if (endpoint === "/api/auth/refresh")
      return r.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 7,
            role: "Mentor",
            status: "Active",
            fullName: "Class Review",
            email: "review@example.test",
          },
        },
      });
    if (endpoint.endsWith("unread-count"))
      return r.fulfill({ json: { count: 0 } });
    if (endpoint === "/api/classes")
      return r.fulfill({ json: paged(classes, url) });
    if (/^\/api\/classes\/\d+$/.test(endpoint))
      return r.fulfill({ json: classes[0] });
    if (endpoint === "/api/skillareas")
      return r.fulfill({ json: [{ id: 1, name: "Reading" }] });
    if (endpoint === "/api/sessions")
      return r.fulfill({ json: paged(sessions, url) });
    // Slow writes: the page must not wait for these.
    let m = endpoint.match(/^\/api\/assignments\/(\d+)(?:\/(publish|close))?$/);
    if (m && method !== "GET") {
      const id = Number(m[1]);
      state.log.push({ method, endpoint });
      await sleep(SERVER_DELAY_MS);
      if (id === 13)
        return r.fulfill({
          status: 409,
          json: { message: "This assignment changed. Reload and try again." },
        });
      if (method === "DELETE") {
        state.assignments = state.assignments.filter((a) => a.id !== id);
        return r.fulfill({ status: 204, body: "" });
      }
      const row = state.assignments.find((a) => a.id === id);
      row.status = m[2] === "publish" ? "Published" : "Closed";
      row.updatedAt = new Date().toISOString();
      return r.fulfill({ json: row });
    }
    if (endpoint === "/api/assignments")
      return r.fulfill({ json: paged(state.assignments, url) });
    m = endpoint.match(/^\/api\/materials\/(\d+)$/);
    if (m && method === "DELETE") {
      state.log.push({ method, endpoint });
      await sleep(SERVER_DELAY_MS);
      state.materials = state.materials.filter((x) => x.id !== Number(m[1]));
      return r.fulfill({ status: 204, body: "" });
    }
    if (endpoint === "/api/materials")
      return r.fulfill({ json: paged(state.materials, url) });
    return r.fulfill({ json: paged([], url) });
  });
  await page.goto(origin + route);
  return page;
}

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error("Vite did not start");
}

/** Milliseconds from the action until `check` holds; fails if it needs the server. */
async function timeUntil(page, act, check) {
  const start = Date.now();
  await act();
  await page
    .waitForFunction(check, null, { timeout: SERVER_DELAY_MS - 300 })
    .catch(async (error) => {
      console.error((await page.locator("body").innerText()).slice(0, 3000));
      throw error;
    });
  return Date.now() - start;
}

// The "More options" button in the smallest element that shows `title`.
const menuFor = (page, title) => {
  const box = `.//*[contains(., "${title}")][.//button[@aria-label="More options"]]`;
  return page
    .locator(
      `xpath=//*[contains(., "${title}")][.//button[@aria-label="More options"]][not(${box})]`,
    )
    .getByRole("button", { name: "More options" });
};

const dump = async (page) =>
  console.log(
    await page
      .locator("button")
      .evaluateAll((b) =>
        b
          .map((x) => x.getAttribute("aria-label") || x.innerText)
          .filter(Boolean),
      ),
  );

try {
  await waitForVite();
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });

  const page = await open("/mentor/classes/1?view=assignments");
  await page
    .getByText("Essay to delete")
    .first()
    .waitFor({ timeout: 90000 })
    .catch(async (error) => {
      console.error(
        page.url(),
        errors,
        (await page.locator("body").innerText()).slice(0, 1500),
      );
      throw error;
    });
  if (process.env.DUMP) await dump(page);
  const rowMenu = (title) => menuFor(page, title);

  // Delete: the row leaves at once, long before the server answers.
  await rowMenu("Essay to delete").click();
  await page.getByRole("menuitem", { name: /delete/i }).click();
  const deleteMs = await timeUntil(
    page,
    () =>
      page
        .getByRole("dialog")
        .getByRole("button", { name: /^delete/i })
        .click(),
    () => !document.body.innerText.includes("Essay to delete"),
  );

  // Publish: the status changes at once.
  await rowMenu("Quiz to publish").click();
  const publishMs = await timeUntil(
    page,
    () => page.getByRole("menuitem", { name: /publish/i }).click(),
    () => /Published\s+Quiz to publish/.test(document.body.innerText),
  );

  // Refusal: shown at once, then back to Draft with the server's message.
  await rowMenu("Refused publish").click();
  await page.getByRole("menuitem", { name: /publish/i }).click();
  await page
    .getByText("This assignment changed")
    .first()
    .waitFor({ timeout: SERVER_DELAY_MS + 3000 });
  const refusedRow = await page.locator("body").innerText();
  assert.match(
    refusedRow,
    /Draft\s+Refused publish/,
    "refused publish was not rolled back",
  );
  await page.close();

  // Class materials: delete leaves at once and stays gone.
  const materials = await open("/mentor/classes/1?view=materials");
  await materials.getByText("Lesson Docx").first().waitFor({ timeout: 90000 });
  if (process.env.DUMP) await dump(materials);
  if (process.env.SHOT)
    await materials.locator("table").screenshot({ path: process.env.SHOT });
  await materials
    .getByRole("button", { name: "Delete Lesson Docx", exact: true })
    .click();
  const materialMs = await timeUntil(
    materials,
    () =>
      materials
        .getByRole("dialog")
        .getByRole("button", { name: /^delete/i })
        .click(),
    () => !document.body.innerText.includes("Lesson Docx"),
  );
  await sleep(SERVER_DELAY_MS + 500);
  assert.equal(
    await materials.getByText("Lesson Docx").count(),
    0,
    "deleted material came back",
  );

  assert.deepEqual(errors, []);
  console.log({
    deleteMs,
    publishMs,
    materialMs,
    serverDelayMs: SERVER_DELAY_MS,
    writes: state.log.length,
  });
} finally {
  await browser?.close();
  vite.kill();
}
