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
    for (const status of ["Draft", "Published", "PastDue", "Closed"]) {
      let removed = false,
        fail = true;
      const deletes = [];
      const row = { ...assignment(71), status };
      const { page, errors } = await setup("Mentor", 390, (route, req, url) => {
        if (
          req.method() === "DELETE" &&
          url.pathname === "/api/assignments/71"
        ) {
          deletes.push(req.postDataJSON());
          if (fail)
            return route.fulfill({
              status: 503,
              json: { message: "Delete unavailable" },
            });
          removed = true;
          return route.fulfill({ status: 204 });
        }
        if (url.pathname === "/api/assignments/options")
          return route.fulfill({ json: { classes: [], skillAreas: [] } });
        if (url.pathname === "/api/assignments")
          return route.fulfill({
            json: {
              items: removed ? [] : [row],
              totalCount: removed ? 0 : 1,
              pageNumber: 1,
              pageSize: 20,
              totalPages: 1,
            },
          });
        return empty(route);
      });
      await page.goto(`${origin}/mentor/assignments`);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByText(/all student submissions, answers, grades/)
        .waitFor();
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(deletes.length, 0);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await dialog
        .getByRole("button", { name: "Delete permanently", exact: true })
        .click();
      await dialog
        .getByRole("alert")
        .filter({ hasText: "Delete unavailable" })
        .waitFor();
      assert.equal(removed, false);
      fail = false;
      await dialog
        .getByRole("button", { name: "Delete permanently", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "No assignments found", exact: true })
        .waitFor();
      assert.equal(deletes.length, 2);
      assert.equal(deletes[1].expectedUpdatedAt, row.updatedAt);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        `PASS: permanent delete cancel, failure and retry (${status}, mocked API)`,
      );
    }
    const row = {
      ...assignment(1),
      status: "Draft",
      deadline: "2030-10-10T10:00:25.123Z",
    };
    let publishes = 0;
    const { page, errors } = await setup("Mentor", 390, (route, req, url) => {
      if (url.pathname === "/api/assignments/1/publish") {
        publishes++;
        row.status = "Published";
        return route.fulfill({ json: row });
      }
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
    await page
      .getByRole("button", { name: "Edit questions", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Edit details & deadline", exact: true })
        .isVisible(),
      true,
    );
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: path.join(screenshots, `mentor-assignment-list-${width}.png`),
        fullPage: true,
      });
      const card = page
        .getByRole("list", { name: "Assignments", exact: true })
        .locator(":scope > li")
        .first();
      for (const name of [
        "Edit questions",
        "Edit details & deadline",
        "Files",
        "Publish to class",
        "Delete",
      ]) {
        assert.equal(
          await card.getByRole("button", { name, exact: true }).isVisible(),
          true,
        );
      }
      if (width === 1440) {
        const bounds = await card.boundingBox();
        assert.ok(
          bounds && bounds.height <= 150,
          "Desktop assignment cards should stay compact without hiding actions",
        );
      }
    }
    await page.setViewportSize({ width: 390, height: 950 });
    await page
      .getByRole("button", { name: "Edit details & deadline", exact: true })
      .click();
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
    await page
      .getByRole("button", { name: "Publish to class", exact: true })
      .click();
    assert.equal(
      await dialog
        .getByText("Please review the consequence before continuing.")
        .count(),
      0,
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(publishes, 0);
    await page
      .getByRole("button", { name: "Publish to class", exact: true })
      .click();
    await dialog.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByText("Assignment opened.", { exact: true }).waitFor();
    assert.equal(publishes, 1);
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
  for (const width of [320, 390, 768, 1440]) {
    const answers = [];
    const longPassage = Array.from(
      { length: 24 },
      (_, index) =>
        `Paragraph ${index + 1}: Read the complete sentence before choosing an answer.`,
    ).join("\n");
    const { page, errors } = await setup(
      "Student",
      width,
      (route, req, url) => {
        if (url.pathname.endsWith("/response")) {
          answers.push(req.postDataJSON());
          return route.fulfill({ json: { updatedAt: "2026-09-30T00:01:00Z" } });
        }
        if (!url.pathname.endsWith("/exercise")) return empty(route);
        return route.fulfill({
          json: {
            assignmentId: 1,
            title:
              "Unit 2 · Reading and grammar practice — " +
              "LongUnbrokenAssignmentTitle".repeat(4),
            instructions: "Choose one answer for each question.",
            deadline: "2030-10-10T10:00:00Z",
            serverNow: new Date().toISOString(),
            acceptingAnswers: true,
            canWithdraw: false,
            questions: Array.from({ length: 12 }, (_, index) => ({
              id: `q${index + 1}`,
              kind: "SingleChoice",
              prompt: `Practice question ${index + 1}`,
              context: index === 11 ? longPassage : "",
              options: [
                { id: "A", text: "First answer" },
                { id: "B", text: "Second answer" },
              ],
              points: 1,
              hasImage: index === 11,
            })),
            imageUrls: {
              q12:
                "data:image/svg+xml," +
                encodeURIComponent(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="50"><text x="8" y="30">Question illustration</text></svg>',
                ),
            },
            answers: [],
            draftUpdatedAt: null,
            submissionId: null,
          },
        });
      },
    );
    await page.goto(`${origin}/student/assignments/1/exercise`);
    const navigation = page.getByRole("navigation", {
      name: "Question navigation",
    });
    // Long titles must not overlap the save/submit controls on small screens.
    const title = page.getByRole("heading", { level: 1 });
    await title.waitFor();
    const titleBounds = await title.boundingBox();
    const saveBounds = await page
      .getByRole("button", { name: "Save draft", exact: true })
      .boundingBox();
    assert.ok(titleBounds && saveBounds);
    assert.ok(
      titleBounds.x + titleBounds.width <= saveBounds.x ||
        titleBounds.y + titleBounds.height <= saveBounds.y ||
        saveBounds.x + saveBounds.width <= titleBounds.x ||
        saveBounds.y + saveBounds.height <= titleBounds.y,
      `Title overlaps exercise actions at ${width}px`,
    );
    if (width < 1024) {
      const toggle = page.getByRole("button", { name: /Question list/ });
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.click();
    }
    await navigation.waitFor();
    assert.equal(
      await page
        .locator("#exercise-controls")
        .getByRole("button", { name: "Next question", exact: true })
        .isVisible(),
      true,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Submit exercise", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(await navigation.getByRole("button").count(), 12);
    assert.equal(await page.locator('fieldset[id^="question-"]').count(), 1);
    await page.locator('input[value="B"]').check();
    await page.locator('input[value="B"]').focus();
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.locator('input[value="A"]').isChecked(), true);
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator('input[value="B"]').isChecked(), true);
    await page
      .getByRole("button", { name: "Next question", exact: true })
      .click();
    await page.getByText("Practice question 2", { exact: true }).waitFor();
    await page.locator('input[value="A"]').check();
    await page
      .getByRole("button", { name: "Previous question", exact: true })
      .click();
    assert.equal(await page.locator('input[value="B"]').isChecked(), true);
    await navigation
      .getByRole("button", {
        name: "Go to question 12, unanswered",
        exact: true,
      })
      .click();
    await page.getByText("Practice question 12", { exact: true }).waitFor();
    const passage = page.locator("#question-q12 details");
    await passage.getByText("Paragraph 24:", { exact: false }).waitFor();
    assert.equal(await passage.evaluate((element) => element.open), true);
    const passageText = passage.locator("div");
    assert.equal(
      await passageText.evaluate(
        (element) => element.scrollHeight > element.clientHeight,
      ),
      true,
    );
    await passageText.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    assert.ok(await passageText.evaluate((element) => element.scrollTop > 0));
    await passageText.evaluate((element) => {
      element.scrollTop = 0;
    });
    const passageBox = await passage.boundingBox();
    const promptBox = await page
      .getByText("Practice question 12", { exact: true })
      .boundingBox();
    if (width === 1440) assert.ok(passageBox.x < promptBox.x);
    else assert.ok(passageBox.y < promptBox.y);
    await passage.locator("summary").click();
    assert.equal(await passage.evaluate((element) => element.open), false);
    await passage.locator("summary").click();
    assert.equal(await passage.evaluate((element) => element.open), true);
    await page
      .getByRole("img", {
        name: "Source image/context for question 12",
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("link", { name: "Open full image" })
        .getAttribute("target"),
      "_blank",
    );
    await page.locator('input[value="B"]').check();
    assert.equal(await passage.evaluate((element) => element.open), true);
    await page.waitForFunction(
      () =>
        !Array.from(document.querySelectorAll("button")).find(
          (b) => b.textContent.trim() === "Submit exercise",
        )?.disabled,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Next question", exact: true })
        .isDisabled(),
      true,
    );
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Draft saved" }).waitFor();
    assert.ok(answers.length > 0);
    assert.deepEqual(answers.at(-1).answers, [
      { questionId: "q1", value: "B" },
      { questionId: "q12", value: "B" },
      { questionId: "q2", value: "A" },
    ]);
    const boxes = await navigation.getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => {
        const r = button.getBoundingClientRect();
        return { x: r.x, y: r.y };
      }),
    );
    assert.equal(boxes[0].y, boxes[3].y);
    assert.ok(boxes[4].y > boxes[0].y);
    if (width === 1440) {
      const sidebar = await page.locator("#exercise-controls").boundingBox();
      const content = await page
        .getByRole("region", { name: "Current question" })
        .boundingBox();
      assert.ok(sidebar.x < content.x);
      assert.ok(Math.abs(sidebar.width / content.width - 3 / 7) < 0.03);
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: path.join(screenshots, `student-question-workspace-${width}.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      `PASS: 30/70 question workspace, four-column navigation, retained answers and save (${width}px, mocked API)`,
    );
    await page.close();
  }
  {
    let deletes = 0,
      posts = 0,
      withdrawn = false,
      failDelete = true;
    const version = "2026-10-02T00:00:00Z";
    const { page, errors } = await setup("Student", 390, (route, req, url) => {
      if (url.pathname === "/api/submissions/42" && req.method() === "DELETE") {
        deletes++;
        assert.equal(req.postDataJSON().expectedUpdatedAt, version);
        if (failDelete)
          return route.fulfill({
            status: 409,
            json: { message: "Refresh before withdrawing." },
          });
        withdrawn = true;
        return route.fulfill({ json: { id: 42, status: "NotSubmitted" } });
      }
      if (url.pathname.endsWith("/submit")) {
        posts++;
        assert.deepEqual(req.postDataJSON().answers, [
          { questionId: "q1", value: "A" },
        ]);
        assert.ok(req.postDataJSON().idempotencyKey);
        withdrawn = false;
        return route.fulfill({ json: { id: 43 } });
      }
      if (url.pathname.endsWith("/response"))
        return route.fulfill({ json: { updatedAt: version } });
      if (!url.pathname.endsWith("/exercise")) return empty(route);
      return route.fulfill({
        json: {
          assignmentId: 1,
          title: "Withdrawal and resubmission",
          instructions: null,
          deadline: "2030-10-10T10:00:00Z",
          serverNow: new Date().toISOString(),
          acceptingAnswers: withdrawn,
          canWithdraw: !withdrawn && posts === 0,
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
          answers: [{ questionId: "q1", value: posts ? "A" : "B" }],
          draftUpdatedAt: version,
          submissionId: withdrawn ? null : posts ? 43 : 42,
          submissionStatus: withdrawn ? null : "Submitted",
          submissionUpdatedAt: withdrawn ? null : version,
        },
      });
    });
    await page.goto(`${origin}/student/assignments/1/exercise`);
    const withdraw = page.getByRole("button", {
      name: "Withdraw to edit",
      exact: true,
    });
    await withdraw.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    assert.equal(deletes, 0);
    await withdraw.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Withdraw to edit", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Refresh before withdrawing" })
      .waitFor();
    assert.equal(await page.locator('input[value="B"]').isChecked(), true);
    assert.equal(await page.locator('input[value="B"]').isDisabled(), true);
    failDelete = false;
    await withdraw.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Withdraw to edit", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Submit exercise", exact: true })
      .waitFor();
    assert.equal(deletes, 2);
    assert.equal(await page.locator('input[value="B"]').isChecked(), true);
    await page.locator('input[value="A"]').check();
    await page
      .getByRole("button", { name: "Submit exercise", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm submission", exact: true })
      .click();
    await page.getByText("Submission received", { exact: true }).waitFor();
    assert.equal(posts, 1);
    assert.equal(await page.locator('input[value="A"]').isChecked(), true);
    assert.equal(await page.locator('input[value="A"]').isDisabled(), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "PASS: withdrawal cancel, conflict, retry, restored answers and edited resubmission (mocked API)",
    );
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
    const saves = [];
    const { page, errors } = await setup("Student", 320, (route, req, url) => {
      if (url.pathname.endsWith("/response")) {
        saves.push(req.postDataJSON());
        return route.fulfill({ json: { updatedAt: "2026-09-30T00:01:00Z" } });
      }
      if (url.pathname.endsWith("/exercise"))
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Verb forms",
            instructions: null,
            deadline: "2030-10-10T10:00:00Z",
            serverNow: new Date().toISOString(),
            acceptingAnswers: true,
            canWithdraw: false,
            submissionId: null,
            imageUrls: {},
            draftUpdatedAt: null,
            answers: [],
            questions: [
              {
                id: "q1",
                kind: "FillBlank",
                prompt: "She _____ (live) there before she _____ (move).",
                context: "Exercise 1: Put the verbs into correct form",
                options: [],
                points: 10,
                hasImage: false,
              },
              {
                id: "q2",
                kind: "FillBlank",
                prompt: "He told me he (not/wear) that before.",
                context: "Exercise 2: Put the verbs into correct form",
                options: [],
                points: 10,
                hasImage: false,
              },
            ],
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/student/assignments/1/exercise`);
    await page
      .getByRole("textbox", { name: "Question 1, blank 1" })
      .fill("had lived");
    await page
      .getByRole("textbox", { name: "Question 1, blank 2" })
      .fill("moved");
    await page.screenshot({
      path: path.join(screenshots, "verb-form-320.png"),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    assert.deepEqual(saves.at(-1).answers, [
      { questionId: "q1", value: "had lived\nmoved" },
    ]);
    await page
      .getByRole("button", { name: "Next question", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "Question 2, answer" })
      .fill("had not worn");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    assert.deepEqual(saves.at(-1).answers, [
      { questionId: "q1", value: "had lived\nmoved" },
      { questionId: "q2", value: "had not worn" },
    ]);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: multi-blank and no-marker verb-form questions save separately on a 320px screen",
    );
    await page.close();
  }
  {
    const { page, errors } = await setup("Mentor", 320, (route, req, url) => {
      if (url.pathname.endsWith("/review"))
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Word manual fallback",
            maxScore: 10,
            assignmentStatus: "Draft",
            configured: false,
            status: "review",
            sourceName: "workbook.docx",
            sourceUrl: "https://example.test/original.docx",
            updatedAt: "2026-09-30T00:00:00Z",
            pages: [
              {
                number: 1,
                text: "Download the original Word file.",
                method: "docx-manual",
                warnings: [],
                imageUrl: "",
              },
            ],
            draft: { questions: [], reviewedPages: [], coverageNotes: "" },
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/mentor/assignments/1/exercise`);
    await page
      .getByText("No questions were recognized from this Word file.")
      .waitFor();
    assert.equal(
      await page
        .getByRole("link", { name: "Download original" })
        .getAttribute("href"),
      "https://example.test/original.docx",
    );
    await page.getByRole("button", { name: "Add question" }).click();
    assert.equal(await page.getByText("Essay · 1 points").isVisible(), true);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: path.join(screenshots, "editor-manual-word-320.png"),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      "PASS: unsupported Word keeps original and offers manual question authoring on 320px",
    );
    await page.close();
  }
  {
    let version = "2026-09-30T00:00:00Z",
      fail = true;
    let failRead = false;
    const writes = [];
    let rejectApproval = false;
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
        if (rejectApproval)
          return route.fulfill({
            status: 400,
            json: {
              errors: {
                Draft: [
                  "Question q1: select exactly one existing correct option.\nQuestion q1: provide unique, nonempty options.",
                  "Question q1: select exactly one existing correct option.",
                ],
              },
            },
          });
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
    assert.equal(
      await page.getByText(/PDF conversion is currently unavailable/).count(),
      0,
    );
    assert.equal(
      await page.getByText(/Compare every question, passage/).isVisible(),
      false,
    );
    assert.equal(await page.locator("#exercise-source").isVisible(), false);
    assert.equal(
      await page
        .getByText("Included / skipped content", { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page.getByText("Source page", { exact: true }).isVisible(),
      false,
    );
    await page
      .getByRole("button", { name: "Compare with source", exact: true })
      .click();
    assert.equal(await page.locator("#exercise-source").isVisible(), true);
    await field.fill("Edited prompt");
    await page
      .getByRole("button", { name: "Save questions", exact: true })
      .click();
    await page.getByText("Save unavailable", { exact: true }).waitFor();
    assert.equal(await field.inputValue(), "Edited prompt");
    assert.equal(writes[0].draft.questions[0].prompt, "Edited prompt");
    fail = false;
    await page
      .getByRole("button", { name: "Save questions", exact: true })
      .click();
    await page
      .getByText("Questions saved. Publish from Assignments when ready.", {
        exact: true,
      })
      .first()
      .waitFor();
    await page
      .getByRole("radio", { name: "Correct answer: option 2", exact: true })
      .check();
    await page
      .getByRole("button", { name: "Save questions", exact: true })
      .click();
    await page
      .getByText("Questions saved. Publish from Assignments when ready.", {
        exact: true,
      })
      .first()
      .waitFor();
    assert.equal(writes.at(-1).approve, false);
    assert.equal(writes.at(-1).expectedUpdatedAt, "2026-09-30T00:01:00Z");
    assert.deepEqual(writes.at(-1).draft.questions[0].acceptedAnswers, ["B"]);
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
    rejectApproval = true;
    await page
      .getByRole("button", { name: "Save questions", exact: true })
      .click();
    const validation = page
      .getByRole("alert")
      .filter({ hasText: "select exactly one existing correct option" });
    await validation.waitFor();
    assert.equal(
      await validation.innerText(),
      "Question q1: select exactly one existing correct option.\nQuestion q1: provide unique, nonempty options.",
    );
    assert.equal(await field.inputValue(), "Edited prompt");
    await page
      .getByRole("button", { name: "Hide source", exact: true })
      .click();
    await field.fill("Edited prompt for layout check");
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      await page.evaluate(() => window.scrollTo(0, 0));
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: path.join(screenshots, `editor-compact-${width}.png`),
        fullPage: true,
      });
      const controls = page.getByRole("complementary", {
        name: "Teacher question controls",
      });
      assert.equal(
        await controls
          .getByRole("button", { name: "Next question", exact: true })
          .isVisible(),
        true,
      );
      if (width === 1440) {
        const left = await controls.boundingBox();
        const right = await page
          .getByRole("region", { name: "Question editor" })
          .boundingBox();
        assert.ok(left.x < right.x && Math.abs(left.y - right.y) < 2);
        assert.ok(Math.abs(left.width / right.width - 3 / 7) < 0.03);
      }
    }
    console.log(
      "PASS: compact editor keeps source comparison, hides manual review gates, deduplicates errors and fits four viewport widths",
    );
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
      "PASS: teacher edit and save preserve correct key B without a separate approval action (API mock)",
    );
    const writesBeforePreview = writes.length;
    await page
      .getByRole("button", { name: "Add question", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Preview questions", exact: true })
      .click();
    const previewNav = page.getByRole("navigation", {
      name: "Preview question navigation",
    });
    await previewNav
      .getByRole("button", { name: "Preview question 1", exact: true })
      .click();
    await page.locator('input[value="B"]').check();
    const previewControls = page.getByRole("complementary", {
      name: "Preview question controls",
    });
    await previewControls
      .getByRole("button", { name: "Next", exact: true })
      .click();
    assert.equal(await page.locator('fieldset[id^="question-"]').count(), 1);
    await page.locator('input[value="A"]').check();
    await previewControls
      .getByRole("button", { name: "Previous", exact: true })
      .click();
    assert.equal(await page.locator('input[value="B"]').isChecked(), true);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      if (width === 1440) {
        const left = await previewControls.boundingBox();
        const right = await page
          .getByRole("region", { name: "Preview current question" })
          .boundingBox();
        assert.ok(left.x < right.x && Math.abs(left.y - right.y) < 2);
        assert.ok(Math.abs(left.width / right.width - 3 / 7) < 0.03);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: path.join(screenshots, `teacher-student-preview-${width}.png`),
        fullPage: true,
      });
    }
    await page
      .getByRole("button", { name: "Back to editing", exact: true })
      .click();
    assert.equal(await field.inputValue(), "Edited prompt for layout check");
    assert.equal(writes.length, writesBeforePreview);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: teacher preview uses 30/70 single-question layout, retains trial answers and never saves them",
    );
    await page.close();
  }
  {
    let putCount = 0;
    let failGetAfterPut = true;
    let currentVersion = "2026-10-02T10:00:00Z";
    let draft = {
      questions: [
        {
          id: "q1",
          kind: "SingleChoice",
          prompt: "Initial prompt",
          context: "",
          options: [
            { id: "A", text: "A" },
            { id: "B", text: "B" },
          ],
          acceptedAnswers: ["A"],
          points: 5,
          sourcePage: 1,
          image: null,
          explanation: null,
        },
      ],
      reviewedPages: [],
      coverageNotes: "",
    };

    const { page, errors } = await setup("Mentor", 768, (route, req, url) => {
      if (url.pathname.endsWith("/draft")) {
        putCount++;
        const body = req.postDataJSON();
        draft = body.draft;
        currentVersion = "2026-10-02T10:01:00Z";
        return route.fulfill({ status: 204 });
      }
      if (url.pathname.endsWith("/review")) {
        if (putCount > 0 && failGetAfterPut) {
          return route.fulfill({
            status: 503,
            json: { message: "Refresh unavailable" },
          });
        }
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Save recovery test",
            maxScore: 5,
            assignmentStatus: "Draft",
            configured: false,
            status: "review",
            updatedAt: currentVersion,
            pages: [],
            draft,
          },
        });
      }
      return empty(route);
    });

    await page.goto(`${origin}/mentor/assignments/1/exercise`);
    const field = page.locator("textarea").nth(0);
    await field.waitFor();
    await field.fill("Updated prompt to save");

    const saveBtn = page.getByRole("button", {
      name: "Save questions",
      exact: true,
    });
    await saveBtn.click();

    // PUT succeeded (putCount === 1), but GET failed
    assert.equal(putCount, 1);
    await page
      .getByText("Saved to server, but status refresh failed.")
      .waitFor();

    // Verify Save button is disabled to prevent sending stale baseVersion PUT
    assert.equal(await saveBtn.isDisabled(), true);

    // Verify prompt is still visible on screen
    assert.equal(
      await page.locator("textarea").nth(0).inputValue(),
      "Updated prompt to save",
    );

    // Teacher continues editing questions after sync error
    await field.fill("Edited further after sync error");
    assert.equal(await field.inputValue(), "Edited further after sync error");

    // Click Reload to sync - must prompt confirmation because edits are dirty
    const reloadBtn = page.getByRole("button", {
      name: "Reload to sync",
      exact: true,
    });
    await reloadBtn.click();

    const reloadDialog = page.getByRole("dialog");
    await reloadDialog.getByText("Reload saved version?").waitFor();

    // Cancel / Keep editing preserves dirty edits
    await reloadDialog
      .getByRole("button", { name: "Keep editing", exact: true })
      .click();
    assert.equal(await field.inputValue(), "Edited further after sync error");
    assert.equal(putCount, 1, "Must not trigger any duplicate PUT");

    // Click Reload to sync again and confirm discard
    failGetAfterPut = false;
    await reloadBtn.click();
    await reloadDialog
      .getByRole("button", { name: "Discard edits and reload", exact: true })
      .click();

    // Reload succeeds and Save button is enabled with saved server version
    await page
      .getByText("Saved to server, but status refresh failed.")
      .waitFor({ state: "hidden" });
    assert.equal(await saveBtn.isDisabled(), false);
    assert.equal(
      await page.locator("textarea").nth(0).inputValue(),
      "Updated prompt to save",
    );
    assert.equal(putCount, 1, "Must not trigger any duplicate PUT");

    console.log(
      "PASS: teacher save PUT success with GET failure preserves draft, blocks duplicate stale PUT, warns before discarding edits, and syncs on reload",
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    let studentReads = 0;
    let submissions = 0;
    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );

    const { page, errors } = await setup("Student", 768, (route, req, url) => {
      if (url.pathname === "/api/mock-image-expired.png") {
        return route.fulfill({
          status: 403,
          body: "Expired presigned URL",
        });
      }
      if (url.pathname === "/api/mock-image-fresh.png") {
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          body: png1x1,
        });
      }
      if (url.pathname.endsWith("/submit")) {
        submissions++;
        return route.fulfill({ status: 204 });
      }
      if (url.pathname.endsWith("/exercise")) {
        studentReads++;
        if (studentReads === 2)
          return route.fulfill({
            status: 503,
            json: { message: "Image refresh unavailable" },
          });
        const isFresh = studentReads > 2;
        return route.fulfill({
          json: {
            assignmentId: 2,
            title: "Question image retry regression",
            instructions: null,
            deadline: "2030-10-10T10:00:00Z",
            serverNow: new Date().toISOString(),
            acceptingAnswers: true,
            canWithdraw: false,
            submissionId: submissions > 0 ? 101 : null,
            submissionStatus: submissions > 0 ? "Submitted" : null,
            draftUpdatedAt: "2026-10-02T10:00:00Z",
            imageUrls: {
              q1: isFresh
                ? `${origin}/api/mock-image-fresh.png`
                : `${origin}/api/mock-image-expired.png`,
            },
            answers: [],
            questions: [
              {
                id: "q1",
                kind: "SingleChoice",
                prompt: "Identify the object in the image",
                context: "",
                options: [
                  { id: "A", text: "Option A" },
                  { id: "B", text: "Option B" },
                ],
                points: 10,
                hasImage: true,
              },
            ],
          },
        });
      }
      return empty(route);
    });

    await page.goto(`${origin}/student/assignments/2/exercise`);

    // Image initially points to expired presigned URL -> error banner appears
    await page.getByText("Unable to load question image.").waitFor();
    const submitBtn = page.getByRole("button", {
      name: "Submit exercise",
      exact: true,
    });

    // Verification: Submit button is disabled while image fails to load
    assert.equal(
      await submitBtn.isDisabled(),
      true,
      "Submit button must be disabled when question image failed to load",
    );

    // Even if student answers the question, submission is blocked until image loads
    await page.locator('input[value="A"]').check();
    assert.equal(
      await submitBtn.isDisabled(),
      true,
      "Submit button must remain disabled while question image is unverified",
    );

    // Student clicks Retry loading image -> calls refreshImages -> gets fresh presigned URL
    const retryBtn = page.getByRole("button", {
      name: "Retry loading image",
      exact: true,
    });
    await retryBtn.click();
    await page.getByText("Unable to load question image.").waitFor();
    assert.equal(await submitBtn.isDisabled(), true);
    await retryBtn.click();

    // A failed refresh keeps the warning; a later successful refresh provides a new URL.
    assert.ok(
      studentReads >= 3,
      "Retry loading image must fetch fresh exercise status",
    );

    // Fresh image loads successfully -> error banner disappears
    await page
      .getByText("Unable to load question image.")
      .waitFor({ state: "hidden" });

    // Wait until Submit button becomes enabled once image is loaded into state
    await page.waitForFunction(() => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Submit exercise"),
      );
      return btn && !btn.disabled;
    });

    // Verify Submit button is now enabled
    assert.equal(
      await submitBtn.isDisabled(),
      false,
      "Submit button must be enabled once question image loads successfully",
    );

    // Student submits the exercise
    await submitBtn.click();
    const submitDialog = page.getByRole("dialog");
    await submitDialog
      .getByRole("button", { name: "Confirm submission", exact: true })
      .click();

    await page.getByText("Submission received").waitFor();
    assert.equal(submissions, 1, "Submission must succeed");

    console.log(
      "PASS: question image error on expired URL blocks submission; retry fetches fresh presigned URL, re-renders image, and enables submission",
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    let status = "review";
    let uploads = 0;
    let uploadBody = "";
    const { page, errors } = await setup("Mentor", 768, (route, req, url) => {
      if (url.pathname.endsWith("/import")) {
        uploads++;
        uploadBody = req.postData() ?? "";
        status = "queued";
        return route.fulfill({ status: 202 });
      }
      if (url.pathname.endsWith("/review"))
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Replace file",
            maxScore: 10,
            assignmentStatus: "Draft",
            configured: false,
            status,
            sourceName: "old.docx",
            updatedAt: "2026-09-30T00:00:00Z",
            pages: [
              {
                number: 1,
                text: "Original",
                method: "docx-native",
                warnings: [],
                imageUrl: "",
              },
            ],
            draft: {
              questions: [
                {
                  id: "q1",
                  kind: "SingleChoice",
                  prompt: "Old question",
                  context: "",
                  options: [
                    { id: "A", text: "One" },
                    { id: "B", text: "Two" },
                  ],
                  acceptedAnswers: ["A"],
                  points: 10,
                  sourcePage: 1,
                  reviewed: false,
                  image: null,
                  explanation: null,
                },
              ],
              reviewedPages: [],
              coverageNotes: "",
            },
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/mentor/assignments/1/exercise`);
    const fileInput = page.locator(
      'label:has-text("Replace Word/PDF file") input[type=file]',
    );
    await fileInput.setInputFiles({
      name: "new.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: Buffer.from("dummy docx"),
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Keep current file" })
      .click();
    assert.equal(uploads, 0);
    await fileInput.setInputFiles({
      name: "new.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: Buffer.from("dummy docx"),
    });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Replace file" })
      .click();
    await page.getByText(/Queued for conversion/).waitFor();
    assert.equal(uploads, 1);
    assert.match(uploadBody, /expectedUpdatedAt/);
    assert.match(uploadBody, /2026-09-30T00:00:00Z/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: replacing an imported Word file requires confirmation and sends the exercise version",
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
      .getByText("Saved draft loaded", {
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
      .getByText(
        "Choose a nonempty Word (.docx, .doc) or PDF file up to 50 MB.",
        {
          exact: true,
        },
      )
      .waitFor();
    await input.setInputFiles({
      name: "too-small.docx",
      mimeType: "application/octet-stream",
      buffer: Buffer.alloc(4),
    });
    await page
      .getByText(
        "Choose a nonempty Word (.docx, .doc) or PDF file up to 50 MB.",
        {
          exact: true,
        },
      )
      .waitFor();
    assert.equal(uploads, 0, "Undersized files must not reach the import API");
    await input.setInputFiles({
      name: "source.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    await page
      .getByText(
        "PDF conversion is unavailable. You can still import Word files.",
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
    await input.setInputFiles({
      name: "legacy.doc",
      mimeType: "application/msword",
      buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    });
    await page.waitForFunction(
      () => document.querySelector('input[type="file"]').disabled === false,
    );
    assert.equal(uploads, 3, "Legacy Word should reach the manual import flow");
    assert.deepEqual(errors, []);
    console.log(
      `PASS: upload layout, empty/PDF guards, failed upload and same-file retry (${width}px, API mock)`,
    );
    await page.close();
  }
  for (const state of ["loading", "error", "empty", "no-skills"]) {
    let ready = false,
      posts = 0;
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const { page, errors } = await setup(
      "Mentor",
      390,
      async (route, req, url) => {
        if (req.method() === "POST") {
          posts++;
          return route.fulfill({ status: 500 });
        }
        if (url.pathname.endsWith("/options")) {
          if (state === "loading" && !ready) await gate;
          if (state === "error" && !ready)
            return route.fulfill({
              status: 503,
              json: { message: "Options temporarily unavailable" },
            });
          return route.fulfill({
            json: {
              classes:
                state === "empty" && !ready ? [] : [{ id: 1, name: "Class A" }],
              skillAreas:
                state === "no-skills" && !ready
                  ? []
                  : [{ id: 1, name: "Writing" }],
            },
          });
        }
        return empty(route);
      },
    );
    await page.goto(`${origin}/mentor/assignments`);
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    const labels = {
      loading: "Loading your classes and skill areas…",
      error: "Could not load assignment options",
      empty: "No eligible classes assigned",
      "no-skills": "No skill areas available",
    };
    await dialog.getByText(labels[state], { exact: true }).waitFor();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Next: upload file", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(posts, 0);
    await page.screenshot({
      path: path.join(screenshots, `create-${state}.png`),
      fullPage: true,
    });
    ready = true;
    if (state === "loading") release();
    else
      await dialog
        .getByRole("button", {
          name: /Retry loading options|Refresh classes|Refresh options/,
        })
        .click();
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Class", exact: true })
        .inputValue(),
      "1",
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS: create assignment ${state} state is explained, blocks creation, and recovers without writes`,
    );
    await page.close();
  }
  for (const width of [320, 390, 768, 1440]) {
    let fail = true;
    const posts = [];
    const { page, errors } = await setup("Mentor", width, (route, req, url) => {
      if (url.pathname.endsWith("/options"))
        return route.fulfill({
          json: {
            classes: [{ id: 1, name: "Class A" }],
            skillAreas: [{ id: 1, name: "Writing" }],
          },
        });
      if (url.pathname === "/api/assignments" && req.method() === "POST") {
        posts.push(req.postDataJSON());
        return fail
          ? route.fulfill({
              status: 503,
              json: { message: "Create unavailable" },
            })
          : route.fulfill({ json: { ...assignment(88), status: "Draft" } });
      }
      if (url.pathname.endsWith("/88/exercise/review"))
        return route.fulfill({
          json: {
            assignmentId: 88,
            title: "New exercise",
            maxScore: 10,
            assignmentStatus: "Draft",
            configured: false,
            status: "none",
            pages: [],
          },
        });
      return empty(route);
    });
    await page.goto(`${origin}/mentor/assignments`);
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    const create = dialog.getByRole("button", {
      name: "Next: upload file",
      exact: true,
    });
    await dialog
      .getByRole("combobox", { name: "Skill area", exact: true })
      .waitFor();
    if (width === 1440) {
      await page.setViewportSize({ width: 1366, height: 650 });
      assert.equal(
        await dialog.evaluate((n) => n.scrollHeight > n.clientHeight),
        false,
        "Basic form fits a short desktop viewport",
      );
      await dialog.locator("summary").click();
      assert.equal(
        await dialog
          .getByRole("textbox", { name: "Title", exact: true })
          .isVisible(),
        false,
      );
      assert.equal(
        await dialog.evaluate((n) => n.scrollHeight > n.clientHeight),
        false,
        "Options replace details instead of extending the dialog",
      );
      await page.screenshot({
        path: path.join(screenshots, "create-options-short-desktop.png"),
        fullPage: true,
      });
      await dialog
        .getByRole("spinbutton", { name: "Maximum score", exact: true })
        .fill("0");
      await create.click();
      assert.equal(posts.length, 0);
      assert.equal(
        await dialog.locator("details").evaluate((n) => n.open),
        false,
        "Missing required details are revealed on submit",
      );
      await page.screenshot({
        path: path.join(screenshots, "create-basic-short-desktop.png"),
        fullPage: true,
      });
      await dialog.locator("summary").click();
      await dialog
        .getByRole("spinbutton", { name: "Maximum score", exact: true })
        .fill("10");
      await dialog.locator("summary").click();
      await page.setViewportSize({ width, height: 950 });
    }
    assert.equal(
      await dialog
        .getByText("How will students complete this assignment?")
        .count(),
      0,
    );
    assert.equal(
      await dialog
        .getByRole("radio", { name: "Online exercise", exact: true })
        .isVisible(),
      false,
    );
    assert.equal(
      await dialog.locator("details").evaluate((n) => n.open),
      false,
    );
    await page.screenshot({
      path: path.join(screenshots, `create-ready-${width}.png`),
      fullPage: true,
    });
    assert.equal(
      await dialog.evaluate((n) => n.scrollWidth > n.clientWidth),
      false,
      `Dialog overflow at ${width}`,
    );
    await create.click();
    assert.equal(posts.length, 0, "Required fields must block POST");
    await dialog
      .getByRole("combobox", { name: "Skill area", exact: true })
      .selectOption("1");
    await dialog
      .getByRole("textbox", { name: "Title", exact: true })
      .fill("Unit 2 practice");
    await dialog
      .locator('input[type="datetime-local"]')
      .fill("2030-10-10T17:00");
    await dialog.locator("summary").click();
    await dialog
      .getByRole("spinbutton", { name: "Maximum score", exact: true })
      .fill("0");
    await dialog.locator("summary").click();
    await create.click();
    assert.equal(
      posts.length,
      0,
      "Invalid advanced settings must not create an assignment",
    );
    assert.equal(
      await dialog.locator("details").evaluate((n) => n.open),
      true,
      "Reveal an invalid advanced field",
    );
    await dialog
      .getByRole("spinbutton", { name: "Maximum score", exact: true })
      .fill("10");
    await dialog.locator("summary").click();
    await create.click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "Create unavailable" })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("textbox", { name: "Title", exact: true })
        .inputValue(),
      "Unit 2 practice",
    );
    fail = false;
    await create.click();
    await page.waitForURL("**/mentor/assignments/88/exercise");
    assert.equal(posts.length, 2);
    assert.equal(posts[1].deadline, "2030-10-10T10:00:00.000Z");
    assert.equal(posts[1].classId, 1);
    assert.equal(posts[1].maxScore, 10);
    assert.equal(posts[1].allowLateSubmission, false);
    assert.deepEqual(errors, []);
    console.log(
      `PASS: required fields, retained input after create failure, create-and-upload navigation and layout (${width}px)`,
    );
    // The alternate path must remain available, without navigating to the editor.
    await page.goto(`${origin}/mentor/assignments`);
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    await dialog.locator("summary").click();
    await dialog.getByRole("radio", { name: /File submission/ }).check();
    await dialog.locator("summary").click();
    await dialog
      .getByRole("combobox", { name: "Skill area", exact: true })
      .selectOption("1");
    await dialog
      .getByRole("textbox", { name: "Title", exact: true })
      .fill("Written homework");
    await dialog
      .locator('input[type="datetime-local"]')
      .fill("2030-10-10T17:00");
    await dialog.locator("summary").click();
    await dialog
      .getByRole("checkbox", { name: "Allow resubmissions", exact: true })
      .check();
    await dialog
      .getByRole("combobox", { name: "Maximum resubmissions", exact: true })
      .selectOption("2");
    await dialog
      .getByRole("button", { name: "Create draft", exact: true })
      .click();
    await page
      .getByText("Assignment created as a draft.", { exact: true })
      .waitFor();
    assert.equal(new URL(page.url()).pathname, "/mentor/assignments");
    assert.equal(posts.at(-1).maxResubmissionCount, 2);
    assert.equal(posts.at(-1).allowResubmission, true);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser?.close();
  vite.kill();
}
