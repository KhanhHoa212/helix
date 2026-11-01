// Synthetic API regression: no database or cloud writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const origin = "http://127.0.0.1:4194";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4194",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;
try {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Wait for local Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [375, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 950 },
      timezoneId: "America/New_York",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let fail = false,
      writes = 0;
    let conflict = false;
    let forceLocked = false;
    let deadline = "2026-10-07T17:00:00Z";
    let serverNow = "2026-10-07T02:00:00Z";
    let startsAt = "2026-10-07T02:00:00Z";
    const saved = new Map();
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
              role: "Mentor",
              status: "Active",
              fullName: "Test",
              email: "test@example.invalid",
            },
          },
        });
      const session = {
        id: 901,
        mentorId: 2,
        classId: 1,
        className: "Test class",
        sessionDate: "2026-10-07",
        startTime: "09:00",
        endTime: "10:00",
        status: "Upcoming",
      };
      if (url.pathname === "/api/sessions/901")
        return route.fulfill({ json: session });
      const classItem = {
        id: 1,
        name: "Test class",
        mentorId: 2,
        courseId: 1,
        courseName: "English",
        status: "InProgress",
        capacity: 30,
        activeEnrollmentsCount: 121,
      };
      if (url.pathname === "/api/classes/1")
        return route.fulfill({ json: classItem });
      if (url.pathname === "/api/classes")
        return route.fulfill({
          json: {
            items: [classItem],
            totalCount: 1,
            pageNumber: 1,
            pageSize: 20,
            totalPages: 1,
          },
        });
      if (url.pathname === "/api/sessions")
        return route.fulfill({
          json: {
            items: [session],
            totalCount: 1,
            pageNumber: 1,
            pageSize: 20,
            totalPages: 1,
          },
        });
      if (url.pathname.startsWith("/api/attendance/")) {
        if (request.method() === "PUT") {
          writes++;
          if (conflict)
            return route.fulfill({
              status: 409,
              json: { message: "Attendance changed. Refresh and try again." },
            });
          const id = Number(url.pathname.split("/").at(-1));
          const row = {
            id,
            sessionId: 901,
            studentId: id,
            studentName: `Student ${id}`,
            ...request.postDataJSON(),
            isRecorded: true,
            isLocked: false,
            updatedAt: "2026-10-07T01:00:00Z",
          };
          saved.set(id, row);
          await new Promise((resolve) => setTimeout(resolve, 150));
          return route.fulfill({ json: row });
        }
        if (fail)
          return route.fulfill({
            status: 500,
            json: { message: "Roster unavailable" },
          });
        const number = Number(url.searchParams.get("pageNumber") || 1);
        const items = Array.from({ length: 20 }, (_, i) => {
          const id = (number - 1) * 20 + i + 1;
          return {
            ...(saved.get(id) || {
              sessionId: 901,
              studentId: id,
              studentName: `Student ${id}`,
              status: "Absent",
              isRecorded: false,
              isLocked: false,
              updatedAt: null,
              note: null,
            }),
            serverNow,
            editableFrom: startsAt,
            editableUntil: deadline,
            isLocked:
              forceLocked ||
              Date.parse(serverNow) < Date.parse(startsAt) ||
              Date.parse(serverNow) >= Date.parse(deadline),
          };
        });
        return route.fulfill({
          json: {
            items,
            totalCount: 121,
            pageNumber: number,
            pageSize: 20,
            totalPages: 7,
          },
        });
      }
      return route.fulfill({ json: [] });
    });
    await page.goto(`${origin}/mentor/attendance/901`);
    await page.waitForURL(
      `${origin}/mentor/classes/1/sessions/901?view=session&tab=students`,
    );
    assert.equal(
      await page
        .getByRole("combobox", { name: "Session", exact: true })
        .count(),
      0,
      "The retired session dropdown must not return",
    );
    assert.equal(
      await page
        .getByRole("button", { name: /^Mark .* (Late|Excused)$/ })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Mark Student 1 Absent", exact: true })
      .click();
    await page
      .getByText("Attendance saved for Student 1.", { exact: true })
      .waitFor();
    assert.equal(writes, 1);
    assert.equal(saved.get(1).status, "Absent");
    const firstRow = page
      .getByRole("row")
      .filter({ has: page.getByText("Student 1", { exact: true }) });
    if (width === 375) {
      for (const status of ["Present", "Absent"]) {
        const box = await firstRow
          .getByRole("button", {
            name: `Mark Student 1 ${status}`,
            exact: true,
          })
          .boundingBox();
        assert.ok(
          box && box.x >= 0 && box.x + box.width <= width,
          "Attendance actions must remain visible without horizontal scrolling",
        );
      }
    }
    await firstRow.getByRole("button", { name: "Note", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Note (optional)" })
      .fill("Arrived with parent");
    await page.getByRole("button", { name: "Save note", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(saved.get(1).note, "Arrived with parent");
    if (width === 768) {
      await firstRow.getByRole("button", { name: "Note", exact: true }).click();
      const draft = "Draft survives a background roster load error";
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("textbox", { name: "Note (optional)" })
        .fill(draft);
      fail = true;
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await dialog
        .getByText("Roster unavailable", { exact: true })
        .waitFor({ timeout: 10000 });
      assert.equal(
        await dialog
          .getByRole("button", { name: "Save note", exact: true })
          .isDisabled(),
        true,
      );
      assert.equal(
        await dialog
          .getByRole("textbox", { name: "Note (optional)" })
          .inputValue(),
        draft,
      );
      fail = false;
      await dialog
        .getByRole("button", { name: "Try again", exact: true })
        .click();
      await dialog
        .getByRole("button", { name: "Save note", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(saved.get(1).note, draft);
    }
    // A stale note must be recoverable without closing the dialog or losing the draft.
    await firstRow.getByRole("button", { name: "Note", exact: true }).click();
    const noteDraft = "Keep this draft after another tab changes attendance";
    await page
      .getByRole("textbox", { name: "Note (optional)" })
      .fill(noteDraft);
    saved.set(1, {
      ...saved.get(1),
      status: "Present",
      note: "Latest note from another tab",
      updatedAt: "2026-10-07T01:01:00Z",
    });
    conflict = true;
    if (width === 768) fail = true;
    await page.getByRole("button", { name: "Save note", exact: true }).click();
    const reviewLatest = page.getByRole("button", {
      name: "Review latest attendance",
      exact: true,
    });
    await reviewLatest.waitFor({ timeout: 3000 });
    if (width === 768) {
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Roster unavailable", { exact: true }).waitFor();
      assert.equal(await reviewLatest.isDisabled(), true);
      assert.equal(
        await dialog
          .getByRole("textbox", { name: "Note (optional)" })
          .inputValue(),
        noteDraft,
      );
      fail = false;
      await dialog
        .getByRole("button", { name: "Try again", exact: true })
        .click();
    }
    assert.equal(
      await page.getByRole("textbox", { name: "Note (optional)" }).inputValue(),
      noteDraft,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Save note", exact: true })
        .isDisabled(),
      true,
    );
    await reviewLatest.click();
    await page
      .getByRole("dialog")
      .getByText("Current Status: Present", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("textbox", { name: "Note (optional)" }).inputValue(),
      noteDraft,
    );
    conflict = false;
    await page.getByRole("button", { name: "Save note", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(
      saved.get(1).status,
      "Present",
      "Saving the note must preserve the latest status",
    );
    assert.equal(saved.get(1).note, noteDraft);
    assert.equal(
      saved.get(1).expectedUpdatedAt,
      "2026-10-07T01:01:00Z",
      "Recovery must use the latest concurrency version",
    );
    if (width === 1440) {
      await firstRow.getByRole("button", { name: "Note", exact: true }).click();
      await page
        .getByRole("textbox", { name: "Note (optional)" })
        .fill("Draft retained after the session is locked");
      forceLocked = true;
      conflict = true;
      await page
        .getByRole("button", { name: "Save note", exact: true })
        .click();
      await reviewLatest.click();
      await page
        .getByRole("dialog")
        .getByText(/Attendance locked/)
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Save note", exact: true })
          .isDisabled(),
        true,
      );
      assert.equal(
        await page
          .getByRole("textbox", { name: "Note (optional)" })
          .inputValue(),
        "Draft retained after the session is locked",
      );
      await page.screenshot({
        path: join(tmpdir(), "helix-attendance-note-locked.png"),
        fullPage: true,
      });
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      forceLocked = false;
      conflict = false;
      await page.reload();
    }
    // Restore Absent for the existing reload assertion below.
    await page
      .getByRole("button", { name: "Mark Student 1 Absent", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Mark Student 1 Absent", exact: true })
      .waitFor({ state: "visible" });
    await page.waitForFunction(
      () =>
        document
          .querySelector('button[aria-label="Mark Student 1 Absent"]')
          ?.getAttribute("aria-pressed") === "true",
    );
    await page.screenshot({
      path: join(tmpdir(), `helix-attendance-${width}.png`),
      fullPage: true,
    });
    await page.reload();
    await page
      .getByRole("button", { name: "Mark Student 1 Absent", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Mark Student 1 Absent", exact: true })
        .isDisabled(),
      true,
    );
    await page
      .getByRole("navigation", { name: "Pagination", exact: true })
      .getByRole("button", { name: "Next page", exact: true })
      .click();
    await page.getByText("Student 21", { exact: true }).waitFor();
    conflict = true;
    await page
      .getByRole("button", { name: "Mark Student 21 Present", exact: true })
      .click();
    await page
      .getByText("Attendance changed. Refresh and try again.", { exact: true })
      .waitFor();
    assert.equal(saved.has(21), false);
    conflict = false;
    await page
      .getByRole("button", { name: "Mark Student 21 Present", exact: true })
      .click();
    await page
      .getByText("Attendance saved for Student 21.", { exact: true })
      .waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      false,
    );
    // Opening follows server time, not the browser's timezone or clock.
    serverNow = "2026-10-07T01:59:59Z";
    startsAt = "2026-10-07T02:00:00Z";
    await page.reload();
    await page
      .getByText("Opens at session start", { exact: true })
      .first()
      .waitFor();
    // The next server response represents the slot starting while this page is open.
    serverNow = "2026-10-07T02:00:00Z";
    await page
      .getByRole("button", { name: "Mark Student 1 Present", exact: true })
      .waitFor();
    // The browser clock is irrelevant: the deadline is relative to server time.
    serverNow = "2026-10-07T16:59:58Z";
    deadline = "2026-10-07T17:00:00Z";
    await page.reload();
    await page
      .getByRole("button", { name: "Mark Student 1 Present", exact: true })
      .waitFor();
    await page
      .getByRole("row")
      .filter({ has: page.getByText("Student 1", { exact: true }) })
      .getByRole("button", { name: "Note", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "Note (optional)" })
      .fill("Unsaved midnight draft");
    await page
      .getByRole("dialog")
      .getByText(/Attendance locked/)
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Save note", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(
      await page.getByRole("textbox", { name: "Note (optional)" }).inputValue(),
      "Unsaved midnight draft",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await page
      .getByText("Attendance locked", { exact: true })
      .first()
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Mark Student 1 Present", exact: true })
        .count(),
      0,
    );
    fail = true;
    await page.reload();
    await page.getByText("Roster unavailable", { exact: true }).waitFor();
    assert.equal(
      await page.getByText("No students enrolled yet", { exact: true }).count(),
      0,
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "PASS: deep link, confirmed Absent, note draft recovery with latest status/version, recovery GET error/retry, note locking, pagination, conflict/retry, midnight locking, timezone and overflow at 375/768/1440 (mock API).",
  );
} finally {
  await browser?.close();
  server.kill();
}
