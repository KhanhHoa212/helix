import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

// Browser contract tests use synthetic students and mocked HTTP responses.
// Backend authorization, database races, and SMTP delivery are verified separately.
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4176";
const output = path.join(root, "artifacts", "import-approval");
const vite = spawn(
  process.execPath,
  [
    "./node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4176",
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let serverOutput = "";
for (const stream of [vite.stdout, vite.stderr]) {
  stream.on("data", (chunk) => {
    serverOutput = (serverOutput + chunk.toString()).slice(-8000);
  });
}
const checks = [];
const pageErrors = [];
const batches = new Map();
const submissions = [];
const listRequests = [];
let classOptionReads = 0;
let enrolledCount = 0;
let validPreview = false;
let loseSubmitResponse = true;
let reviewConflict = false;
let browser;
const createdAt = "2026-09-29T08:00:00+00:00";
const reviewedAt = "2026-09-29T09:00:00+00:00";
const rows = [
  {
    rowNumber: 2,
    fullName: "First Learner",
    email: "first@example.test",
    phone: "0901234567",
    isValid: true,
    errors: [],
  },
  {
    rowNumber: 3,
    fullName: "Second Learner",
    email: "second@example.test",
    phone: null,
    isValid: true,
    errors: [],
  },
];

function batch(id, fileName = "students.xlsx") {
  return {
    id,
    fileName,
    status: "Pending",
    totalRecords: 2,
    submittedById: 1,
    submittedByName: "Hope Representative",
    createdAt,
    updatedAt: createdAt,
    reviewedById: null,
    reviewedByName: null,
    reviewedAt: null,
    rejectionReason: null,
    rows: rows.map((row, index) => ({
      id: id * 10 + index,
      sourceRowNumber: row.rowNumber,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      createdUserId: null,
    })),
  };
}

async function openPage(role, routePath, width = 1440) {
  const context = await browser.newContext({
    locale: "en-GB",
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return route.continue();
    if (endpoint.startsWith("/api/notifications"))
      return route.fulfill({ json: { count: 0, unreadCount: 0, items: [] } });
    if (endpoint === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "browser-test-token",
          user: {
            id: role === "HopeSchoolRepresentative" ? 1 : 2,
            fullName: "Browser Reviewer",
            email: "reviewer@example.test",
            role,
            status: "Active",
          },
        },
      });
    if (endpoint === "/api/classes") {
      classOptionReads += 1;
      return route.fulfill({
        json: {
          items: [
            {
              id: 9,
              name: "Test Class",
              courseName: "Foundation",
              programName: "Hope English",
              capacity: 30,
              activeEnrollmentsCount: enrolledCount,
              status: "Upcoming",
            },
          ],
          totalCount: 1,
          totalPages: 1,
          pageNumber: 1,
          pageSize: 20,
        },
      });
    }
    if (endpoint === "/api/student-imports/1/enrollment-preview") {
      assert.equal(url.searchParams.get("classId"), "9");
      return route.fulfill({
        json: {
          className: "Test Class",
          candidateCount: 2,
          alreadyEnrolledCount: enrolledCount,
          toEnrollCount: 2 - enrolledCount,
          activeCount: enrolledCount,
          capacity: 30,
          canEnroll: enrolledCount === 0,
          blockedReason: enrolledCount ? "Already enrolled." : null,
          version: `preview-${enrolledCount}`,
        },
      });
    }
    if (endpoint === "/api/student-imports/1/enroll") {
      assert.equal(request.postDataJSON().classId, 9);
      assert.equal(request.postDataJSON().expectedPreviewVersion, "preview-0");
      enrolledCount = 2;
      return route.fulfill({
        json: {
          batchId: 1,
          classId: 9,
          className: "Test Class",
          enrolledCount: 2,
          alreadyEnrolledCount: 0,
          totalActiveInClass: 2,
          classCapacity: 30,
        },
      });
    }
    if (endpoint === "/api/student-imports/validate")
      return route.fulfill({
        json: {
          totalRows: 2,
          validCount: validPreview ? 2 : 1,
          errorCount: validPreview ? 0 : 1,
          rows: validPreview
            ? rows
            : [
                rows[0],
                {
                  ...rows[1],
                  isValid: false,
                  errors: [
                    {
                      field: "email",
                      message: "Correct the duplicate student email.",
                    },
                  ],
                },
              ],
        },
      });
    if (endpoint === "/api/student-imports/submit") {
      const body = request.postDataJSON();
      submissions.push(body);
      const result = batches.get(1) ?? batch(1, body.fileName);
      batches.set(1, result);
      if (loseSubmitResponse) {
        loseSubmitResponse = false;
        return route.fulfill({
          status: 503,
          json: {
            success: false,
            message: "Response interrupted. Please retry.",
          },
        });
      }
      return route.fulfill({ json: result });
    }
    if (endpoint === "/api/student-imports") {
      listRequests.push(Object.fromEntries(url.searchParams));
      const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
      const pageSize = Number(url.searchParams.get("pageSize") || 10);
      const status = url.searchParams.get("status");
      const search = (url.searchParams.get("searchTerm") || "").toLowerCase();
      const matching = [...batches.values()]
        .filter(
          (item) =>
            (!status || item.status === status) &&
            (!search || item.fileName.toLowerCase().includes(search)),
        )
        .sort((left, right) => right.id - left.id);
      return route.fulfill({
        json: {
          items: matching.slice(
            (pageNumber - 1) * pageSize,
            pageNumber * pageSize,
          ),
          totalCount: matching.length,
          pageNumber,
          pageSize,
          totalPages: Math.ceil(matching.length / pageSize),
        },
      });
    }
    const match = endpoint.match(
      /^\/api\/student-imports\/(\d+)(?:\/(approve|reject))?$/,
    );
    if (match) {
      const result = batches.get(Number(match[1]));
      if (!result)
        return route.fulfill({
          status: 404,
          json: { success: false, message: "Import batch not found." },
        });
      if (!match[2]) return route.fulfill({ json: result });
      const body = request.postDataJSON();
      assert.equal(
        body.expectedUpdatedAt,
        createdAt,
        "Review must send the API version unchanged.",
      );
      if (reviewConflict) {
        reviewConflict = false;
        result.status = "Rejected";
        result.rejectionReason = "Already reviewed by another coordinator.";
        result.updatedAt = reviewedAt;
        return route.fulfill({
          status: 409,
          json: {
            success: false,
            message: "This batch was already reviewed. Refresh its details.",
          },
        });
      }
      result.status = match[2] === "approve" ? "Approved" : "Rejected";
      result.reviewedById = 2;
      result.reviewedByName = "Browser Reviewer";
      result.reviewedAt = reviewedAt;
      result.updatedAt = reviewedAt;
      result.rejectionReason =
        match[2] === "reject" ? body.rejectionReason : null;
      if (match[2] === "approve")
        result.rows.forEach((row) => {
          row.createdUserId = row.id + 1000;
        });
      return route.fulfill({ json: result });
    }
    return route.fulfill({
      json: {
        items: [],
        totalCount: 0,
        totalPages: 0,
        pageNumber: 1,
        pageSize: 20,
      },
    });
  });
  await page.goto(`${origin}${routePath}`, { waitUntil: "domcontentloaded" });
  return { page, context };
}

async function screenshot(page, name) {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.ok(
    dimensions.scroll <= dimensions.width + 1,
    `${name} must fit the viewport.`,
  );
  await page.screenshot({
    path: path.join(output, `${name}.png`),
    fullPage: true,
  });
}

try {
  await fs.mkdir(output, { recursive: true });
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      ready = (await fetch(origin)).ok;
    } catch {
      /* Wait for the local Vite server. */
    }
    if (ready || vite.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(
    ready,
    `Vite started for the import workflow audit.\n${serverOutput}`,
  );
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ||
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  });

  // Scenario selectors are ordinary accessible UI names, kept in sync with pages.
  const representative = await openPage(
    "HopeSchoolRepresentative",
    "/hope-school/import",
  );
  const file = {
    name: "students.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("Mocked workbook upload"),
  };
  await representative.page.locator('input[type="file"]').setInputFiles(file);
  await representative.page
    .getByRole("button", { name: /^Check data/ })
    .click();
  await representative.page
    .getByText("Correct the duplicate student email.")
    .waitFor();
  assert.equal(
    await representative.page
      .getByRole("button", { name: /^Submit for review/ })
      .first()
      .isEnabled(),
    false,
  );
  assert.equal(submissions.length, 0);
  checks.push("An invalid row blocks the whole Representative submission");

  validPreview = true;
  await representative.page
    .getByRole("button", { name: "Choose another file", exact: true })
    .click();
  await representative.page
    .locator('input[type="file"]')
    .setInputFiles({ ...file, name: "corrected-students.xlsx" });
  await representative.page
    .getByRole("button", { name: /^Check data/ })
    .click();
  const submit = representative.page
    .getByRole("button", {
      name: /^Submit for review/,
    })
    .first();
  await submit.waitFor();
  await submit.click();
  await representative.page
    .getByText("Response interrupted. Please retry.")
    .first()
    .waitFor();
  await submit.click();
  await representative.page.waitForURL((url) =>
    /^\/hope-school(?:-rep)?\/import\/history(?:\/|$)/.test(url.pathname),
  );
  assert.equal(submissions.length, 2);
  assert.equal(submissions[0].clientRequestId, submissions[1].clientRequestId);
  assert.equal(submissions[0].rows.length, 2);
  assert.deepEqual(
    submissions[0].rows.map((row) => row.sourceRowNumber),
    [2, 3],
  );
  assert.equal(batches.size, 1);
  checks.push("Retry keeps its request key and submits every valid source row");
  await representative.page.goto(`${origin}/hope-school/import/history/1`, {
    waitUntil: "networkidle",
  });
  assert.equal(
    await representative.page
      .getByRole("button", { name: "Approve import", exact: true })
      .count(),
    0,
  );
  await representative.context.close();

  const coordinator = await openPage(
    "Coordinator",
    "/coordinator/import-reviews/1",
  );
  await coordinator.page
    .getByRole("button", { name: "Approve import", exact: true })
    .click();
  await coordinator.page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm & dispatch accounts", exact: true })
    .click();
  await coordinator.page
    .getByText("Approved", { exact: true })
    .first()
    .waitFor();
  assert.equal(batches.get(1).status, "Approved");
  await screenshot(coordinator.page, "approved-desktop");
  checks.push(
    "Coordinator approval sends the version and shows committed account creation",
  );
  await coordinator.page.goto(
    `${origin}/coordinator/import-reviews?status=Approved&search=corrected&classId=9&pageSize=10`,
  );
  const batchLink = coordinator.page.getByRole("link", {
    name: "corrected-students.xlsx",
    exact: true,
  });
  await batchLink.waitFor();
  assert.equal(
    await coordinator.page
      .getByRole("columnheader", { name: "Submitted By", exact: true })
      .count(),
    1,
  );
  assert.equal(
    await coordinator.page
      .getByRole("columnheader", { name: "Review Decision", exact: true })
      .count(),
    1,
  );
  assert.equal(
    new URL(await batchLink.getAttribute("href"), origin).searchParams.get(
      "classId",
    ),
    "9",
  );
  assert.equal(
    new URL(
      await coordinator.page
        .getByRole("link", { name: "Details", exact: true })
        .getAttribute("href"),
      origin,
    ).searchParams.get("classId"),
    "9",
  );
  await batchLink.click();
  assert.equal(
    new URL(coordinator.page.url()).searchParams.get("classId"),
    "9",
  );
  await coordinator.page
    .getByRole("button", { name: "Enroll into class", exact: true })
    .first()
    .click();
  await coordinator.page
    .getByRole("dialog")
    .getByRole("combobox", { name: /^Choose Destination Class/ })
    .waitFor();
  assert.equal(
    await coordinator.page
      .getByRole("dialog")
      .getByRole("combobox", { name: /^Choose Destination Class/ })
      .inputValue(),
    "9",
  );
  await coordinator.page
    .getByRole("dialog")
    .getByRole("button", {
      name: "Confirm Enrollment (2 students)",
      exact: true,
    })
    .click();
  await coordinator.page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(enrolledCount, 2);
  assert.ok(
    classOptionReads >= 2,
    "Enrollment invalidates Class options so capacity does not remain stale.",
  );
  checks.push(
    "Approved batch enrollment updates Class capacity options instead of leaving the cached count stale",
  );
  await coordinator.page
    .getByRole("link", { name: "Back to import list", exact: true })
    .click();
  const restoredList = new URL(coordinator.page.url());
  assert.equal(restoredList.searchParams.get("status"), "Approved");
  assert.equal(restoredList.searchParams.get("search"), "corrected");
  assert.equal(restoredList.searchParams.get("classId"), "9");
  checks.push(
    "Merge preserves submitter/review columns, both class-context links, preselected enrollment and list return filters",
  );
  await coordinator.context.close();

  batches.set(2, batch(2, "needs-correction.xlsx"));
  const admin = await openPage("Admin", "/admin/import-reviews/2");
  await admin.page
    .getByRole("button", { name: "Reject import", exact: true })
    .click();
  const rejectDialog = admin.page.getByRole("dialog");
  assert.equal(
    await rejectDialog
      .getByRole("button", { name: "Confirm rejection", exact: true })
      .isEnabled(),
    false,
  );
  await rejectDialog
    .getByLabel("Rejection reason")
    .fill("Please correct the student contact information.");
  await rejectDialog
    .getByRole("button", { name: "Confirm rejection", exact: true })
    .click();
  await admin.page.getByText("Rejected", { exact: true }).first().waitFor();
  assert.equal(
    batches.get(2).rejectionReason,
    "Please correct the student contact information.",
  );
  checks.push("Admin rejection saves and displays its written reason");
  await admin.context.close();

  batches.set(3, batch(3, "concurrent-review.xlsx"));
  reviewConflict = true;
  const stale = await openPage("Coordinator", "/coordinator/import-reviews/3");
  await stale.page
    .getByRole("button", { name: "Approve import", exact: true })
    .click();
  await stale.page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm & dispatch accounts", exact: true })
    .click();
  await stale.page
    .getByText("Already reviewed by another coordinator.")
    .waitFor();
  assert.equal(
    await stale.page
      .getByRole("button", { name: "Approve import", exact: true })
      .count(),
    0,
  );
  checks.push(
    "A stale review conflict refreshes the decision and removes review actions",
  );
  await stale.context.close();

  const history = await openPage(
    "HopeSchoolRepresentative",
    "/hope-school/import/history",
    390,
  );
  await history.page.getByText("corrected-students.xlsx").waitFor();
  await screenshot(history.page, "history-mobile");
  assert.ok(listRequests.some((request) => Number(request.pageSize) === 10));
  checks.push(
    "Representative history shows actual decisions with server paging on mobile",
  );
  await history.context.close();

  for (let id = 4; id <= 27; id += 1)
    batches.set(id, batch(id, `batch-${id}.xlsx`));
  const paged = await openPage(
    "Coordinator",
    "/coordinator/import-reviews?page=2&pageSize=20",
  );
  await paged.page
    .getByRole("link", { name: "batch-4.xlsx", exact: true })
    .waitFor();
  for (let id = 4; id <= 7; id += 1) batches.get(id).status = "Rejected";
  await paged.page
    .getByRole("button", { name: "Refresh", exact: true })
    .click();
  await paged.page
    .getByRole("link", { name: "batch-27.xlsx", exact: true })
    .waitFor();
  assert.equal(new URL(paged.page.url()).searchParams.get("page"), "1");
  await paged.page
    .getByRole("button", { name: "Approved", exact: true })
    .click();
  await paged.page
    .getByRole("link", { name: "corrected-students.xlsx", exact: true })
    .waitFor();
  assert.equal(new URL(paged.page.url()).searchParams.get("page"), null);
  checks.push(
    "Review filtering resets the page and refresh clamps an emptied final page",
  );
  await paged.context.close();

  const forbidden = await openPage("Student", "/coordinator/import-reviews/1");
  await forbidden.page.waitForURL("**/unauthorized");
  checks.push("The review deep link rejects a Student session");
  await forbidden.context.close();

  assert.deepEqual(pageErrors, []);
  await fs.writeFile(
    path.join(output, "workflow-result.json"),
    JSON.stringify({ status: "passed", checks, pageErrors }, null, 2),
  );
  console.log(JSON.stringify({ status: "passed", checks }, null, 2));
} catch (error) {
  const pages = browser?.contexts().flatMap((context) => context.pages()) ?? [];
  for (const [index, page] of pages.entries()) {
    await page
      .screenshot({
        path: path.join(output, `failure-${index}.png`),
        fullPage: true,
      })
      .catch(() => {});
    await fs.writeFile(
      path.join(output, `failure-${index}.txt`),
      await page
        .locator("body")
        .innerText()
        .catch(() => "Page unavailable"),
    );
  }
  await fs.writeFile(
    path.join(output, "workflow-failure.json"),
    JSON.stringify(
      { message: error.message, pageErrors, serverOutput },
      null,
      2,
    ),
  );
  console.error(JSON.stringify({ checks, pageErrors, serverOutput }, null, 2));
  throw error;
} finally {
  await browser?.close();
  vite.kill();
}
