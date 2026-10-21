// Real routes, synthetic HTTP fixtures only: no live database/storage mutations.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4237";
const output = path.join(tmpdir(), "helix-reuse-assignment");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4237",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
const stamp = "2026-10-17T01:00:00Z";
const source = {
  id: 11,
  classId: 1,
  className: "Foundation B2",
  title: "Grammar and reading practice",
  instructions: "Answer all questions.",
  skillAreaId: 2,
  skillAreaName: "Grammar",
  deadline: "2030-10-15T10:00:00Z",
  status: "Published",
  hasInteractiveExercise: true,
  maxScore: 10,
  maxSubmissionFiles: 2,
  allowLateSubmission: false,
  latePenaltyPercent: 0,
  allowResubmission: true,
  maxResubmissionCount: 2,
  updatedAt: stamp,
};
const saved = {
  id: 4,
  title: "Previously saved reading exercise",
  skillAreaId: 2,
  skillAreaName: "Grammar",
  status: "ready",
  questionCount: 2,
  updatedAt: stamp,
};
const paged = (items, pageNumber = 1, totalPages = 1) => ({
  items,
  totalCount: totalPages > 1 ? 21 : items.length,
  pageNumber,
  pageSize: 20,
  totalPages,
});
let browser;
async function open(width, route = "/mentor/assignments", role = "Mentor") {
  const page = await browser.newPage({
    viewport: { width, height: 950 },
    timezoneId: "Asia/Ho_Chi_Minh",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  const errors = [],
    snapshots = [],
    copies = [],
    updates = [],
    reads = [];
  const behavior = {
    failAssign: false,
    failUpdate: false,
    failList: false,
    noClasses: false,
    studentAnswers: [],
    studentSubmitted: false,
  };
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*microsoft_signalr*.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `export const LogLevel={Warning:3}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}`,
    }),
  );
  await page.route("**/api/**", async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      endpoint = url.pathname;
    if (!endpoint.startsWith("/api/")) return r.continue();
    let json = paged([]);
    if (endpoint === "/api/auth/refresh")
      json = {
        isAuthenticated: true,
        accessToken: "synthetic",
        user: {
          id: 7,
          role,
          status: "Active",
          fullName: "Reuse Review",
          email: "review@example.invalid",
        },
      };
    else if (endpoint.endsWith("unread-count")) json = { count: 0 };
    else if (endpoint === "/api/learningprofiles/me")
      json = { isCompleted: true };
    else if (endpoint === "/api/assessments/active") json = [];
    else if (role === "Student" && endpoint === "/api/assignments/11/exercise")
      json = {
        assignmentId: 11,
        title: source.title,
        instructions: source.instructions,
        deadline: source.deadline,
        acceptingAnswers: !behavior.studentSubmitted,
        questions: [
          {
            id: "q1",
            kind: "MultipleChoice",
            prompt: "Select the pets",
            context: "",
            points: 10,
            hasImage: false,
            options: [
              { id: "A", text: "Cat" },
              { id: "B", text: "Tiger" },
              { id: "C", text: "Dog" },
            ],
          },
        ],
        imageUrls: {},
        answers: behavior.studentAnswers,
        draftUpdatedAt: stamp,
        submissionId: behavior.studentSubmitted ? 90 : null,
        submissionStatus: behavior.studentSubmitted ? "Submitted" : null,
        submissionUpdatedAt: behavior.studentSubmitted ? stamp : null,
        serverNow: new Date().toISOString(),
        canWithdraw: false,
      };
    else if (role === "Student" && endpoint.endsWith("/exercise/response")) {
      updates.push(req.postDataJSON());
      behavior.studentAnswers = req.postDataJSON().answers;
      json = { updatedAt: stamp };
    } else if (role === "Student" && endpoint.endsWith("/exercise/submit")) {
      copies.push(req.postDataJSON());
      behavior.studentAnswers = req.postDataJSON().answers;
      behavior.studentSubmitted = true;
      json = null;
    } else if (endpoint === "/api/assignments/options")
      json = {
        classes: behavior.noClasses
          ? []
          : [
              { id: 1, name: "Foundation B2" },
              { id: 2, name: "Foundation A1" },
            ],
        skillAreas: [{ id: 2, name: "Grammar" }],
      };
    else if (endpoint === "/api/assignments") {
      reads.push(Object.fromEntries(url.searchParams));
      if (behavior.failList)
        return r.fulfill({
          status: 503,
          json: { message: "Synthetic list unavailable" },
        });
      const p = Number(url.searchParams.get("pageNumber") || 1);
      const rows =
        p === 2
          ? [{ ...source, id: 31, title: "Another saved assignment" }]
          : [
              source,
              {
                ...source,
                id: 12,
                title: "File-only homework",
                hasInteractiveExercise: false,
              },
            ];
      json = paged(
        url.searchParams.get("search") === "none" ? [] : rows,
        p,
        url.searchParams.get("search") ? 1 : 2,
      );
    } else if (endpoint === "/api/exercise-templates") json = paged([saved]);
    else if (endpoint === "/api/exercise-templates/4")
      json = {
        ...saved,
        draftJson: JSON.stringify({
          questions: [{ points: 3 }, { points: 7 }],
        }),
      };
    else if (endpoint.startsWith("/api/exercise-templates/from-assignment/")) {
      snapshots.push({ endpoint, body: req.postDataJSON() });
      json = { ...saved, id: 8, title: source.title };
    } else if (endpoint.match(/^\/api\/exercise-templates\/\d+\/assign$/)) {
      copies.push(req.postDataJSON());
      if (behavior.failAssign)
        return r.fulfill({
          status: 503,
          json: { message: "Synthetic copy unavailable" },
        });
      json = {
        ...source,
        id: 88,
        ...req.postDataJSON(),
        status: "Draft",
        maxScore: 100,
        className: "Foundation A1",
        updatedAt: stamp,
      };
    } else if (endpoint === "/api/assignments/88" && req.method() === "PUT") {
      updates.push(req.postDataJSON());
      if (behavior.failUpdate)
        return r.fulfill({
          status: 503,
          json: { message: "Synthetic settings unavailable" },
        });
      json = {
        ...source,
        id: 88,
        ...req.postDataJSON(),
        status: "Draft",
        updatedAt: stamp,
      };
    } else if (endpoint.endsWith("/exercise/review"))
      json = {
        assignmentId: 88,
        title: source.title,
        assignmentStatus: "Draft",
        configured: true,
        status: "none",
        maxScore: 10,
        pages: [],
        draft: { questions: [], reviewedPages: [], coverageNotes: "" },
      };
    else if (endpoint === "/api/classes" || endpoint === "/api/classes/1") {
      const c = {
        id: 1,
        name: "Foundation B2",
        courseId: 1,
        courseName: "English",
        status: "Active",
        mentorId: 7,
        mentorName: "Reuse Review",
        scheduleSlots: [],
        activeEnrollmentsCount: 5,
        sessionsCount: 1,
      };
      json = endpoint.endsWith("/1") ? c : paged([c]);
    } else if (endpoint === "/api/sessions" || endpoint === "/api/sessions/3") {
      const session = {
        id: 3,
        mentorId: 7,
        classId: Number(url.searchParams.get("classId") || 1),
        className: "Foundation B2",
        title: "Reading lesson",
        sessionDate: "2030-10-10",
        startTime: "17:00:00",
        endTime: "18:00:00",
        status: "Upcoming",
        updatedAt: stamp,
      };
      json = endpoint.endsWith("/3") ? session : paged([session]);
    }
    return r.fulfill({ json });
  });
  await page.goto(origin + route);
  return { page, errors, behavior, snapshots, copies, updates, reads };
}
async function configure(dialog, classId = "2") {
  const select = dialog.getByRole("combobox", { name: "Class", exact: true });
  await select.waitFor();
  if (await select.isEnabled()) await select.selectOption(classId);
  const slot = dialog.getByRole("combobox", { name: "Slot", exact: true });
  if (await slot.count()) await slot.selectOption("3");
  await dialog
    .getByRole("textbox", { name: "Assignment title", exact: true })
    .fill("Reused grammar practice");
  await dialog
    .getByLabel("New deadline", { exact: true })
    .fill("2030-10-20T18:30");
}
try {
  await mkdir(output, { recursive: true });
  let ready = false;
  for (let i = 0; i < 80; i++) {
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
  for (const width of [375, 1440]) {
    const { page, errors, updates, copies } = await open(
      width,
      "/student/assignments/11/exercise",
      "Student",
    );
    await page
      .getByText("Choose all answers that apply", { exact: true })
      .waitFor();
    const choices = page.locator("#question-q1").getByRole("checkbox");
    assert.equal(await choices.count(), 3);
    await choices.nth(2).check();
    await choices.nth(0).check();
    await choices.nth(1).check();
    await choices.nth(1).uncheck();
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.getByText("Draft saved", { exact: true }).waitFor();
    assert.deepEqual(updates.at(-1).answers, [
      { questionId: "q1", value: "A,C" },
    ]);
    await page.reload();
    await choices.nth(0).waitFor();
    assert.equal(await choices.nth(0).isChecked(), true);
    assert.equal(await choices.nth(1).isChecked(), false);
    assert.equal(await choices.nth(2).isChecked(), true);
    assert.equal(
      await page.getByText(/Answer key|Check answer|Show answer/).count(),
      0,
    );
    await page
      .getByRole("button", { name: "Submit exercise", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirm submission", exact: true })
      .click();
    await page.getByText("Submission received", { exact: true }).waitFor();
    assert.deepEqual(copies[0].answers, [{ questionId: "q1", value: "A,C" }]);
    assert.ok(copies[0].idempotencyKey);
    assert.equal(await choices.nth(0).isDisabled(), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS ${width}px: Student multi-answer selection, saved draft reload and confirmed submission`,
    );
  }
  {
    const { page, errors } = await open(375);
    const created = { ...source, id: 88, status: "Draft", updatedAt: stamp };
    const draft = {
      questions: [
        {
          id: "q1",
          kind: "SingleChoice",
          prompt: "Select a pet",
          context: "",
          options: [
            { id: "A", text: "Cat" },
            { id: "B", text: "Tiger" },
          ],
          acceptedAnswers: ["A"],
          points: 10,
          sourcePage: 1,
          reviewed: false,
        },
      ],
      reviewedPages: [],
      coverageNotes: "",
    };
    let createCount = 0,
      importCount = 0,
      updateCount = 0,
      failImport = true,
      failUpdate = true;
    let uploaded = false;
    let release;
    const createGate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        endpoint = new URL(req.url()).pathname;
      if (endpoint === "/api/assignments" && req.method() === "POST") {
        createCount++;
        await createGate;
        return route.fulfill({ json: created });
      }
      if (endpoint === "/api/assignments/88/exercise/review")
        return route.fulfill({
          json: {
            assignmentId: 88,
            title: source.title,
            assignmentStatus: "Draft",
            assignmentUpdatedAt: stamp,
            configured: true,
            hasSubmissions: false,
            maxScore: 10,
            status: uploaded ? "review" : "none",
            updatedAt: uploaded ? stamp : null,
            sourceName: "exercise.docx",
            pages: [
              {
                number: 1,
                text: "Source",
                method: "docx-native",
                warnings: [],
                imageUrl: "",
              },
            ],
            draft,
          },
        });
      if (endpoint === "/api/assignments/88/exercise/import") {
        importCount++;
        if (failImport)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic upload unavailable" },
          });
        uploaded = true;
        return route.fulfill({ status: 202, json: { updatedAt: stamp } });
      }
      if (endpoint === "/api/assignments/88" && req.method() === "PUT") {
        updateCount++;
        if (failUpdate)
          return route.fulfill({
            status: 503,
            json: { message: "Synthetic draft save unavailable" },
          });
        return route.fulfill({ json: { ...created, ...req.postDataJSON() } });
      }
      return route.fallback();
    });
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Create assignment",
      exact: true,
    });
    await dialog
      .getByRole("combobox", { name: "Slot", exact: true })
      .selectOption("3");
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "exercise.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: Buffer.from("synthetic Word fixture"),
    });
    await page.waitForFunction(
      () => document.querySelector('[form="assignment-details"]')?.disabled,
    );
    assert.equal(
      await dialog
        .getByRole("button", { name: "Cancel", exact: true })
        .isDisabled(),
      true,
    );
    release();
    await dialog
      .getByText("Synthetic upload unavailable", { exact: true })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("radio", { name: "File submission", exact: true })
        .isDisabled(),
      true,
    );
    failImport = false;
    await dialog.getByRole("button", { name: "Retry", exact: true }).click();
    await dialog
      .getByText("Document attached · Questions ready for review upon saving", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Class", exact: true })
        .isDisabled(),
      true,
    );
    await dialog
      .getByRole("button", { name: "Save & continue", exact: true })
      .click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "Synthetic draft save unavailable" })
      .waitFor();
    failUpdate = false;
    await dialog
      .getByRole("button", { name: "Save & continue", exact: true })
      .click();
    await page.waitForURL("**/mentor/assignments/88/exercise");
    assert.equal(
      createCount,
      1,
      "Import/save retries must keep the same server draft",
    );
    assert.equal(importCount, 2);
    assert.equal(updateCount, 2);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "PASS: import locks cancel/save; failed upload and failed settings retry the same draft",
    );
  }
  {
    const { page, errors } = await open(375);
    await page.route("**/api/assignments/12/attachments", (route) =>
      route.fulfill({ json: [{ id: 1, fileName: "Worksheet.pdf" }] }),
    );
    const view = page.getByRole("button", { name: "View files", exact: true });
    await view.click();
    const dialog = page.getByRole("dialog", { name: "Assignment attachments" });
    await dialog.getByText("Worksheet.pdf", { exact: true }).waitFor();
    assert.equal(
      await dialog.getByRole("button", { name: "Delete", exact: true }).count(),
      0,
    );
    assert.equal(await dialog.locator('input[type="file"]').count(), 0);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(
      await view.evaluate((node) => document.activeElement === node),
      true,
    );
    await page
      .getByRole("button", { name: "More options", exact: true })
      .first()
      .click();
    await page
      .getByRole("menuitem", { name: "Edit details & deadline", exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("menuitem", { name: "Files", exact: true }).count(),
      0,
    );
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("menu").count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "PASS: file-only assignments retain read-only attachments and keyboard menu/focus return",
    );
  }
  for (const route of [
    "/mentor/assignments",
    "/mentor/classes/1?view=assignments",
    "/mentor/classes/1/sessions/3?tab=exercises",
  ]) {
    const { page, errors } = await open(375, route);
    const fileDraft = {
      ...source,
      id: 12,
      title: "File-only draft",
      status: "Draft",
      sessionId: 3,
      hasInteractiveExercise: false,
    };
    await page.route("**/api/assignments?*", (r) =>
      r.fulfill({
        json: paged(
          new URL(r.request().url()).searchParams.has("unassignedOnly")
            ? []
            : [fileDraft],
        ),
      }),
    );
    await page.reload();
    const edit = page.getByRole("button", {
      name: "Edit details & deadline",
      exact: true,
    });
    await edit.waitFor();
    assert.equal(
      await edit.count(),
      1,
      "file submission has one metadata action, not an online question editor",
    );
    await edit.click();
    const dialog = page.getByRole("dialog", {
      name: "Edit assignment details",
      exact: true,
    });
    await dialog.waitFor();
    assert.equal(
      await dialog
        .getByLabel("Assignment title", { exact: false })
        .inputValue(),
      "File-only draft",
    );
    assert.equal(await dialog.locator("input[type=file]").count(), 0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS file-only draft metadata action, no duplicate and no question/import workflow: ${route}`,
    );
  }
  for (const width of [375, 768, 1440]) {
    const test = await open(width, "/mentor/exercise-library");
    const { page, snapshots, copies, updates, behavior, errors } = test;
    await page.waitForURL("**/mentor/assignments");
    assert.equal(
      await page
        .getByRole("heading", { name: "Exercise & Exam Template Library" })
        .count(),
      0,
    );
    assert.equal(
      await page.locator('a[href="/mentor/exercise-library"]').count(),
      0,
    );
    await page
      .getByRole("button", { name: "Reuse assignment", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Reuse assignment",
      exact: true,
    });
    await dialog.getByText("File-only homework", { exact: true }).waitFor();
    await page.screenshot({
      path: path.join(output, `choose-${width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
      `Picker must not overflow at ${width}`,
    );
    assert.equal(
      await dialog
        .getByRole("button", { name: "Use exercise", exact: true })
        .nth(1)
        .isDisabled(),
      true,
    );
    await Promise.all([
      page.waitForResponse(
        (r) => new URL(r.url()).searchParams.get("pageNumber") === "2",
      ),
      dialog.getByRole("button", { name: "Next page", exact: true }).click(),
    ]);
    await dialog
      .getByText("Another saved assignment", { exact: true })
      .waitFor();
    await dialog
      .getByRole("searchbox", { name: "Find an exercise", exact: true })
      .fill("none");
    await dialog
      .getByText("No exercises found. Try another search or source.", {
        exact: true,
      })
      .waitFor();
    assert.ok(
      test.reads.some((r) => r.search === "none" && r.pageNumber === "1"),
    );
    await dialog
      .getByRole("searchbox", { name: "Find an exercise", exact: true })
      .fill("");
    await dialog
      .getByRole("button", { name: "Use exercise", exact: true })
      .first()
      .click();
    await configure(dialog);
    await page.screenshot({
      path: path.join(output, `configure-${width}.png`),
      fullPage: true,
    });
    assert.equal(
      await dialog.evaluate((node) => node.scrollWidth > node.clientWidth + 1),
      false,
      `Form must not overflow at ${width}`,
    );
    await dialog
      .getByLabel("New deadline", { exact: true })
      .fill("2000-01-01T00:00");
    await dialog
      .getByRole("button", { name: "Create draft copy", exact: true })
      .click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "future deadline" })
      .waitFor();
    assert.equal(copies.length, 0);
    await dialog
      .getByLabel("New deadline", { exact: true })
      .fill("2030-10-20T18:30");
    behavior.failAssign = true;
    await dialog
      .getByRole("button", { name: "Create draft copy", exact: true })
      .click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "Synthetic copy unavailable" })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Class", exact: true })
        .isDisabled(),
      true,
    );
    behavior.failAssign = false;
    behavior.failUpdate = true;
    await dialog
      .getByRole("button", { name: "Create draft copy", exact: true })
      .click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "copying its settings failed" })
      .waitFor();
    assert.equal(snapshots.length, 1);
    assert.equal(copies.length, 2);
    assert.equal(copies[0].idempotencyKey, copies[1].idempotencyKey);
    await page.screenshot({
      path: path.join(output, `reuse-retry-${width}.png`),
      fullPage: true,
    });
    behavior.failUpdate = false;
    await dialog
      .getByRole("button", { name: "Create draft copy", exact: true })
      .click();
    await page.waitForURL("**/mentor/assignments/88/exercise");
    assert.equal(
      copies.length,
      2,
      "Retry settings without creating another assignment",
    );
    assert.deepEqual(updates[0], updates[1]);
    assert.equal(updates[1].maxScore, source.maxScore);
    assert.equal(updates[1].instructions, source.instructions);
    assert.equal(updates[1].maxResubmissionCount, 2);
    assert.equal(updates[1].deadline, "2030-10-20T11:30:00.000Z");
    assert.equal(updates[1].classId, 2);
    assert.equal(source.status, "Published");
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS ${width}px: legacy URL redirect, no Library navigation, paged selection, validation, retained retries and preserved settings`,
    );
  }
  {
    const { page, snapshots, copies, updates } = await open(375);
    await page
      .getByRole("button", { name: "Reuse assignment", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Reuse assignment",
      exact: true,
    });
    await dialog
      .getByRole("combobox", { name: "Source", exact: true })
      .selectOption("saved");
    await dialog.getByText(saved.title, { exact: true }).waitFor();
    await dialog
      .getByRole("button", { name: "Use exercise", exact: true })
      .click();
    await configure(dialog);
    await dialog
      .getByRole("button", { name: "Create draft copy", exact: true })
      .click();
    await page.waitForURL("**/mentor/assignments/88/exercise");
    assert.equal(snapshots.length, 0);
    assert.equal(copies.length, 1);
    assert.equal(
      updates[0].maxScore,
      10,
      "Legacy exercise score matches its questions, not the server default 100",
    );
    await page.close();
    console.log(
      "PASS: previously saved exercises remain reusable from Assignments",
    );
  }
  {
    const { page, behavior, snapshots, copies } = await open(375);
    behavior.failList = true;
    await page
      .getByRole("button", { name: "Reuse assignment", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Reuse assignment",
      exact: true,
    });
    await dialog
      .getByText("Synthetic list unavailable", { exact: true })
      .waitFor();
    assert.equal(
      await dialog
        .getByText("No exercises found. Try another search or source.", {
          exact: true,
        })
        .count(),
      0,
    );
    behavior.failList = false;
    await dialog
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Use exercise", exact: true })
      .first()
      .waitFor();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(snapshots.length, 0);
    assert.equal(copies.length, 0);
    await page.close();
    console.log(
      "PASS: source load failure shows retry, not false empty; cancel performs no writes",
    );
  }
  {
    const { page, behavior, copies } = await open(375);
    behavior.noClasses = true;
    await page
      .getByRole("button", { name: "Reuse assignment", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Reuse assignment",
      exact: true,
    });
    await dialog
      .getByRole("button", { name: "Use exercise", exact: true })
      .first()
      .click();
    await dialog.getByText(/No eligible classes available/).waitFor();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Create draft copy", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(copies.length, 0);
    await page.close();
    console.log("PASS: no eligible class prevents copying and explains why");
  }
  for (const [route, sessionId] of [
    ["/mentor/classes/1?view=assignments", null],
    ["/mentor/classes/1/sessions/3?tab=exercises", 3],
  ]) {
    const { page, copies, errors } = await open(1440, route);
    await page
      .getByRole("button", { name: "Reuse assignment", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Reuse assignment",
      exact: true,
    });
    await dialog
      .getByRole("button", { name: "Use exercise", exact: true })
      .first()
      .click();
    await configure(dialog, "1");
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Class", exact: true })
        .inputValue(),
      "1",
    );
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Class", exact: true })
        .isDisabled(),
      true,
    );
    await dialog
      .getByRole("button", { name: "Create draft copy", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(copies[0].classId, 1);
    assert.equal(copies[0].sessionId, sessionId ?? 3);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS: ${route} uses the shared reuse flow with correct class/session`,
    );
  }
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    for (const [entry, route, expectedSessionId] of [
      ["assignments", "/mentor/assignments", null],
      ["class", "/mentor/classes/1?view=assignments", null],
      ["session", "/mentor/classes/1/sessions/3?tab=exercises", 3],
    ]) {
      const { page, errors } = await open(width, route);
      const created = [];
      await page.route("**/api/assignments", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const input = route.request().postDataJSON();
        created.push(input);
        return route.fulfill({
          json: {
            ...source,
            ...input,
            id: 88,
            status: "Draft",
            updatedAt: stamp,
          },
        });
      });
      await page
        .getByRole("button", { name: "Create assignment", exact: true })
        .first()
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Create assignment",
        exact: true,
      });
      const title = dialog.getByRole("textbox", {
        name: "Assignment title",
        exact: true,
      });
      await title.waitFor();
      assert.equal(
        await dialog
          .getByRole("radio", { name: "Online exercise", exact: true })
          .isChecked(),
        true,
      );
      assert.equal(
        await dialog
          .getByRole("radio", { name: "File submission", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await dialog
          .getByRole("combobox", { name: "Class", exact: true })
          .isDisabled(),
        entry !== "assignments",
      );
      assert.equal(
        await dialog
          .getByRole("combobox", { name: "Skill area", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await dialog.getByLabel("Due date & time (Deadline)").count(),
        1,
      );
      const bounds = await dialog.boundingBox();
      assert.ok(
        bounds.width <= 580 &&
          bounds.x >= 0 &&
          bounds.x + bounds.width <= width,
      );
      assert.ok(bounds.y >= 0 && bounds.height <= 902);
      const drop = await dialog
        .locator("label")
        .filter({ has: page.locator('input[type="file"]') })
        .boundingBox();
      assert.ok(
        drop.height <= 150,
        `compact uploader ${entry} ${width}: ${drop.height}`,
      );
      await page.screenshot({
        path: path.join(output, `create-${entry}-${width}.png`),
      });
      if (width >= 1024)
        assert.ok(
          bounds.height < 800,
          `compact dialog height ${bounds.height}`,
        );
      if (width === 375 || width === 1440) {
        const slot = dialog.getByRole("combobox", {
          name: "Slot",
          exact: true,
        });
        if (await slot.count()) await slot.selectOption("3");
        await dialog
          .getByRole("radio", { name: "File submission", exact: true })
          .check();
        assert.equal(await dialog.locator('input[type="file"]').count(), 0);
        await title.fill(`File assignment from ${entry}`);
        await dialog
          .getByRole("button", { name: "Create draft", exact: true })
          .click();
        await dialog.waitFor({ state: "hidden" });
        assert.equal(created.length, 1);
        assert.equal(created[0].classId, 1);
        assert.equal(created[0].sessionId, expectedSessionId ?? 3);
        assert.equal(
          new URL(page.url()).pathname,
          new URL(origin + route).pathname,
        );
      } else {
        await dialog
          .getByRole("button", { name: "Cancel", exact: true })
          .click();
        assert.equal(created.length, 0);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        `PASS shared compact create form: ${entry} ${width}px; class/session preserved, no duplicate form`,
      );
    }
  }
  for (const width of [375, 1440]) {
    for (const [entry, opener, sessionId] of [
      ["assignments", "/mentor/assignments", null],
      ["class", "/mentor/classes/1?view=assignments", null],
      ["session", "/mentor/classes/1/sessions/3?tab=exercises", 3],
    ]) {
      const { page, errors } = await open(width, opener);
      const creates = [],
        saves = [];
      let manual = { questions: [], reviewedPages: [], coverageNotes: "" };
      let savedManual = false;
      const exerciseInitialConflict = width === 1440 && entry === "assignments";
      let rejectInitialSave = exerciseInitialConflict;
      await page.route("**/api/assignments", async (r) => {
        if (r.request().method() !== "POST") return r.fallback();
        const input = r.request().postDataJSON();
        creates.push(input);
        return r.fulfill({
          json: {
            ...source,
            ...input,
            id: 88,
            status: "Draft",
            updatedAt: stamp,
          },
        });
      });
      await page.route("**/api/assignments/88/exercise/review", (r) =>
        r.fulfill({
          json: {
            assignmentId: 88,
            title: "Manual authoring",
            assignmentStatus: "Draft",
            configured: true,
            assignmentUpdatedAt: savedManual ? "2026-10-20T01:00:00Z" : stamp,
            updatedAt: savedManual ? "2026-10-20T01:00:00Z" : null,
            status: savedManual ? "review" : "none",
            maxScore: 10,
            pages: savedManual
              ? [
                  {
                    number: 1,
                    text: "",
                    method: "manual",
                    warnings: [],
                    imageUrl: "",
                  },
                ]
              : [],
            draft: manual,
            hasSubmissions: false,
          },
        }),
      );
      await page.route("**/api/assignments/88/exercise/draft", (r) => {
        const body = r.request().postDataJSON();
        saves.push(body);
        if (rejectInitialSave)
          return r.fulfill({
            status: 409,
            json: { message: "Manual assignment changed before first save." },
          });
        manual = body.draft;
        savedManual = true;
        return r.fulfill({ status: 204 });
      });
      await page
        .getByRole("button", { name: "Create assignment", exact: true })
        .first()
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Create assignment",
        exact: true,
      });
      await dialog
        .getByRole("textbox", { name: "Assignment title", exact: true })
        .fill("Manual authoring");
      const slot = dialog.getByRole("combobox", { name: "Slot", exact: true });
      if (await slot.count()) await slot.selectOption("3");
      await dialog
        .getByRole("button", { name: "Save & continue", exact: true })
        .click();
      await page.waitForURL("**/mentor/assignments/88/exercise");
      assert.equal(creates.length, 1);
      assert.equal(creates[0].classId, 1);
      assert.equal(creates[0].sessionId, sessionId ?? 3);
      await page
        .getByRole("button", { name: "Add question", exact: true })
        .click();
      const prompt = page.getByRole("textbox", {
        name: "Question prompt / stem *",
        exact: true,
      });
      await prompt.fill("Manually authored question without an upload.");
      await page
        .getByRole("button", { name: "Save draft", exact: true })
        .click();
      if (exerciseInitialConflict) {
        await page
          .getByText("Manual assignment changed before first save.", {
            exact: true,
          })
          .waitFor();
        assert.equal(
          await prompt.inputValue(),
          "Manually authored question without an upload.",
        );
        await page
          .getByRole("button", { name: "Reload to sync", exact: true })
          .click();
        await page
          .getByRole("button", {
            name: "Discard edits and reload",
            exact: true,
          })
          .click();
        await page
          .getByText("Editor synchronized with latest saved version.", {
            exact: true,
          })
          .waitFor();
        rejectInitialSave = false;
        await page
          .getByRole("button", { name: "Add question", exact: true })
          .click();
        await prompt.fill("Manually authored question without an upload.");
        await page
          .getByRole("button", { name: "Save draft", exact: true })
          .click();
      }
      await page
        .getByText("Draft saved successfully.", { exact: true })
        .waitFor();
      assert.equal(saves.length, exerciseInitialConflict ? 2 : 1);
      assert.equal(
        saves[0].expectedUpdatedAt,
        stamp,
        "Initial manual save uses the assignment version",
      );
      assert.equal(saves[0].draft.questions.length, 1);
      await page.reload();
      assert.equal(
        await prompt.inputValue(),
        "Manually authored question without an upload.",
      );
      await page
        .getByRole("link", { name: "Back to assignments", exact: true })
        .click();
      await page.waitForURL(origin + opener);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        `PASS manual authoring ${entry} ${width}px: one draft, correct context, no upload, question saved/reloaded, opener restored`,
      );
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
