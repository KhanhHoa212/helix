// Real routed UI with isolated HTTP fixtures. No live database/storage writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

export async function installFixtures(context, role = "Student") {
  const stamp = "2026-10-20T01:00:00Z";
  const state = {
    role,
    requests: [],
    writes: [],
    failSession: false,
    failAssignments: false,
    empty: false,
    quizSubmitted: false,
    fileSubmitted: false,
    hideSelectedSession: false,
    cancelledSessionId: null,
  };
  const sessions = [3, 4].map((id, i) => ({
    id,
    classSessionNumber: i + 1,
    classId: 1,
    className: "Foundation B2",
    mentorId: 7,
    mentorName: "Mentor Review",
    title: i ? "Writing lesson" : "Reading lesson",
    sessionDate: `2026-10-${23 + i}`,
    startTime: "07:00:00",
    endTime: "09:00:00",
    status: "Upcoming",
    updatedAt: stamp,
  }));
  const base = {
    classId: 1,
    className: "Foundation B2",
    skillAreaId: 2,
    skillAreaName: "Reading",
    deadline: "2030-10-27T16:59:00Z",
    maxScore: 10,
    status: "Published",
    isPastDue: false,
    allowLateSubmission: false,
    latePenaltyPercent: 0,
    allowResubmission: false,
    maxResubmissionCount: 0,
    maxSubmissionFiles: 1,
    updatedAt: stamp,
  };
  const assignments = [
    {
      ...base,
      id: 11,
      title: "Unit 4 reading quiz",
      sessionId: 3,
      hasInteractiveExercise: true,
    },
    {
      ...base,
      id: 12,
      title: "Unit 4 written response",
      sessionId: 3,
      hasInteractiveExercise: false,
    },
    {
      ...base,
      id: 13,
      title: "Next slot writing task",
      sessionId: 4,
      hasInteractiveExercise: false,
    },
  ];
  const question = {
    id: "q1",
    kind: "SingleChoice",
    prompt: "Choose the correct answer.",
    context: "",
    options: [
      { id: "A", text: "Cat" },
      { id: "B", text: "Dog" },
    ],
    acceptedAnswers: ["A"],
    points: 10,
    sourcePage: 1,
    reviewed: true,
    image: null,
    explanation: null,
  };
  const paged = (items, params) => {
    const pageNumber = Number(params?.get("pageNumber") || 1),
      pageSize = Number(params?.get("pageSize") || 20);
    return {
      items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      pageNumber,
      pageSize,
      totalCount: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
    };
  };
  await context.route("**/*microsoft_signalr*.js*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: 'export const LogLevel={Warning:3}; export const HubConnectionState={Disconnected:"Disconnected",Connecting:"Connecting",Connected:"Connected",Disconnecting:"Disconnecting",Reconnecting:"Reconnecting"}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {state:"Disconnected",on(){},onclose(){},onreconnecting(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}',
    }),
  );
  await context.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      params = url.searchParams;
    if (!path.startsWith("/api/")) return route.continue();
    state.requests.push(url);
    let json = paged([]);
    if (path === "/api/auth/refresh")
      json = {
        isAuthenticated: true,
        accessToken: "synthetic",
        user: {
          id: state.role === "Mentor" ? 7 : 9,
          role: state.role,
          status: "Active",
          fullName: "Session Review",
          email: "session@example.invalid",
        },
      };
    else if (path.endsWith("unread-count")) json = { count: 0 };
    else if (path === "/api/timetable/configuration")
      json = {
        version: "00000000-0000-0000-0000-000000000001",
        slots: [{ number: 1, startTime: "07:00:00", endTime: "09:00:00" }],
      };
    else if (path === "/api/learningprofiles/me") json = { isCompleted: true };
    else if (path === "/api/assessments/active") json = [];
    else if (path === "/api/classes")
      json = paged(
        [
          {
            id: 1,
            name: "Foundation B2",
            courseName: "English B2",
            mentorId: 7,
            status: "InProgress",
            capacity: 30,
            activeEnrollmentsCount: 24,
          },
        ],
        params,
      );
    else if (path === "/api/classes/1")
      json = {
        id: 1,
        name: "Foundation B2",
        mentorId: 7,
        courseName: "English B2",
        status: "InProgress",
        capacity: 30,
        activeEnrollmentsCount: 24,
      };
    else if (path === "/api/assignments/options")
      json = {
        classes: [
          { id: 1, name: "Foundation B2" },
          { id: 2, name: "Other class" },
        ],
        skillAreas: [{ id: 2, name: "Reading" }],
      };
    else if (path === "/api/sessions")
      json = paged(
        Number(params.get("classId") || 1) === 1
          ? sessions
              .filter((s) => !state.hideSelectedSession || s.id !== 3)
              .filter(
                (s) =>
                  params.get("excludeCancelled") !== "true" ||
                  s.id !== state.cancelledSessionId,
              )
              .map((s) =>
                s.id === state.cancelledSessionId
                  ? { ...s, status: "Cancelled" }
                  : s,
              )
          : [],
        params,
      );
    else if (/^\/api\/sessions\/\d+$/.test(path)) {
      if (state.failSession)
        return route.fulfill({
          status: 503,
          json: { message: "Session unavailable" },
        });
      json = sessions.find((s) => s.id === Number(path.split("/").pop()));
      if (!json)
        return route.fulfill({
          status: 404,
          json: { message: "Session not found" },
        });
    } else if (path === "/api/assignments" && req.method() === "POST") {
      const input = req.postDataJSON();
      state.writes.push({ path, input });
      assert.ok(
        sessions.some(
          (s) => s.id === input.sessionId && s.classId === input.classId,
        ),
        "Creation must include the correct class and slot",
      );
      json = {
        ...base,
        ...input,
        id: 100 + state.writes.length,
        status: "Draft",
        hasInteractiveExercise: false,
      };
      assignments.push(json);
    } else if (path === "/api/assignments") {
      if (state.failAssignments)
        return route.fulfill({
          status: 503,
          json: { message: "Slot assignments unavailable" },
        });
      let items = assignments;
      if (params.has("assignmentId"))
        items = items.filter(
          (a) => a.id === Number(params.get("assignmentId")),
        );
      if (params.has("classId"))
        items = items.filter(
          (a) => a.classId === Number(params.get("classId")),
        );
      if (params.has("sessionId"))
        items = items.filter(
          (a) => a.sessionId === Number(params.get("sessionId")),
        );
      if (params.has("unassignedOnly")) items = [];
      json = paged(
        state.empty
          ? []
          : items.map((a) =>
              a.id === 12 && state.fileSubmitted
                ? {
                    ...a,
                    currentSubmission: {
                      id: 22,
                      status: "Submitted",
                      updatedAt: stamp,
                      files: [],
                    },
                  }
                : a,
            ),
        params,
      );
    } else if (path.endsWith("/attachments") || path.endsWith("/materials"))
      json = [];
    else if (path.endsWith("/exercise/review"))
      json = {
        assignmentId: Number(path.split("/")[3]),
        title: "Reading quiz",
        assignmentStatus: "Draft",
        assignmentUpdatedAt: stamp,
        updatedAt: stamp,
        maxScore: 10,
        status: "review",
        configured: true,
        hasSubmissions: false,
        pages: [],
        draft: { questions: [question], reviewedPages: [], coverageNotes: "" },
      };
    else if (/\/exercise\/import$/.test(path)) {
      state.writes.push({ path, input: req.postData() });
      json = { updatedAt: stamp };
    } else if (
      /^\/api\/assignments\/\d+$/.test(path) &&
      req.method() === "PUT"
    ) {
      state.writes.push({ path, input: req.postDataJSON() });
      json = {
        ...assignments.find((a) => a.id === Number(path.split("/").pop())),
        ...req.postDataJSON(),
      };
    } else if (path === "/api/assignments/11/exercise")
      json = {
        assignmentId: 11,
        title: assignments[0].title,
        instructions: "Choose one answer.",
        deadline: base.deadline,
        acceptingAnswers: !state.quizSubmitted,
        questions: [question],
        imageUrls: {},
        answers: state.quizSubmitted ? [{ questionId: "q1", value: "A" }] : [],
        draftUpdatedAt: null,
        submissionId: state.quizSubmitted ? 21 : null,
        submissionStatus: state.quizSubmitted ? "Submitted" : null,
        submissionUpdatedAt: state.quizSubmitted ? stamp : null,
        serverNow: stamp,
        canWithdraw: false,
      };
    else if (path.endsWith("/exercise/response")) json = { updatedAt: stamp };
    else if (path.endsWith("/exercise/submit")) {
      state.writes.push({ path, input: req.postDataJSON() });
      state.quizSubmitted = true;
      json = { submissionId: 21 };
    } else if (path === "/api/submissions" && req.method() === "POST") {
      const body = req.postData();
      assert.match(body, /name="AssignmentId"\r\n\r\n12/);
      assert.match(body, /response.pdf/);
      state.writes.push({ path, input: body });
      state.fileSubmitted = true;
      json = { id: 22, assignmentId: 12, status: "Submitted" };
    }
    await route.fulfill({ json });
  });
  return state;
}

async function run() {
  const origin = "http://127.0.0.1:4261",
    output = join(tmpdir(), "helix-session-workflow");
  const vite = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      "4261",
      "--strictPort",
    ],
    { cwd: new URL("..", import.meta.url), stdio: "ignore" },
  );
  let browser;
  try {
    await mkdir(output, { recursive: true });
    for (let i = 0; i < 80; i++) {
      try {
        if ((await fetch(origin)).ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    browser = await chromium.launch({
      executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
      headless: true,
    });
    for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
      const context = await browser.newContext({
          viewport: { width, height: 950 },
        }),
        state = await installFixtures(context),
        page = await context.newPage(),
        errors = [];
      page.setDefaultTimeout(12000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(origin + "/student/timetable?week=2026-10-19");
      await page
        .getByRole("button", { name: /Foundation B2, Session 1, 2026-10-23,/ })
        .filter({ visible: true })
        .click();
      await page.waitForURL(origin + "/student/classes/1/sessions/3");
      await page
        .getByRole("button", { name: "Open test", exact: true })
        .waitFor();
      assert.equal(
        await page.getByText("Next slot writing task", { exact: true }).count(),
        0,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: join(output, `student-slot-${width}.png`),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Open test", exact: true })
        .click();
      await page
        .getByRole("link", { name: "Back to slot", exact: true })
        .waitFor();
      await page.getByRole("radio", { name: /Cat/ }).check();
      await page
        .getByRole("button", { name: "Submit exercise", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Confirm submission?", exact: true })
        .getByRole("button", { name: "Confirm submission", exact: true })
        .click();
      await page
        .getByText("Submission Received · Review & Explanations Active", {
          exact: true,
        })
        .waitFor();
      assert.equal(state.quizSubmitted, true);
      await page
        .getByRole("link", { name: "Back to slot", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Open assignment", exact: true })
        .click();
      await page.locator('input[type="file"]').setInputFiles({
        name: "response.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("synthetic answer"),
      });
      await page.getByRole("button", { name: /Submit assignment/i }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /Confirm|Submit/i })
        .click();
      await page
        .getByText("Your assignment has been submitted successfully.", {
          exact: true,
        })
        .waitFor();
      await page
        .getByRole("button", { name: "Back to slot", exact: true })
        .click();
      await page
        .getByRole("button", { name: "View submission", exact: true })
        .waitFor();
      assert.equal(state.fileSubmitted, true);
      await page.goto(origin + "/student/timetable?week=2026-10-19");
      await page
        .getByRole("button", { name: "Table View", exact: true })
        .click();
      if (width >= 768)
        await page
          .getByRole("row")
          .filter({ hasText: "Foundation B2" })
          .first()
          .getByRole("button", { name: "Open", exact: true })
          .click();
      else
        await page
          .getByRole("button", {
            name: /Foundation B2, Session 1, 2026-10-23,/,
          })
          .filter({ visible: true })
          .click();
      await page.waitForURL(origin + "/student/classes/1/sessions/3");
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `PASS ${width}px: grid/table timetable → exact slot → quiz submit / file submit → same slot; no other-slot assignments`,
      );
    }
    const context = await browser.newContext({
        viewport: { width: 1280, height: 950 },
      }),
      state = await installFixtures(context, "Mentor"),
      page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(origin + "/mentor/timetable?week=2026-10-19");
    await page
      .getByRole("button", { name: /Foundation B2, Session 1, 2026-10-23,/ })
      .filter({ visible: true })
      .click();
    await page.waitForURL(
      origin + "/mentor/classes/1/sessions/3?view=session&tab=overview",
    );
    state.hideSelectedSession = true;
    await page.reload();
    // Deep links keep the authoritative session in the detail area, but paging
    // must not inject an extra selected row outside the server's slot page.
    await page
      .locator('#session-slots button[title="Writing lesson"]')
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: /Selected session/ }).count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("heading", { name: "Reading lesson", exact: true })
        .isVisible(),
      true,
    );
    state.hideSelectedSession = false;
    await page
      .getByRole("navigation", { name: "Session workspace", exact: true })
      .getByRole("button", { name: "Quizzes & Exercises", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    let dialog = page.getByRole("dialog", {
      name: "Create assignment",
      exact: true,
    });
    assert.equal(
      await dialog.getByRole("combobox", { name: "Slot", exact: true }).count(),
      0,
      "Creating in a slot must retain its context",
    );
    await dialog
      .getByRole("radio", { name: "File submission", exact: true })
      .check();
    await dialog
      .getByRole("textbox", { name: /Assignment title/ })
      .fill("File work in slot 3");
    await dialog
      .getByRole("button", { name: "Create draft", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(state.writes[0].input.sessionId, 3);
    await page.goto(origin + "/mentor/assignments");
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    dialog = page.getByRole("dialog", {
      name: "Create assignment",
      exact: true,
    });
    assert.equal(
      await dialog
        .getByRole("button", { name: "Save & continue", exact: true })
        .isDisabled(),
      true,
      "A new assignment must have a slot",
    );
    await dialog
      .getByRole("combobox", { name: "Slot", exact: true })
      .selectOption("4");
    await dialog.getByRole("combobox", { name: /^Class/ }).selectOption("2");
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Slot", exact: true })
        .inputValue(),
      "",
      "Changing class resets the selected slot",
    );
    await dialog.getByRole("combobox", { name: /^Class/ }).selectOption("1");
    await dialog
      .getByRole("combobox", { name: "Slot", exact: true })
      .selectOption("4");
    await dialog
      .getByRole("textbox", { name: /Assignment title/ })
      .fill("Online work in slot 4");
    await dialog
      .getByRole("button", { name: "Save & continue", exact: true })
      .click();
    await page.waitForURL(/\/mentor\/assignments\/\d+\/exercise/);
    assert.equal(
      state.writes.filter((w) => w.path === "/api/assignments").at(-1).input
        .sessionId,
      4,
    );
    await context.close();
    const student = await browser.newContext(),
      s = await installFixtures(student),
      p = await student.newPage();
    await p.goto(origin + "/student/classes/2/sessions/3");
    await p
      .getByRole("heading", {
        name: "Session not found in this class",
        exact: true,
      })
      .waitFor();
    assert.equal(
      s.requests.some((u) => u.pathname === "/api/assignments"),
      false,
    );
    s.failSession = true;
    await p.goto(origin + "/student/classes/1/sessions/3");
    await p.getByText("Session unavailable", { exact: true }).waitFor();
    s.failSession = false;
    await p.getByRole("button", { name: "Try again", exact: true }).click();
    await p.getByRole("button", { name: "Open test", exact: true }).waitFor();
    s.failAssignments = true;
    await p.reload();
    await p
      .getByText("Slot assignments unavailable", { exact: true })
      .waitFor();
    s.failAssignments = false;
    s.empty = true;
    await p.getByRole("button", { name: "Try again", exact: true }).click();
    await p
      .getByRole("heading", {
        name: "No assignments in this slot",
        exact: true,
      })
      .waitFor();
    s.requests.length = 0;
    await p.goto(origin + "/student/classes/1/sessions/bad");
    await p
      .getByRole("heading", { name: "Invalid session", exact: true })
      .waitFor();
    assert.equal(
      s.requests.some(
        (url) =>
          url.pathname === "/api/assignments" ||
          /^\/api\/sessions\//.test(url.pathname),
      ),
      false,
    );
    s.role = "Mentor";
    await p.goto(origin + "/student/classes/1/sessions/3");
    await p.waitForURL(origin + "/unauthorized");
    await student.close();
    console.log(
      "PASS mentor timetable → exact slot, scoped file/online creation, student class mismatch, error/retry and empty slot",
    );
  } finally {
    await browser?.close();
    vite.kill();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await run();
