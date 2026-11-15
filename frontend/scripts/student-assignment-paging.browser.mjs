// Browser regression checks with synthetic fixtures and intercepted APIs only.
// No database, storage, credentials or live backend required.
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import path from "node:path";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4202";
const screenshots = path.join(root, "artifacts/student-assignment-paging");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4202",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;
const assignment = (id) => ({
  id,
  classId: 1,
  className: "Class A",
  title: `Exercise ${id}`,
  skillAreaId: 1,
  skillAreaName: "Writing",
  deadline: "2030-10-10T10:00:00Z",
  maxScore: 10,
  status: "Published",
  isPastDue: false,
  allowLateSubmission: false,
  latePenaltyPercent: 0,
  allowResubmission: true,
  maxResubmissionCount: 2,
  maxSubmissionFiles: 1,
  updatedAt: "2026-09-30T00:00:00Z",
  hasInteractiveExercise: true,
});
async function setup(role, width, handler) {
  const page = await browser.newPage({
    viewport: { width, height: 950 },
    timezoneId: "Asia/Ho_Chi_Minh",
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/assessments/active")
      return route.fulfill({ json: [] });
    if (url.pathname === "/api/learningprofiles/me")
      return route.fulfill({ json: { isCompleted: true } });
    if (url.pathname === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "mock",
          user: {
            id: 2,
            role,
            fullName: "Review",
            email: "review@example.invalid",
            status: "Active",
          },
        },
      });
    return handler(route, req, url);
  });
  return { page, errors };
}
const empty = (route) =>
  route.fulfill({
    json: {
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 20,
      totalPages: 1,
    },
  });
try {
  await mkdir(screenshots, { recursive: true });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [320, 390, 768, 1440]) {
    const requests = [];
    const { page, errors } = await setup(
      "Student",
      width,
      (route, req, url) => {
        if (url.pathname !== "/api/assignments") return empty(route);
        requests.push(Object.fromEntries(url.searchParams));
        const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
        const pageSize = Number(url.searchParams.get("pageSize") || 100);
        const items = Array.from(
          { length: Math.min(pageSize, 121 - (pageNumber - 1) * pageSize) },
          (_, i) => assignment((pageNumber - 1) * pageSize + i + 1),
        );
        return route.fulfill({
          json: {
            items,
            pageNumber,
            pageSize,
            totalCount: 121,
            totalPages: Math.ceil(121 / pageSize),
            counts: {
              all: 121,
              pending: 121,
              submitted: 0,
              graded: 0,
            },
          },
        });
      },
    );
    await page.goto(`${origin}/student/assignments`);
    await page
      .getByRole("heading", {
        name: "Assignments & interactive exercises",
        exact: true,
      })
      .waitFor();
    await page.getByText("Exercise 10", { exact: true }).waitFor();
    assert.equal(
      await page.getByText("Exercise 11", { exact: true }).count(),
      0,
    );
    for (let next = 1; next < 13; next++)
      await page
        .getByRole("button", { name: "Next page", exact: true })
        .click();
    await page.getByText("Exercise 121", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Table View", exact: true }).click();
    await page.getByText("Exercise 121", { exact: true }).waitFor();
    await page
      .getByPlaceholder("Search assignments...", { exact: true })
      .fill("121");
    await page.getByText("Exercise 121", { exact: true }).waitFor();
    assert.equal(
      await page.getByRole("navigation", { name: "Pagination" }).count(),
      0,
    );
    assert.ok(
      requests.some((r) => r.pageNumber === "2" && r.pageSize === "100"),
    );
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 12)
        .map((e) => ({
          tag: e.tagName,
          classes: e.className,
          right: e.getBoundingClientRect().right,
        })),
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      JSON.stringify(overflow),
    );
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        scenario:
          "complete API paging, ten session assignments per page, search reaches 121",
        width,
        passed: true,
      }),
    );
    await page.close();
  }
} finally {
  await browser?.close();
  vite.kill();
}
