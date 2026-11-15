// Browser contract/interaction regression with synthetic API responses, not a live-DB test.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const origin = "http://127.0.0.1:4195";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4195",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
const paged = (
  items,
  totalCount = items.length,
  pageNumber = 1,
  pageSize = 20,
) => ({
  items,
  totalCount,
  pageNumber,
  pageSize,
  totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
});
let browser;
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Vite startup. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    const page = await browser.newPage({
      viewport: { width, height: 950 },
      timezoneId: "America/New_York",
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let lastPolicyInput = null;
    let sessionError = false,
      sessionLookupError = false,
      summaryError = false,
      conflict = false,
      writes = 0,
      role = "Mentor";
    let policy = {
      courseId: 1,
      courseName: "English",
      maxAbsences: 2,
      updatedAt: "2026-10-13T10:00:00Z",
    };
    const classItem = {
      id: 1,
      courseId: 1,
      name: "Test class",
      mentorId: 2,
      status: "InProgress",
      courseName: "English",
      capacity: 30,
      activeEnrollmentsCount: 1,
    };
    const session = {
      id: 901,
      classId: 1,
      className: "Test class",
      mentorId: 2,
      sessionDate: "2026-10-13",
      startTime: "17:00",
      endTime: "18:00",
      status: "Upcoming",
      title: "Attendance test",
    };
    let attendance = {
      sessionId: 901,
      studentId: 3,
      studentName: "Student 1",
      status: "Absent",
      isRecorded: false,
      isLocked: false,
      updatedAt: null,
      serverNow: "2026-10-13T10:00:00Z",
      editableFrom: "2026-10-13T10:00:00Z",
      editableUntil: "2026-10-13T17:00:00Z",
    };
    await page.route("**/api/**", async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/auth/refresh")
        return route.fulfill({
          json: {
            isAuthenticated: true,
            accessToken: "mock",
            user: {
              id: 2,
              role,
              status: "Active",
              fullName: "Test",
              email: "test@example.invalid",
            },
          },
        });
      if (url.pathname === "/api/classes") {
        const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
        const search = url.searchParams.get("search") || "";
        const classes = Array.from({ length: 25 }, (_, index) => ({
          ...classItem,
          id: index + 1,
          name: index === 0 ? "Test class" : `Class ${index + 1}`,
        })).filter((item) =>
          item.name.toLowerCase().includes(search.toLowerCase()),
        );
        return route.fulfill({
          json: paged(
            classes.slice((pageNumber - 1) * 20, pageNumber * 20),
            classes.length,
            pageNumber,
          ),
        });
      }
      if (url.pathname === "/api/classes/1")
        return route.fulfill({ json: classItem });
      if (url.pathname === "/api/sessions/901" && sessionLookupError)
        return route.fulfill({
          status: 503,
          json: { message: "Session lookup unavailable" },
        });
      if (url.pathname === "/api/sessions/901")
        return route.fulfill({ json: session });
      if (url.pathname === "/api/sessions") {
        if (sessionError)
          return route.fulfill({
            status: 500,
            json: { message: "Session service unavailable" },
          });
        return route.fulfill({
          json: paged(
            url.searchParams.get("status") === "Done" ? [] : [session],
            undefined,
            1,
            10,
          ),
        });
      }
      if (
        url.pathname === "/api/attendance/sessions/901/sheet" &&
        request.method() === "PUT"
      ) {
        attendance = {
          ...attendance,
          ...request.postDataJSON().marks[0],
          isRecorded: true,
          recordedBy: 2,
          recordedAt: "2026-10-13T10:01:00Z",
          id: 1,
          updatedAt: "2026-10-13T10:01:00Z",
        };
        return route.fulfill({ json: attendance });
      }
      if (url.pathname === "/api/attendance/sessions/901")
        return route.fulfill({ json: paged([attendance]) });
      if (url.pathname === "/api/attendance/classes/1/summary") {
        if (summaryError)
          return route.fulfill({
            status: 500,
            json: { message: "Summary unavailable" },
          });
        return route.fulfill({
          json: {
            classId: 1,
            className: "Test class",
            policy,
            students: paged([
              {
                studentId: 3,
                studentName: "Student 1",
                presentCount: 3,
                absentCount: 2,
                unrecordedCount: 1,
                legacyCount: 0,
                eligibleCount: 6,
                warning: "AtLimit",
              },
            ]),
          },
        });
      }
      if (url.pathname === "/api/courses/1")
        return route.fulfill({
          json: {
            id: 1,
            programId: 1,
            programName: "Test Program",
            programStatus: "Active",
            name: "English",
            status: "Active",
            level: "Beginner",
            classesCount: 1,
            classes: [classItem],
            readinessIssues: [],
            operationalClassesCount: 1,
            classesMissingMentorCount: 0,
            classesMissingScheduleCount: 0,
            activeEnrollmentsCount: 1,
            totalCapacity: 30,
            assignedMentorsCount: 1,
            scheduledClassesCount: 1,
          },
        });
      if (url.pathname === "/api/attendance/courses/1/policy") {
        if (request.method() === "PUT") {
          writes++;
          lastPolicyInput = request.postDataJSON();
          assert.equal(
            role,
            "Coordinator",
            "Mentor must never write the course policy through the UI",
          );
          if (conflict)
            return route.fulfill({
              status: 409,
              json: {
                message:
                  "The course attendance limit changed. Reload before saving.",
              },
            });
          const input = request.postDataJSON();
          assert.equal(input.expectedUpdatedAt, policy.updatedAt);
          policy = {
            ...policy,
            maxAbsences: input.maxAbsences,
            updatedAt: "2026-10-13T10:02:00Z",
          };
        }
        return route.fulfill({ json: policy });
      }
      return route.fulfill({ json: paged([]) });
    });
    const url = `${origin}/mentor/classes/1/sessions/901?view=session&tab=students`;
    await page.goto(`${origin}/mentor/attendance`);
    await page.waitForURL(`${origin}/mentor/classes`);
    await page
      .getByRole("heading", { name: "My Classes", exact: true })
      .waitFor();
    await page.goto(`${origin}/mentor/attendance/not-a-session`);
    await page.waitForURL(`${origin}/mentor/classes`);
    await page.goto(`${origin}/mentor`);
    await page
      .getByRole("heading", { name: "Quick actions", exact: true })
      .waitFor();
    assert.equal(
      await page.locator('a[href^="/mentor/attendance"]').count(),
      0,
      "Overview must not link to the retired page",
    );
    if (width === 375) {
      sessionLookupError = true;
      await page.goto(`${origin}/mentor/attendance/901`);
      await page
        .getByText("Session lookup unavailable", { exact: true })
        .waitFor();
      sessionLookupError = false;
      await page
        .getByRole("button", { name: "Try again", exact: true })
        .click();
      await page.waitForURL(url);
    }
    await page.goto(url);
    const present = page.getByRole("button", {
      name: "Present",
      exact: true,
    });
    await present.waitFor();
    const box = await present.boundingBox();
    assert.ok(
      box.y >= 0 && box.y + box.height <= 950,
      `Attendance must be reachable without collapsing slots at ${width}`,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await present.click();
    assert.equal(
      attendance.isRecorded,
      false,
      "A choice must remain a draft until Save",
    );
    await page
      .getByRole("button", { name: "Save attendance", exact: true })
      .click();
    await page
      .getByText("Attendance completed today", { exact: true })
      .waitFor();
    assert.equal(attendance.status, "Present");

    await page
      .getByRole("button", { name: "Student overview", exact: true })
      .click();
    await page.getByText("At absence limit", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: /^(?:Edit|Set) threshold$/, exact: true })
        .count(),
      0,
    );
    assert.equal(writes, 0);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: join(tmpdir(), `helix-attendance-overview-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
    await page
      .getByRole("button", { name: "This session", exact: true })
      .click();
    await present.waitFor();

    await page
      .getByRole("button", { name: /Test class/ })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Next classes", exact: true })
      .click();
    await page.getByText("Class 25", { exact: true }).waitFor();
    const search = page.getByRole("textbox", {
      name: "Search assigned classes",
      exact: true,
    });
    await search.fill("Class 25");
    await page.getByText("Assigned Classes (1)", { exact: true }).waitFor();
    await search.fill("not-a-class");
    await page.getByText("No matching classes.", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    assert.ok(
      await present.isVisible(),
      "Searching the switcher must not replace the active class",
    );

    if (width < 1024)
      await page
        .getByRole("button", { name: "Show session slots", exact: true })
        .click();
    await page.locator("#session-slots select").selectOption("Done");
    await page
      .getByText("No sessions match this status", { exact: true })
      .waitFor();
    if (width < 1024)
      await page
        .getByRole("button", { name: "Collapse slots", exact: true })
        .click();
    await page
      .getByRole("button", { name: "Clear status filter", exact: true })
      .click();
    await present.waitFor();
    sessionError = true;
    await page.reload();
    await page
      .getByText("Session service unavailable", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("heading", { name: /No session slots/ }).count(),
      0,
    );
    sessionError = false;
    await page.getByRole("button", { name: /Try again/i }).click();
    await present.waitFor();
    summaryError = true;
    await page
      .getByRole("button", { name: "Student overview", exact: true })
      .click();
    await page.getByText("Summary unavailable", { exact: true }).waitFor();
    summaryError = false;
    await page.getByRole("button", { name: /Try again/i }).click();
    await page.getByText("At absence limit", { exact: true }).waitFor();
    if (width === 375) {
      await page
        .getByRole("button", { name: "Open quick search", exact: true })
        .click();
      const quick = page.getByRole("textbox", {
        name: "Direct search",
        exact: true,
      });
      await quick.fill("attendance");
      const quickBox = await quick.boundingBox();
      assert.ok(quickBox.x >= 0 && quickBox.x + quickBox.width <= width);
      await page.keyboard.press("Escape");
    }

    role = "Coordinator";
    await page.goto(`${origin}/coordinator/courses/1`);
    await page.locator('[data-testid="course-inspector"]:visible').waitFor();
    assert.equal(
      await page.locator('[data-testid="course-inspector"]').count(),
      1,
      "Attendance policy must have one inspector/editor across breakpoints",
    );
    await page
      .getByRole("button", { name: /^(?:Edit|Set) threshold$/, exact: true })
      .click();
    const input = page.getByRole("spinbutton", {
      name: "Absence warning threshold",
      exact: true,
    });
    await input.fill("0");
    await page.screenshot({
      path: join(tmpdir(), `helix-course-absence-limit-${width}.png`),
      fullPage: false,
      animations: "disabled",
    });
    await page
      .getByRole("button", { name: "Save threshold", exact: true })
      .click();
    await page
      .getByText(
        "Absence warning threshold saved for every class in this course.",
        {
          exact: true,
        },
      )
      .waitFor();
    assert.equal(policy.maxAbsences, 0);
    await page
      .getByRole("button", { name: /^(?:Edit|Set) threshold$/, exact: true })
      .click();
    await input.fill("");
    await page
      .getByRole("button", { name: "Save threshold", exact: true })
      .click();
    await page
      .getByText("No absence warning threshold is configured.", { exact: true })
      .waitFor();
    assert.equal(policy.maxAbsences, null);
    await page
      .getByRole("button", { name: /^(?:Edit|Set) threshold$/, exact: true })
      .click();
    await input.fill("-1");
    assert.equal(
      await page
        .getByRole("button", { name: "Save threshold", exact: true })
        .isDisabled(),
      true,
    );
    await input.fill("7");
    const originalVersion = policy.updatedAt;
    policy = { ...policy, updatedAt: "2026-10-13T10:03:00Z" };
    conflict = true;
    await page
      .getByRole("button", { name: "Save threshold", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Your input is kept" })
      .waitFor();
    assert.equal(await input.inputValue(), "7");
    assert.equal(
      lastPolicyInput.expectedUpdatedAt,
      originalVersion,
      "An unsaved edit must keep the original policy version",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Save threshold", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(policy.maxAbsences, null);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    role = "Student";
    await page.goto(`${origin}/mentor/attendance/901`);
    await page.waitForURL(`${origin}/unauthorized`);
    await page.goto(`${origin}/student/sessions`);
    await page.waitForURL(`${origin}/student/timetable`);
    assert.deepEqual(errors, []);
    assert.equal(
      await page
        .getByText("Unexpected Application Error!", { exact: true })
        .count(),
      0,
    );
    await page.close();
    console.log(
      `PASS ${width}px: retired attendance redirects, dashboard link removal, role guard, workspace, class pages/search, empty/error/retry, Mentor read-only overview, Coordinator policy, legacy student timetable redirect (mock API).`,
    );
  }
} finally {
  await browser?.close();
  server.kill();
}
