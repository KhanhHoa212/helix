import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";
import {
  LEARNING_SNAPSHOT_PATH,
  replyLearningSnapshot,
} from "./learning-snapshot-mock.mjs";

// Self-study against a mocked API: what the page shows, what it sends, and that a right answer is never on the
// screen before the student checks theirs.
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/self-study");
await fs.mkdir(output, { recursive: true });
const shell = `import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import App from'/src/app/App.tsx';import AppToaster from'/src/components/ui/AppToaster.tsx';import{changeLanguage,translate}from'/src/shared/i18n/config.ts';import'@fontsource/inter/400.css';import'@fontsource/inter/600.css';import'/src/index.css';const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:777002,email:'self-study-test@example.invalid',fullName:'Self Study UI Test',role:'Student',status:'Active'}},restore:false})}],{initialEntries:['/student/self-study']});window.studyTest={changeLanguage,translate,router};createRoot(document.getElementById('root')).render(React.createElement(React.Fragment,null,React.createElement(RouterProvider,{router}),React.createElement(AppToaster)));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@self-study-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/self-study/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "self-study-isolated",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@self-study-test.js") return "\0self-study-test.js";
      },
      load(id) {
        if (id === "\0self-study-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__self-study-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(await server.transformIndexHtml("/__self-study-test", html));
        });
      },
    },
  ],
});

const overview = {
  items: [
    {
      kind: "Practice",
      reason: "WeakestSkill",
      skill: "Grammar",
      detailTag: "Articles",
      minutes: 10,
      target: "self-study",
    },
    {
      kind: "Placement",
      reason: "PlacementStale",
      skill: null,
      detailTag: null,
      minutes: 20,
      target: "placement",
    },
  ],
  selfStudyAvailable: true,
  sessionsReady: true,
  skills: [
    {
      skill: "Grammar",
      available: true,
      practiceLevel: "A2",
      openSessionId: null,
    },
    {
      skill: "Vocabulary",
      available: true,
      practiceLevel: "A1",
      openSessionId: 77,
    },
    {
      skill: "Reading",
      available: false,
      practiceLevel: "A1",
      openSessionId: null,
    },
  ],
  openMistakeCount: 2,
  generatedAt: "2026-11-27T01:00:00Z",
};

// The answer key stays on the "server": an item carries it only once answered, as the API does.
const key = {
  1: {
    correct: ["B"],
    label: "Articles",
    rationale: "Use “an” before a vowel sound.",
  },
  2: {
    correct: ["A"],
    label: "Past simple",
    rationale: "The action is finished.",
  },
  3: {
    correct: ["A", "C"],
    label: "Plurals",
    rationale: "Both nouns are countable.",
  },
};
const grammarItem = (n) => ({
  id: n,
  position: n,
  prompt: `Grammar question ${n}`,
  instructions: n === 1 ? "Read and choose." : "",
  type: n === 3 ? "MultipleChoice" : "SingleChoice",
  level: "A2",
  source: "Approved",
  isReview: n === 2,
  scored: n !== 2,
  label: null,
  options: ["A", "B", "C"].map((id) => ({
    key: id,
    content: `Choice ${id} of question ${n}`,
  })),
  answer: null,
  reported: false,
});
const answered = (item, selectedKeys) => {
  const truth = key[item.id];
  return {
    ...item,
    label: truth.label,
    answer: {
      selectedKeys,
      correctKeys: truth.correct,
      isCorrect:
        [...selectedKeys].sort().join() === [...truth.correct].sort().join(),
      explanation: { rationale: truth.rationale },
      answeredAt: "2026-11-27T01:05:00Z",
    },
  };
};
const newSession = (id) => ({
  id,
  skill: "Grammar",
  practiceLevel: "A2",
  status: "InProgress",
  reason: "WeakestSkill",
  focusLabel: "Articles",
  questionCount: 3,
  answeredCount: 0,
  correctCount: 0,
  createdAt: "2026-11-27T01:00:00Z",
  endedAt: null,
  passage: null,
  items: [1, 2, 3].map(grammarItem),
});
const readingSession = {
  id: 88,
  skill: "Reading",
  practiceLevel: "A1",
  status: "Completed",
  reason: "StudentChoice",
  focusLabel: null,
  questionCount: 1,
  answeredCount: 1,
  correctCount: 1,
  createdAt: "2026-11-20T01:00:00Z",
  endedAt: "2026-11-20T01:08:00Z",
  passage: {
    title: "A day at the library",
    text: "Mina goes to the library on Saturday.\nShe borrows two books.",
  },
  items: [
    {
      ...grammarItem(1),
      id: 41,
      prompt: "When does Mina go to the library?",
      instructions: "",
      label: "Detail",
      answer: {
        selectedKeys: ["A"],
        correctKeys: ["A"],
        isCorrect: true,
        explanation: {
          rationale: "The text says so.",
          evidenceQuote: "Mina goes to the library on Saturday.",
        },
        answeredAt: "2026-11-20T01:07:00Z",
      },
    },
  ],
};
// A finished Grammar session that met the level-up bar at the practice ceiling: the student is ready for a higher level.
const ceilingSession = {
  ...readingSession,
  id: 89,
  skill: "Grammar",
  practiceLevel: "B1",
  passage: null,
  outcome: {
    counted: true,
    profileCounted: true,
    scoredCount: 1,
    scoredCorrect: 1,
    level: {
      level: "B1",
      nextLevel: null,
      answered: 20,
      correct: 18,
      window: 20,
      neededCorrect: 16,
      sessions: 2,
      minSessions: 2,
      moved: 0,
      measuredLevel: "A1",
      cappedByPlacement: true,
      readyForPlacementRetake: true,
    },
    labels: [],
  },
};
// Finished today (the day of the plan below): one with a mistake, and one with none.
const todaySession = (id, correct) => ({
  ...readingSession,
  id,
  skill: "Grammar",
  passage: null,
  answeredCount: 1,
  correctCount: correct ? 1 : 0,
  createdAt: "2026-11-27T01:00:00Z",
  endedAt: "2026-11-27T01:09:00Z",
  items: [
    {
      ...readingSession.items[0],
      answer: {
        ...readingSession.items[0].answer,
        selectedKeys: [correct ? "A" : "B"],
        isCorrect: correct,
      },
    },
  ],
});
const sessions = new Map([
  [88, readingSession],
  [89, ceilingSession],
  [90, todaySession(90, false)],
  [91, todaySession(91, true)],
]);
// Today's plan as the server answers it; null is a server that has no plan yet.
let dailyPlan = null;
const planOf = (done) => ({
  ready: true,
  planDate: "2026-11-27",
  goalMinutes: 10,
  steps: [
    ["Grammar", null, "WeakestSkill"],
    ["Vocabulary", null, "KeepSharp"],
  ].map(([skill, detailTag, reason], index) => ({
    kind: "Practice",
    skill,
    detailTag,
    reason,
    minutes: 5,
    done: index < done,
  })),
  doneCount: done,
  completed: done === 2,
  nextStepIndex: done === 2 ? null : done,
});
const history = Array.from({ length: 12 }, (_, index) => ({
  id: index === 0 ? 88 : 200 + index,
  skill: index === 0 ? "Reading" : "Grammar",
  practiceLevel: "A1",
  questionCount: 5,
  answeredCount: 5,
  correctCount: index % 6,
  endedAt: new Date(Date.UTC(2026, 10, 20 - index, 3)).toISOString(),
}));

const posts = []; // every request that changes something: { path, body }
const leaveOpenCalls = []; // the Learning Hub ends sets left open for hours each time it opens: the keepRecent it sent
const historyPages = [];
let answeredElsewhere = false;
let nextSessionId = 501;

const requests = [],
  errors = [],
  checks = [];
let browser, page;
function note(text) {
  checks.push(text);
  console.log("PASS " + text);
}
const reply = (route, data, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(data),
  });

function selfStudy(route, url) {
  const method = route.request().method();
  const rest = url.pathname.replace("/api/student/self-study/", "");
  const body = method === "POST" ? route.request().postDataJSON() : null;
  if (method === "POST" && rest === "sessions/leave-open") {
    leaveOpenCalls.push(url.searchParams.get("keepRecent"));
    return reply(route, { closed: 0 });
  }
  if (method === "POST") posts.push({ path: rest, body });
  if (rest === "recommendations") return reply(route, overview);
  if (rest === "daily-plan")
    return dailyPlan
      ? reply(route, dailyPlan)
      : reply(route, { message: "Not found." }, 404);
  if (rest === "sessions" && method === "GET") {
    const pageNumber = Number(url.searchParams.get("pageNumber"));
    const pageSize = Number(url.searchParams.get("pageSize"));
    historyPages.push([pageNumber, pageSize]);
    return reply(route, {
      items: history.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      pageNumber,
      pageSize,
      totalCount: history.length,
      totalPages: Math.ceil(history.length / pageSize),
    });
  }
  if (rest === "sessions") {
    const session = newSession(nextSessionId++);
    // The second session had to make do: one AI draft, and a word that new questions are on their way.
    if (session.id === 502) {
      session.notice = "NewQuestionsPreparing";
      session.items[0] = {
        ...session.items[0],
        source: "AiDraft",
        // An AI question at the level counts toward the practice level.
        scored: true,
      };
    }
    sessions.set(session.id, session);
    return reply(route, session);
  }
  let match = rest.match(/^sessions\/(\d+)$/);
  if (match) {
    const session = sessions.get(Number(match[1]));
    return session
      ? reply(route, session)
      : reply(route, { message: "Practice session not found." }, 404);
  }
  match = rest.match(/^sessions\/(\d+)\/items\/(\d+)\/answer$/);
  if (match) {
    const session = sessions.get(Number(match[1]));
    const itemId = Number(match[2]);
    const mine = answeredElsewhere ? ["A", "C"] : body.selectedKeys;
    const items = session.items.map((item) =>
      item.id === itemId ? answered(item, mine) : item,
    );
    const done = items.filter((item) => item.answer);
    const next = {
      ...session,
      items,
      answeredCount: done.length,
      correctCount: done.filter((item) => item.answer.isCorrect).length,
      status: done.length === items.length ? "Completed" : "InProgress",
      endedAt: done.length === items.length ? "2026-11-27T01:09:00Z" : null,
    };
    sessions.set(next.id, next);
    if (answeredElsewhere) {
      answeredElsewhere = false;
      return reply(
        route,
        {
          success: false,
          message: "This question was already answered.",
          code: "SELF_STUDY_ALREADY_ANSWERED",
        },
        409,
      );
    }
    return reply(route, {
      item: items.find((item) => item.id === itemId),
      status: next.status,
      answeredCount: next.answeredCount,
      correctCount: next.correctCount,
      endedAt: next.endedAt,
    });
  }
  match = rest.match(/^sessions\/(\d+)\/complete$/);
  if (match) {
    const session = sessions.get(Number(match[1]));
    const next = {
      ...session,
      status: session.answeredCount ? "Completed" : "Abandoned",
      endedAt: "2026-11-27T01:09:00Z",
      outcome: {
        counted: false,
        scoredCount: 1,
        scoredCorrect: 1,
        level: {
          level: "A2",
          nextLevel: "B1",
          answered: 12,
          correct: 10,
          window: 20,
          neededCorrect: 16,
          sessions: 3,
          minSessions: 2,
          moved: 0,
        },
        labels: [{ label: "Articles", correct: 1, answered: 1 }],
      },
    };
    sessions.set(next.id, next);
    return reply(route, next);
  }
  if (/^items\/\d+\/report$/.test(rest)) {
    return route.fulfill({ status: 204 });
  }
  return reply(route, {}, 404);
}

try {
  await vite.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ??
      (process.platform === "win32"
        ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
        : "/usr/bin/chromium"),
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await context.route("**/*", async function handle(route) {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/hubs/")) {
      requests.push(url.pathname);
      if (url.pathname === LEARNING_SNAPSHOT_PATH)
        return replyLearningSnapshot(route, handle, requests);
      if (url.pathname.startsWith("/hubs/")) {
        return reply(route, { message: "Realtime disabled" }, 503);
      }
      if (url.pathname === "/api/auth/refresh") {
        return reply(route, {
          isAuthenticated: true,
          accessToken: "mock-token",
          user: {
            id: 777002,
            role: "Student",
            status: "Active",
            fullName: "Self Study UI Test",
            email: "self-study-test@example.invalid",
          },
        });
      }
      if (url.pathname.toLowerCase() === "/api/learningprofiles/me")
        return reply(route, { id: 1, studentId: 777002, isCompleted: true });
      if (url.pathname.startsWith("/api/student/self-study/"))
        return selfStudy(route, url);
      if (url.pathname === "/api/student/ai-practice/context")
        return reply(route, {
          effectiveCefrLevel: "A1",
          effectiveCourseLevel: "Beginner",
          learningGoals: [],
          deviceAvailability: [],
          activeWeaknesses: [],
          streakDays: 3,
          weeklyActiveDays: [0, 1, 2],
        });
      return reply(route, {}, 404);
    }
    if (
      url.hostname !== "127.0.0.1" &&
      !["blob:", "data:"].includes(url.protocol)
    )
      return route.abort();
    return route.continue();
  });
  page = await context.newPage();
  page.setDefaultNavigationTimeout(60000);
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => errors.push(error.message));

  const tr = (key, params = {}) =>
    page.evaluate(
      ({ key, params }) => window.studyTest.translate(key, params),
      { key, params },
    );
  const text = async (key, params) =>
    page.getByText(await tr(key, params), { exact: true });
  const button = async (key, params) =>
    page.getByRole("button", { name: await tr(key, params), exact: true });
  const heading = async (key, params) =>
    page.getByRole("heading", { name: await tr(key, params), exact: true });
  const skill = (name) => tr(`selfStudy:skills.${name}`);
  const search = () =>
    page.evaluate(() => window.studyTest.router.state.location.search);
  const go = (to) =>
    page.evaluate((value) => window.studyTest.router.navigate(value), to);
  const radio = (letter) =>
    page.getByRole("radio", { name: new RegExp(`^${letter}\\s*Choice`) });
  const sent = (pattern) => posts.filter((post) => pattern.test(post.path));
  const noSideScroll = async (label) => {
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll("body, main, main *")]
        .filter((el) => getComputedStyle(el).overflowY === "auto")
        .concat(document.documentElement)
        .some((el) => el.scrollWidth > el.clientWidth + 1),
    );
    assert.equal(overflow, false, `${label}: the page scrolls sideways`);
  };
  const shot = (name) =>
    page.screenshot({ path: path.join(output, `${name}.png`) });
  // The panel beside the practice screens: what Phin says and how the set is going.
  const phinSays = async (key) =>
    page
      .getByRole("complementary", {
        name: await tr("studentHome:practice.companionTitle"),
      })
      .getByText(await tr(key), { exact: true })
      .waitFor();
  // Phin's column counts the scored questions (approved, met for the first time) and the accuracy so far.
  const standing = async (scored, accuracy) => {
    const panel = page.getByRole("complementary", {
      name: await tr("studentHome:practice.companionTitle"),
    });
    const figures = panel.locator("dd");
    await figures.getByText(scored, { exact: true }).waitFor();
    await figures.getByText(accuracy, { exact: true }).waitFor();
  };

  await page.goto(
    `http://127.0.0.1:${vite.httpServer.address().port}/__self-study-test`,
  );

  // 1. There is no self-study home: the address without a screen opens the Learning Hub, the one place a set is chosen. The
  // Hub ends only the sets nobody has touched for hours, once, and loads no history until it is asked for.
  const atAddress = (expected) =>
    page.waitForFunction(
      (value) =>
        window.studyTest.router.state.location.pathname +
          window.studyTest.router.state.location.search ===
        value,
      expected,
    );
  const row = (name) => page.locator(`[data-hub-skill="${name}"]`);
  await atAddress("/student/learning");
  await row("Grammar").waitFor();
  assert.equal(await row("Reading").isDisabled(), true);
  assert.deepEqual(leaveOpenCalls, ["true"]);
  assert.equal(historyPages.length, 0, "the Hub loaded the history unasked");
  assert.equal(
    await page.locator('button[data-skill="Grammar"]').count(),
    0,
    "the old home is still shown",
  );
  assert.equal(posts.length, 0, "opening the Hub changed something");
  note(
    "the old self-study address opens the Learning Hub, which ends only sets left for hours and loads no history",
  );

  // 2. A skill named in an old link is picked out on the Hub, the address is cleaned, and nothing starts by itself.
  await go("/student/self-study?skill=Grammar");
  await page.locator('[data-hub-skill="Grammar"][data-preselected]').waitFor();
  await atAddress("/student/learning");
  await page.waitForTimeout(600);
  assert.equal(posts.length, 0, "a link started a session");
  const leaveOpenBeforeStart = leaveOpenCalls.length;
  note(
    "a skill in an old link is picked out on the Hub without starting a set",
  );

  // 3. The default 15-min daily pace sets Grammar/Vocabulary drills to 10 questions (no redundant question-count picker on the Hub);
  // the Grammar row starts the session. No answer, and no hint, is on the screen yet.
  assert.equal(
    await page.locator("[data-hub-session-size]").count(),
    0,
    "redundant session-size picker should not be shown on the Hub",
  );
  assert.match(
    await row("Grammar").innerText(),
    new RegExp(await tr("studentHome:hub.startSkillCount", { count: 10 })),
  );
  await page.locator("[data-hub-combo]").waitFor();
  await row("Grammar").click();
  await page.getByRole("heading", { name: "Grammar question 1" }).waitFor();
  assert.equal(await search(), "?session=501");
  assert.deepEqual(sent(/^sessions$/).at(-1).body, {
    skill: "Grammar",
    questionCount: 10,
  });
  assert.equal(
    await (
      await text("selfStudy:player.knowledgePoint", { label: "Articles" })
    ).count(),
    0,
    "the knowledge point gave a hint before answering",
  );
  assert.equal(await page.getByText(key[1].rationale).count(), 0);
  assert.equal(
    await (await button("selfStudy:player.check")).isDisabled(),
    true,
  );
  await phinSays("studentHome:practice.companionDefault");
  await standing("0", "0%");
  await shot("question-en");
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideScroll("a question on a phone");
  await shot("question-en-mobile");
  await page.setViewportSize({ width: 1024, height: 800 });
  await noSideScroll("a question on a small laptop");
  await shot("question-en-1024");
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Starting refetches the overview; that must not end the session just started.
  assert.equal(
    leaveOpenCalls.length,
    leaveOpenBeforeStart,
    "starting a session asked the server to end open sessions again",
  );
  note("a skill row starts the session and shows the question with no hint");

  // 4. A checked answer says whether it was right, why, and which point it practised. It cannot be changed.
  await radio("A").click();
  await (await button("selfStudy:player.check")).click();
  await (await text("selfStudy:player.incorrect")).waitFor();
  await (
    await text("selfStudy:player.rightAnswer", {
      answer: "B. Choice B of question 1",
    })
  ).waitFor();
  await page.getByText(key[1].rationale).waitFor();
  await (
    await text("selfStudy:player.knowledgePoint", { label: "Articles" })
  ).waitFor();
  assert.equal(await radio("B").isDisabled(), true);
  assert.deepEqual(sent(/\/answer$/).at(-1), {
    path: "sessions/501/items/1/answer",
    body: { selectedKeys: ["A"] },
  });
  await phinSays("studentHome:practice.companionWrong");
  await standing("1", "0%");
  await shot("feedback-en");
  note("a checked answer is explained at once and cannot be changed");

  // 5. Reporting the question sends the reason and the note.
  await (await button("selfStudy:player.report")).click();
  await page
    .getByLabel(await tr("selfStudy:report.reasons.Ambiguous"), { exact: true })
    .check();
  await page
    .getByLabel(await tr("selfStudy:report.note"))
    .fill("  Both A and B work.  ");
  await (await button("selfStudy:report.send")).click();
  await (await text("selfStudy:player.reported")).waitFor();
  assert.deepEqual(sent(/report$/).at(-1), {
    path: "items/1/report",
    body: { reason: "Ambiguous", note: "Both A and B work." },
  });
  assert.equal(await (await button("selfStudy:player.report")).count(), 0);
  note("a question can be reported with a reason and a note");

  // 6. A question seen before says so. Ending early asks first, then shows what was answered.
  await (await button("selfStudy:player.next")).click();
  await page.getByRole("heading", { name: "Grammar question 2" }).waitFor();
  await (await text("selfStudy:player.reviewBadge")).waitFor();
  await radio("A").click();
  await (await button("selfStudy:player.check")).click();
  await (await text("selfStudy:player.correct")).waitFor();
  await phinSays("studentHome:practice.companionCorrect");
  await standing("1", "50%");
  await page
    .getByRole("button", {
      name: await tr("selfStudy:player.finishEarly"),
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByText(
      await tr("selfStudy:player.answeredSoFar", { answered: 2, total: 3 }),
    )
    .waitFor();
  assert.equal(sent(/complete$/).length, 0, "it ended without asking");
  await dialog
    .getByRole("button", {
      name: await tr("selfStudy:player.finishEarly"),
      exact: true,
    })
    .click();
  await (
    await heading("selfStudy:player.resultScore", { correct: 1, answered: 2 })
  ).waitFor();
  await (await text("selfStudy:player.resultSkipped", { count: 1 })).waitFor();
  await (
    await text("selfStudy:result.notCounted", { min: 3, scored: 1 })
  ).waitFor();
  await (
    await text("selfStudy:result.levelCollecting", {
      answered: 12,
      window: 20,
      remaining: 8,
      level: "A2",
      next: "B1",
    })
  ).waitFor();
  await page.getByText("Articles · 1/1").waitFor();
  await (await button("selfStudy:result.retry", { count: 1 })).waitFor();
  await (await button("selfStudy:result.combo")).waitFor();
  await (
    await button("selfStudy:result.other", { skill: await skill("Vocabulary") })
  ).waitFor();
  await page
    .getByRole("tab", {
      name: await tr("selfStudy:result.filterIncorrect", { count: 1 }),
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        'section[aria-labelledby="self-study-questions"] ol > li',
      ).length === 1,
  );
  await page
    .getByRole("tab", {
      name: await tr("selfStudy:result.filterAll", { count: 3 }),
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        'section[aria-labelledby="self-study-questions"] ol > li',
      ).length === 3,
  );
  assert.equal(sent(/complete$/).length, 1);
  await shot("result-en");
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideScroll("the result on a phone");
  await shot("result-en-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  note(
    "ending early shows the score, whether it counted, the level progress, the knowledge points and the next steps",
  );

  // 7. "Practise again" starts the same skill. A question with several right answers takes several choices.
  const again = await tr("selfStudy:player.another", {
    skill: await skill("Grammar"),
  });
  await page.getByRole("button", { name: again, exact: true }).click();
  await page.getByRole("heading", { name: "Grammar question 1" }).waitFor();
  assert.equal(await search(), "?session=502");
  assert.deepEqual(sent(/^sessions$/).at(-1).body, {
    skill: "Grammar",
    questionCount: 10,
  });
  await page
    .getByText(await tr("selfStudy:notices.NewQuestionsPreparing"))
    .waitFor();
  await (await text("selfStudy:player.aiBadge")).waitFor();
  note(
    "a session with an AI question says new questions are coming and labels the AI question",
  );
  assert.equal(
    await page.getByText(key[1].rationale).count(),
    0,
    "the last session's answer was carried over",
  );
  await page
    .getByRole("button", {
      name: await tr("selfStudy:player.progress", { current: 3, total: 3 }),
    })
    .click();
  await page.getByRole("heading", { name: "Grammar question 3" }).waitFor();
  await (await text("selfStudy:player.chooseMany")).waitFor();
  const box = (letter) =>
    page.getByRole("checkbox", { name: new RegExp(`^${letter}\\s*Choice`) });
  await box("A").click();
  await box("B").click();
  // 8. Answered meanwhile in another window: say so, and show what the server holds.
  answeredElsewhere = true;
  await (await button("selfStudy:player.check")).click();
  await page.getByText(await tr("selfStudy:errors.alreadyAnswered")).waitFor();
  await page.getByText(key[3].rationale).waitFor();
  assert.equal(await box("C").getAttribute("aria-checked"), "true");
  assert.equal(await box("B").getAttribute("aria-checked"), "false");
  note(
    "practising again starts clean, and an answer given elsewhere is shown as the server has it",
  );

  // 9. The last open question: after it, the explanation stays until the student asks for the result.
  await (await button("selfStudy:player.next")).click();
  await page.getByRole("heading", { name: "Grammar question 1" }).waitFor();
  await radio("B").click();
  await (await button("selfStudy:player.check")).click();
  await (await button("selfStudy:player.next")).click();
  await radio("A").click();
  await (await button("selfStudy:player.check")).click();
  await page.getByText(key[2].rationale).waitFor();
  await (await button("selfStudy:player.next")).click();
  await (
    await button("selfStudy:player.seeResult")
  ).waitFor({
    state: "attached",
  });
  await page
    .getByRole("button", {
      name: await tr("selfStudy:player.progress", { current: 3, total: 3 }),
    })
    .click();
  await (await button("selfStudy:player.seeResult")).click();
  await (
    await heading("selfStudy:player.resultScore", { correct: 3, answered: 3 })
  ).waitFor();
  note("finishing the last question keeps its explanation until asked");

  await (await button("selfStudy:result.combo")).click();
  await page.getByRole("heading", { name: "Grammar question 1" }).waitFor();
  assert.match(await search(), /^\?session=\d+&then=Vocabulary$/);
  assert.deepEqual(sent(/^sessions$/).at(-1).body, {
    skill: "Grammar",
    questionCount: 10,
  });
  note("the combo starts Grammar and keeps Vocabulary as the next part");

  // 10. Going back from a set leads to the Hub. Its history drawer loads only when opened, one page at a time; a past reading
  // session opens from it on its result, and each question can be looked at beside the passage.
  await (await button("selfStudy:backToHub")).first().click();
  await atAddress("/student/learning");
  await row("Grammar").waitFor();
  assert.equal(historyPages.length, 0, "the Hub loaded the history unasked");
  // The notices of earlier steps are left to fade, so that they do not cover the drawer.
  await page.waitForFunction(
    () => !document.querySelector("[data-sonner-toast]"),
  );
  await page.locator("[data-hub-self-study-more]").click();
  await atAddress("/student/learning?history=1");
  const drawer = page.getByRole("dialog", {
    name: await tr("selfStudy:historyTitle"),
  });
  const rows = drawer.locator("[data-history-session]");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 10);
  assert.deepEqual(historyPages, [[1, 10]]);
  await drawer
    .getByRole("button", { name: await tr("common:pagination.nextPage") })
    .click();
  await page.waitForFunction(
    () => document.querySelectorAll("[data-history-session]").length === 2,
  );
  assert.deepEqual(historyPages.at(-1), [2, 10]);
  await shot("history-drawer-en");
  await page.keyboard.press("Escape");
  await atAddress("/student/learning");
  await drawer.waitFor({ state: "detached" });
  await page.locator("[data-hub-self-study-more]").click();
  await rows.first().waitFor();
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideScroll("the history drawer on a phone");
  await shot("history-drawer-en-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await rows.first().click();
  await atAddress("/student/self-study?session=88&from=history");
  await (
    await heading("selfStudy:player.resultScore", { correct: 1, answered: 1 })
  ).waitFor();
  await (await button("selfStudy:player.reviewQuestion")).click();
  const passage = page.getByRole("region", {
    name: await tr("selfStudy:player.passage"),
  });
  await passage.getByText("She borrows two books.").waitFor();
  await passage.locator("mark").waitFor();
  const question = page.getByRole("heading", {
    name: "When does Mina go to the library?",
  });
  const left = await passage.boundingBox();
  const right = await question.boundingBox();
  assert.ok(
    left.x + left.width <= right.x,
    "the passage is not beside the question on a wide screen",
  );
  await shot("reading-en");
  await page.setViewportSize({ width: 1920, height: 1000 });
  await noSideScroll("reading on a wide screen");
  const widePassageBox = await passage.boundingBox();
  const questionBox = await question.boundingBox();
  const panelBox = await page
    .getByRole("complementary", {
      name: await tr("studentHome:practice.companionTitle"),
    })
    .boundingBox();
  assert.ok(
    widePassageBox.x + widePassageBox.width <= questionBox.x,
    "the passage is not beside the question on a very wide screen",
  );
  assert.ok(
    widePassageBox.width >= 680,
    `expected wide reading passage (>= 680px), got ${Math.round(widePassageBox.width)}px`,
  );
  assert.ok(
    panelBox.y >= widePassageBox.y + widePassageBox.height - 2,
    "compact Phin bar should sit below the reading split workspace",
  );
  await shot("reading-en-1920");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideScroll("reading on a phone");
  const above = await passage.boundingBox();
  const below = await question.boundingBox();
  assert.ok(
    above.y + above.height <= below.y,
    "the passage is not above the question on a phone",
  );
  await shot("reading-en-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Going back from a set opened in the drawer opens the drawer again.
  await (await button("selfStudy:backToHub")).first().click();
  await atAddress("/student/learning?history=1");
  await rows.first().waitFor();
  await page.keyboard.press("Escape");
  await atAddress("/student/learning");
  note(
    "the history drawer pages the past sets, a past reading set shows the passage beside its questions, and going back reopens the drawer",
  );

  // 10b. Ready for a higher level while the wait after the last placement test runs: the result says when the test opens
  // again and offers no retake; once the wait is over it offers the retake and says nothing about waiting.
  const waitNote = page.locator('[data-result-retake-wait="yes"]');
  const openResult = async () => {
    await page.reload();
    await row("Grammar").waitFor();
    await go("/student/self-study?session=89");
    await (
      await heading("selfStudy:player.resultScore", { correct: 1, answered: 1 })
    ).waitFor();
    await (await button("selfStudy:player.another", { skill: "Grammar" }))
      .first()
      .waitFor();
  };
  overview.retakeAvailableAt = "2026-11-30T09:30:00Z";
  await openResult();
  await waitNote.waitFor();
  assert.match(
    await waitNote.innerText(),
    /30\/11\/2026/,
    "the wait note does not give the date the retake opens",
  );
  assert.equal(
    await (await button("selfStudy:result.retakeForHigher")).count(),
    0,
    "a retake was offered while the wait runs",
  );
  await shot("result-retake-waiting-en");
  delete overview.retakeAvailableAt;
  await openResult();
  await (await button("selfStudy:result.retakeForHigher")).waitFor();
  assert.equal(
    await waitNote.count(),
    0,
    "the wait note stayed after the wait was over",
  );
  note(
    "a result ready for a higher level says when the retake opens, then offers it",
  );

  // 10c. A set finished today is a station of today's plan: one tap carries on with the next step, the mistakes can be looked
  // at first, a set with no mistake folds its questions away, and a finished plan says so. An older session is only looked at.
  const station = page.locator("[data-plan-station]");
  const openSession = async (id) => {
    await go(`/student/self-study?session=${id}`);
    await (
      await heading("selfStudy:player.resultScore", {
        correct: id === 90 ? 0 : 1,
        answered: 1,
      })
    ).waitFor();
  };
  dailyPlan = planOf(1);
  await openSession(90);
  await station.waitFor();
  assert.equal(await station.getAttribute("data-plan-station"), "next");
  await (await text("selfStudy:plan.progress", { done: 1, total: 2 }))
    .first()
    .waitFor();
  await (
    await button("selfStudy:plan.station.mistakesFirst", { count: 1 })
  ).click();
  await page.getByText("When does Mina go to the library?").first().waitFor();
  await shot("result-plan-station-en");
  const startsBefore = sent(/^sessions$/).length;
  await (
    await button("selfStudy:plan.station.next", {
      skill: await tr("selfStudy:skills.Vocabulary"),
    })
  ).click();
  await page.waitForFunction(() =>
    window.studyTest.router.state.location.search.startsWith("?session="),
  );
  const started = sent(/^sessions$/);
  assert.equal(started.length, startsBefore + 1);
  assert.equal(started.at(-1).body.skill, "Vocabulary");
  assert.equal(started.at(-1).body.reason, "KeepSharp");

  await openSession(91);
  await station.waitFor();
  assert.equal(await page.locator("[data-questions-folded]").count(), 1);
  assert.equal(
    await page
      .locator('[aria-labelledby="self-study-questions"] ol > li')
      .count(),
    0,
    "a set with no mistake kept its questions open",
  );
  await page.locator("[data-questions-toggle]").click();
  await page
    .locator('[aria-labelledby="self-study-questions"] ol > li')
    .first()
    .waitFor();

  // Leaving the result and coming back reads the plan again.
  dailyPlan = planOf(2);
  await go("/student/learning");
  await row("Grammar").waitFor();
  await openSession(91);
  await page.locator('[data-plan-station="done"]').waitFor();
  await (await heading("selfStudy:plan.station.allDoneTitle")).waitFor();
  await station
    .getByRole("button", {
      name: await tr("selfStudy:plan.station.backToHub"),
      exact: true,
    })
    .waitFor();
  await shot("result-plan-done-en");

  // The plan is of another day than the one the session ended on (the mock session ended on the 27th).
  dailyPlan = { ...planOf(2), planDate: "2026-11-28" };
  await go("/student/learning");
  await row("Grammar").waitFor();
  await go("/student/self-study?session=89");
  await (
    await heading("selfStudy:player.resultScore", { correct: 1, answered: 1 })
  ).waitFor();
  // The plan is read again when the result opens; give that read time to arrive before saying nothing is shown.
  await page.waitForFunction(
    () => window.studyTest.router.state.location.search === "?session=89",
  );
  await page.waitForTimeout(600);
  assert.equal(
    await station.count(),
    0,
    "a session of another day showed the station",
  );
  dailyPlan = null;
  await page.reload();
  await openSession(90);
  assert.equal(await station.count(), 0, "a server without a plan showed one");
  note(
    "a set finished today is a station of today's plan: next step, mistakes first, folded questions and the finished plan",
  );

  // 11. A session that does not exist says so instead of showing an empty player.
  await go("/student/self-study?session=999");
  await (await button("common:actions.retry")).waitFor();
  note("a missing session shows an error with a way to try again");

  // 12. The same screens in Vietnamese come from the locale file.
  await go("/student/learning");
  await row("Grammar").waitFor();
  const englishName = await skill("Grammar");
  await page.evaluate(() => window.studyTest.changeLanguage("vi"));
  const vietnameseName = await skill("Grammar");
  assert.notEqual(vietnameseName, englishName);
  await row("Grammar").getByText(vietnameseName, { exact: true }).waitFor();
  await page.locator("[data-hub-self-study-more]").click();
  await page
    .getByRole("dialog", { name: await tr("selfStudy:historyTitle") })
    .locator("[data-history-session]")
    .first()
    .waitFor();
  await shot("history-drawer-vi");
  await page.keyboard.press("Escape");
  await atAddress("/student/learning");
  await row("Grammar").click();
  await page.getByRole("heading", { name: "Grammar question 1" }).waitFor();
  await phinSays("studentHome:practice.companionDefault");
  await (
    await text("selfStudy:player.progress", { current: 1, total: 3 })
  ).waitFor();
  // The notices of earlier steps are left to fade, so that they do not cover the picture.
  await page.waitForFunction(
    () => !document.querySelector("[data-sonner-toast]"),
  );
  await shot("question-vi");
  note("the page and the question switch to Vietnamese");

  assert.deepEqual(errors, []);
  await fs.rm(path.join(output, "failure.json"), { force: true });
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify({ checks, errors, requestCount: requests.length }, null, 2),
  );
} catch (error) {
  await page
    ?.screenshot({ path: path.join(output, "failure.png"), fullPage: true })
    .catch(() => {});
  await fs.writeFile(
    path.join(output, "failure.json"),
    JSON.stringify({ error: error.stack, checks, errors, requests }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
