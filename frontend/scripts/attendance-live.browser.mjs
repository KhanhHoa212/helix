// Opt-in acceptance against the real API and disposable PostgreSQL DB.
// Start backend/tools/Helix.AttendanceAcceptance with --serve first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

const api = "http://127.0.0.1:4251";
const origin = "http://127.0.0.1:4197";
const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = await fetch(`${api}/acceptance/fixture`);
assert.ok(manifest.ok, "Start the isolated acceptance API with --serve first");
const fixture = await manifest.json();
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4197",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore", env: { ...process.env, VITE_API_URL: api } },
);
let browser;
async function read(path, role) {
  const response = await fetch(api + path, {
    headers: { Authorization: `Bearer ${fixture[role].accessToken}` },
  });
  assert.ok(response.ok, `Real API read failed: ${path} (${response.status})`);
  return response.json();
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Startup. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready, "Acceptance Vite server did not start");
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
    page.setDefaultTimeout(30000);
    const errors = [],
      failures = [];
    let role = "mentor";
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (
        new URL(response.url()).pathname.startsWith("/api/") &&
        response.status() >= 400
      )
        failures.push(
          `${response.status()} ${new URL(response.url()).pathname}`,
        );
    });
    // Fixture identity only: attendance, courses, classes and sessions are NEVER
    // fulfilled/intercepted; all reads and writes reach the real API and DB.
    await page.route("**/api/auth/refresh", (route) =>
      route.fulfill({
        json: { isAuthenticated: true, ...fixture[role] },
      }),
    );
    const workspace = `${origin}/mentor/classes/${fixture.classId}/sessions/${fixture.sessionId}?view=session&tab=students`;
    await page.goto(workspace);
    const absent = page.getByRole("button", {
      name: "Mark Student 001 Absent",
      exact: true,
    });
    const present = page.getByRole("button", {
      name: "Mark Student 001 Present",
      exact: true,
    });
    await absent.waitFor();
    await absent.click();
    await page
      .getByText("Attendance saved for Student 001.", { exact: true })
      .waitFor();
    let roster = await read(
      `/api/attendance/sessions/${fixture.sessionId}`,
      "mentor",
    );
    assert.equal(
      roster.items.find((row) => row.studentId === fixture.studentId).status,
      "Absent",
    );
    await present.click();
    await page
      .getByText("Attendance saved for Student 001.", { exact: true })
      .waitFor();
    await page.reload();
    await present.waitFor();
    assert.equal(
      await present.isDisabled(),
      true,
      "Reload retains saved Present decision",
    );
    roster = await read(
      `/api/attendance/sessions/${fixture.sessionId}`,
      "mentor",
    );
    assert.equal(
      roster.items.find((row) => row.studentId === fixture.studentId).status,
      "Present",
    );
    await page
      .getByRole("button", { name: "Student overview", exact: true })
      .click();
    await page.getByText("Student 001", { exact: true }).waitFor();
    const summary = await read(
      `/api/attendance/classes/${fixture.classId}/summary`,
      "mentor",
    );
    const student = summary.students.items.find(
      (row) => row.studentId === fixture.studentId,
    );
    assert.equal(student.presentCount, 1);
    assert.equal(student.legacyCount, 1);
    assert.equal(student.eligibleCount, 2);
    assert.equal(
      await page
        .getByRole("button", { name: "Edit absence limit", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: join(tmpdir(), `helix-attendance-live-overview-${width}.png`),
      fullPage: true,
    });

    role = "coordinator";
    await page.goto(`${origin}/coordinator/courses/${fixture.courseId}`);
    await page
      .getByRole("button", { name: "Edit absence limit", exact: true })
      .click();
    const input = page.getByRole("spinbutton", {
      name: "Maximum absences",
      exact: true,
    });
    for (const value of ["0", "", "2"]) {
      await input.fill(value);
      await page
        .getByRole("button", { name: "Save threshold", exact: true })
        .click();
      await page
        .getByText("Attendance limit saved for all classes in this course.", {
          exact: true,
        })
        .waitFor();
      const policy = await read(
        `/api/attendance/courses/${fixture.courseId}/policy`,
        "coordinator",
      );
      assert.equal(policy.maxAbsences, value === "" ? null : Number(value));
      if (value !== "2")
        await page
          .getByRole("button", { name: "Edit absence limit", exact: true })
          .click();
    }
    await page.reload();
    await page
      .getByText("2 absences allowed per student in each class", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: join(tmpdir(), `helix-attendance-live-policy-${width}.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, [], `Browser runtime errors at ${width}`);
    assert.deepEqual(failures, [], `Real API failures at ${width}`);
    await page.close();
    console.log(
      `PASS real API/DB browser: ${width}px; persisted decisions, summary, Coordinator policy, reload, no overflow`,
    );
  }
} finally {
  if (browser) await browser.close();
  server.kill();
}
