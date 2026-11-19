// Real routed UI with isolated synthetic HTTP fixtures; live persistence has a separate opt-in harness.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4239";
const output = join(tmpdir(), "helix-grading-review");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4239",
    "--strictPort",
  ],
  { cwd: new URL("..", import.meta.url), stdio: "ignore" },
);
let browser;
try {
  await mkdir(output, { recursive: true });
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready);
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    page.setDefaultTimeout(12000);
    const errors = [],
      writes = [],
      returns = [];
    page.on("pageerror", (failure) => errors.push(failure.message));
    const assignment = {
      id: 11,
      title: "A reading and writing assignment with a longer title",
      className: "Foundation B2",
      classId: 2,
      maxScore: 10,
      deadline: "2030-10-18T12:00:00Z",
      status: "Published",
      hasInteractiveExercise: true,
      updatedAt: "2026-10-18T01:00:00Z",
    };
    const detail = {
      id: 21,
      assignmentId: 11,
      assignmentTitle: assignment.title,
      studentId: 3,
      studentName: "Student with a long display name",
      attemptNumber: 2,
      submittedAt: "2026-10-18T02:00:00Z",
      status: "Submitted",
      textResponse:
        "This is the student's full written response, even without an automatically suggested score.",
      files: [
        {
          id: 31,
          fileName: "Reading-and-writing-assignment-student-response.pdf",
          fileSize: 5000,
        },
        { id: 32, fileName: "answer.docx", fileSize: 5000 },
      ],
      currentGrade: null,
      updatedAt: "2026-10-18T03:00:00Z",
    };
    let failSave = true,
      failFile = true,
      failDetail = true,
      failExercise = true;
    const paged = (items) => ({
      items,
      totalCount: items.length,
      pageNumber: 1,
      pageSize: 20,
      totalPages: 1,
    });
    await page.route("**/*microsoft_signalr*.js*", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: "export const HubConnectionState={Disconnected:0,Connected:1}; export const LogLevel={Warning:3}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
      }),
    );
    await page.route("**/api/**", async (route) => {
      const request = route.request(),
        endpoint = new URL(request.url()).pathname;
      if (!endpoint.startsWith("/api/")) return route.continue();
      let json = paged([]);
      if (endpoint === "/api/auth/refresh")
        json = {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 7,
            role: "Mentor",
            status: "Active",
            fullName: "Grading review",
            email: "grading@example.invalid",
          },
        };
      else if (endpoint.endsWith("unread-count")) json = { count: 0 };
      else if (endpoint === "/api/assignments") json = paged([assignment]);
      else if (endpoint === "/api/assignments/11/exercise/review") {
        if (failExercise)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic answer-key outage" },
          });
        json = {
          draft: {
            questions: [
              {
                id: "q1",
                kind: "MultipleChoice",
                prompt: "Select the matching choices",
                options: [
                  { id: "A", text: "First correct option" },
                  { id: "C", text: "Second correct option" },
                ],
                acceptedAnswers: ["A", "C"],
                points: 10,
                explanation: "Both choices match the passage.",
              },
            ],
          },
        };
      } else if (endpoint === "/api/submissions")
        json = paged([
          { ...detail, textResponse: null, updatedAt: "2026-10-18T01:00:00Z" },
        ]);
      else if (endpoint === "/api/submissions/21") {
        if (failDetail)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic detail unavailable" },
          });
        json = detail;
      } else if (endpoint.endsWith("/files/32/access-url")) {
        assert.equal(
          new URL(request.url()).searchParams.get("download"),
          "true",
        );
        json = {
          url: "https://files.example.invalid/answer.docx",
          expiresInMinutes: 15,
        };
      } else if (endpoint.endsWith("/files/31/access-url")) {
        if (failFile)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic file unavailable" },
          });
        json = {
          url: "https://files.example.invalid/answer.pdf",
          expiresInMinutes: 15,
        };
      } else if (
        endpoint === "/api/grades/submissions/21" &&
        request.method() === "POST"
      ) {
        writes.push(request.postDataJSON());
        if (failSave)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic grade unavailable" },
          });
        detail.currentGrade = {
          id: 41,
          ...request.postDataJSON(),
          gradedAt: "2026-10-18T04:00:00Z",
        };
        detail.status = "Graded";
        detail.updatedAt = "2026-10-18T04:00:00Z";
        json = { ...detail.currentGrade, isCurrent: true };
      } else if (endpoint.endsWith("/21/history"))
        json = detail.currentGrade
          ? [{ ...detail.currentGrade, isCurrent: true }]
          : [];
      else if (endpoint.endsWith("/21/return")) {
        returns.push(request.postDataJSON());
        detail.status = "Returned";
        json = detail.currentGrade;
      }
      await route.fulfill({ json });
    });
    await page.goto(origin + "/mentor/grading?assignmentId=11");
    await page
      .getByRole("button", { name: "Review & grade", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Review submission",
      exact: true,
    });
    await dialog
      .getByText("Synthetic detail unavailable", { exact: true })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Save grade", exact: true })
        .count(),
      0,
    );
    failDetail = false;
    await dialog.getByRole("button", { name: /Try again|Retry/i }).click();
    await dialog.getByText(detail.textResponse, { exact: true }).waitFor();
    await dialog
      .getByText("Synthetic answer-key outage", { exact: true })
      .waitFor();
    failExercise = false;
    await dialog.getByRole("button", { name: /Try again|Retry/i }).click();
    await dialog
      .locator("summary")
      .filter({ hasText: "Answer keys & explanations" })
      .click();
    await dialog
      .getByText(
        "Answer key: A. First correct option; C. Second correct option",
        { exact: true },
      )
      .waitFor();
    await dialog
      .getByText("Mentor Note / Explanation: Both choices match the passage.", {
        exact: true,
      })
      .waitFor();

    await dialog
      .getByRole("button", { name: "View file", exact: true })
      .click();
    await dialog
      .getByText("Synthetic file unavailable", { exact: true })
      .waitFor();
    assert.equal(
      await dialog.getByText(detail.textResponse, { exact: true }).isVisible(),
      true,
    );
    const wordRow = dialog.locator("li").filter({ hasText: "answer.docx" });
    assert.equal(
      await wordRow
        .getByRole("button", { name: "View file", exact: true })
        .count(),
      0,
    );
    await page.route("https://files.example.invalid/answer.docx", (route) =>
      route.fulfill({
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers: {
          "Content-Disposition": 'attachment; filename="answer.docx"',
        },
        body: "owned synthetic Word download",
      }),
    );
    const wordDownload = page.waitForEvent("download");
    await wordRow
      .getByRole("button", { name: "Download", exact: true })
      .click();
    assert.equal((await wordDownload).suggestedFilename(), "answer.docx");
    const score = dialog.getByRole("spinbutton", {
      name: "Score",
      exact: true,
    });
    const feedback = dialog.getByRole("textbox", {
      name: "Feedback",
      exact: true,
    });
    await score.fill("11");
    await feedback.fill("A clear response with useful examples.");
    assert.equal(
      await dialog
        .getByRole("button", { name: "Save grade", exact: true })
        .isDisabled(),
      true,
    );
    await score.fill("8.5");
    await dialog
      .getByRole("button", { name: "Save grade", exact: true })
      .click();
    await dialog
      .getByText("Synthetic grade unavailable", { exact: true })
      .waitFor();
    assert.equal(await score.inputValue(), "8.5");
    assert.equal(
      await feedback.inputValue(),
      "A clear response with useful examples.",
    );
    assert.equal(writes[0].expectedSubmissionUpdatedAt, "2026-10-18T03:00:00Z");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.equal(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
      true,
    );
    await page.screenshot({
      path: join(output, `grading-${width}.png`),
      fullPage: false,
    });
    await dialog
      .getByRole("button", { name: "Reload latest submission", exact: true })
      .click();
    const reload = page.getByRole("dialog", {
      name: "Reload latest submission?",
      exact: true,
    });
    await reload
      .getByRole("button", { name: "Discard and reload", exact: true })
      .click();
    await score.waitFor();
    assert.equal(
      await score.inputValue(),
      "",
      "Explicit reload discards edits even when the server version is unchanged",
    );
    assert.equal(await feedback.inputValue(), "");
    await score.fill("8.5");
    await feedback.fill("A clear response with useful examples.");
    failSave = false;
    await dialog
      .getByRole("button", { name: "Save grade", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(writes[1], writes[0]);
    assert.equal(returns.length, 0, "Saving must not release the grade");
    await page
      .getByRole("button", { name: "More actions", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Grade history", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Grade history", exact: true })
      .getByText("Current grade", { exact: true })
      .waitFor();
    await page
      .getByRole("dialog", { name: "Grade history", exact: true })
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await page
      .getByRole("button", { name: "More actions", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Return result", exact: true })
      .click();
    const confirm = page.getByRole("dialog", {
      name: "Return result?",
      exact: true,
    });
    await confirm
      .getByRole("button", { name: "Return result", exact: true })
      .click();
    await confirm.waitFor({ state: "hidden" });
    assert.equal(
      returns[0].expectedSubmissionUpdatedAt,
      "2026-10-18T04:00:00Z",
    );
    await page
      .getByRole("button", { name: "Review & grade", exact: true })
      .click();
    await dialog
      .getByRole("textbox", { name: "Correction reason", exact: true })
      .waitFor();
    await score.fill("9");
    assert.equal(
      await dialog
        .getByRole("button", { name: "Save grade", exact: true })
        .isDisabled(),
      true,
    );
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    const discard = page.getByRole("dialog", {
      name: "Discard unsaved grade?",
      exact: true,
    });
    await discard.waitFor();
    await discard
      .getByRole("button", { name: "Discard changes", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS ${width}px: detail retry, plain text/files, score bounds, retained failed save, fresh version, explicit return, history and discard protection`,
    );
  }
} finally {
  await browser?.close();
  server.kill();
}
