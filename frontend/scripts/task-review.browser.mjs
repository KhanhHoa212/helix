// Real routed UI; isolated API fixtures, no live database or storage writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const origin = "http://127.0.0.1:4264";
const stamp = "2026-10-20T01:00:00Z";
const base = {
  id: 12,
  classId: 1,
  sessionId: 3,
  className: "Foundation B2",
  title: "Written response review",
  instructions: "Submit your written answer.",
  skillAreaId: 2,
  skillAreaName: "Writing",
  deadline: "2030-10-27T16:59:00Z",
  status: "Published",
  isPastDue: false,
  maxScore: 10,
  allowResubmission: true,
  maxResubmissionCount: 2,
  maxSubmissionFiles: 1,
  allowLateSubmission: false,
  latePenaltyPercent: 0,
  hasInteractiveExercise: false,
  updatedAt: stamp,
};
const paged = (items, totalCount = items.length, totalPages = 1) => ({
  items,
  totalCount,
  totalPages,
  pageSize: 20,
  pageNumber: 1,
});

export async function studentFixture(page, options = {}) {
  await installFixtures(page.context());
  const state = {
    current: options.current ?? null,
    postKeys: [],
    failFirst: false,
    failAttachments: false,
    ...options,
  };
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (path === "/api/assignments")
      return route.fulfill({
        json: paged([
          { ...base, ...state.assignment, currentSubmission: state.current },
        ]),
      });
    if (path.endsWith("/attachments"))
      return state.failAttachments
        ? route.fulfill({
            status: 503,
            json: { message: "Reference files unavailable" },
          })
        : route.fulfill({ json: state.attachments ?? [] });
    if (path === "/api/submissions" && req.method() === "POST") {
      state.postKeys.push(req.headers()["idempotency-key"]);
      state.current = {
        id: 22,
        assignmentId: 12,
        attemptNumber: 1,
        status: "Submitted",
        files: [{ id: 31, fileName: "response.pdf", fileSize: 10 }],
        updatedAt: stamp,
        submittedAt: stamp,
      };
      if (state.failFirst && state.postKeys.length === 1)
        return route.fulfill({
          status: 503,
          json: { message: "Response lost after server accepted upload" },
        });
      return route.fulfill({ json: state.current });
    }
    if (path === "/api/submissions/22" && req.method() === "DELETE") {
      state.current = { ...state.current, status: "NotSubmitted", files: [] };
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith("/access-url")) {
      if (!state.allowPreview)
        assert.equal(url.searchParams.get("download"), "true");
      const fileUrl = path.includes("/32/")
        ? "https://files.example.invalid/response.docx"
        : "https://files.example.invalid/response.pdf";
      state.fileRequests ??= [];
      state.fileRequests.push({
        path,
        download: url.searchParams.get("download") === "true",
      });
      if (path.includes("/attachments/"))
        return route.fulfill({ contentType: "text/plain", body: fileUrl });
      return route.fulfill({
        json: { url: fileUrl },
      });
    }
    return route.fallback();
  });
  return state;
}

async function main() {
  const server = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      "4264",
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
        /* startup */
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    browser = await chromium.launch({
      executablePath:
        process.env.HELIX_CHROME_PATH ||
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
      headless: true,
    });
    for (const width of [375, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const state = await studentFixture(page, { failFirst: true });
      await page.goto(origin + "/student/assignments/12");
      await page.locator("#student-text-response").fill("My preserved answer");
      await page.locator('input[type="file"]').setInputFiles({
        name: "response.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 test"),
      });
      await page
        .getByRole("button", { name: "Back to slot", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Leave the assignment?" })
        .waitFor();
      await page.getByRole("button", { name: "Stay", exact: true }).click();
      assert.equal(
        await page.locator("#student-text-response").inputValue(),
        "My preserved answer",
      );
      for (let attempt = 0; attempt < 2; attempt++) {
        await page
          .getByRole("button", { name: "Submit assignment", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Confirm & Submit", exact: true })
          .click();
        if (attempt === 0) {
          await page
            .getByText(/Response lost after server accepted upload/)
            .waitFor();
          assert.equal(
            await page.locator("#student-text-response").inputValue(),
            "My preserved answer",
          );
        }
      }
      await page
        .getByRole("button", { name: "Download", exact: true })
        .waitFor();
      assert.equal(state.postKeys.length, 2);
      assert.ok(state.postKeys[0]);
      assert.equal(
        state.postKeys[0],
        state.postKeys[1],
        "Retry of unchanged content must reuse its idempotency key",
      );
      await page.route("https://files.example.invalid/response.pdf", (route) =>
        route.fulfill({
          contentType: "application/pdf",
          headers: {
            "Content-Disposition": 'attachment; filename="response.pdf"',
          },
          body: "%PDF-1.4 synthetic",
        }),
      );
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download", exact: true }).click();
      assert.equal((await downloadPromise).suggestedFilename(), "response.pdf");
      await page
        .getByRole("button", { name: "Withdraw submission", exact: true })
        .click();
      await page.getByRole("button", { name: "Withdraw", exact: true }).click();
      await page.locator("#student-text-response").waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Withdraw submission", exact: true })
          .count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Submit assignment", exact: true })
          .count(),
        1,
      );
      await page.screenshot({
        path: join(tmpdir(), `helix-task-review-file-${width}.png`),
        fullPage: true,
      });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        false,
      );
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${width}: leave guard, upload retry key, attachment download without a preview tab, withdrawal restores form`,
      );
      await page.close();
    }
    for (const width of [375, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const files = [
        { id: 31, fileName: "response.pdf", fileSize: 10 },
        { id: 32, fileName: "response.docx", fileSize: 10 },
      ];
      const state = await studentFixture(page, {
        allowPreview: true,
        attachments: files,
        current: {
          id: 22,
          assignmentId: 12,
          attemptNumber: 1,
          status: "Submitted",
          files,
          updatedAt: stamp,
          submittedAt: stamp,
        },
      });
      await page
        .context()
        .route("https://files.example.invalid/**", (route) => {
          const word = route.request().url().endsWith("docx");
          const download = word || state.fileRequests.at(-1)?.download;
          return route.fulfill({
            contentType: word
              ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              : "application/pdf",
            headers: {
              "Content-Disposition": `${download ? "attachment" : "inline"}; filename="response.${word ? "docx" : "pdf"}"`,
            },
            body: word ? "PK synthetic" : "%PDF-1.4 synthetic",
          });
        });
      await page.goto(origin + "/student/assignments/12");
      await page.getByText("response.docx", { exact: true }).first().waitFor();
      let popups = 0;
      page.on("popup", () => popups++);
      for (let index = 0; index < 2; index++) {
        const wordRow = page
          .getByText("response.docx", { exact: true })
          .nth(index)
          .locator("..")
          .locator("..");
        assert.equal(
          await wordRow
            .getByRole("button", { name: "View file", exact: true })
            .count(),
          0,
        );
        const downloaded = page.waitForEvent("download");
        await wordRow.getByRole("button", { name: /Download/ }).click();
        assert.equal((await downloaded).suggestedFilename(), "response.docx");
        assert.equal(state.fileRequests.at(-1).download, true);
        assert.equal(popups, 0);
      }
      for (let index = 0; index < 2; index++) {
        const pdfRow = page
          .getByText("response.pdf", { exact: true })
          .nth(index)
          .locator("..")
          .locator("..");
        const opened = page.waitForEvent("popup");
        await pdfRow
          .getByRole("button", { name: "View file", exact: true })
          .click();
        const preview = await opened;
        await preview.waitForURL("https://files.example.invalid/response.pdf");
        assert.equal(state.fileRequests.at(-1).download, false);
        await preview.close();
        const downloaded = page.waitForEvent("download");
        await pdfRow.getByRole("button", { name: /Download/ }).click();
        assert.equal((await downloaded).suggestedFilename(), "response.pdf");
        assert.equal(state.fileRequests.at(-1).download, true);
      }
      assert.deepEqual(errors, []);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.close();
      console.log(
        `PASS ${width}: Student reference/submission files keep Word download-only and distinct PDF view/download actions`,
      );
    }
    for (const status of ["NotSubmitted", "Submitted"]) {
      const page = await browser.newPage();
      await studentFixture(page, {
        current: {
          id: 22,
          attemptNumber: 1,
          status,
          files: [],
          updatedAt: stamp,
        },
        assignment: { allowResubmission: false, maxResubmissionCount: 0 },
      });
      await page.goto(origin + "/student/assignments/12");
      await page
        .getByRole("heading", { name: "Your Submission", exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Withdraw submission", exact: true })
          .count(),
        0,
      );
      assert.equal(await page.locator("#student-text-response").count(), 0);
      if (status === "NotSubmitted")
        await page
          .getByText("No submission attempts remain", { exact: true })
          .waitFor();
      await page.close();
    }
    {
      const page = await browser.newPage();
      await studentFixture(page, { failAttachments: true });
      await page.goto(origin + "/student/assignments/12");
      await page
        .getByText("Reference files unavailable", { exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByText("No reference files attached to this assignment.", {
            exact: true,
          })
          .count(),
        0,
      );
      await page.close();
    }
    {
      const page = await browser.newPage();
      const state = await installFixtures(page.context(), "Mentor");
      state.failAssignments = true;
      await page.goto(
        origin + "/mentor/classes/1/sessions/3?view=session&tab=exercises",
      );
      await page
        .getByText("Slot assignments unavailable", { exact: true })
        .first()
        .waitFor();
      assert.equal(
        await page
          .getByText("Slot assignments unavailable", { exact: true })
          .count(),
        1,
        "One assignment failure must render once",
      );
      state.failAssignments = false;
      await page.goto(origin + "/mentor/classes/1?view=assignments&page=-4");
      await page
        .getByRole("heading", { name: "Class Assignments", exact: true })
        .waitFor();
      await page
        .getByText("Unit 4 written response", { exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", {
            name: "Preview Unit 4 written response as Student",
            exact: true,
          })
          .count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("button", {
            name: "Preview Unit 4 reading quiz as Student",
            exact: true,
          })
          .count(),
        1,
      );
      assert.ok(
        state.requests
          .filter((url) => url.pathname === "/api/assignments")
          .every((url) => Number(url.searchParams.get("pageNumber") || 1) > 0),
      );
      const menu = page
        .getByRole("button", { name: "More options", exact: true })
        .first();
      await menu.click();
      await page.getByRole("menuitem").first().waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await page.getByRole("menu").count(), 0);
      assert.equal(
        await menu.evaluate((node) => node === document.activeElement),
        true,
      );
      await menu.click();
      await page
        .getByRole("heading", { name: "Class Assignments", exact: true })
        .click();
      assert.equal(await page.getByRole("menu").count(), 0);
      await page.close();
    }
    {
      const page = await browser.newPage();
      await installFixtures(page.context(), "Mentor");
      const submission = {
        id: 21,
        assignmentId: 11,
        assignmentTitle: "Unit 4 reading quiz",
        studentId: 9,
        studentName: "Student review",
        attemptNumber: 1,
        status: "Submitted",
        files: [],
        textResponse: "Answer A",
        updatedAt: stamp,
        submittedAt: stamp,
      };
      await page.route("**/api/submissions**", (route) => {
        const path = new URL(route.request().url()).pathname;
        return path === "/api/submissions/21"
          ? route.fulfill({ json: submission })
          : path === "/api/submissions"
            ? route.fulfill({ json: paged([submission]) })
            : route.fallback();
      });
      await page.goto(origin + "/mentor/grading?classId=1");
      await page
        .locator("li")
        .filter({
          has: page.getByRole("heading", {
            name: "Unit 4 reading quiz",
            exact: true,
          }),
        })
        .getByRole("button", { name: "View submissions", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Review & grade", exact: true })
        .first()
        .click();
      await page
        .getByRole("dialog", { name: "Review submission", exact: true })
        .waitFor();
      await page.goBack();
      await page
        .getByRole("heading", { name: "Unit 4 reading quiz", exact: true })
        .waitFor();
      await page.goForward();
      await page
        .getByRole("button", { name: "Review & grade", exact: true })
        .first()
        .waitFor();
      assert.equal(
        await page
          .getByRole("dialog", { name: "Review submission", exact: true })
          .count(),
        0,
        "Browser history must not reopen a stale grading dialog",
      );
      await page.close();
    }
    {
      const page = await browser.newPage();
      await installFixtures(page.context(), "Mentor");
      let deleted = false;
      await page.route("**/api/assignments**", (route) => {
        const request = route.request(),
          url = new URL(request.url());
        if (
          url.pathname === "/api/assignments/221" &&
          request.method() === "DELETE"
        ) {
          deleted = true;
          return route.fulfill({ status: 204 });
        }
        if (url.pathname === "/api/assignments") {
          const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
          const records = deleted
            ? []
            : Array.from({ length: 21 }, (_, i) => ({
                ...base,
                id: 201 + i,
                title: `File assignment ${201 + i}`,
                status: "Draft",
              }));
          return route.fulfill({
            json: {
              ...paged(
                records.slice((pageNumber - 1) * 20, pageNumber * 20),
                records.length,
                deleted ? 1 : 2,
              ),
              pageNumber,
            },
          });
        }
        return route.fallback();
      });
      await page.goto(origin + "/mentor/classes/1?view=assignments&page=2");
      await page.getByText("File assignment 221", { exact: true }).waitFor();
      await page
        .getByRole("button", { name: "More options", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
      const confirm = page.getByRole("dialog", {
        name: "Delete Assignment",
        exact: true,
      });
      await confirm
        .getByRole("button", { name: "Delete", exact: true })
        .click();
      await page.waitForURL((url) => !url.searchParams.has("page"));
      assert.equal(deleted, true);
      await page
        .getByRole("heading", { name: "No assignments found", exact: true })
        .waitFor();
      await page.close();
    }
    for (const width of [375, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await installFixtures(page.context(), "Mentor");
      let published = false;
      let failPublish = true;
      await page.route("**/api/assignments**", (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.pathname === "/api/assignments/12/publish") {
          assert.equal(req.postDataJSON().expectedUpdatedAt, stamp);
          if (failPublish)
            return route.fulfill({
              status: 503,
              json: { message: "Publish unavailable" },
            });
          published = true;
          return route.fulfill({ json: { ...base, status: "Published" } });
        }
        if (url.pathname === "/api/assignments")
          return route.fulfill({
            json: paged(
              url.searchParams.has("unassignedOnly")
                ? []
                : [{ ...base, status: published ? "Published" : "Draft" }],
            ),
          });
        return route.fallback();
      });
      await page.goto(
        origin + "/mentor/classes/1/sessions/3?view=session&tab=exercises",
      );
      await page
        .getByRole("button", { name: "Publish", exact: true })
        .waitFor();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        false,
      );
      await page.screenshot({
        path: join(tmpdir(), `helix-task-review-draft-slot-${width}.png`),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      const dialog = page.getByRole("dialog", {
        name: "Publish assignment?",
        exact: true,
      });
      await dialog
        .getByRole("button", { name: "Publish", exact: true })
        .click();
      await page.getByText("Publish unavailable", { exact: true }).waitFor();
      assert.equal(published, false);
      assert.equal(await dialog.isVisible(), true);
      failPublish = false;
      await dialog
        .getByRole("button", { name: "Publish", exact: true })
        .click();
      await page.getByRole("button", { name: "Grade", exact: true }).waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Publish", exact: true })
          .count(),
        0,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        false,
      );
      await page.screenshot({
        path: join(tmpdir(), `helix-task-review-slot-${width}.png`),
        fullPage: true,
      });
      await page.close();
    }
    console.log(
      "PASS exhausted attempts, attachment errors, single error state, file preview guard, valid pagination, deleted last page and grading history isolation",
    );
  } finally {
    await browser?.close();
    server.kill();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
