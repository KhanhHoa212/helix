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

// The Student proficiency page says only what is known: a level the tests support, a skill with too little evidence
// has none, and a skill nothing measures is listed as not measured. It never invents a level.
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/proficiency");
await fs.mkdir(output, { recursive: true });
const shell = `import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import App from'/src/app/App.tsx';import{changeLanguage,translate}from'/src/shared/i18n/config.ts';import'@fontsource/inter/400.css';import'@fontsource/inter/600.css';import'/src/index.css';const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:777001,email:'proficiency-test@example.invalid',fullName:'Proficiency UI Test',role:'Student',status:'Active'}},restore:false})}],{initialEntries:['/student/proficiency']});window.profTest={changeLanguage,translate,router};createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@proficiency-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/proficiency/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "proficiency-isolated",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@proficiency-test.js") return "\0proficiency-test.js";
      },
      load(id) {
        if (id === "\0proficiency-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__proficiency-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(await server.transformIndexHtml("/__proficiency-test", html));
        });
      },
    },
  ],
});

const skill = (name, level, over = {}) => ({
  skill: name,
  level,
  heldLevel: null,
  status: level ? "Developing" : "NoData",
  score: level ? 0.7 : null,
  confidence: level ? 0.5 : 0,
  source: level ? "Placement" : null,
  measuredAt: level ? "2026-11-19T12:57:00Z" : null,
  ...over,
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
const evidence = {
  attemptId: 47,
  completedAt: "2026-11-19T12:57:00Z",
  estimationStatus: "Final",
  estimatedCefr: "B2",
  skills: [],
};
const allSkills = (grammar, vocabulary, reading, listening) => [
  grammar,
  vocabulary,
  reading,
  listening,
  skill("Speaking", null),
  skill("Writing", null),
  skill("Pronunciation", null),
];
const scenarios = {
  // Nobody has measured anything: no state at all (skillLevels is null, which is not a failure).
  none: { context: { ...baseContext, skillLevels: null }, rows: 0 },
  // A measured profile: Reading is being confirmed, Listening has some evidence and no level.
  measured: {
    context: {
      ...baseContext,
      placementEvidence: {
        ...evidence,
        skills: ["Grammar", "Vocabulary", "Reading"].map((skillCode) => ({
          skillCode,
          count: 10,
          supportedQuestionLevel: "B2",
        })),
      },
      placementLevel: "B2",
      skillLevels: allSkills(
        skill("Grammar", "C2", { status: "Solid", confidence: 0.9 }),
        skill("Vocabulary", "C1", { confidence: 0.4 }),
        skill("Reading", "B2", { heldLevel: "B1", confidence: 0.6 }),
        skill("Listening", null, { status: "Emerging", confidence: 0.2 }),
      ),
    },
    rows: 3,
    availability: {
      currentLevel: "B2",
      latestLevel: "B1",
      levelHolding: true,
      latestResultAttemptId: 47,
    },
  },
};
const historyRow = (attemptId) => ({
  attemptId,
  assessmentId: 1,
  assessmentTitle: "Placement test",
  percent: 90,
  testedAt: `2026-11-${String(10 + (attemptId % 18)).padStart(2, "0")}T08:00:00Z`,
  estimatedCefr: "B2",
  estimationStatus: "Final",
  completionReason: "StableEvidence",
  answeredItems: 30,
  totalScore: 27,
  maxScore: 30,
});

let scenario = "none";
let availabilityMode = "ok"; // ok | error | cooldown | resume
let contextMode = "ok"; // ok | error | hold
let dailyPlanOn = false; // the server keeps a daily plan, so the goals card offers the daily goal
let planGoal = 10;
let planSteps = []; // today's plan steps, as the server gives them
const goalChanges = [];
const dailyPlanBody = () => {
  const next = planSteps.findIndex((step) => !step.done);
  const doneCount = planSteps.filter((step) => step.done).length;
  return {
    ready: true,
    planDate: "2026-12-04",
    goalMinutes: planGoal,
    steps: planSteps,
    doneCount,
    completed: planSteps.length > 0 && doneCount === planSteps.length,
    nextStepIndex: next >= 0 ? next : null,
  };
};
const starts = []; // the self-study sets the page started
let recommendationsMode = "none"; // none (not offered) | practice | ceiling | placement
// What the Learning Hub recommends, as the page's main button follows it.
const recommendationItems = {
  practice: [
    {
      kind: "Practice",
      reason: "WeakestSkill",
      skill: "Grammar",
      detailTag: "Articles",
      minutes: 10,
      target: "self-study",
    },
  ],
  // Practice has reached its ceiling: the placement retake comes first, and the skill that got there is its detail.
  ceiling: [
    {
      kind: "Placement",
      reason: "PracticeCeilingReached",
      skill: null,
      detailTag: "Grammar",
      minutes: 20,
      target: "placement",
    },
    {
      kind: "Practice",
      reason: "WeakestSkill",
      skill: "Vocabulary",
      detailTag: null,
      minutes: 10,
      target: "self-study",
    },
  ],
  placement: [
    {
      kind: "Placement",
      reason: "PlacementStale",
      skill: null,
      detailTag: null,
      minutes: 20,
      target: "placement",
    },
    {
      kind: "Practice",
      reason: "LowestLevel",
      skill: "Reading",
      detailTag: null,
      minutes: 10,
      target: "self-study",
    },
  ],
};
let historyRows = 0;
let historyFails = false;
// The student's saved goals (learning profile) and the bodies the goals card sends.
let learningProfile = {
  id: 1,
  studentId: 777001,
  learningGoals: "Pass the school exam",
  targetSkills: "[3]",
};
const profileWrites = [];
// The overall review: what GET answers and what POST (write a new one) answers. Hidden by default, so the earlier checks see no card.
const summaryBasis = {
  tests: 2,
  latestTestAt: "2026-11-19T08:00:00Z",
  speakingSessions: 3,
  listeningQuizzes: 1,
  dictationGames: 0,
  hasMentorFeedback: false,
};
const summaryPicks = {
  strengths: [
    {
      kind: "Topic",
      skill: "Grammar",
      label: "Inversion",
      correct: 4,
      total: 5,
    },
  ],
  improvements: [
    {
      kind: "Topic",
      skill: "Vocabulary",
      label: "Phrasal verbs",
      correct: 1,
      total: 4,
    },
    {
      kind: "Speaking",
      skill: null,
      label: "past-simple",
      correct: null,
      total: null,
    },
  ],
};
const summaryView = (status, content = null) => ({
  status,
  language: "en",
  content,
  errorCode: status === "Failed" ? "PROFICIENCY_AI_FAILED" : null,
  generatedAt: content ? "2026-11-24T03:00:00Z" : null,
  fallback: summaryPicks,
  basis: summaryBasis,
  skillBasis: [
    {
      skill: "Grammar",
      level: "A1",
      verdict: "NeedsWork",
      bands: [
        { level: "A1", correct: 3, total: 3 },
        { level: "B1", correct: 0, total: 4 },
      ],
      strongTopics: ["Present simple"],
      weakTopics: ["Past perfect and past simple"],
    },
    {
      skill: "Vocabulary",
      level: "A2",
      verdict: "Strong",
      bands: [{ level: "A2", correct: 4, total: 4 }],
      strongTopics: [],
      weakTopics: ["Phrasal verbs"],
    },
  ],
});
const writtenSummary = {
  headline:
    "You are at A2 overall: vocabulary is your strength and grammar is the skill to focus on.",
  overview:
    "You handle everyday words and short texts well. The past tenses still trip you up.",
  skills: [
    {
      skill: "Grammar",
      level: "A1",
      verdict: "NeedsWork",
      canDo:
        "You use the present simple correctly for habits, as in 'she goes'.",
      workOn:
        "You still mix up the past perfect and the past simple when two past actions follow each other.",
      nextGoal:
        "Use 'had' + past participle for the earlier of two past actions.",
      sources: ["Placement"],
    },
    {
      skill: "Vocabulary",
      level: "A2",
      verdict: "Strong",
      canDo: "You know everyday words for jobs and places in town.",
      workOn:
        "Phrasal verbs such as 'take off' and 'look up' are still new to you.",
      nextGoal: "Learn common phrasal verbs in context.",
      sources: ["Placement"],
    },
  ],
  nextSteps: [{ text: "Learn five phrasal verbs a day.", skill: "Vocabulary" }],
  encouragement: "Your word knowledge is a strong base to build on.",
};
let summaryGet = summaryView("NotEnoughEvidence");
let summaryPost = summaryView("NotEnoughEvidence");
const summaryPosts = [];
const held = [];
const release = () => {
  while (held.length) held.shift()();
};
const requests = [],
  errors = [],
  checks = [],
  historyPages = [];
let browser, page;
const note = (text) => {
  checks.push(text);
  console.log("PASS " + text);
};
const reply = (route, data, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(data),
  });
const RETAKE_FROM = new Date(
  Date.now() + (4 * 24 * 60 + 6 * 60 + 30) * 60000,
).toISOString();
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
      if (url.pathname.startsWith("/hubs/"))
        return reply(route, { message: "Realtime disabled" }, 503);
      if (url.pathname === "/api/auth/refresh")
        return reply(route, {
          isAuthenticated: true,
          accessToken: "mock-token",
          user: {
            id: 777001,
            role: "Student",
            status: "Active",
            fullName: "Proficiency UI Test",
            email: "proficiency-test@example.invalid",
          },
        });
      if (url.pathname === "/api/student/ai-practice/context") {
        if (contextMode === "hold")
          await new Promise((resolve) => held.push(resolve));
        if (contextMode === "error")
          return reply(route, { message: "Temporary service error" }, 500);
        return reply(route, scenarios[scenario].context);
      }
      // Student pages sit behind the pond adoption gate: a student who owns a dolphin goes straight through.
      if (url.pathname === "/api/student/pond")
        return reply(route, {
          dolphin: { id: 1 },
          items: [],
          recentEntries: [],
          claimedRewards: [],
          species: [],
          totalDolphins: 1,
          decorSlots: 0,
        });
      if (url.pathname === "/api/student/pond/check-in")
        return reply(route, {
          newLoginCoins: 0,
          studiedToday: true,
          creditedCoins: 0,
          pendingCoins: 0,
          coinBalance: 20,
        });
      if (url.pathname.toLowerCase() === "/api/learningprofiles/me") {
        if (route.request().method() === "PUT") {
          const body = route.request().postDataJSON();
          profileWrites.push(body);
          learningProfile = { ...learningProfile, ...body };
          return reply(route, { profileId: 1 });
        }
        return reply(route, learningProfile);
      }
      if (url.pathname.toLowerCase() === "/api/skillareas")
        return reply(route, [
          { id: 1, name: "Listening" },
          { id: 3, name: "Reading" },
          { id: 6, name: "Grammar" },
          { id: 10, name: "Grammar & Vocabulary" },
        ]);
      if (url.pathname === "/api/AdaptivePlacement/availability") {
        if (availabilityMode === "error")
          return reply(route, { message: "Temporary service error" }, 500);
        return reply(route, {
          available: availabilityMode === "ok",
          isLive: true,
          reason:
            availabilityMode === "cooldown" ? "ADAPTIVE_RETAKE_COOLDOWN" : null,
          retakeAvailableAt:
            availabilityMode === "cooldown" ? RETAKE_FROM : null,
          resumeAttemptId: availabilityMode === "resume" ? 99 : null,
          resumeExpiresAt:
            availabilityMode === "resume"
              ? new Date(Date.now() + 12.5 * 60000).toISOString()
              : null,
          latestResultAttemptId: historyRows ? 47 : null,
          policy: null,
          ...(scenarios[scenario].availability ?? {}),
        });
      }
      if (url.pathname.endsWith("/history")) {
        if (historyFails)
          return reply(route, { message: "Temporary service error" }, 500);
        const pageNumber = Number(url.searchParams.get("pageNumber") ?? 1);
        historyPages.push(pageNumber);
        const items = Array.from({ length: historyRows }, (_, i) =>
          historyRow(100 - i),
        ).slice((pageNumber - 1) * 10, pageNumber * 10);
        return reply(route, {
          items,
          pageNumber,
          pageSize: 10,
          totalCount: historyRows,
          totalPages: Math.ceil(historyRows / 10),
        });
      }
      if (dailyPlanOn && url.pathname === "/api/student/self-study/daily-plan")
        return reply(route, dailyPlanBody());
      if (
        url.pathname === "/api/student/self-study/sessions" &&
        route.request().method() === "POST"
      ) {
        starts.push(route.request().postDataJSON());
        return reply(route, { message: "Not in this audit" }, 404);
      }
      if (
        dailyPlanOn &&
        url.pathname === "/api/student/self-study/daily-goal" &&
        route.request().method() === "PUT"
      ) {
        planGoal = route.request().postDataJSON().minutes;
        goalChanges.push(planGoal);
        return reply(route, dailyPlanBody());
      }
      if (
        url.pathname === "/api/student/self-study/recommendations" &&
        recommendationsMode !== "none"
      )
        return reply(route, {
          items: recommendationItems[recommendationsMode],
          selfStudyAvailable: true,
          sessionsReady: true,
          skills: ["Grammar", "Vocabulary", "Reading"].map((name) => ({
            skill: name,
            available: true,
            practiceLevel: "A2",
            openSessionId: null,
          })),
          openMistakeCount: 0,
          generatedAt: "2026-11-27T01:00:00Z",
          aiEnabled: false,
        });
      if (url.pathname === "/api/student/proficiency-summary") {
        if (route.request().method() === "POST") {
          summaryPosts.push(url.searchParams.get("language"));
          summaryGet = summaryPost;
          return reply(route, summaryPost);
        }
        return reply(route, summaryGet);
      }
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
  page.on("console", (message) => {
    if (message.type() === "error" && !/SignalR|Realtime/.test(message.text()))
      console.log("CONSOLE " + message.text().slice(0, 400));
  });
  const tr = (key, params = {}) =>
    page.evaluate(({ key, params }) => window.profTest.translate(key, params), {
      key,
      params,
    });
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__proficiency-test`;
  const load = async (name, over = {}) => {
    scenario = name;
    availabilityMode = over.availability ?? "ok";
    contextMode = over.context ?? "ok";
    historyRows = over.history ?? 0;
    historyFails = over.historyFails ?? false;
    recommendationsMode = over.recommendations ?? "none";
    planSteps = over.planSteps ?? [];
    dailyPlanOn = over.dailyPlan ?? over.planSteps !== undefined;
    historyPages.length = 0;
    await page.goto(url);
  };
  const ready = () => page.locator("[data-current-level]").waitFor();
  const level = () =>
    page.locator("[data-current-level]").getAttribute("data-current-level");
  const card = (name) => page.locator(`[data-skill-card="${name}"]`);
  const state = (name) => card(name).getAttribute("data-skill-state");
  const noSideOverflow = async (label) =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
      `${label}: the page scrolls sideways`,
    );

  // 1. While the student's data is on its way nothing is claimed.
  await load("none", { context: "hold" });
  await page.getByRole("status").first().waitFor();
  assert.equal(await page.locator("[data-current-level]").count(), 0);
  assert.equal(await page.locator("[data-skill-card]").count(), 0);
  // The request is held by the mock; let it arrive before letting it go.
  while (!held.length) await page.waitForTimeout(50);
  release();
  await ready();
  note("while loading, no level and no skill is shown");

  // 2. A student nothing has measured: no level, every skill listed as not measured, a way to the test.
  await load("none");
  await ready();
  assert.equal(await level(), "none");
  assert.equal(
    await page
      .getByText(await tr("assessments:adaptive.profile.notMeasured"), {
        exact: true,
      })
      .first()
      .isVisible(),
    true,
  );
  for (const name of [
    "Grammar",
    "Vocabulary",
    "Reading",
    "Listening",
    "Speaking",
    "Pronunciation",
  ])
    assert.equal(await state(name), "unmeasured", `${name} was not measured`);
  // Writing is hidden while nothing records Writing evidence.
  assert.equal(await card("Writing").count(), 0, "Writing is not listed");
  assert.equal(
    await page
      .locator('[data-level-track]:not([data-level-track="none"])')
      .count(),
    0,
    "no level is drawn",
  );
  await page
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.goToHub"),
    })
    .waitFor();
  assert.equal(await page.locator("[data-level-holding]").count(), 0);
  assert.equal(
    await page.locator("[data-retake-state]").count(),
    0,
    "a student who never tested is not offered a retake",
  );
  await page.screenshot({
    path: path.join(output, "none-en.png"),
    fullPage: true,
  });
  note(
    "a student nothing has measured sees no level and every skill as not measured",
  );

  // 3. A measured profile, with Reading being confirmed and Listening gathering.
  await load("measured", { history: 3 });
  await ready();
  assert.equal(await level(), "B2");
  assert.equal(await state("Grammar"), "measured");
  assert.equal(await state("Vocabulary"), "measured");
  assert.equal(await state("Reading"), "holding");
  assert.equal(await state("Listening"), "gathering");
  assert.equal(await state("Speaking"), "unmeasured");
  // The test covers three skills, so Listening waits with the others that no test measures.
  assert.equal(
    await page
      .locator('[data-other-skills] [data-skill-card="Listening"]')
      .count(),
    1,
    "Listening is listed with the skills nothing measures",
  );
  assert.equal(
    await page
      .locator('[data-other-skills] [data-skill-card="Grammar"]')
      .count(),
    0,
  );
  assert.equal(
    await card("Grammar")
      .locator("[data-level-track]")
      .getAttribute("data-level-track"),
    "C2",
  );
  assert.equal(
    await card("Listening")
      .locator("[data-level-track]")
      .getAttribute("data-level-track"),
    "none",
  );
  assert.equal(
    await page.locator("[data-level-holding]").count(),
    1,
    "the overall level says it is being confirmed",
  );
  // Grammar is selected by default in the Master-Detail inspector; switching skills shows each skill's detail.
  const detail = () => page.locator("[data-skill-detail]");
  assert.match(
    await detail().innerText(),
    new RegExp(await tr("assessments:adaptive.profile.evidence.high")),
  );
  await card("Reading").click();
  await detail()
    .getByText(
      await tr("assessments:adaptive.profile.heldNote", { level: "B1" }),
    )
    .waitFor();
  await card("Listening").click();
  await detail()
    .getByText(await tr("assessments:adaptive.profile.gatheringNote"))
    .waitFor();
  await card("Grammar").click();
  assert.equal(
    await page
      .getByText(await tr("assessments:adaptive.retakeHoldingHint"))
      .count(),
    0,
    "the confirming note is said once on this page",
  );
  // Take the default compact landing screenshot before expanding collapsible history.
  await page.screenshot({
    path: path.join(output, "measured-en.png"),
    fullPage: true,
  });
  // Test history starts collapsed as a 1-line summary bar and expands to the full list on click.
  const rows = page.locator("[data-test-history] li");
  assert.equal(await rows.count(), 0);
  await page.locator("[data-history-toggle]").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 3);
  assert.equal(await page.locator("[data-attempt-status]").count(), 3);
  await page
    .getByRole("img", {
      name: await tr("assessments:adaptive.profile.trackLabel", {
        skill: await tr("assessments:adaptive.profile.skillNames.Grammar"),
        level: "C2",
      }),
    })
    .waitFor();
  note(
    "a measured profile shows each skill at its own level, one being confirmed and one still gathering evidence",
  );

  // 4. Opening a test from the history goes to its report.
  await rows.first().getByRole("button").click();
  await page.waitForFunction(() =>
    window.profTest.router.state.location.pathname.startsWith(
      "/student/placement/adaptive/",
    ),
  );
  note("a test in the history opens its report");

  // 5. The history is paged one server page at a time, defaulting to 5 visible rows once expanded.
  await load("measured", { history: 23 });
  await ready();
  await page.locator("[data-history-toggle]").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 5);
  assert.deepEqual(historyPages, [1]);
  await page
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.historyShowMore", {
        count: 5,
      }),
    })
    .click();
  assert.equal(await rows.count(), 10);
  await page
    .getByRole("button", {
      name: await tr("common:pagination.goTo", { page: 2 }),
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () => document.querySelectorAll("[data-test-history] li").length === 5,
  );
  assert.ok(historyPages.includes(2), "page 2 was requested from the server");
  await page
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.historyShowMore", {
        count: 5,
      }),
    })
    .click();
  assert.equal(await rows.count(), 10);
  await page
    .getByRole("button", {
      name: await tr("common:pagination.goTo", { page: 3 }),
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () => document.querySelectorAll("[data-test-history] li").length === 3,
  );
  note("the history is requested one server page at a time");

  // 6. The wait after a result counts down and keeps the retake closed; a test in progress can be resumed.
  await load("measured", { history: 3, availability: "cooldown" });
  await ready();
  const waiting = page.locator('[data-retake-state="waiting"]');
  await waiting.waitFor();
  assert.match(
    await waiting.innerText(),
    new RegExp(
      (await tr("assessments:adaptive.unitDays", { count: 4 })).replace(
        /\s/g,
        "\\s",
      ),
    ),
  );
  assert.equal(
    await waiting
      .getByRole("button", {
        name: await tr("assessments:adaptive.retakeTest"),
      })
      .isDisabled(),
    true,
  );
  await load("measured", { history: 3, availability: "resume" });
  await ready();
  await page.locator('[data-retake-state="resume"]').waitFor();
  note(
    "the wait is counted down, and a test in progress is offered for resuming",
  );

  // 6b. The main button follows the Learning Hub's first step, in five situations: practise, retake after reaching the
  // practice ceiling, resume an open test, practise while the retake waits, and retake because the placement is the step.
  // The main button is the filled brand one; a secondary one is drawn on the surface (bg-surface since the 08/12 restyle).
  const filled = async (locator) =>
    ((await locator.getAttribute("class")) ?? "").includes("bg-brand-600");
  const practiseSkill = async (name) =>
    page.getByRole("button", {
      name: await tr("assessments:adaptive.profile.practiceSkillCta", {
        skill: await tr(`selfStudy:skills.${name}`),
      }),
    });
  const practiceStrip = async () =>
    page.getByText(await tr("assessments:adaptive.profile.practiceNowTitle"), {
      exact: true,
    });
  const retakeButton = async (label = "assessments:adaptive.retakeTest") =>
    page
      .locator('[data-retake-state="ready"]')
      .getByRole("button", { name: await tr(label), exact: true });

  await load("measured", { history: 3, recommendations: "practice" });
  await ready();
  const practiseGrammar = await practiseSkill("Grammar");
  await practiseGrammar.waitFor();
  assert.equal(
    await filled(practiseGrammar),
    true,
    "practice is the main button when it is the Hub's first step",
  );
  assert.equal(
    await filled(await retakeButton()),
    false,
    "the retake is a secondary button while practice is the first step",
  );

  await load("measured", { history: 3, recommendations: "ceiling" });
  await ready();
  const ceilingButton = await retakeButton(
    "assessments:adaptive.profile.ceilingRetakeCta",
  );
  await ceilingButton.waitFor();
  assert.equal(
    await filled(ceilingButton),
    true,
    "the retake is the main button once practice has reached its ceiling",
  );
  await page
    .getByText(await tr("assessments:adaptive.profile.ceilingRetakeTitle"), {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await (await practiceStrip()).count(),
    0,
    "a practice strip was shown next to the ceiling retake",
  );

  await load("measured", {
    history: 3,
    availability: "resume",
    recommendations: "practice",
  });
  await ready();
  const resumeButton = page
    .locator('[data-retake-state="resume"]')
    .getByRole("button", {
      name: await tr("assessments:adaptive.resumeTestButton"),
      exact: true,
    });
  await resumeButton.waitFor();
  assert.equal(
    await filled(resumeButton),
    true,
    "resuming an open test is the main button",
  );
  assert.equal(
    await (await practiceStrip()).count(),
    0,
    "a practice strip was shown next to an open test",
  );

  await load("measured", {
    history: 3,
    availability: "cooldown",
    recommendations: "practice",
  });
  await ready();
  const practiseWhileWaiting = await practiseSkill("Grammar");
  await practiseWhileWaiting.waitFor();
  assert.equal(
    await filled(practiseWhileWaiting),
    true,
    "practice is the main button while the retake waits",
  );
  await page.locator('[data-retake-state="waiting"]').waitFor();

  await load("measured", { history: 3, recommendations: "placement" });
  await ready();
  const placementButton = await retakeButton();
  await placementButton.waitFor();
  assert.equal(
    await filled(placementButton),
    true,
    "the retake is the main button when the placement is the first step",
  );
  assert.equal(
    await (await practiceStrip()).count(),
    0,
    "a practice strip was shown when the placement is the first step",
  );
  note(
    "the main button follows the Hub's first step: practise, ceiling retake, resume, practise while waiting, placement first",
  );

  // 6c. With today's plan, the main button is the plan's next step, as on the Hub and the overview, and "Up next" lists the steps
  // still to do after it. A written step starts its set, a review of a topic said wrong opens the mistake review, a speaking step
  // opens the Hub's speaking calls. Once every step is done the Hub's suggestion is the button again.
  const planStep = (skill, over = {}) => ({
    kind: "Practice",
    skill,
    detailTag: null,
    reason: "KeepSharp",
    minutes: 5,
    done: false,
    target: null,
    topicNameEn: null,
    topicNameVi: null,
    ...over,
  });
  const upNext = () => page.locator("[data-plan-up-next-step]").allInnerTexts();
  const waitForAddress = (address) =>
    page.waitForFunction((address) => {
      const at = window.profTest.router.state.location;
      return at.pathname + at.search === address;
    }, address);

  starts.length = 0;
  await load("measured", {
    history: 3,
    recommendations: "practice",
    planSteps: [
      planStep("Reading", { reason: "WeakestSkill", detailTag: "Detail" }),
      planStep("Grammar"),
      planStep("Speaking"),
    ],
  });
  await ready();
  const practiseReading = await practiseSkill("Reading");
  await practiseReading.waitFor();
  assert.equal(
    await filled(practiseReading),
    true,
    "the plan's next step is the main button",
  );
  assert.equal(
    await (await practiseSkill("Grammar")).count(),
    0,
    "the Hub's suggestion was offered instead of the plan's next step",
  );
  await page
    .getByText(
      await tr("selfStudy:reasons.WeakestSkill", {
        skill: await tr("selfStudy:skills.Reading"),
      }),
      { exact: true },
    )
    .waitFor();
  assert.deepEqual(await upNext(), [
    await tr("selfStudy:skills.Grammar"),
    await tr("selfStudy:skills.Speaking"),
  ]);
  await practiseReading.click();
  await waitForAddress("/student/self-study?starting=Reading");
  assert.deepEqual(
    starts.map((s) => [s.skill, s.detailLabel, s.reason]),
    [["Reading", "Detail", "WeakestSkill"]],
  );

  await load("measured", {
    history: 3,
    recommendations: "practice",
    planSteps: [
      planStep("Grammar", {
        kind: "Review",
        reason: "RecurringMistake",
        detailTag: "grammar.past",
        target: "mistake-review",
        topicNameEn: "Past tenses",
        topicNameVi: "Các thì quá khứ",
      }),
      planStep("Speaking"),
    ],
  });
  await ready();
  const reviewStep = page.getByRole("button", {
    name: await tr("selfStudy:reviewMistakes"),
    exact: true,
  });
  await reviewStep.waitFor();
  assert.equal(await filled(reviewStep), true);
  await page
    .getByText(
      await tr("selfStudy:reasons.RecurringMistake", {
        skill: await tr("selfStudy:skills.Grammar"),
        topic: "Past tenses",
      }),
      { exact: true },
    )
    .waitFor();
  assert.deepEqual(await upNext(), [await tr("selfStudy:skills.Speaking")]);
  await reviewStep.click();
  await waitForAddress("/student/self-study?review=1&topic=grammar.past");

  await load("measured", {
    history: 3,
    recommendations: "practice",
    planSteps: [
      planStep("Grammar", { done: true }),
      planStep("Speaking"),
      planStep("Listening"),
    ],
  });
  await ready();
  const practiseSpeaking = await practiseSkill("Speaking");
  await practiseSpeaking.waitFor();
  assert.equal(await filled(practiseSpeaking), true);
  await page
    .getByText(await tr("studentHome:hub.voyage.speakingStepReason"), {
      exact: true,
    })
    .waitFor();
  assert.deepEqual(
    await upNext(),
    [await tr("selfStudy:skills.Listening")],
    "a step already done is listed as still to do",
  );
  await practiseSpeaking.click();
  await waitForAddress("/student/learning?category=roleplay");

  starts.length = 0;
  await load("measured", {
    history: 3,
    recommendations: "practice",
    planSteps: [planStep("Reading", { done: true })],
  });
  await ready();
  const practiseAfterPlan = await practiseSkill("Grammar");
  await practiseAfterPlan.waitFor();
  assert.equal(await filled(practiseAfterPlan), true);
  assert.deepEqual(await upNext(), []);
  note(
    "with today's plan the main button is its next step (a set, a mistake review or a speaking call) and Up next lists the rest; a finished plan falls back to the Hub's suggestion",
  );

  // 7. Failures are said, not hidden, and retry recovers. The page reads the learning snapshot (stage 4), whose placement is what it
  // is about: a placement the server could not read is the failure here (the AI context is no longer read by this page).
  await load("measured", { availability: "error", history: 3 });
  await page.getByRole("alert").first().waitFor();
  assert.equal(
    await page.locator("[data-current-level]").count(),
    0,
    "no level is claimed after a failed load",
  );
  availabilityMode = "ok";
  await page
    .getByRole("button", { name: await tr("assessments:adaptive.retry") })
    .first()
    .click();
  await ready();
  await load("measured", { historyFails: true });
  await ready();
  await page.getByText(await tr("assessments:adaptive.historyError")).waitFor();
  note(
    "a failed load is announced without claiming a level, the history failure is separate, and retry recovers",
  );

  // 8. Small screen and Vietnamese.
  await load("measured", { history: 12 });
  await ready();
  await page.setViewportSize({ width: 390, height: 900 });
  await noSideOverflow("proficiency on mobile");
  await page.screenshot({
    path: path.join(output, "measured-mobile-en.png"),
    fullPage: true,
  });
  await page.evaluate(() => window.profTest.changeLanguage("vi"));
  const vi = await tr("assessments:adaptive.profile.title");
  await page.getByRole("heading", { name: vi, exact: true }).waitFor();
  await noSideOverflow("proficiency on mobile in Vietnamese");
  await page.screenshot({
    path: path.join(output, "measured-mobile-vi.png"),
    fullPage: true,
  });
  await page.evaluate(() => window.profTest.changeLanguage("en"));
  assert.notEqual(vi, await tr("assessments:adaptive.profile.title"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  note("the page fits a phone in both languages");

  // 8b. The daily goal sits directly in the Hero action panel, and only where the server keeps a daily plan.
  await load("measured", { history: 1 });
  await ready();
  await page.locator("[data-goals-trigger]").waitFor();
  assert.equal(await page.locator("[data-daily-goal]").count(), 0);
  await load("measured", { history: 1, dailyPlan: true });
  await ready();
  const dailyGoal = page.locator("[data-proficiency-page] [data-daily-goal]");
  await dailyGoal.waitFor();
  assert.equal(await dailyGoal.locator("[data-daily-goal-option]").count(), 3);
  assert.equal(
    await dailyGoal
      .locator('[data-daily-goal-option="10"]')
      .getAttribute("aria-checked"),
    "true",
  );
  await dailyGoal.locator('[data-daily-goal-option="5"]').click();
  await dailyGoal
    .locator('[data-daily-goal-option="5"][aria-checked="true"]')
    .waitFor();
  assert.deepEqual(goalChanges, [5]);
  note(
    "the hero action tier offers the daily goal only where the server keeps a plan",
  );

  // 9. The goals drawer (opened from the Hero chip): shows what was saved, edits it and sends goals and skills only.
  await load("measured", { history: 1 });
  await ready();
  await page.locator("[data-goals-trigger]").click();
  const goals = page.locator("[data-learning-goals]");
  await goals.getByText("Pass the school exam").waitFor();
  await goals
    .getByText(await tr("assessments:adaptive.profile.skillNames.Reading"), {
      exact: true,
    })
    .waitFor();
  await goals
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.goals.edit"),
    })
    .click();
  // A combined area would only repeat two skills, so it is not offered.
  assert.equal(
    await goals.getByRole("button", { name: "Grammar & Vocabulary" }).count(),
    0,
  );
  await goals
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.skillNames.Grammar"),
    })
    .click();
  await goals
    .getByRole("textbox")
    .fill("Pass the school exam\nTalk with tourists");
  await goals
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.goals.save"),
    })
    .click();
  await goals.getByText("Talk with tourists").waitFor();
  assert.deepEqual(profileWrites.at(-1), {
    learningGoals: "Pass the school exam\nTalk with tourists",
    targetSkills: "[3,6]",
  });
  await noSideOverflow("goals card");
  // The old learning profile address now opens this page, and no sign-in prompt asks for the old form.
  await page.evaluate(() =>
    window.profTest.router.navigate("/student/learning-profile"),
  );
  await page.waitForFunction(
    () =>
      window.profTest.router.state.location.pathname === "/student/proficiency",
  );
  assert.equal(await page.getByRole("dialog").count(), 0);
  note(
    "the goals card shows, edits and saves goals and focus skills; the old address redirects here",
  );

  // 10. The overall review: a missing one is written once on arrival; starts as a 1-line summary and expands on demand.
  summaryGet = summaryView("Missing");
  summaryPost = summaryView("Ready", writtenSummary);
  summaryPosts.length = 0;
  await load("measured", { history: 1, recommendations: "practice", dailyPlan: true });
  await ready();
  const review = page.locator("[data-proficiency-summary]");
  await review.getByText(writtenSummary.headline).waitFor();
  assert.equal(await review.getAttribute("data-proficiency-summary"), "Ready");
  assert.deepEqual(summaryPosts, ["en"]);
  // Starts collapsed: full paragraph & next-step tips are hidden until expanded.
  assert.equal(await review.getByText("Learn five phrasal verbs a day.").count(), 0);
  await review
    .getByText(
      await tr("assessments:adaptive.profile.review.priority", {
        skill: await tr("assessments:adaptive.profile.skillNames.Grammar"),
      }),
    )
    .waitFor();
  // Capture the clean compact 3-tier layout screenshot in default state.
  await page.screenshot({
    path: path.join(output, "review-en.png"),
    fullPage: true,
  });
  await review.locator("[data-summary-toggle]").click();
  await review.getByText("Learn five phrasal verbs a day.").waitFor();
  // Each skill's assessment sits in the detail inspector when selected, with the verdict on both the list and panel.
  const grammarCard = page.locator('[data-skill-card="Grammar"]');
  const grammarDetail = page.locator('[data-skill-detail="Grammar"]');
  await grammarDetail.getByText(writtenSummary.skills[0].workOn).waitFor();
  assert.equal(
    await grammarCard
      .locator("[data-skill-verdict]")
      .getAttribute("data-skill-verdict"),
    "NeedsWork",
  );
  // Basis mini bar chart starts collapsed to reduce clutter and expands on demand.
  assert.equal(await grammarDetail.getByText(/B1.*0\/4/).count(), 0);
  await grammarDetail
    .getByText(await tr("assessments:adaptive.profile.review.basisTitle"))
    .click();
  await grammarDetail.getByText(/B1.*0\/4/).waitFor();
  await grammarDetail
    .getByText(await tr("assessments:adaptive.profile.review.basisTitle"))
    .click();
  assert.equal(await grammarDetail.getByText(/B1.*0\/4/).count(), 0);
  assert.equal(
    await page
      .locator('[data-skill-card="Vocabulary"] [data-skill-verdict]')
      .getAttribute("data-skill-verdict"),
    "Strong",
  );
  // Segmented Radar toggle opens the large 7-skill map and returns cleanly to Details.
  await page.locator('[data-matrix-view="radar"]').click();
  await page.locator("[data-skill-radar]").waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: path.join(output, "radar-en.png"),
    fullPage: true,
  });
  await page.locator('[data-matrix-view="details"]').click();
  await grammarDetail.waitFor();
  await noSideOverflow("overall review");
  // A current review is shown again without asking for a new one.
  await load("measured", { history: 1 });
  await ready();
  await review.getByText(writtenSummary.headline).waitFor();
  assert.deepEqual(summaryPosts, ["en"]);
  note(
    "a missing review is written once: headline and priorities on top, each skill's assessment and basis in its card; a current one is not asked for again",
  );

  // 11. When writing fails the system's own picks are shown, worded on the page, with a retry.
  summaryGet = summaryView("Failed");
  summaryPost = summaryView("Ready", writtenSummary);
  summaryPosts.length = 0;
  await load("measured", { history: 1 });
  await ready();
  await page.locator("[data-summary-picks]").waitFor();
  await review
    .getByText(await tr("assessments:adaptive.profile.summary.failed"))
    .waitFor();
  await review.getByText(/Phrasal verbs.*1\/4/).waitFor();
  assert.deepEqual(
    summaryPosts,
    [],
    "a failed review is not retried by itself",
  );
  await review
    .getByRole("button", {
      name: await tr("assessments:adaptive.profile.summary.retry"),
    })
    .click();
  await review.getByText(writtenSummary.headline).waitFor();
  assert.deepEqual(summaryPosts, ["en"]);
  note("a failed review shows the system's picks and a retry that writes it");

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
  const where = await page
    ?.evaluate(() => ({
      path: window.profTest?.router.state.location.pathname,
      text: document.body.innerText.slice(0, 300),
    }))
    .catch(() => null);
  await fs.writeFile(
    path.join(output, "failure.json"),
    JSON.stringify(
      { error: error.stack, checks, errors, requests, where },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
