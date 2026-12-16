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

// The Student learning hub must say what it really knows. While the student's data is loading, or failed to load,
// it must not show a suggestion, a level or "not tested yet" that nobody measured.
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/learning-hub");
await fs.mkdir(output, { recursive: true });
const shell = `import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import App from'/src/app/App.tsx';import{changeLanguage,translate}from'/src/shared/i18n/config.ts';import'@fontsource/inter/400.css';import'@fontsource/inter/600.css';import'/src/index.css';import'/src/styles/themes.css';const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:777001,email:'hub-test@example.invalid',fullName:'Hub UI Test',role:'Student',status:'Active'}},restore:false})}],{initialEntries:['/student/learning']});window.hubTest={changeLanguage,translate,router};createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@learning-hub-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/learning-hub/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "learning-hub-isolated",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@learning-hub-test.js") return "\0learning-hub-test.js";
      },
      load(id) {
        if (id === "\0learning-hub-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__learning-hub-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await server.transformIndexHtml("/__learning-hub-test", html),
          );
        });
      },
    },
  ],
});

const baseContext = {
  effectiveCefrLevel: "A1",
  effectiveCourseLevel: "Beginner",
  learningGoals: [],
  deviceAvailability: [],
  activeWeaknesses: [],
  lastMentorFeedback: null,
  streakDays: 0,
  weeklyActiveDays: [],
  placementEvidence: null,
  strongestSkill: null,
  weakestSkill: null,
};
const contexts = {
  empty: baseContext,
  mistake: {
    ...baseContext,
    activeWeaknesses: ["past_simple"],
    lastMentorFeedback: "Clear structure and good examples.",
    streakDays: 3,
    weeklyActiveDays: [0, 1, 2],
  },
};
// A weak sound is practised aloud, so it must never send the student to the multiple-choice workout.
const SOUND_LINE = "pronunciation:/z/: the sound is not clear yet";
contexts.sound = { ...contexts.mistake, activeWeaknesses: [SOUND_LINE] };
contexts.soundFirst = {
  ...contexts.mistake,
  activeWeaknesses: [SOUND_LINE, "past_simple"],
};
// What the page asked the question generator for. "hold" keeps a reply back until release().
const workoutCalls = [];
let workoutMode = "ok"; // ok | hold | error
const submissions = [];
// The server's checks of single questions, and the first option checked for each question of each set: that one counts.
const answerChecks = [];
const firstChoices = new Map();
// The set carries no answers and no explanations: the server checks each question.
const workoutSet = (set) =>
  [1, 2, 3, 4, 5].map((n) => ({
    id: `q_${n}`,
    // The last question is not about a recorded mistake: its answer is not sent.
    mistakeId: n < 5 ? `mistake-${n}` : null,
    type: "SingleChoice",
    skillAreaName: "Grammar",
    prompt: `Practice set ${set}, question ${n}`,
    options: ["A", "B", "C", "D"].map((id) => ({
      id,
      content: `Option ${id} of set ${set}`,
    })),
  }));
// A measured level (attempt 11, level A1), and the test history that goes with it. Newest first. Attempts 14, 13 and
// 12 ended without a level for three different reasons; only attempt 11 set one.
const measuredContext = {
  ...baseContext,
  placementEvidence: {
    attemptId: 11,
    completedAt: "2026-11-01T08:00:00Z",
    estimationStatus: "Provisional",
    estimatedCefr: "A1",
    skills: [
      { skillCode: "Grammar", count: 10, supportedQuestionLevel: "A1" },
      { skillCode: "Vocabulary", count: 10, supportedQuestionLevel: "A2" },
      { skillCode: "Reading", count: 10, supportedQuestionLevel: "A1" },
    ],
  },
};
// Three days from now at midday Vietnam time, so the date is the same in every timezone the audit may run in.
// Four days and a few hours ahead of the run, so the card always has a wait to count down.
const RETAKE_FROM = new Date(
  Date.now() + (4 * 24 * 60 + 6 * 60 + 30) * 60000,
).toISOString();
const historyRow = (attemptId, testedAt, over) => ({
  attemptId,
  assessmentId: 1,
  assessmentTitle: "Placement test",
  percent: 0,
  testedAt,
  estimatedCefr: null,
  estimationStatus: "InsufficientEvidence",
  ...over,
});
const timeExpired = historyRow(14, "2026-11-15T08:00:00Z", {
  totalScore: 3,
  maxScore: 12,
  completionReason: "TimeExpired",
  answeredItems: 12,
});
// Enough answered, yet no level held up: "not yet at A1", not "not enough evidence".
const notReached = historyRow(15, "2026-11-14T08:00:00Z", {
  totalScore: 9,
  maxScore: 28,
  completionReason: "StudentFinished",
  answeredItems: 28,
  notReachedLevel: "A1",
});
const endedEarly = historyRow(13, "2026-11-12T08:00:00Z", {
  totalScore: 2,
  maxScore: 6,
  completionReason: "StudentFinished",
  answeredItems: 6,
});
const ranItsCourse = historyRow(12, "2026-11-10T08:00:00Z", {
  totalScore: 9,
  maxScore: 40,
  completionReason: "MaximumItems",
  answeredItems: 40,
});
const withLevel = historyRow(11, "2026-11-01T08:00:00Z", {
  totalScore: 20,
  maxScore: 30,
  estimatedCefr: "A1",
  estimationStatus: "Provisional",
  completionReason: "StableEvidence",
  answeredItems: 30,
});
const histories = {
  empty: [],
  // The newest test ran out of time: it never had a fair chance, so no "level comes from an older test" note.
  mixed: [timeExpired, notReached, endedEarly, ranItsCourse, withLevel],
  // The newest test ran its course and still found too little evidence: that is worth explaining.
  skipped: [ranItsCourse, withLevel],
  // The newest test answered enough and still reached no level: that, too, is worth explaining.
  belowRange: [notReached, withLevel],
};
let contextMode = "empty"; // hold | error | empty | mistake | measured
let availabilityMode = "ok"; // ok | error | resume | cooldown
let historyMode = "empty"; // empty | mixed | skipped | belowRange
let selfStudyReady = false; // the server can keep self-study sessions: the hub shows a card per skill
let dailyPlanMode = "none"; // none (an older server) | open | half | done
let placementFirst = false; // the planner's first step is a placement test
let planReview = false; // today's written step reviews a topic said wrong again and again
let reviewTopics = null; // the snapshot's topics that need review; null: the ones the recommendations name
let practicedToday = null; // the skills the plan says were really finished today; null: an older server
let activeEveryDay = false; // the snapshot says the student studied on every day of this week, today included
let pondOwner = false; // the student has adopted a dolphin, so the overview opens past the pond's adoption gate
let planDoneSteps = null; // the plan steps done, by index and in any order; null: as the plan mode says
let vocabularyPracticeLevel = "A1"; // the level the next Vocabulary set is at
let planGoal = 15;
const goalChanges = []; // minutes the student chose
const selfStudyStarts = []; // bodies of the sets the hub started
const leaveOpenCalls = []; // the keepRecent the hub sent each time it ended the sets left open
const historyReads = []; // pages of past sets the history drawer read
let startMode = "ok"; // ok | hold | error: how the server answers the start of a self-study set
let levelHoldMode = false; // the newest result is lower than the confirmed level and waits for a second one
const held = [];
const release = () => {
  while (held.length) held.shift()();
};
const requests = [],
  errors = [],
  checks = [];
let browser, page;
function note(text) {
  checks.push(text);
  console.log("PASS " + text);
}
const dailyPlanBody = () => {
  const allSteps = [
    planReview
      ? {
          kind: "Review",
          skill: "Grammar",
          detailTag: "grammar.past",
          reason: "RecurringMistake",
          minutes: 5,
          target: "mistake-review",
          topicNameEn: "Past tenses",
          topicNameVi: "Thì quá khứ",
        }
      : {
          kind: "Practice",
          skill: "Vocabulary",
          detailTag: "articles",
          reason: "WeakestSkill",
          minutes: 5,
          // The server names the topic the weak point's label belongs to.
          topicNameEn: "Nouns, articles, quantifiers, this / that",
          topicNameVi: "Danh từ, mạo từ (a/an/the) & lượng từ",
        },
    {
      kind: "Practice",
      skill: "Speaking",
      detailTag: null,
      reason: "KeepSharp",
      minutes: 5,
    },
    {
      kind: "Practice",
      skill: "Listening",
      detailTag: null,
      reason: "KeepSharp",
      minutes: 5,
    },
  ];
  const stepCount = Math.max(1, Math.floor(planGoal / 5));
  const slice = allSteps.slice(0, stepCount);
  const done =
    dailyPlanMode === "done"
      ? slice.length
      : dailyPlanMode === "half"
        ? Math.min(1, slice.length)
        : 0;
  const isDone = (index) =>
    planDoneSteps ? planDoneSteps.includes(index) : index < done;
  const doneCount = slice.filter((_, index) => isDone(index)).length;
  const next = slice.findIndex((_, index) => !isDone(index));
  return {
    ready: true,
    planDate: "2026-12-04",
    goalMinutes: planGoal,
    steps: slice.map((step, index) => ({ ...step, done: isDone(index) })),
    doneCount,
    completed: doneCount === slice.length,
    nextStepIndex: next < 0 ? null : next,
    ...(practicedToday ? { practicedToday } : {}),
  };
};
const selfStudySession = {
  id: 501,
  skill: "Vocabulary",
  practiceLevel: "A1",
  status: "InProgress",
  reason: "WeakestSkill",
  questionCount: 1,
  answeredCount: 0,
  correctCount: 0,
  createdAt: "2026-12-04T00:00:00Z",
  items: [
    {
      id: 9001,
      position: 1,
      prompt: "Pick the word that means happy.",
      instructions: "Choose one answer.",
      type: "SingleChoice",
      level: "A1",
      source: "Approved",
      isReview: false,
      scored: true,
      options: [
        { key: "A", content: "glad" },
        { key: "B", content: "angry" },
      ],
      reported: false,
    },
  ],
};
const reply = (route, data, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(data),
  });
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
        return replyLearningSnapshot(route, handle, requests, {
          ...(reviewTopics ? { reviewTopics } : {}),
          ...(activeEveryDay
            ? { weeklyActiveDays: [0, 1, 2, 3, 4, 5, 6] }
            : {}),
        });
      if (url.pathname.startsWith("/hubs/")) {
        return reply(route, { message: "Realtime disabled" }, 503);
      }
      if (url.pathname === "/api/auth/refresh") {
        return reply(route, {
          isAuthenticated: true,
          accessToken: "mock-token",
          user: {
            id: 777001,
            role: "Student",
            status: "Active",
            fullName: "Hub UI Test",
            email: "hub-test@example.invalid",
          },
        });
      }
      if (url.pathname === "/api/student/ai-practice/context") {
        if (contextMode === "hold")
          await new Promise((resolve) => held.push(resolve));
        if (contextMode === "error")
          return reply(route, { message: "Temporary service error" }, 500);
        if (contextMode === "sound" || contextMode === "soundFirst")
          return reply(route, contexts[contextMode]);
        return reply(
          route,
          contextMode === "mistake"
            ? contexts.mistake
            : contextMode === "confirmed"
              ? // Every skill the test measured has a level from Final evidence: the level is no longer provisional.
                {
                  ...measuredContext,
                  skillLevels: ["Grammar", "Vocabulary", "Reading"].map(
                    (skill) => ({
                      skill,
                      level: "A1",
                      heldLevel: null,
                      status: "Developing",
                      score: 0.7,
                      confidence: 0.5,
                      source: "Placement",
                      measuredAt: "2026-11-01T08:00:00Z",
                    }),
                  ),
                }
              : contextMode === "measured"
                ? levelHoldMode
                  ? // The server resolves the level across tests: B2 stays while the newest test (A1) waits for a second one.
                    {
                      ...measuredContext,
                      placementLevel: "B2",
                      placementLevelHolding: true,
                    }
                  : measuredContext
                : contexts.empty,
        );
      }
      // A completed learning profile keeps the "complete your profile" dialog out of the way.
      if (url.pathname.toLowerCase() === "/api/learningprofiles/me")
        return reply(route, { id: 1, studentId: 777001, isCompleted: true });
      if (url.pathname === "/api/AdaptivePlacement/availability")
        return availabilityMode === "error"
          ? reply(route, { message: "Temporary service error" }, 500)
          : reply(route, {
              // The wait after a saved result: no new test until the date shown.
              available: availabilityMode !== "cooldown",
              isLive: true,
              reason:
                availabilityMode === "cooldown"
                  ? "ADAPTIVE_RETAKE_COOLDOWN"
                  : null,
              retakeAvailableAt:
                availabilityMode === "cooldown" ? RETAKE_FROM : null,
              resumeAttemptId: availabilityMode === "resume" ? 99 : null,
              // Twelve and a half minutes: shown rounded up, whatever the few seconds the page took to load.
              resumeExpiresAt:
                availabilityMode === "resume"
                  ? new Date(Date.now() + 12.5 * 60000).toISOString()
                  : null,
              latestResultAttemptId:
                contextMode === "measured" ||
                contextMode === "confirmed" ||
                availabilityMode === "cooldown"
                  ? 11
                  : null,
              policy: null,
              ...(levelHoldMode
                ? { currentLevel: "B2", latestLevel: "A1", levelHolding: true }
                : {}),
            });
      if (url.pathname.endsWith("/history")) {
        const items = histories[historyMode];
        return reply(route, {
          items,
          pageNumber: 1,
          pageSize: 10,
          totalCount: items.length,
          totalPages: items.length ? 1 : 0,
        });
      }
      if (url.pathname === "/api/student/ai-practice/workout/mistakes/check") {
        const asked = route.request().postDataJSON();
        answerChecks.push(asked);
        const key = `${asked.workoutToken}:${asked.questionId}`;
        if (!firstChoices.has(key)) firstChoices.set(key, asked.optionId);
        const chosen = firstChoices.get(key);
        return reply(route, {
          questionId: asked.questionId,
          chosenOptionId: chosen,
          isCorrect: chosen === "A",
          acceptedAnswers: ["A"],
          explanation: "Because the server says so.",
        });
      }
      if (url.pathname === "/api/student/ai-practice/workout/mistakes") {
        const asked = route.request().postDataJSON();
        workoutCalls.push(asked);
        const set = workoutCalls.length;
        if (workoutMode === "hold")
          await new Promise((resolve) => held.push(resolve));
        if (workoutMode === "error")
          return reply(route, { message: "Temporary service error" }, 500);
        // The first reply is the slow one: a second request for the same set would overtake it and then be replaced by it.
        await new Promise((resolve) =>
          setTimeout(resolve, set % 2 === 1 ? 900 : 150),
        );
        // The set comes with its protected answer key, which goes back with each check and with the answers.
        return reply(route, {
          questions: workoutSet(set),
          workoutToken: `token-of-set-${set}`,
          topic:
            asked.topic === "grammar.past"
              ? {
                  code: "grammar.past",
                  nameEn: "Past tenses",
                  nameVi: "Thì quá khứ",
                }
              : null,
        });
      }
      if (url.pathname === "/api/student/ai-practice/workout/submit-results") {
        submissions.push(route.request().postDataJSON());
        return reply(route, {
          totalSubmitted: 4,
          masteredCount: 1,
          reviewingCount: 3,
          newlyMasteredTags: ["past_simple"],
        });
      }
      if (url.pathname === "/api/student/ai-practice/listening-videos") {
        return reply(route, [
          {
            videoId: "abc12345678",
            title: "My Morning Routine at School",
            channelTitle: "English Easy",
            topic: "Daily Life",
            cefrLevel: "A1",
            durationSeconds: 195,
            description: "Simple morning English phrases for students.",
          },
          {
            videoId: "def87654321",
            title: "Talking About Best Friends",
            channelTitle: "English Easy",
            topic: "Friends",
            cefrLevel: "A1",
            durationSeconds: 165,
            description: "Describe your classmates and weekend hobbies.",
          },
        ]);
      }
      if (
        dailyPlanMode !== "none" &&
        url.pathname === "/api/student/self-study/daily-plan"
      )
        return reply(route, dailyPlanBody());
      if (
        dailyPlanMode !== "none" &&
        url.pathname === "/api/student/self-study/daily-goal" &&
        route.request().method() === "PUT"
      ) {
        planGoal = route.request().postDataJSON().minutes;
        goalChanges.push(planGoal);
        return reply(route, dailyPlanBody());
      }
      if (
        selfStudyReady &&
        url.pathname === "/api/student/self-study/recommendations"
      )
        return reply(route, {
          items: [
            ...(placementFirst
              ? [
                  {
                    kind: "Placement",
                    reason: "PlacementNeeded",
                    skill: null,
                    minutes: 20,
                    target: "placement",
                  },
                ]
              : []),
            {
              kind: "Practice",
              reason: "WeakestSkill",
              skill: "Vocabulary",
              minutes: 5,
              target: "self-study",
            },
          ],
          selfStudyAvailable: true,
          sessionsReady: true,
          skills: [
            {
              skill: "Grammar",
              available: true,
              practiceLevel: "A1",
              measuredLevel: "A1",
              levelProgress: {
                level: "A1",
                nextLevel: "A2",
                answered: 14,
                correct: 11,
                window: 20,
                neededCorrect: 16,
                sessions: 2,
                minSessions: 3,
                moved: 0,
              },
            },
            {
              skill: "Vocabulary",
              available: true,
              practiceLevel: vocabularyPracticeLevel,
              measuredLevel: "A2",
              levelProgress: {
                level: "A1",
                nextLevel: "A2",
                answered: 9,
                correct: 7,
                window: 20,
                neededCorrect: 16,
                sessions: 1,
                minSessions: 3,
                moved: 0,
              },
            },
            { skill: "Reading", available: false, practiceLevel: "A1" },
          ],
          openMistakeCount: 2,
          generatedAt: "2026-12-04T00:00:00Z",
        });
      if (
        selfStudyReady &&
        url.pathname === "/api/student/self-study/sessions" &&
        route.request().method() === "POST"
      ) {
        selfStudyStarts.push(route.request().postDataJSON());
        if (startMode === "hold") await new Promise((done) => held.push(done));
        if (startMode === "error")
          return reply(route, { message: "No set" }, 500);
        return reply(route, selfStudySession);
      }
      if (url.pathname === "/api/student/self-study/sessions/leave-open") {
        leaveOpenCalls.push(url.searchParams.get("keepRecent"));
        return reply(route, { closed: 0 });
      }
      if (
        selfStudyReady &&
        url.pathname === "/api/student/self-study/sessions" &&
        route.request().method() === "GET"
      ) {
        historyReads.push(Number(url.searchParams.get("pageNumber")));
        return reply(route, {
          items: [
            {
              id: 77,
              skill: "Grammar",
              practiceLevel: "A1",
              questionCount: 5,
              answeredCount: 5,
              correctCount: 4,
              endedAt: "2026-12-03T03:00:00Z",
            },
          ],
          pageNumber: 1,
          pageSize: 10,
          totalCount: 1,
          totalPages: 1,
        });
      }
      if (url.pathname.startsWith("/api/student/self-study/sessions/"))
        return reply(route, selfStudySession);
      // The self-study home, as a server without the session tables answers it.
      if (url.pathname === "/api/student/self-study/recommendations")
        return reply(route, {
          items: [],
          selfStudyAvailable: false,
          sessionsReady: false,
          skills: [],
          openMistakeCount: 1,
          generatedAt: "2026-11-27T00:00:00Z",
        });
      // The overview: a student whose learning profile is filled in, with no classes, lessons or homework, so its map of today's
      // stops is what it shows.
      if (url.pathname === "/api/learningprofiles/me")
        return reply(route, { isCompleted: true });
      if (pondOwner && url.pathname === "/api/student/pond")
        return reply(route, {
          dolphin: { id: 1 },
          items: [],
          recentEntries: [],
          claimedRewards: [],
          species: [],
          totalDolphins: 1,
          decorSlots: 0,
        });
      if (pondOwner && url.pathname === "/api/student/pond/check-in")
        return reply(route, {
          newLoginCoins: 0,
          studiedToday: true,
          creditedCoins: 0,
          pendingCoins: 0,
          coinBalance: 20,
        });
      if (
        ["/api/classes", "/api/sessions", "/api/assignments"].includes(
          url.pathname,
        )
      )
        return reply(route, {
          items: [],
          pageNumber: 1,
          pageSize: 100,
          totalCount: 0,
          totalPages: 0,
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
  page.setDefaultNavigationTimeout(30000);
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => errors.push(error.message));
  const tr = (key, params = {}) =>
    page.evaluate(({ key, params }) => window.hubTest.translate(key, params), {
      key,
      params,
    });
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__learning-hub-test`;
  const state = () => page.locator("[data-hub-context]");
  const waitState = (value) =>
    page.locator(`[data-hub-context="${value}"]`).waitFor();
  const count = async (text, exact = true) =>
    page.getByText(text, { exact }).count();
  const search = () =>
    page.evaluate(() => window.hubTest.router.state.location.search);
  const address = () =>
    page.evaluate(
      () =>
        window.hubTest.router.state.location.pathname +
        window.hubTest.router.state.location.search,
    );
  const atAddress = (expected) =>
    page.waitForFunction(
      (value) =>
        window.hubTest.router.state.location.pathname +
          window.hubTest.router.state.location.search ===
        value,
      expected,
    );
  // The hub sits in its own scroll area, so the page width alone proves nothing: its section must fit the viewport.
  const noSideOverflow = async (label) => {
    const width = await page.evaluate(() => window.innerWidth);
    const box = await state().boundingBox();
    assert.ok(
      box && box.x >= 0 && box.x + box.width <= width + 1,
      `${label}: the hub card is wider than the screen`,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
      `${label}: the page scrolls sideways`,
    );
  };
  // The same screen in Vietnamese: the text comes from the locale file and differs from English.
  const checkVietnamese = async () => {
    await page.evaluate(() => window.hubTest.changeLanguage("vi"));
    const vi = await tr("studentHome:hub.contextErrorTitle");
    await page.getByText(vi, { exact: true }).waitFor();
    await page.screenshot({ path: path.join(output, "error-vi.png") });
    await page.evaluate(() => window.hubTest.changeLanguage("en"));
    const en = await tr("studentHome:hub.contextErrorTitle");
    assert.notEqual(vi, en);
    await page.getByText(en, { exact: true }).waitFor();
  };
  const load = async (contextState, availability = "ok") => {
    contextMode = contextState;
    availabilityMode = availability;
    await page.goto(url);
  };

  // 1. While the student's data is still on its way, nothing about the student is claimed.
  await load("hold");
  await waitState("loading");
  assert.equal(await state().getAttribute("aria-busy"), "true");
  assert.equal(await state().locator("button").count(), 0);
  for (const key of [
    "studentHome:hub.nextStepFirstTitle",
    "studentHome:hub.nextStepMistakeTitle",
    "studentHome:hub.thisWeek",
    "studentHome:hub.levelNotMeasured",
    "studentHome:hub.levelPillUnknown",
  ])
    assert.equal(
      await count(await tr(key)),
      0,
      `${key} was shown while the data was loading`,
    );
  await page.screenshot({ path: path.join(output, "loading-en.png") });
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideOverflow("loading on mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  contextMode = "empty";
  release();
  await waitState("ready");
  note(
    "loading shows a placeholder, with no suggestion, week, level or buttons",
  );

  // 2. Loaded, and the student has nothing recorded: the suggestion is the first conversation, and nothing is made up.
  assert.equal(await count(await tr("studentHome:hub.nextStepFirstTitle")), 1);
  assert.equal(await count(await tr("studentHome:hub.coachNote")), 0);
  // Streak calendar popover opens on click and shows this week's calendar.
  await page.locator("[data-hub-streak-trigger]").click();
  assert.equal(await count(await tr("studentHome:hub.thisWeek")), 1);
  await page.keyboard.press("Escape");
  assert.equal(await count(await tr("studentHome:hub.levelNotMeasured")), 1);
  await state()
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .click();
  assert.match(await search(), /category=roleplay/);
  note(
    "an empty history suggests a first conversation, opens streak calendar popover, and shows no coach note",
  );

  // 3. Loaded with a recorded mistake: the suggestion reviews it, and the mentor note appears.
  await load("mistake");
  await waitState("ready");
  assert.equal(
    await count(await tr("studentHome:hub.nextStepMistakeTitle")),
    1,
  );
  assert.equal(
    await count(
      await tr("studentHome:hub.nextStepMistakeBody", {
        mistake: "Past simple",
      }),
    ),
    1,
  );
  assert.equal(await count("Clear structure and good examples.", false), 1);
  await page.screenshot({ path: path.join(output, "ready-mistake-en.png") });
  await state()
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .click();
  assert.equal(await address(), "/student/self-study?review=1");
  note("a recorded mistake is suggested for review, with the mentor note");

  // 4. The student's data failed to load: say so, keep the practice cards usable, and recover on retry.
  await load("error");
  await waitState("error");
  assert.equal(
    await state().getByRole("alert").count(),
    1,
    "the error is announced",
  );
  assert.equal(await count(await tr("studentHome:hub.contextErrorTitle")), 1);
  for (const key of [
    "studentHome:hub.nextStepFirstTitle",
    "studentHome:hub.nextStepMistakeTitle",
    "studentHome:hub.thisWeek",
    "studentHome:hub.levelNotMeasured",
    "studentHome:hub.levelPillUnknown",
    "studentHome:hub.coachNote",
  ])
    assert.equal(
      await count(await tr(key)),
      0,
      `${key} was shown although the data failed to load`,
    );
  assert.equal(await count(await tr("studentHome:hub.levelUnavailable")), 1);
  assert.ok(
    (await page
      .getByRole("button", {
        name: new RegExp(await tr("studentHome:hub.speakingTitle")),
      })
      .count()) >= 1,
    "the practice cards stay usable",
  );
  await page.screenshot({ path: path.join(output, "error-en.png") });
  await checkVietnamese();
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideOverflow("error on mobile");
  await page.screenshot({ path: path.join(output, "error-en-mobile.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const before = requests.filter((r) =>
    r.endsWith("/ai-practice/context"),
  ).length;
  contextMode = "mistake";
  await state()
    .getByRole("button", {
      name: await tr("common:actions.retry"),
      exact: true,
    })
    .click();
  await waitState("ready");
  assert.equal(
    await count(await tr("studentHome:hub.nextStepMistakeTitle")),
    1,
  );
  assert.equal(
    requests.filter((r) => r.endsWith("/ai-practice/context")).length,
    before + 1,
    "retry asks for the data once",
  );
  note(
    "a failed load is announced, nothing about the student is claimed, the cards still work, and retry recovers",
  );

  // 5. The placement status failed to load: say so politely and recover on retry.
  await load("empty", "error");
  await waitState("ready");
  assert.equal(
    await count(await tr("studentHome:hub.placementUnavailable")),
    1,
  );
  availabilityMode = "ok";
  await page
    .getByRole("button", {
      name: await tr("common:actions.retry"),
      exact: true,
    })
    .click();
  await page.waitForFunction(
    (msg) => !document.body.innerText.includes(msg),
    await tr("studentHome:hub.placementUnavailable"),
  );
  assert.equal(
    await count(await tr("studentHome:hub.placementUnavailable")),
    0,
  );
  note(
    "an unknown placement status is announced politely and recovers on retry",
  );

  // 6. A measured level is shown in the header profile pill (never called CEFR/Adaptive Test) and links to Proficiency Profile.
  historyMode = "mixed";
  await load("measured");
  await waitState("ready");
  const level = () => tr("assessments:adaptive.levelLabel", { level: "A1" });
  const levelLabel = await level();
  const provisional = await tr("assessments:adaptive.provisionalShort");
  assert.equal(
    await count(levelLabel),
    1,
    "the level shows cleanly in the header profile pill",
  );
  assert.equal(await count(provisional), 1, "provisional level is marked");
  assert.equal(await count("CEFR A1", false), 0, "it is not called CEFR");
  assert.equal(await count("Adaptive Test", false), 0, "no verified badge");
  await page.locator("[data-hub-level-pill]").click();
  await atAddress("/student/proficiency");
  note(
    "a measured level is shown in the header pill as provisional and navigates to Proficiency Profile",
  );

  // 6b. A lower newest result is held until a second one confirms it: the Hub shows the confirmed level and explains why.
  levelHoldMode = true;
  await load("measured");
  await waitState("ready");
  await page.locator("[data-level-holding]").waitFor();
  assert.equal(
    await count(await tr("assessments:adaptive.levelLabel", { level: "B2" })),
    1,
    "the confirmed level shows in the header pill",
  );
  assert.equal(
    await count(await tr("assessments:adaptive.levelLabel", { level: "A1" })),
    0,
    "the lower newest level is not shown as the level",
  );
  assert.ok(
    (await page.locator("[data-level-holding]").innerText()).includes(
      await tr("assessments:adaptive.levelHolding", {
        level: "B2",
        latest: "A1",
      }),
    ),
  );
  levelHoldMode = false;
  note(
    "a lower newest result is held: the Hub shows the confirmed level and explains why",
  );

  // 6c. Once every skill the test measured has a level from Final evidence, the level is no longer called provisional.
  await load("confirmed");
  await waitState("ready");
  assert.equal(
    await count(await tr("assessments:adaptive.levelLabel", { level: "A1" })),
    1,
    "the confirmed level still shows in the header pill",
  );
  assert.equal(
    await count(await tr("assessments:adaptive.provisionalShort")),
    0,
    "a confirmed level is not marked provisional",
  );
  note(
    "a level backed by Final evidence for every measured skill is not marked provisional",
  );

  // 9. A test with time left is offered for resuming right in the Hub hero and says how long is left.
  historyMode = "empty";
  await load("empty", "resume");
  await waitState("ready");
  await page
    .getByRole("button", {
      name: await tr("assessments:adaptive.resumeTestButton"),
      exact: true,
    })
    .waitFor();
  assert.equal(
    await count(await tr("assessments:adaptive.resumeTimeLeft", { count: 13 })),
    1,
  );
  note("a test with time left can be resumed and says how many minutes remain");

  // A server that cannot keep sessions says so on the hub itself, with no way to another page; the review of mistakes stays
  // available, and the old drill address stays on the hub.
  historyMode = "empty";
  levelHoldMode = false;
  await load("mistake");
  await waitState("ready");
  await page.locator('[data-hub-self-study="not-ready"]').waitFor();
  await page.getByText(await tr("selfStudy:notReadyTitle")).waitFor();
  assert.equal(
    await page
      .locator('[data-hub-self-study="not-ready"]')
      .locator("button, a")
      .count(),
    0,
    "the not-ready row leads somewhere",
  );
  await page.locator("[data-hub-mistakes]").waitFor();
  await page.screenshot({
    path: path.join(output, "self-study-not-ready-en.png"),
  });
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning?category=skill-drill"),
  );
  await atAddress("/student/learning");
  await waitState("ready");
  note(
    "a server without self-study says so on the hub, and the old drill address stays on the hub",
  );

  // The hub starts written practice in one tap: a card per skill, the one the server suggests stands out, and the first
  // question opens without stopping on the self-study home.
  selfStudyReady = true;
  historyMode = "empty";
  await load("mistake");
  await waitState("ready");
  const hubSelfStudy = page.locator('[data-hub-self-study="ready"]');
  await hubSelfStudy.waitFor();
  assert.equal(
    await page.locator('[data-hub-skill="Vocabulary"][data-suggested]').count(),
    1,
    "the suggested skill does not stand out",
  );
  assert.equal(
    await page.locator('[data-hub-skill="Grammar"][data-suggested]').count(),
    0,
  );
  assert.equal(
    await page.locator('[data-hub-skill="Reading"]').isDisabled(),
    true,
  );
  // Opening the hub ends only the sets left untouched for hours, once.
  assert.deepEqual(leaveOpenCalls.slice(-1), ["true"]);
  const leaveOpenSoFar = leaveOpenCalls.length;
  assert.equal(
    await page.locator("[data-hub-session-size]").count(),
    0,
    "redundant session-size picker should stay removed from the Hub",
  );
  await page.locator('[data-hub-skill="Grammar"]').click();
  await atAddress("/student/self-study?session=501");
  assert.deepEqual(selfStudyStarts.at(-1), {
    skill: "Grammar",
    questionCount: 10,
  });
  await page.getByText("Pick the word that means happy.").waitFor();
  // The main button follows the same one-tap rule and carries why this skill was suggested.
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  await page
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .click();
  await atAddress("/student/self-study?session=501");
  assert.deepEqual(selfStudyStarts.at(-1), {
    skill: "Vocabulary",
    reason: "WeakestSkill",
    questionCount: 10,
  });
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  // The tap moves to the practice screen at once and the session replaces it when the server answers.
  startMode = "hold";
  await page.locator('[data-hub-skill="Grammar"]').click();
  await page.locator('[data-self-study-starting="Grammar"]').waitFor();
  await atAddress("/student/self-study?starting=Grammar");
  startMode = "ok";
  release();
  await atAddress("/student/self-study?session=501");
  await page.getByText("Pick the word that means happy.").waitFor();
  // Going back from the starting screen leaves the hub, not a dead address.
  startMode = "hold";
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  await page.locator('[data-hub-skill="Grammar"]').click();
  await page.locator('[data-self-study-starting="Grammar"]').waitFor();
  startMode = "ok";
  release();
  await atAddress("/student/self-study?session=501");
  // A set the server refuses says so, with a way to try again.
  startMode = "error";
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  await page.locator('[data-hub-skill="Grammar"]').click();
  const startRetry = page.getByRole("button", {
    name: await tr("common:actions.retry"),
    exact: true,
  });
  await startRetry.waitFor();
  assert.equal(
    await page.locator("[data-self-study-starting]").count(),
    0,
    "the starting screen stayed after the set failed",
  );
  startMode = "ok";
  await startRetry.click();
  await atAddress("/student/self-study?session=501");
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  // No topic to list: the notes panel offers the review, with no number either.
  assert.equal(
    (await page.locator("[data-hub-mistakes]").innerText()).trim(),
    await tr("selfStudy:reviewMistakes"),
  );
  await page.locator("[data-hub-mistakes]").click();
  await atAddress("/student/self-study?review=1");
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  // The history drawer loads nothing until it opens; a past set opens on its result, and going back opens the drawer again.
  const readsBefore = historyReads.length;
  await page.waitForTimeout(300);
  assert.equal(historyReads.length, readsBefore, "the hub read the history");
  await page.locator("[data-hub-self-study-more]").click();
  await atAddress("/student/learning?history=1");
  const drawer = page.getByRole("dialog", {
    name: await tr("selfStudy:historyTitle"),
  });
  await drawer.locator('[data-history-session="77"]').click();
  await atAddress("/student/self-study?session=77&from=history");
  await page
    .getByRole("button", {
      name: await tr("selfStudy:backToHub"),
      exact: true,
    })
    .first()
    .click();
  await atAddress("/student/learning?history=1");
  await drawer.locator('[data-history-session="77"]').waitFor();
  await page.keyboard.press("Escape");
  await atAddress("/student/learning");
  await drawer.waitFor({ state: "detached" });
  // Deep Focus Hub: 1-tap Grammar + Vocabulary combo preserves `?then=Vocabulary` through StartingSet.
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  startMode = "hold";
  await page.locator("[data-hub-combo]").click();
  await page.locator('[data-self-study-starting="Grammar"]').waitFor();
  await atAddress("/student/self-study?starting=Grammar&then=Vocabulary");
  startMode = "ok";
  release();
  await atAddress("/student/self-study?session=501&then=Vocabulary");
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  // Deep Focus Hub: swap speaking/listening cards in-place and jump straight to Free Chat.
  const initialVideoTitle = await page
    .locator("[data-hub-listening-card] h3")
    .textContent();
  await page.locator("[data-hub-swap-listening]").click();
  const swappedVideoTitle = await page
    .locator("[data-hub-listening-card] h3")
    .textContent();
  assert.notEqual(
    swappedVideoTitle,
    initialVideoTitle,
    "listening card swap did not rotate to the next video",
  );
  const initialSpeakingTitle = await page
    .locator("[data-hub-speaking-card] h3")
    .textContent();
  await page.locator("[data-hub-swap-speaking]").click();
  const swappedSpeakingTitle = await page
    .locator("[data-hub-speaking-card] h3")
    .textContent();
  assert.notEqual(
    swappedSpeakingTitle,
    initialSpeakingTitle,
    "speaking card swap did not rotate to the next scenario",
  );
  await page.locator("[data-hub-free-chat]").click();
  await atAddress("/student/learning?category=roleplay&tab=free");
  // Each time the hub opened it asked once, never again while starting a set refetched what it shows.
  assert.ok(
    leaveOpenCalls.length > leaveOpenSoFar &&
      leaveOpenCalls.every((keepRecent) => keepRecent === "true"),
    "the hub did not ask to keep recent sets",
  );
  selfStudyReady = false;
  note(
    "the hub starts written practice in one tap (including Grammar+Vocab combo with ?then=), swaps media in-place, opens free chat, and keeps links to mistakes and history",
  );

  // Today's plan sits in the Tone 1 Ocean Voyage Map: 3-pillar steps (Self-Study -> Speaking -> Listening), gear popover for pace & size, swap lesson, and 4-theme visuals.
  selfStudyReady = true;
  dailyPlanMode = "open";
  planGoal = 15;
  historyMode = "empty";
  await load("measured");
  await waitState("ready");
  const plan = page.locator("[data-daily-plan]");
  await plan.waitFor();
  assert.equal(await plan.getAttribute("data-daily-plan-done"), "no");
  assert.equal(await plan.locator("[data-plan-step]").count(), 3);
  assert.equal(await plan.locator('[data-plan-step="Speaking"]').count(), 1);
  assert.equal(await plan.locator('[data-plan-step="Listening"]').count(), 1);
  // The weak point shows by its topic's name, never by the raw label ("articles"), which only starts the set.
  await page
    .getByRole("heading", {
      name: await tr("selfStudy:suggestTitleDetail", {
        skill: await tr("selfStudy:skills.Vocabulary"),
        label: "Nouns, articles, quantifiers, this / that",
      }),
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page
      .locator("#today-title")
      .getByText("articles", { exact: true })
      .count(),
    0,
  );

  // Capture screenshots of the full Tone 1 Learning Hub in all 4 themes + Vietnamese + mobile!
  await page.evaluate(() => window.hubTest.changeLanguage("vi"));
  await page.waitForTimeout(150);
  for (const theme of ["light", "paper", "dusk", "lagoon"]) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute("data-theme", t);
    }, theme);
    await page.waitForTimeout(100);
    await page.screenshot({
      path: path.join(output, `hub-tone1-${theme}-vi.png`),
      fullPage: true,
    });
  }
  await page.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "light");
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideOverflow("voyage hub on mobile");
  await page.screenshot({
    path: path.join(output, "hub-tone1-mobile-vi.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.hubTest.changeLanguage("en"));

  // Open the gear popover, verify goal 15 is selected (10 Qs), switch to 10 min (10 Qs), then 5 min (5 Qs).
  assert.match(
    await page.locator('[data-hub-skill="Grammar"]').innerText(),
    new RegExp(await tr("studentHome:hub.startSkillCount", { count: 10 })),
  );
  await page.locator("[data-hub-gear-trigger]").click();
  assert.equal(
    await page
      .locator('[data-daily-goal-option="15"]')
      .getAttribute("aria-checked"),
    "true",
  );
  await page.locator('[data-daily-goal-option="10"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-daily-goal-option="10"]')
        ?.getAttribute("aria-checked") === "true",
  );
  assert.equal(await plan.locator("[data-plan-step]").count(), 2);
  await page.locator('[data-daily-goal-option="5"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-daily-goal-option="5"]')
        ?.getAttribute("aria-checked") === "true",
  );
  assert.deepEqual(goalChanges, [10, 5]);
  assert.match(
    await page.locator('[data-hub-skill="Grammar"]').innerText(),
    new RegExp(await tr("studentHome:hub.startSkillCount", { count: 5 })),
  );
  await page.keyboard.press("Escape");

  // Half-done state: step 1 done, active step 2 is Speaking; clicking Continue opens Speaking.
  dailyPlanMode = "half";
  planGoal = 15;
  await load("measured");
  await waitState("ready");
  await plan.waitFor();
  assert.equal(
    await plan.locator('[data-plan-step-done="yes"]').count(),
    1,
    "the finished step is not marked",
  );
  await page
    .getByText(await tr("selfStudy:plan.progress", { done: 1, total: 3 }), {
      exact: false,
    })
    .waitFor();
  await page
    .getByRole("button", {
      name: await tr("selfStudy:plan.continue"),
      exact: true,
    })
    .click();
  assert.match(await search(), /category=roleplay/);
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");

  // Every step done: the card celebrates completion and offers more practice.
  dailyPlanMode = "done";
  await page.reload();
  await waitState("ready");
  await page.locator('[data-daily-plan-done="yes"]').waitFor();
  await page
    .getByRole("heading", {
      name: await tr("selfStudy:plan.doneTitle"),
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", { name: await tr("selfStudy:plan.practiseMore") })
    .click();
  // Practising more stays on the hub: the self-study rows come into view, the suggested one ready to tap.
  await page.waitForFunction(
    () =>
      document.activeElement?.closest("[data-hub-skill]") !== null &&
      document.activeElement?.closest("#hub-self-study") !== null,
  );
  await atAddress("/student/learning");

  // A topic said wrong again and again is today's written step: the card names the topic, not its code, and opens the
  // mistake review with that topic's mistakes first.
  dailyPlanMode = "open";
  planReview = true;
  await load("measured");
  await waitState("ready");
  await plan.waitFor();
  const reviewTitle = await tr("selfStudy:reviewMistakes");
  await plan
    .getByRole("heading", { name: `${reviewTitle}: Past tenses`, exact: true })
    .waitFor();
  await plan
    .getByText(
      await tr("selfStudy:reasons.RecurringMistake", { topic: "Past tenses" }),
      { exact: true },
    )
    .waitFor();
  // The step is called a review, not self-study.
  await plan
    .getByText(
      await tr("studentHome:hub.voyage.stepPill", {
        index: 1,
        kind: await tr("studentHome:hub.voyage.kindReview"),
      }),
      { exact: true },
    )
    .waitFor();
  assert.equal(await plan.getByText("grammar.past").count(), 0);
  // Only a review of the topic finishes the step, so the card offers no other skill in its place.
  assert.equal(await plan.locator("[data-hub-swap-step]").count(), 0);
  const callsBeforeTopic = workoutCalls.length;
  await plan.getByRole("button", { name: reviewTitle, exact: true }).click();
  await atAddress("/student/self-study?review=1&topic=grammar.past");
  for (let i = 0; i < 50 && workoutCalls.length === callsBeforeTopic; i++)
    await page.waitForTimeout(100);
  assert.equal(workoutCalls.at(-1)?.topic, "grammar.past");
  // The review says which topic comes first.
  await page
    .getByText(
      await tr("selfStudy:review.topicFirst", { topic: "Past tenses" }),
      { exact: true },
    )
    .waitFor();
  planReview = false;
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");

  // "Fix your mistakes" lists the topics that need review, most important first, by name and with the numbers behind them. A
  // topic with speaking mistakes opens the mistake review with that topic first; one weak only in questions starts a self-study
  // set of it. No topic, no box.
  const selfStudyReadyBefore = selfStudyReady;
  selfStudyReady = true;
  dailyPlanMode = "open";
  reviewTopics = [
    {
      skill: "Grammar",
      code: "grammar.past",
      nameEn: "Past tenses",
      nameVi: "Thì quá khứ",
      speakingTimes: 3,
      answered: 4,
      wrong: 3,
      lastAt: "2026-12-12T08:00:00Z",
      opens: "mistake-review",
    },
    {
      skill: "Vocabulary",
      code: "vocab.collocations",
      nameEn: "Collocations",
      nameVi: "Kết hợp từ",
      speakingTimes: 0,
      answered: 5,
      wrong: 3,
      lastAt: "2026-12-11T08:00:00Z",
      opens: "self-study",
    },
  ];
  await load("measured");
  await waitState("ready");
  const fixBox = page.locator("[data-hub-review-topics]");
  await fixBox
    .getByRole("heading", {
      name: await tr("studentHome:hub.fixMistakesTitle"),
      exact: true,
    })
    .waitFor();
  await fixBox
    .getByText(await tr("studentHome:hub.fixMistakesSubtitle"), {
      exact: true,
    })
    .waitFor();
  assert.deepEqual(
    await fixBox
      .locator("[data-hub-review-topic]")
      .evaluateAll((rows) =>
        rows.map((row) => row.getAttribute("data-hub-review-topic")),
      ),
    ["grammar.past", "vocab.collocations"],
  );
  const pastRow = fixBox.locator('[data-hub-review-topic="grammar.past"]');
  await pastRow.getByText("Past tenses", { exact: true }).waitFor();
  await pastRow
    .getByText(
      `${await tr("selfStudy:reviewCounts.speaking", { count: 3 })} · ${await tr(
        "selfStudy:reviewCounts.quiz",
        { wrong: 3, answered: 4 },
      )}`,
      { exact: true },
    )
    .waitFor();
  assert.equal(await fixBox.getByText("grammar.past").count(), 0);
  assert.equal(await fixBox.getByText("vocab.collocations").count(), 0);
  // The row of speaking mistakes opens the mistake review, so the header does not offer it again.
  assert.equal(await fixBox.locator("[data-hub-mistakes]").count(), 0);
  // The page keeps a single filled button: the rows are quiet.
  assert.equal(
    await fixBox.locator('[class*="bg-[var(--hub-brand)]"]').count(),
    0,
  );
  await page.evaluate(() => window.hubTest.changeLanguage("vi"));
  await fixBox
    .getByRole("heading", {
      name: await tr("studentHome:hub.fixMistakesTitle"),
      exact: true,
    })
    .waitFor();
  await pastRow.getByText("Thì quá khứ", { exact: true }).waitFor();
  for (const theme of ["light", "paper", "dusk", "lagoon"]) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute("data-theme", t);
    }, theme);
    await page.waitForTimeout(100);
    await fixBox.screenshot({
      path: path.join(output, `fix-mistakes-${theme}-vi.png`),
    });
  }
  await page.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "light");
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideOverflow("fix your mistakes on mobile");
  await fixBox.screenshot({
    path: path.join(output, "fix-mistakes-mobile-vi.png"),
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.hubTest.changeLanguage("en"));
  await pastRow.getByText("Past tenses", { exact: true }).waitFor();
  await pastRow.click();
  await atAddress("/student/self-study?review=1&topic=grammar.past");
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await waitState("ready");
  const startsBeforeTopic = selfStudyStarts.length;
  await fixBox.locator('[data-hub-review-topic="vocab.collocations"]').click();
  for (let i = 0; i < 50 && selfStudyStarts.length === startsBeforeTopic; i++)
    await page.waitForTimeout(100);
  assert.deepEqual(selfStudyStarts.at(-1), {
    skill: "Vocabulary",
    detailLabel: "vocab.collocations",
    reason: "RecurringMistake",
    questionCount: 10,
  });
  // Open speaking mistakes but no row of them (made once, or long ago): the header leads to the review, with no number.
  reviewTopics = reviewTopics.filter((topic) => topic.opens === "self-study");
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await load("measured");
  await waitState("ready");
  const reviewAll = fixBox.locator("[data-hub-mistakes]");
  assert.equal(
    (await reviewAll.innerText()).trim(),
    await tr("selfStudy:reviewMistakes"),
  );
  assert.doesNotMatch(await reviewAll.innerText(), /\d/);
  await reviewAll.click();
  await atAddress("/student/self-study?review=1");
  reviewTopics = [];
  await page.evaluate(() =>
    window.hubTest.router.navigate("/student/learning"),
  );
  await load("measured");
  await waitState("ready");
  assert.equal(await page.locator("[data-hub-review-topics]").count(), 0);
  reviewTopics = null;
  selfStudyReady = selfStudyReadyBefore;
  note(
    '"Fix your mistakes" lists the topics to review by name with their numbers, opens the mistake review or a self-study set of the topic, offers the whole review (no number) only when no row opens it, and is left out with no topic',
  );

  // The overview's map follows today's plan: its route is the plan's steps in the plan's order, counted "x of y" as on the Hub, and
  // Word Quest, games and the pond (with speaking or listening when the goal leaves them out) follow as extras that never count.
  // Every stop is ticked only by its own activity today.
  const overviewBefore = { goal: planGoal, ready: selfStudyReady };
  const questMap = page.locator("[data-daily-quest-map]");
  const openOverview = async () => {
    pondOwner = false;
    await load("measured");
    await waitState("ready");
    pondOwner = true;
    await page.evaluate(() => window.hubTest.router.navigate("/student"));
    await questMap.locator("[data-quest-stop]").first().waitFor();
  };
  const stopIds = (selector) =>
    questMap
      .locator(selector)
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-quest-stop")),
      );
  const route = () => stopIds("[data-quest-stop]:not([data-quest-extra])");
  const extras = () => stopIds("[data-quest-stop][data-quest-extra]");
  const stopState = (id) =>
    questMap
      .locator(`[data-quest-stop="${id}"]`)
      .getAttribute("data-quest-state");
  const progress = async (done, total) =>
    questMap
      .getByText(
        await tr("studentHome:dailyQuest.progressCount", { done, total }),
        { exact: true },
      )
      .waitFor();

  // A five-minute goal: one step is the whole route; speaking is an extra, and studying every day does not tick it.
  selfStudyReady = true;
  dailyPlanMode = "open";
  planGoal = 5;
  activeEveryDay = true;
  practicedToday = [];
  vocabularyPracticeLevel = "A2";
  await openOverview();
  assert.deepEqual(await route(), ["self-study"]);
  assert.deepEqual(await extras(), [
    "speaking",
    "listening",
    "vocab",
    "games",
    "pond",
  ]);
  assert.equal(
    (await questMap.locator("[data-quest-extras]").innerText()).trim(),
    (await tr("selfStudy:plan.practiseMore")).toUpperCase(),
  );
  await progress(0, 1);
  assert.equal(await stopState("self-study"), "current");
  assert.equal(await stopState("speaking"), "open");
  assert.equal(
    await questMap
      .locator('[data-quest-extra][data-quest-state="current"]')
      .count(),
    0,
  );
  // The stop names the level its next set is at (A2), not the placement level (A1).
  const writtenTitle = await tr("studentHome:dailyQuest.skillVocabulary", {
    level: "A2",
  });
  await questMap
    .getByRole("button", {
      name: await tr("studentHome:dailyQuest.startNext", {
        step: writtenTitle,
      }),
      exact: true,
    })
    .waitFor();
  for (const theme of ["light", "paper", "dusk", "lagoon"]) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute("data-theme", t);
    }, theme);
    await page.waitForTimeout(100);
    await questMap.screenshot({
      path: path.join(output, `overview-route-${theme}.png`),
    });
  }
  await page.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "light");
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(150);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    "the overview's route fits a phone",
  );
  await questMap.screenshot({
    path: path.join(output, "overview-route-mobile.png"),
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  // The route's stop starts today's step: its skill and its knowledge point.
  const startsBefore = selfStudyStarts.length;
  await questMap
    .locator('[data-quest-stop="self-study"] button')
    .first()
    .click();
  for (let i = 0; i < 50 && selfStudyStarts.length === startsBefore; i++)
    await page.waitForTimeout(100);
  assert.equal(selfStudyStarts.at(-1)?.skill, "Vocabulary");
  assert.equal(selfStudyStarts.at(-1)?.detailLabel, "articles");
  // A speaking call finished today ticks the speaking extra, and the route still counts only its own step.
  practicedToday = ["Speaking"];
  await openOverview();
  assert.equal(await stopState("speaking"), "done");
  await progress(0, 1);
  // Done today, the extra is part of the way walked: it comes before the open route, never after a stop still to do, and
  // "Practise more" opens after the route, before the first extra still open.
  assert.deepEqual(await stopIds("[data-quest-stop]"), [
    "speaking",
    "self-study",
    "listening",
    "vocab",
    "games",
    "pond",
  ]);
  assert.equal(
    await questMap
      .locator("[data-quest-extras] + [data-quest-stop]")
      .getAttribute("data-quest-stop"),
    "listening",
  );
  assert.equal(await stopState("self-study"), "current");
  await questMap.screenshot({
    path: path.join(output, "overview-extra-done-first.png"),
  });
  note(
    "the overview's route is today's plan (0/1 for five minutes), the open extras follow under Practise more, speaking is ticked only by a call finished today, and an extra done today comes before the open route",
  );

  // Steps done out of order: the route is drawn as walked, the steps done first and then the open ones in the plan's order, so
  // the trail never jumps over an open stop. A speaking call before the written step moves the speaking stop to the front, and
  // the written step stays next.
  planGoal = 15;
  practicedToday = ["Speaking"];
  planDoneSteps = [1];
  await openOverview();
  assert.deepEqual(await route(), ["speaking", "self-study", "listening"]);
  assert.deepEqual(await extras(), ["vocab", "games", "pond"]);
  await progress(1, 3);
  assert.equal(await stopState("speaking"), "done");
  assert.equal(await stopState("self-study"), "current");
  assert.equal(await stopState("listening"), "open");
  // The listening stop names the video it opens (the library's first one at the student's level, none watched yet) and opens it.
  const listeningStop = questMap.locator('[data-quest-stop="listening"]');
  await listeningStop
    .getByText("My Morning Routine at School", { exact: true })
    .waitFor();
  await listeningStop.locator("button").first().click();
  await atAddress("/student/learning?category=listening&video=abc12345678");
  planDoneSteps = [1, 2];
  await openOverview();
  assert.deepEqual(await route(), ["speaking", "listening", "self-study"]);
  await progress(2, 3);
  assert.equal(await stopState("self-study"), "current");
  note(
    "steps done out of order move to the front of the route, the first step left open stays the next one, and the listening stop opens a named video",
  );

  // Every step done: the route says so, no stop is "do now", and the extras stay open to tap.
  planDoneSteps = null;
  dailyPlanMode = "done";
  await openOverview();
  await progress(3, 3);
  await questMap
    .getByText(await tr("studentHome:dailyQuest.allDone"), { exact: true })
    .waitFor();
  assert.equal(
    await questMap.locator('[data-quest-state="current"]').count(),
    0,
  );
  assert.equal(await stopState("vocab"), "open");

  // A review of a topic said wrong in calls: the stop is called a review, names the topic, and opens that topic's review.
  dailyPlanMode = "open";
  planGoal = 5;
  planReview = true;
  await openOverview();
  await questMap
    .getByText(await tr("selfStudy:reviewMistakes"), { exact: true })
    .waitFor();
  await questMap
    .getByText(
      `Past tenses · ${await tr("studentHome:dailyQuest.skillMinutes", { count: 5 })}`,
      { exact: true },
    )
    .waitFor();
  assert.equal(await questMap.getByText("grammar.past").count(), 0);
  await questMap
    .locator('[data-quest-stop="self-study"] button')
    .first()
    .click();
  await atAddress("/student/self-study?review=1&topic=grammar.past");
  planReview = false;

  // No plan (a server that cannot keep one): the usual six stops, all counted, with no extras.
  dailyPlanMode = "none";
  practicedToday = null;
  await openOverview();
  assert.deepEqual(await route(), [
    "vocab",
    "self-study",
    "speaking",
    "listening",
    "games",
    "pond",
  ]);
  assert.equal(await questMap.locator("[data-quest-extras]").count(), 0);
  await progress(0, 6);
  activeEveryDay = false;
  pondOwner = false;
  vocabularyPracticeLevel = "A1";
  planGoal = overviewBefore.goal;
  selfStudyReady = overviewBefore.ready;
  note(
    "a review step names its topic and opens it; with every step done the route says so; without a plan the six stops all count",
  );

  // A placement test comes before the plan, and a server without the plan shows the usual next step.
  dailyPlanMode = "open";
  placementFirst = true;
  await load("mistake");
  await waitState("ready");
  assert.equal(await page.locator("[data-daily-plan]").count(), 0);
  placementFirst = false;
  dailyPlanMode = "none";
  await load("mistake");
  await waitState("ready");
  assert.equal(await page.locator("[data-daily-plan]").count(), 0);
  await page
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .waitFor();
  selfStudyReady = false;
  note(
    "today's multi-skill voyage map shows all 3 pillars, gear pace settings, speaking step launch, 4-theme & mobile screenshots, and gives way to placement or legacy servers",
  );

  // A review set is asked for once, and the set on screen is never swapped under the student.
  workoutCalls.length = 0; // an earlier step opened the review too
  const setTitle = page.getByRole("heading", {
    name: /^Practice set \d+, question 1$/,
  });
  const button = async (key) =>
    page.getByRole("button", { name: await tr(key), exact: true });
  const checkAnswer = await button("selfStudy:player.check");
  const newSet = await button("selfStudy:review.newSet");
  const chooseFirstOption = () =>
    page.getByRole("radiogroup").getByRole("radio").first().click();
  const shows = async (set) => {
    await page
      .getByRole("heading", { name: `Practice set ${set}, question 1` })
      .waitFor();
    // Long enough for a slower second reply to arrive and replace the set.
    await page.waitForTimeout(1300);
    assert.equal(
      await setTitle.textContent(),
      `Practice set ${set}, question 1`,
    );
  };
  await load("mistake");
  await waitState("ready");
  await state()
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .click();
  await setTitle.waitFor();
  await chooseFirstOption();
  await page.waitForTimeout(1300);
  assert.equal(workoutCalls.length, 1, "opening the review asks once");
  assert.equal(workoutCalls[0].mode, "adaptive_mix");
  await shows(1);
  assert.equal(await checkAnswer.isEnabled(), true);
  note("opening the review asks for one set and keeps it on screen");

  workoutMode = "hold";
  await newSet.click();
  await page.getByText(await tr("selfStudy:review.loading")).waitFor();
  assert.equal(
    await setTitle.count(),
    0,
    "the old set can still be answered while the next one is on its way",
  );
  workoutMode = "ok";
  release();
  await shows(2);
  assert.equal(workoutCalls.length, 2, "a new set asks once");
  assert.equal(
    await checkAnswer.isDisabled(),
    true,
    "an answer was carried over to the new set",
  );
  note("a new set asks once, hides the old set and carries no answer over");

  // Every question is checked by the server, which also says why; then the answers about recorded mistakes are sent, once.
  const next = await button("selfStudy:player.next");
  const serverExplanation = page.getByText("Because the server says so.", {
    exact: true,
  });
  for (let question = 1; question <= 5; question++) {
    await page
      .getByRole("heading", { name: `Practice set 2, question ${question}` })
      .waitFor();
    await chooseFirstOption();
    await checkAnswer.click();
    await serverExplanation.waitFor();
    if (question < 5) {
      assert.equal(submissions.length, 0);
      await next.click();
    }
  }
  for (let i = 0; i < 50 && submissions.length === 0; i++)
    await page.waitForTimeout(100);
  assert.equal(submissions.length, 1);
  assert.deepEqual(
    answerChecks.map((asked) => [
      asked.workoutToken,
      asked.questionId,
      asked.optionId,
    ]),
    [1, 2, 3, 4, 5].map((n) => ["token-of-set-2", `q_${n}`, "A"]),
    "each question is checked once, with the set's key",
  );
  await (await button("selfStudy:player.seeResult")).click();
  await page
    .getByRole("heading", {
      name: await tr("selfStudy:review.score", { correct: 5, total: 5 }),
    })
    .waitFor();
  await page.getByText(await tr("selfStudy:review.mastered")).waitFor();
  await (await button("selfStudy:review.lookAgain")).click();
  await setTitle.waitFor();
  await page.waitForTimeout(500);
  assert.equal(submissions.length, 1, "looking again sent the results twice");
  // Only the chosen options go, with the set's key: the server grades them, the browser never says what was right.
  assert.equal(submissions[0].workoutToken, "token-of-set-2");
  assert.deepEqual(
    submissions[0].answers.map((answer) => answer.questionId),
    ["q_1", "q_2", "q_3", "q_4"],
  );
  assert.ok(
    submissions[0].answers.every(
      (answer) => answer.optionId && !("isCorrect" in answer),
    ),
    "an answer said whether it was right instead of which option was chosen",
  );
  assert.equal(workoutCalls.length, 2, "answering asked for another set");
  await page.screenshot({ path: path.join(output, "review-en.png") });
  note("a finished set sends the answers about recorded mistakes exactly once");

  workoutMode = "error";
  await newSet.click();
  const retry = await button("common:actions.retry");
  await retry.waitFor();
  await page.waitForTimeout(1300);
  assert.equal(workoutCalls.length, 3, "a failed set was asked for again");
  workoutMode = "ok";
  await retry.click();
  await shows(4);
  assert.equal(workoutCalls.length, 4);
  note("a failed set is not retried by itself, and the student can ask again");

  const beforeLink = workoutCalls.length;
  await load("mistake");
  await waitState("ready");
  await page.evaluate(() =>
    window.hubTest.router.navigate(
      "/student/learning?category=workout&fromSessionId=9",
    ),
  );
  await atAddress("/student/self-study?review=1&fromSessionId=9");
  await setTitle.waitFor();
  await page.waitForTimeout(1300);
  assert.equal(workoutCalls.length, beforeLink + 1, "a link asks once");
  assert.equal(workoutCalls.at(-1).fromSessionId, 9);
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    "the review scrolls sideways on a phone",
  );
  await page.screenshot({ path: path.join(output, "review-en-mobile.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await (await button("selfStudy:backToSpeaking")).click();
  await atAddress("/student/learning?category=roleplay");
  note(
    "the old review address still works, asks once and leads back to speaking",
  );

  const beforeSound = workoutCalls.length;
  await load("soundFirst");
  await waitState("ready");
  assert.equal(
    await count(
      await tr("studentHome:hub.nextStepMistakeBody", {
        mistake: "Past simple",
      }),
    ),
    1,
    "the suggested review is about a weak sound",
  );
  await load("sound");
  await waitState("ready");
  await state()
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .click();
  assert.match(await search(), /category=roleplay/);
  assert.equal(workoutCalls.length, beforeSound);
  note(
    "a weak sound is never suggested for the multiple-choice review: it leads to speaking",
  );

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
