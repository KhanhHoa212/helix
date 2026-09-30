// Browser regression checks with synthetic fixtures and intercepted APIs only.
// No database, storage, credentials or live backend required.
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import path from "node:path";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4192";
const screenshots = path.join(root, "artifacts/exercise-ui-english");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4192",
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
        const search = url.searchParams.get("search") || "";
        const items = search
          ? [assignment(121)]
          : Array.from({ length: pageNumber === 7 ? 1 : 20 }, (_, i) =>
              assignment((pageNumber - 1) * 20 + i + 1),
            );
        return route.fulfill({
          json: {
            items,
            pageNumber,
            pageSize: 20,
            totalCount: search ? 1 : 121,
            totalPages: search ? 1 : 7,
            counts: {
              all: search ? 1 : 121,
              pending: search ? 1 : 121,
              submitted: 0,
              graded: 0,
            },
          },
        });
      },
    );
    await page.goto(`${origin}/student/assignments`);
    await page
      .getByRole("button", { name: "Go to page 7", exact: true })
      .click();
    await page.getByText("Exercise 121", { exact: true }).waitFor();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("search=121")),
      page.getByPlaceholder("Search assignments or classes...").fill("121"),
    ]);
    assert.ok(
      requests.some((r) => r.pageNumber === "7" && r.pageSize === "20"),
    );
    assert.ok(requests.some((r) => r.pageNumber === "1" && r.search === "121"));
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
        scenario: "server paging and search reach 121",
        width,
        passed: true,
      }),
    );
    await page.close();
  }
  {
    let saved;
    const row = { ...assignment(1), deadline: "2030-10-10T10:00:25.123Z" };
    const { page, errors } = await setup("Mentor", 390, (route, req, url) => {
      if (req.method() === "PUT") {
        saved = req.postDataJSON();
        return route.fulfill({ json: row });
      }
      if (url.pathname === "/api/assignments/options")
        return route.fulfill({
          json: {
            classes: [{ id: 1, name: "Class A" }],
            skillAreas: [{ id: 1, name: "Writing" }],
          },
        });
      if (url.pathname === "/api/assignments")
        return route.fulfill({
          json: {
            items: [row],
            totalCount: 1,
            pageNumber: 1,
            pageSize: 20,
            totalPages: 1,
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/mentor/assignments`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog");
    assert.equal(
      await dialog.locator('input[type="datetime-local"]').inputValue(),
      "2030-10-10T17:00",
    );
    await dialog
      .getByRole("button", { name: "Save assignment", exact: true })
      .click();
    await page.waitForFunction(
      () => !document.querySelector('[role="dialog"]'),
    );
    assert.equal(saved.deadline, row.deadline);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: editing assignment preserves exact deadline including seconds in UTC+07",
    );
    await page.close();
  }
  {
    const reads = [];
    const { page, errors } = await setup("Mentor", 1440, (route, req, url) => {
      if (url.pathname !== "/api/assignments") return empty(route);
      const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
      reads.push(pageNumber);
      return route.fulfill({
        json: {
          items: [assignment(pageNumber === 7 ? 121 : 1)],
          totalCount: 121,
          pageNumber,
          pageSize: 20,
          totalPages: 7,
        },
      });
    });
    await page.goto(`${origin}/mentor/grading`);
    await page
      .getByRole("button", { name: "Go to page 7", exact: true })
      .click();
    await page
      .getByRole("option", { name: "Class A · Exercise 121", exact: true })
      .waitFor({ state: "attached" });
    await page.locator("select").first().selectOption("121");
    await page
      .getByRole("button", { name: "Go to page 1", exact: true })
      .click();
    await page
      .getByRole("option", { name: "Class A · Exercise 1", exact: true })
      .waitFor({ state: "attached" });
    assert.equal(await page.locator("select").first().inputValue(), "121");
    assert.ok(reads.includes(7));
    assert.deepEqual(errors, []);
    console.log(
      "PASS: mentor selects assignment 121 and retains selection across option pages",
    );
    await page.close();
  }
  {
    let requestedId;
    const { page, errors } = await setup("Student", 390, (route, req, url) => {
      if (url.pathname !== "/api/assignments") return empty(route);
      requestedId = url.searchParams.get("assignmentId");
      const row = {
        ...assignment(121),
        currentSubmission: {
          id: 42,
          status: "Returned",
          files: [],
          currentGrade: {
            score: 8,
            feedback: "Reviewed answer",
            gradedAt: "2026-09-30T00:00:00Z",
          },
        },
      };
      return route.fulfill({
        json: {
          items: requestedId === "121" ? [row] : [],
          totalCount: 1,
          pageNumber: 1,
          pageSize: 1,
          totalPages: 1,
        },
      });
    });
    await page.goto(`${origin}/student/grades/121`);
    await page.getByText("Exercise 121", { exact: true }).waitFor();
    assert.equal(requestedId, "121");
    assert.deepEqual(errors, []);
    console.log("PASS: grade feedback loads assignment 121 by ID");
    await page.close();
  }
  {
    let posts = 0,
      readFailure = false;
    const { page, errors } = await setup("Student", 390, (route, req, url) => {
      if (url.pathname.endsWith("/submit")) {
        posts++;
        readFailure = true;
        return route.fulfill({ json: { id: 42 } });
      }
      if (url.pathname.endsWith("/response"))
        return route.fulfill({ json: { updatedAt: "2026-09-30T00:00:01Z" } });
      if (!url.pathname.endsWith("/exercise")) return empty(route);
      if (readFailure)
        return route.fulfill({ status: 503, json: { message: "Unavailable" } });
      return route.fulfill({
        json: {
          assignmentId: 1,
          title: "Submission recovery",
          instructions: null,
          deadline: "2030-10-10T10:00:00Z",
          serverNow: new Date().toISOString(),
          acceptingAnswers: posts === 0,
          canWithdraw: false,
          questions: [
            {
              id: "q1",
              kind: "SingleChoice",
              prompt: "Choose one",
              context: "",
              options: [
                { id: "A", text: "One" },
                { id: "B", text: "Two" },
              ],
              points: 10,
              hasImage: false,
            },
          ],
          imageUrls: {},
          answers: [{ questionId: "q1", value: "B" }],
          draftUpdatedAt: null,
          submissionId: posts ? 42 : null,
          submissionStatus: posts ? "Submitted" : null,
        },
      });
    });
    await page.goto(`${origin}/student/assignments/1/exercise`);
    await page
      .getByRole("button", { name: "Submit exercise", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Continue working" })
      .click();
    assert.equal(posts, 0);
    await page
      .getByRole("button", { name: "Submit exercise", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm submission", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Reload status", exact: true })
      .waitFor();
    assert.equal(posts, 1);
    assert.equal(await page.locator('input[value="B"]').isDisabled(), true);
    assert.equal(
      await page
        .getByRole("button", { name: "Submit exercise", exact: true })
        .isDisabled(),
      true,
    );
    readFailure = false;
    await page
      .getByRole("button", { name: "Reload status", exact: true })
      .click();
    await page.getByText("Submission received", { exact: true }).waitFor();
    assert.equal(posts, 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: submit cancel, success/refetch failure locks form, recovery does not resubmit",
    );
    await page.close();
  }
  {
    let version = "2026-09-30T00:00:00Z",
      fail = true;
    let failRead = false;
    const writes = [];
    let draft = {
      questions: [
        {
          id: "q1",
          kind: "SingleChoice",
          prompt: "Original prompt",
          context: "",
          options: [
            { id: "A", text: "One" },
            { id: "B", text: "Two" },
          ],
          acceptedAnswers: ["A"],
          points: 10,
          sourcePage: 1,
          reviewed: true,
          image: null,
          explanation: null,
        },
      ],
      reviewedPages: [1],
      coverageNotes: "All source questions included",
    };
    const { page, errors } = await setup("Mentor", 320, (route, req, url) => {
      if (url.pathname.endsWith("/draft")) {
        const body = req.postDataJSON();
        writes.push(body);
        if (fail)
          return route.fulfill({
            status: 503,
            json: { message: "Save unavailable" },
          });
        draft = body.draft;
        version = "2026-09-30T00:01:00Z";
        return route.fulfill({ status: 204 });
      }
      if (url.pathname.endsWith("/review") && failRead)
        return route.fulfill({
          status: 503,
          json: { message: "Reload unavailable" },
        });
      if (url.pathname.endsWith("/review"))
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Teacher editor regression",
            maxScore: 10,
            assignmentStatus: "Draft",
            configured: false,
            status: "review",
            sourceName: "example.docx",
            updatedAt: version,
            pages: [
              {
                number: 1,
                text: "Original source",
                method: "docx-native",
                warnings: [],
                imageUrl: "",
              },
            ],
            draft,
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/mentor/assignments/1/exercise`);
    await page
      .locator("textarea")
      .filter({ hasText: "Original prompt" })
      .waitFor();
    const index = await page
      .locator("textarea")
      .evaluateAll((nodes) =>
        nodes.findIndex((n) => n.value === "Original prompt"),
      );
    const field = page.locator("textarea").nth(index);
    await field.fill("Edited prompt");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.getByText("Save unavailable", { exact: true }).waitFor();
    assert.equal(await field.inputValue(), "Edited prompt");
    assert.equal(writes[0].draft.questions[0].reviewed, false);
    fail = false;
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page
      .getByText("Draft saved; not yet published.", { exact: true })
      .waitFor();
    await page
      .getByRole("radio", { name: "Correct answer: option 2", exact: true })
      .check();
    await page.getByRole("checkbox").last().check();
    await page
      .getByRole("button", { name: "Approve exercise", exact: true })
      .click();
    await page
      .getByText("Exercise approved. Return to assignments to publish it.", {
        exact: true,
      })
      .waitFor();
    assert.equal(writes.at(-1).approve, true);
    assert.equal(writes.at(-1).expectedUpdatedAt, "2026-09-30T00:01:00Z");
    assert.deepEqual(writes.at(-1).draft.questions[0].acceptedAnswers, ["B"]);
    assert.equal(writes.at(-1).draft.questions[0].reviewed, true);
    await field.fill("Unsaved reload test");
    await page
      .getByRole("button", { name: "Reload saved version", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Keep editing", exact: true })
      .click();
    assert.equal(await field.inputValue(), "Unsaved reload test");
    failRead = true;
    await page
      .getByRole("button", { name: "Reload saved version", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Discard edits and reload", exact: true })
      .click();
    await page.getByText("Reload unavailable", { exact: true }).waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await field.inputValue(), "Unsaved reload test");
    failRead = false;
    await page
      .getByRole("button", { name: "Reload saved version", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Discard edits and reload", exact: true })
      .click();
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("textarea")).some(
        (n) => n.value === "Edited prompt",
      ),
    );
    assert.equal(writes.length, 3);
    console.log(
      "PASS: teacher reload dialog cancel preserves edits, failed GET preserves edits, confirmed retry restores saved draft without writes",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: teacher edit revokes review, failed save retains work, retry updates version, approval sends reviewed key B (API mock)",
    );
    await page.close();
  }
  {
    let failRead = false,
      reads = 0,
      writes = 0;
    const { page, errors } = await setup("Student", 320, (route, req, url) => {
      if (url.pathname.endsWith("/response")) {
        writes++;
        return route.fulfill({
          status: 409,
          json: { message: "Draft changed in another window" },
        });
      }
      if (!url.pathname.endsWith("/exercise")) return empty(route);
      reads++;
      if (failRead)
        return route.fulfill({
          status: 503,
          json: { message: "Reload unavailable" },
        });
      return route.fulfill({
        json: {
          assignmentId: 1,
          title: "Student reload regression",
          instructions: null,
          deadline: "2030-10-10T10:00:00Z",
          serverNow: new Date().toISOString(),
          acceptingAnswers: true,
          canWithdraw: false,
          submissionId: null,
          submissionStatus: null,
          imageUrls: {},
          draftUpdatedAt: "2026-09-30T00:00:01Z",
          answers: [{ questionId: "q1", value: "B" }],
          questions: [
            {
              id: "q1",
              kind: "SingleChoice",
              prompt: "Choose one",
              context: "",
              options: [
                { id: "A", text: "One" },
                { id: "B", text: "Two" },
              ],
              points: 10,
              hasImage: false,
            },
          ],
        },
      });
    });
    await page.goto(`${origin}/student/assignments/1/exercise`);
    await page.locator('input[value="A"]').check();
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page
      .getByRole("button", { name: "Reload status", exact: true })
      .waitFor();
    const readsBefore = reads;
    await page
      .getByRole("button", { name: "Reload status", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Keep working", exact: true })
      .click();
    assert.equal(reads, readsBefore);
    assert.equal(await page.locator('input[value="A"]').isChecked(), true);
    failRead = true;
    await page
      .getByRole("button", { name: "Reload status", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Discard answers and reload", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Reload unavailable" })
      .waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await page.locator('input[value="A"]').isChecked(), true);
    failRead = false;
    await page
      .getByRole("button", { name: "Reload status", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Discard answers and reload", exact: true })
      .click();
    await page
      .getByText("Saved draft loaded. Saving a draft does not submit it.", {
        exact: true,
      })
      .waitFor();
    assert.equal(await page.locator('input[value="B"]').isChecked(), true);
    assert.equal(writes, 1);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: student conflict/reload cancel and failed GET preserve answers; confirmed retry restores server answers without overwriting them (320px)",
    );
    await page.close();
  }
  for (const width of [320, 390, 768, 1440]) {
    let uploads = 0;
    const { page, errors } = await setup("Mentor", width, (route, req, url) => {
      if (url.pathname.endsWith("/import")) {
        uploads++;
        return route.fulfill({
          status: 503,
          json: { message: "Upload unavailable" },
        });
      }
      if (url.pathname.endsWith("/review"))
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Upload regression",
            maxScore: 10,
            assignmentStatus: "Draft",
            configured: false,
            status: "none",
            pages: [],
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/mentor/assignments/1/exercise`);
    const input = page.locator('input[type="file"]');
    await input.waitFor();
    await page.screenshot({
      path: path.join(screenshots, `upload-${width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      `Upload overflow at ${width}px`,
    );
    await input.setInputFiles({
      name: "empty.docx",
      mimeType: "application/octet-stream",
      buffer: Buffer.alloc(0),
    });
    await page
      .getByText("Choose a nonempty PDF or Word .docx file, up to 50 MiB.", {
        exact: true,
      })
      .waitFor();
    await input.setInputFiles({
      name: "source.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    await page
      .getByText(
        "PDF conversion is unavailable. You can still import Word .docx.",
        { exact: true },
      )
      .waitFor();
    assert.equal(uploads, 0);
    const sample = {
      name: "teacher.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: await readFile(
        path.join(root, "public/templates/helix-exercise-template.docx"),
      ),
    };
    await input.setInputFiles(sample);
    await page.getByText("Upload unavailable", { exact: true }).waitFor();
    assert.equal(uploads, 1);
    await input.setInputFiles(sample);
    await page.waitForFunction(
      () => document.querySelector('input[type="file"]').disabled === false,
    );
    assert.equal(
      uploads,
      2,
      "The same file must be selectable again after an upload failure",
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS: upload layout, empty/PDF guards, failed upload and same-file retry (${width}px, API mock)`,
    );
    await page.close();
  }
} finally {
  await browser?.close();
  vite.kill();
}
