// Real routed UI, synthetic HTTP only. No database, storage, or live credentials.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url);
const origin = "http://127.0.0.1:4245";
const output = join(tmpdir(), "helix-workbridge-workflow");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4245",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
const stamp = "2026-10-20T01:00:00Z";
const fresh = "2026-10-20T02:00:00Z";
const paged = (items, totalCount = items.length) => ({
  items,
  totalCount,
  totalPages: Math.max(1, Math.ceil(totalCount / 20)),
  pageNumber: 1,
  pageSize: 20,
});
let browser;
async function setup(width) {
  const page = await browser.newPage({
    viewport: { width, height: 950 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  const errors = [],
    writes = [],
    reads = [];
  const state = {
    failPublish: false,
    failSave: false,
    conflictSave: false,
    failRefresh: false,
    failReview: false,
    reviewDelay: 0,
    details: {},
    failDetails: false,
    empty: false,
    failOverview: false,
    status: "Draft",
    saved: false,
  };
  const assignment = () => ({
    id: 88,
    classId: 1,
    className: "Foundation B2",
    title: "Reading assignment",
    skillAreaId: 2,
    skillAreaName: "Grammar",
    deadline: "2030-10-21T16:59:00Z",
    maxScore: 10,
    status: state.status,
    hasInteractiveExercise: true,
    updatedAt: state.saved ? fresh : stamp,
    sessionId: 3,
    maxSubmissionFiles: 1,
    allowLateSubmission: false,
    latePenaltyPercent: 0,
    allowResubmission: false,
    maxResubmissionCount: 0,
    ...state.details,
  });
  let draft = {
    questions: [
      {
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
      },
    ],
    reviewedPages: [1],
    coverageNotes: "All questions checked.",
  };
  const session = {
    id: 3,
    classId: 1,
    className: "Foundation B2",
    mentorId: 7,
    mentorName: "Mentor Review",
    title: "Reading lesson",
    sessionDate: "2030-10-21",
    startTime: "17:00:00",
    endTime: "18:00:00",
    status: "Upcoming",
    updatedAt: stamp,
  };
  const classItem = {
    id: 1,
    name: "Foundation B2",
    courseId: 1,
    courseName: "English",
    status: "Active",
    mentorId: 7,
    mentorName: "Mentor Review",
    scheduleSlots: [],
    activeEnrollmentsCount: 5,
    sessionsCount: 1,
  };
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*microsoft_signalr*.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "export const HubConnectionState={Disconnected:0,Connected:1}; export const LogLevel={Warning:3}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
    }),
  );
  await page.route("**/api/**", async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (!path.startsWith("/api/")) return r.continue();
    reads.push(path + url.search);
    let json = paged([]);
    if (path === "/api/auth/refresh")
      json = {
        isAuthenticated: true,
        accessToken: "synthetic",
        user: {
          id: 7,
          role: "Mentor",
          status: "Active",
          fullName: "Mentor Review",
          email: "review@example.invalid",
        },
      };
    else if (path.endsWith("unread-count")) json = { count: 0 };
    else if (state.failOverview && path === "/api/classes")
      return r.fulfill({
        status: 503,
        json: { message: "Overview temporarily unavailable" },
      });
    else if (path === "/api/classes")
      json = paged(state.empty ? [] : [classItem], state.empty ? 0 : 42);
    else if (path === "/api/classes/1") json = classItem;
    else if (path === "/api/sessions")
      json = paged(state.empty ? [] : [session], state.empty ? 0 : 2);
    else if (path === "/api/sessions/3") json = session;
    else if (path === "/api/assignments/options")
      json = {
        classes: [{ id: 1, name: "Foundation B2" }],
        skillAreas: [{ id: 2, name: "Grammar" }],
      };
    else if (path === "/api/assignments") {
      if (
        url.searchParams.has("sessionId") ||
        url.searchParams.has("unassignedOnly")
      )
        json = paged([]);
      else
        json = paged(
          state.empty ? [] : [assignment()],
          state.empty
            ? 0
            : url.searchParams.get("status") === "Draft"
              ? 3
              : url.searchParams.get("status") === "Published"
                ? 9
                : 1,
        );
    } else if (path.endsWith("/exercise/review")) {
      if (state.reviewDelay)
        await new Promise((resolve) => setTimeout(resolve, state.reviewDelay));
      if (state.failReview || (state.saved && state.failRefresh))
        return r.fulfill({
          status: 503,
          json: { message: "Cannot refresh saved version" },
        });
      json = {
        assignmentId: 88,
        title: assignment().title,
        maxScore: 10,
        assignmentStatus: state.status,
        assignmentUpdatedAt: state.saved ? fresh : stamp,
        configured: true,
        status: "review",
        updatedAt: state.saved ? fresh : stamp,
        hasSubmissions: false,
        pages: [
          {
            number: 1,
            text: "Question 1: Choose the correct answer.",
            method: "docx-native",
            warnings: [],
            imageUrl: "",
          },
        ],
        draft,
      };
    } else if (path === "/api/assignments/88" && req.method() === "PUT") {
      writes.push({ path, body: req.postDataJSON() });
      if (state.failDetails)
        return r.fulfill({
          status: 409,
          json: {
            message: "Assignment details changed. Refresh and try again.",
          },
        });
      state.details = req.postDataJSON();
      state.saved = true;
      json = assignment();
    } else if (path.endsWith("/exercise/draft")) {
      writes.push({ path, body: req.postDataJSON() });
      if (state.conflictSave)
        return r.fulfill({
          status: 409,
          json: { message: "Questions changed in another editor." },
        });
      if (state.failSave)
        return r.fulfill({
          status: 503,
          json: { message: "Save temporarily unavailable" },
        });
      draft = req.postDataJSON().draft;
      state.saved = true;
      json = null;
    } else if (path.endsWith("/unpublish")) {
      writes.push({ path, body: req.postDataJSON() });
      state.status = "Draft";
      state.saved = true;
      json = assignment();
    } else if (path.endsWith("/publish")) {
      writes.push({ path, body: req.postDataJSON() });
      if (state.failPublish)
        return r.fulfill({
          status: 409,
          json: { message: "Assignment changed. Refresh and retry." },
        });
      state.status = "Published";
      json = assignment();
    } else if (path === "/api/skillareas") json = [{ id: 2, name: "Grammar" }];
    return r.fulfill({ json });
  });
  return { page, state, writes, reads, errors };
}
async function publish(page) {
  await page
    .getByRole("button", { name: "Publish to Class", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Publish assignment to class?",
  });
  await dialog
    .getByRole("button", { name: "Publish to Class", exact: true })
    .click();
}
try {
  await mkdir(output, { recursive: true });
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
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    const { page, state, writes, reads, errors } = await setup(width);
    await page.goto(origin + "/mentor");
    await page.getByText("42", { exact: true }).waitFor();
    const theme = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const canvas = getComputedStyle(document.querySelector(".app-canvas"));
      const hero = getComputedStyle(
        document.querySelector(".dashboard-hero-surface"),
      );
      return {
        canvas: root.getPropertyValue("--canvas").trim(),
        accent: root.getPropertyValue("--blue-500").trim(),
        referenceDark: root.getPropertyValue("--blue-700").trim(),
        background: canvas.backgroundColor,
        ambient: canvas.backgroundImage,
        backgroundSize: canvas.backgroundSize,
        ambientToken: root
          .getPropertyValue("--canvas-ambient")
          .replace(/\s/g, ""),
        heroBackground: hero.backgroundImage,
        animation: hero.animationName,
        accentColor: getComputedStyle(document.querySelector("h1 em")).color,
      };
    });
    assert.equal(theme.canvas, "#f0f9ff");
    assert.equal(theme.accent, "#1392ec");
    assert.equal(theme.referenceDark, "#0b6fbb");
    assert.equal(theme.background, "rgb(240, 249, 255)");
    assert.ok(theme.ambient.includes("19, 146, 236"), theme.ambient);
    assert.ok(theme.ambient.includes("224, 242, 254"), theme.ambient);
    assert.ok(theme.ambient.includes("207, 250, 254"), theme.ambient);
    assert.ok(theme.ambientToken.includes("rgba(19,146,236,0.055)"));
    assert.equal(
      theme.backgroundSize,
      "112px 112px, 112px 112px, 100% 100%, 100% 100%",
    );
    assert.ok(theme.heroBackground.startsWith("linear-gradient"));
    assert.equal(theme.animation, "none");
    assert.equal(theme.accentColor, "rgb(255, 255, 255)");
    const primary = page.getByRole("button", {
      name: "Prepare next lesson",
      exact: true,
    });
    const secondary = page.getByRole("button", {
      name: "My classes",
      exact: true,
    });
    const primaryBox = await primary.boundingBox();
    const secondaryBox = await secondary.boundingBox();
    assert.equal(
      primaryBox.height,
      secondaryBox.height,
      "Adjacent buttons share one height",
    );
    assert.equal(
      await primary.evaluate((node) => getComputedStyle(node).borderRadius),
      "12px",
    );
    await page.mouse.move(0, 0);
    await page.waitForTimeout(180);
    const beforeHover = await primary.evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    );
    await primary.hover();
    await page.waitForTimeout(180);
    assert.notEqual(
      await primary.evaluate((node) => getComputedStyle(node).backgroundColor),
      beforeHover,
    );
    assert.ok(reads.some((p) => p.includes("notEndedOnly=true")));
    assert.ok(
      reads.some(
        (p) => p.includes("pageSize=1") && p.startsWith("/api/classes"),
      ),
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    await page.screenshot({
      path: join(output, `overview-${width}.png`),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Account menu: Mentor Review", exact: true })
      .click();
    await page.getByText("review@example.invalid", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.goto(origin + "/mentor/classes/1/sessions/3?tab=exercises");
    await page
      .getByText(
        "No assignments in this slot. Create an assignment or reuse one from your classes.",
        { exact: true },
      )
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Reuse assignment", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Create assignment", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Create New Exercise", exact: true })
        .count(),
      0,
    );
    await page.screenshot({
      path: join(output, `session-${width}.png`),
      fullPage: true,
    });
    // Preserve the list URL through normal entry, not just a direct returnTo URL.
    const list = "/mentor/assignments?search=Reading";
    await page.goto(origin + list);
    await page
      .getByRole("button", { name: "Edit questions", exact: true })
      .click();
    await page.waitForURL("**/mentor/assignments/88/exercise");
    await page
      .getByRole("textbox", { name: "Question prompt / stem *", exact: true })
      .fill("An edited question to publish.");
    state.failPublish = true;
    await publish(page);
    await page
      .getByText("Assignment changed. Refresh and retry.", { exact: true })
      .first()
      .waitFor();
    assert.ok(
      page.url().endsWith("/exercise"),
      "Failed publish must stay in the editor",
    );
    assert.equal(writes.filter((w) => w.path.endsWith("/publish")).length, 1);
    assert.equal(
      await page
        .getByRole("dialog", { name: "Publish assignment to class?" })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Publish to Class", exact: true })
        .isDisabled(),
      true,
    );
    state.failPublish = false;
    await page
      .getByRole("button", { name: "Reload to sync", exact: true })
      .click();
    await page
      .getByText("Editor synchronized with latest saved version.", {
        exact: true,
      })
      .waitFor();
    await publish(page);
    await page.waitForURL(origin + list);
    const reviewReads = reads.filter((p) =>
      p.endsWith("/exercise/review"),
    ).length;
    await page
      .getByRole("button", { name: "View questions", exact: true })
      .click();
    await page
      .getByText("Published to class · Revert to draft to edit", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Publish to Class", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Save draft", exact: true })
        .count(),
      0,
    );
    assert.ok(
      reads.filter((p) => p.endsWith("/exercise/review")).length > reviewReads,
      "reopening questions verifies the server status, not the cached Draft",
    );
    await page
      .getByRole("link", { name: "Back to assignments", exact: true })
      .click();
    await page.waitForURL(origin + list);
    assert.equal(
      writes.filter((w) => w.path.endsWith("/exercise/draft")).length,
      1,
    );
    assert.equal(
      writes.filter((w) => w.path.endsWith("/publish")).at(-1).body
        .expectedUpdatedAt,
      fresh,
    );
    assert.equal(
      await page
        .getByRole("dialog", { name: "Leave with unsaved changes?" })
        .count(),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}: live-API-shaped overview, account menu, single CTA group, save/publish failure retention, retry and contextual return (synthetic API).`,
    );
    await page.close();
  }
  for (const width of [375, 1440]) {
    const { page, state, reads, writes, errors } = await setup(width);
    await page.goto(origin + "/mentor/assignments/88/exercise");
    await page
      .getByRole("button", { name: "Publish to Class", exact: true })
      .waitFor();
    await page
      .getByRole("link", { name: "Back to assignments", exact: true })
      .click();
    // Model a publish from the list/another tab while the editor's Draft is cached.
    await page
      .getByRole("button", { name: "Edit questions", exact: true })
      .waitFor();
    state.status = "Published";
    state.reviewDelay = 250;
    await page
      .getByRole("button", { name: "Edit questions", exact: true })
      .click();
    await page
      .getByText("Published to class · Revert to draft to edit", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Publish to Class", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("link", { name: "Back to assignments", exact: true })
      .click();
    await page
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Edit details & deadline", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Edit assignment details",
    });
    await dialog
      .getByLabel("Assignment title", { exact: false })
      .fill("Updated published title");
    await dialog
      .getByLabel("Due date & time (Deadline)", { exact: false })
      .fill("2030-10-25T18:00");
    await dialog
      .getByLabel("Instructions (Optional)", { exact: false })
      .fill("Read the revised instructions.");
    assert.equal(
      await dialog.getByLabel("Maximum score", { exact: false }).count(),
      0,
    );
    state.failDetails = true;
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await dialog
      .getByText("Assignment details changed. Refresh and try again.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await dialog
        .getByLabel("Assignment title", { exact: false })
        .inputValue(),
      "Updated published title",
    );
    state.failDetails = false;
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await dialog.waitFor({ state: "detached" });
    await page
      .getByRole("heading", { name: "Updated published title", exact: true })
      .waitFor();
    assert.equal(writes.at(-1).body.maxScore, 10);
    assert.equal(writes.at(-1).body.maxSubmissionFiles, 1);
    assert.equal(writes.at(-1).body.expectedUpdatedAt, stamp);
    await page.screenshot({
      path: join(output, `published-details-${width}.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    await page
      .getByRole("button", { name: "View questions", exact: true })
      .click();
    await page
      .getByText("Published to class · Revert to draft to edit", {
        exact: true,
      })
      .waitFor();
    await page
      .getByRole("link", { name: "Back to assignments", exact: true })
      .click();
    state.failReview = true;
    await page
      .getByRole("button", { name: "View questions", exact: true })
      .click();
    await page
      .getByText("Unable to refresh status. Your edits have been preserved.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Publish to Class", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Revert to Draft", exact: true })
        .count(),
      0,
    );
    assert.ok(reads.filter((p) => p.endsWith("/exercise/review")).length >= 4);
    await page.close();
    console.log(
      `PASS ${width}: cached Draft revalidated, failed refresh blocks writes, Published metadata/deadline retry retains input and immutable settings`,
    );
  }
  for (const target of [
    "/mentor/classes/1/sessions/3?tab=exercises",
    "https://example.com",
    "/mentor/assignments/88/exercise",
  ]) {
    const { page, errors } = await setup(1440);
    await page.goto(
      origin +
        "/mentor/assignments/88/exercise?returnTo=" +
        encodeURIComponent(target),
    );
    await publish(page);
    const expected = target.startsWith("/mentor/classes/")
      ? target
      : "/mentor/assignments";
    await page.waitForURL(origin + expected);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "PASS contextual session return and safe direct-entry fallbacks.",
  );
  for (const failure of ["save", "refresh"]) {
    const { page, state, writes } = await setup(375);
    state.failSave = failure === "save";
    state.failRefresh = failure === "refresh";
    await page.goto(origin + "/mentor/assignments/88/exercise");
    await page
      .getByRole("textbox", { name: "Question prompt / stem *", exact: true })
      .fill("Keep this unsaved question.");
    await publish(page);
    await page
      .getByText(
        failure === "save"
          ? "Save temporarily unavailable"
          : "Cannot refresh saved version",
        { exact: true },
      )
      .first()
      .waitFor();
    assert.equal(writes.filter((w) => w.path.endsWith("/publish")).length, 0);
    assert.ok(page.url().endsWith("/exercise"));
    await page
      .getByRole("button", { name: "Keep reviewing", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("textbox", { name: "Question prompt / stem *", exact: true })
        .inputValue(),
      "Keep this unsaved question.",
    );
    if (failure === "refresh") {
      assert.equal(
        await page
          .getByRole("button", { name: "Publish to Class", exact: true })
          .count(),
        0,
      );
    }
    await page.close();
  }
  console.log(
    "PASS failed save and failed post-save refresh never publish or discard entered questions.",
  );
  {
    const { page, state, writes } = await setup(1440);
    state.status = "Published";
    state.failRefresh = true;
    await page.goto(origin + "/mentor/assignments/88/exercise");
    await page
      .getByRole("button", { name: "Revert to Draft", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Revert assignment to draft?", exact: true })
      .getByRole("button", { name: "Revert to Draft", exact: true })
      .click();
    await page
      .getByText("Reverted to draft. Reload to sync the latest status.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("dialog", {
          name: "Revert assignment to draft?",
          exact: true,
        })
        .count(),
      0,
    );
    assert.equal(writes.filter((w) => w.path.endsWith("/unpublish")).length, 1);
    assert.equal(
      await page
        .getByRole("button", { name: "Revert to Draft", exact: true })
        .count(),
      0,
    );
    state.failRefresh = false;
    await page
      .getByRole("button", { name: "Reload to sync", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Save draft", exact: true })
      .waitFor();
    assert.equal(writes.filter((w) => w.path.endsWith("/unpublish")).length, 1);
    await page.close();
    console.log(
      "PASS successful revert followed by failed refresh is treated as committed, not retried against stale status.",
    );
  }
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    const { page, writes, errors } = await setup(width);
    await page.goto(origin + "/mentor/assignments/88/exercise?mode=practice");
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .waitFor();
    for (const name of ["Save draft", "Publish to Class", "Revert to Draft"]) {
      assert.equal(
        await page.getByRole("button", { name, exact: true }).count(),
        0,
      );
    }
    await page
      .getByRole("button", { name: "Reveal this answer", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Answer revealed", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Reset question 1", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Reveal this answer", exact: true })
      .waitFor();
    assert.equal(
      writes.length,
      0,
      "Practice interactions must not write assignments, grades, or submissions",
    );
    await page.screenshot({
      path: join(output, `practice-${width}.png`),
      fullPage: true,
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .click();
    const prompt = page.getByRole("textbox", {
      name: "Question prompt / stem *",
      exact: true,
    });
    await prompt.fill("Unsaved local question for preview.");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    assert.equal(
      await page
        .getByRole("button", { name: "Publish to Class", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Save draft", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .click();
    assert.equal(
      await prompt.inputValue(),
      "Unsaved local question for preview.",
    );
    await page
      .getByRole("button", { name: "Practice mode", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .click();
    assert.equal(
      await prompt.inputValue(),
      "Unsaved local question for preview.",
    );
    assert.equal(writes.length, 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS ${width}: practice/preview have no persistence actions, Back to editor works, reset hides revealed answers, local draft preserved.`,
    );
  }
  {
    const { page, state, writes } = await setup(1440);
    await page.goto(origin + "/mentor/assignments/88/exercise");
    const prompt = page.getByRole("textbox", {
      name: "Question prompt / stem *",
      exact: true,
    });
    await prompt.fill("Keep the locally edited question after conflict.");
    state.conflictSave = true;
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page
      .getByText("Questions changed in another editor.", { exact: true })
      .waitFor();
    assert.equal(
      await prompt.inputValue(),
      "Keep the locally edited question after conflict.",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Save draft", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Publish to Class", exact: true })
        .isDisabled(),
      true,
    );
    await page
      .getByRole("button", { name: "Reload to sync", exact: true })
      .click();
    await page.getByRole("dialog", { name: "Reload saved version?" }).waitFor();
    await page
      .getByRole("button", { name: "Keep editing", exact: true })
      .click();
    assert.equal(
      await prompt.inputValue(),
      "Keep the locally edited question after conflict.",
    );
    assert.equal(writes.length, 1);
    await page
      .getByRole("button", { name: "Reload to sync", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Discard edits and reload", exact: true })
      .click();
    state.conflictSave = false;
    await page
      .getByText("Editor synchronized with latest saved version.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Save draft", exact: true })
        .isDisabled(),
      false,
    );
    await page.close();
    console.log(
      "PASS save conflict retains unsaved edits, prevents stale retries and requires explicit discard before reloading.",
    );
  }
  {
    const { page, state, writes } = await setup(1440);
    state.status = "Published";
    await page.goto(origin + "/mentor/assignments/88/exercise?mode=practice");
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Revert to Draft", exact: true })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Revert to Draft", exact: true })
      .waitFor();
    assert.equal(writes.length, 0);
    await page.close();
    console.log(
      "PASS published practice cannot revert assignment status; editor retains its existing revert action.",
    );
  }
  {
    const { page, state } = await setup(375);
    state.empty = true;
    await page.goto(origin + "/mentor");
    await page
      .getByText("No upcoming lessons scheduled.", { exact: true })
      .waitFor();
    assert.equal(await page.getByText("0", { exact: true }).count(), 4);
    state.failOverview = true;
    await page.reload();
    await page
      .getByText("Overview temporarily unavailable", { exact: true })
      .first()
      .waitFor();
    assert.equal(await page.getByText("0", { exact: true }).count(), 0);
    await page.close();
  }
  console.log(
    "PASS empty and failed overview do not fall back to fabricated statistics.",
  );
  {
    const { page, errors } = await setup(375);
    const name = "A".repeat(200);
    await page.route("**/api/auth/refresh", (route) =>
      route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 7,
            role: "Mentor",
            status: "Active",
            fullName: name,
            email: "long-name@example.invalid",
          },
        },
      }),
    );
    await page.goto(origin + "/mentor");
    const heading = page.getByRole("heading", { level: 1 });
    await heading.waitFor();
    assert.ok((await heading.textContent()).includes(name));
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "PASS 200-character profile name stays within the mobile overview.",
  );
} finally {
  await browser?.close();
  vite.kill();
}
