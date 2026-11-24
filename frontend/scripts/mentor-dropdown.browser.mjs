import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

// Synthetic transport only: the real "reassign mentor" dialog with the shared dropdown. Mentors with very long names must not
// push the dialog wider, the open list must show above the dialog overlay, stay inside the dialog's width, and be usable by keyboard.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4198";
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4198",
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
const errors = [];
const requests = [];
let browser;
const stamp = "2026-10-13T00:00:00Z";
const longName =
  "Nguyễn Thị Phương Anh Thùy Linh Trần Hoàng Bảo Ngọc Lê Minh Khôi Nguyên Vĩnh Phúc";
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
  name: "B1 _ Class 1",
  capacity: 30,
  status: "Upcoming",
  mentor: { id: 1, fullName: "Old Mentor", name: "Old Mentor" },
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
const mentors = [
  {
    id: 2,
    name: "Short",
    fullName: "Short Name",
    assignedClassesCount: 1,
    isAvailable: true,
  },
  {
    id: 3,
    name: longName,
    fullName: longName,
    assignedClassesCount: 4,
    isAvailable: true,
  },
  {
    id: 4,
    name: "Busy Mentor",
    fullName: "Busy Mentor " + longName,
    assignedClassesCount: 2,
    isAvailable: false,
    unavailableReason:
      "Schedule conflict with another class on Monday and Wednesday evening " +
      longName,
  },
];
const paged = (items) => ({
  items,
  pageNumber: 1,
  pageSize: 20,
  totalCount: items.length,
  totalPages: 1,
});

async function open(width, home = "/coordinator/classes/5/mentor") {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width, height: 900 },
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
    if (!endpoint.startsWith("/api/")) return route.continue();
    requests.push(`${req.method()} ${endpoint}`);
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "mentor-fixture",
          user: {
            id: 99,
            fullName: "Test User",
            email: "review@example.test",
            role: "Coordinator",
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/courses")
      return route.fulfill({
        json: paged([
          {
            id: 11,
            name: longCourse,
            status: "Active",
            programId: 1,
            level: "Beginner",
          },
          {
            id: 12,
            name: "Short course",
            status: "Active",
            programId: 1,
            level: "Beginner",
          },
        ]),
      });
    if (endpoint === "/api/classes/available-mentors")
      return route.fulfill({ json: mentors });
    if (endpoint === "/api/classes/5/assign-mentor") {
      requests.push("BODY " + req.postData());
      return route.fulfill({ json: { success: true } });
    }
    if (endpoint === "/api/classes/5")
      return route.fulfill({ json: classDetail });
    if (endpoint.includes("unread"))
      return route.fulfill({ json: { count: 0, unreadCount: 0 } });
    return route.fulfill({ json: paged([]) });
  });
  await page.goto(`${origin}${home}`);
  return page;
}
const longCourse =
  "English Foundation A1 · Hope English Learning and Intelligent eXperience Beginner Program 2026";
const check = (name) => checks.push(name);

// The "Create class" dialog: every dropdown stays inside its own column however long the text is.
async function createDialog(width) {
  const page = await open(width, "/coordinator/classes");
  await page
    .getByRole("button", { name: "New class", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: "Create class" })
    .waitFor({ timeout: 15000 });
  const courseButton = dialog.getByRole("button", {
    name: "Course",
    exact: true,
  });
  const mentorButton = dialog.getByRole("button", {
    name: "Mentor",
    exact: true,
  });
  const statusButton = dialog.getByRole("textbox", { name: /Class name/ });
  await courseButton.click();
  await page.getByRole("option", { name: /English Foundation/ }).click();
  await mentorButton.click();
  await page
    .getByRole("option", { name: new RegExp(longName.slice(0, 20)) })
    .first()
    .click();
  const boxes = {
    dialog: await dialog.boundingBox(),
    course: await courseButton.boundingBox(),
    mentor: await mentorButton.boundingBox(),
  };
  for (const [name, box] of Object.entries({
    course: boxes.course,
    mentor: boxes.mentor,
  }))
    assert.ok(
      box.x + box.width <= boxes.dialog.x + boxes.dialog.width - 8,
      `${width}px: the ${name} field leaves the dialog`,
    );
  // The mentor field must not run over the field beside it (status is not shown when creating, so compare with the column).
  const overlap = await page.evaluate(() => {
    const fields = [
      ...document.querySelectorAll(
        '[role="dialog"] button[aria-haspopup="listbox"]',
      ),
    ];
    return fields.some((a, i) =>
      fields.some((b, j) => {
        if (i >= j) return false;
        const r = a.getBoundingClientRect(),
          q = b.getBoundingClientRect();
        return (
          r.left < q.right &&
          q.left < r.right &&
          r.top < q.bottom &&
          q.top < r.bottom
        );
      }),
    );
  });
  assert.equal(overlap, false, `${width}px: two dropdowns overlap`);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    `${width}px: horizontal page scroll`,
  );
  void statusButton;
  await page.close();
  check(
    `${width}px: Create class keeps long course and mentor names inside their fields`,
  );
}

async function exercise(width) {
  const page = await open(width);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("heading", { name: "Reassign mentor" })
    .waitFor({ timeout: 15000 });
  const trigger = dialog.getByRole("button", { name: "Mentor", exact: true });
  await trigger.waitFor();
  const before = await dialog.boundingBox();

  await trigger.click();
  const list = page.getByRole("listbox");
  await list.waitFor();
  const listBox = await list.boundingBox();
  const dialogBox = await dialog.boundingBox();
  const triggerBox = await trigger.boundingBox();
  assert.ok(
    listBox.width <= triggerBox.width + 1,
    `${width}px: list (${listBox.width}) wider than its field (${triggerBox.width})`,
  );
  assert.ok(
    listBox.x >= dialogBox.x - 1 &&
      listBox.x + listBox.width <= dialogBox.x + dialogBox.width + 1,
    `${width}px: list leaves the dialog`,
  );
  // The list must be what is on top at its own position, not hidden behind the modal overlay.
  const onTop = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('[role="listbox"]') !== null,
    { x: listBox.x + 20, y: listBox.y + 12 },
  );
  assert.equal(onTop, true, `${width}px: the list is hidden behind the dialog`);
  check(
    `${width}px: the open list is visible above the dialog and no wider than its field`,
  );

  // Long labels stay on one line with an ellipsis; the full text is available as a tooltip.
  const long = list
    .getByRole("option", { name: new RegExp(longName.slice(0, 20)) })
    .first();
  const overflow = await long.evaluate((el) => {
    const span = el.querySelector("span");
    return {
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      title: span?.getAttribute("title"),
    };
  });
  assert.ok(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `${width}px: an option overflows its row`,
  );
  assert.ok(
    overflow.title?.includes(longName),
    `${width}px: the full name is not available as a tooltip`,
  );
  check(
    `${width}px: long mentor names are truncated inside the row with the full name as a tooltip`,
  );

  // An unavailable mentor cannot be chosen.
  assert.equal(
    await list.getByRole("option", { name: /Busy Mentor/ }).isDisabled(),
    true,
  );

  // Keyboard: Escape closes the list but not the dialog.
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  assert.equal(
    await dialog.isVisible(),
    true,
    `${width}px: Escape closed the whole dialog`,
  );
  check(`${width}px: Escape closes only the list, not the dialog`);

  // Choose the long-named mentor: the field truncates, the dialog keeps its size.
  await trigger.click();
  await list
    .getByRole("option", { name: new RegExp(longName.slice(0, 20)) })
    .first()
    .click();
  const after = await dialog.boundingBox();
  assert.equal(
    Math.round(after.width),
    Math.round(before.width),
    `${width}px: the dialog changed width after choosing`,
  );
  const fieldOverflow = await trigger.evaluate((el) => ({
    client: el.clientWidth,
    scroll: el.scrollWidth,
  }));
  assert.ok(
    fieldOverflow.scroll <= fieldOverflow.client + 1,
    `${width}px: the chosen name overflows the field`,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
    `${width}px: horizontal page scroll`,
  );
  check(
    `${width}px: choosing a long name keeps the dialog and page the same width`,
  );

  // Save sends the chosen mentor.
  const saved = page.waitForResponse((response) =>
    response.url().endsWith("/api/classes/5/assign-mentor"),
  );
  await dialog
    .getByRole("button", { name: "Save assignment", exact: true })
    .click();
  await saved;
  assert.ok(
    requests.some((r) => r.startsWith("BODY") && r.includes('"mentorId":3')),
    `${width}px: wrong mentor sent`,
  );
  await page.close();
  check(`${width}px: saving sends the chosen mentor`);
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
  await exercise(1440);
  await exercise(390);
  await createDialog(1440);
  await createDialog(390);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks }, null, 2));
} finally {
  await browser?.close();
  vite.kill();
}
