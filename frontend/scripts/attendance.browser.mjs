// Whole-sheet interactions with isolated HTTP fixtures, no project DB writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const root = join(import.meta.dirname, ".."),
  origin = "http://127.0.0.1:4194";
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
const paged = (items, total = items.length, page = 1, size = 100) => ({
  items,
  totalCount: total,
  pageNumber: page,
  pageSize: size,
  totalPages: Math.ceil(total / size),
});
let browser, last;
try {
  await mkdir(join(root, "artifacts/bulk-attendance"), { recursive: true });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [375, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 950 },
      timezoneId: "America/New_York",
    });
    last = page;
    page.setDefaultTimeout(15000);
    await page.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    let fail = true,
      conflict = false,
      expired = false,
      automatic = false,
      beforeStart = false;
    const saved = new Map(),
      writes = [],
      errors = [],
      reads = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const session = {
      id: 901,
      mentorId: 2,
      classId: 1,
      className: "Roster fixture",
      mentorName: "Mentor",
      sessionDate: "2026-11-03",
      startTime: "07:00",
      endTime: "09:00",
      status: "Upcoming",
    };
    const group = {
      id: 1,
      name: "Roster fixture",
      mentorId: 2,
      status: "InProgress",
      capacity: 150,
      activeEnrollmentsCount: 103,
    };
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        p = url.pathname;
      if (!p.startsWith("/api/")) return route.continue();
      let json = paged([]);
      if (p === "/api/auth/refresh")
        json = {
          isAuthenticated: true,
          accessToken: "mock",
          user: { id: 2, role: "Mentor", status: "Active", fullName: "Mentor" },
        };
      else if (p === "/api/classes/1") json = group;
      else if (p === "/api/classes") json = paged([group]);
      else if (p === "/api/sessions/901") json = session;
      else if (p === "/api/sessions") json = paged([session]);
      else if (p === "/api/attendance/sessions/901/sheet") {
        const body = req.postDataJSON();
        writes.push(body);
        assert.equal(body.marks.length, 103);
        assert.equal(new Set(body.marks.map((m) => m.studentId)).size, 103);
        if (fail || conflict)
          return route.fulfill({
            status: conflict ? 409 : 503,
            json: {
              message: conflict
                ? "Synthetic stale sheet"
                : "Synthetic save failure",
            },
          });
        body.marks.forEach((m) =>
          saved.set(m.studentId, {
            ...m,
            isRecorded: true,
            recordedBy: 2,
            recordedAt: "2026-11-03T03:00:00Z",
            updatedAt: "2026-11-03T03:00:00Z",
          }),
        );
        json = { saved: 103 };
      } else if (p === "/api/attendance/sessions/901") {
        const n = Number(url.searchParams.get("pageNumber") || 1),
          size = Number(url.searchParams.get("pageSize") || 100);
        reads.push(n);
        const all = Array.from({ length: 103 }, (_, i) => ({
          studentId: i + 1,
          sessionId: 901,
          studentName: `Student ${i + 1}`,
          status: "Absent",
          isRecorded: false,
          note: null,
          updatedAt: null,
          ...saved.get(i + 1),
          ...(automatic
            ? {
                isRecorded: true,
                recordedBy: null,
                recordedAt: "2026-11-03T03:00:00Z",
              }
            : {}),
          isLocked: expired || beforeStart,
          serverNow: beforeStart
            ? "2026-11-02T23:59:59.800Z"
            : expired
              ? "2026-11-03T17:00:00Z"
              : "2026-11-03T03:00:00Z",
          editableFrom: "2026-11-03T00:00:00Z",
          editableUntil: "2026-11-03T17:00:00Z",
        }));
        json = paged(all.slice((n - 1) * size, n * size), 103, n, size);
        if (n === 2) beforeStart = false;
      } else if (p.startsWith("/api/attendance/") && req.method() === "PUT")
        assert.fail("Unexpected per-row autosave");
      else if (p.endsWith("unread-count")) json = { count: 0 };
      await route.fulfill({ json });
    });
    await page.goto(origin + "/mentor/classes/1/sessions/901?tab=students");
    await page.getByText("Student 1", { exact: true }).waitFor();
    assert(reads.includes(2));
    const save = page.getByRole("button", {
      name: "Save attendance",
      exact: true,
    });
    assert(await save.isDisabled());
    assert.equal(
      await page
        .getByText("Attendance completed today", { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Edit in bulk", exact: true })
        .count(),
      0,
    );
    for (let n = 1; n <= 11; n++) {
      for (const button of await page
        .getByRole("button", { name: "Present", exact: true })
        .all())
        await button.click();
      if (n < 11)
        await page
          .getByRole("button", { name: "Next page", exact: true })
          .click();
    }
    assert.equal(writes.length, 0);
    assert.equal(
      await page
        .getByText("Attendance completed today", { exact: true })
        .count(),
      0,
      "Selecting every student is still an unsaved draft",
    );
    await page
      .getByRole("button", { name: "Previous page", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", { name: "Present", exact: true })
        .first()
        .getAttribute("aria-pressed"),
      "true",
    );
    await page
      .getByRole("textbox", { name: "Note (optional)", exact: true })
      .first()
      .fill("Retain draft");
    await save.click();
    await page.getByText("Synthetic save failure", { exact: true }).waitFor();
    assert.equal(saved.size, 0);
    assert.equal(
      await page
        .getByRole("textbox", { name: "Note (optional)", exact: true })
        .first()
        .inputValue(),
      "Retain draft",
    );
    fail = false;
    await save.click();
    await page
      .getByText("Attendance completed today", { exact: true })
      .waitFor();
    assert.equal(saved.size, 103);
    assert(
      await page
        .getByRole("button", { name: "Present", exact: true })
        .first()
        .isEnabled(),
    );
    assert(await save.isDisabled());
    await page.reload();
    await page
      .getByText("Attendance completed today", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Absent", exact: true })
      .first()
      .click();
    assert.equal(writes.length, 2);
    conflict = true;
    await page
      .getByRole("button", { name: "Save attendance", exact: true })
      .click();
    await page.getByText("Synthetic stale sheet", { exact: true }).waitFor();
    assert.equal(saved.get(1).status, "Present");
    await page
      .getByRole("button", { name: "Review latest saved roster", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    await page
      .getByText("Attendance completed today", { exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Present", exact: true })
        .first()
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.deepEqual(errors, []);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: join(root, `artifacts/bulk-attendance/roster-${width}.png`),
      fullPage: true,
    });
    expired = true;
    await page.reload();
    await page
      .getByRole("button", { name: "Save attendance", exact: true })
      .waitFor();
    assert(await save.isDisabled());
    assert(
      await page
        .getByRole("button", { name: "Present", exact: true })
        .first()
        .isDisabled(),
    );
    await page.getByText(/Attendance completed on/).waitFor();
    assert.equal(
      await page
        .getByText("Attendance completed today", { exact: true })
        .count(),
      0,
      "Completion uses Vietnam day, not device time",
    );
    automatic = true;
    expired = false;
    await page.reload();
    await page
      .getByRole("button", { name: "Save attendance", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByText("Attendance completed today", { exact: true })
        .count(),
      0,
      "Automatic absence must not claim a teacher completed attendance",
    );
    assert(await save.isEnabled());
    beforeStart = true;
    const previousReads = reads.length;
    await page.reload();
    await page
      .getByRole("button", { name: "Present", exact: true })
      .first()
      .waitFor();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("button")).some(
        (b) => b.textContent.trim() === "Present" && !b.disabled,
      ),
    );
    assert(
      reads.length >= previousReads + 4,
      "Opening boundary must reload the roster and unlock editing",
    );
    console.log(
      `PASS ${width}: 103-student draft across pages, no per-row writes, atomic request, failed-save retention, direct edit, completion persists on reload, stale-version recovery, midnight lock and overflow.`,
    );
    await page.close();
  }
} catch (e) {
  if (last && !last.isClosed())
    console.log((await last.locator("body").innerText()).slice(-5000));
  throw e;
} finally {
  await browser?.close();
  server.kill();
}
