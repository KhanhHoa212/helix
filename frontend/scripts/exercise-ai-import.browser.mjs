// Browser checks for the AI exercise import flow with synthetic fixtures and intercepted APIs only.
// No database, storage, AI key or live backend required. Screenshots go to artifacts/exercise-ai-import.
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import path from "node:path";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4195";
const screenshots = path.join(root, "artifacts/exercise-ai-import");
const language = process.env.HELIX_UI_LANGUAGE === "vi" ? "vi" : "en";
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4195",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;

const passage =
  "Tom lives in a small town near the sea. Every morning he walks to school with his sister. " +
  "After school they help their parents in the family bakery.";
const questions = [
  {
    id: "q1",
    kind: "SingleChoice",
    prompt: "She ___ to school every day.",
    context: "",
    options: [
      { id: "A", text: "go" },
      { id: "B", text: "goes" },
      { id: "C", text: "going" },
    ],
    acceptedAnswers: ["B"],
    points: 1,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: "Chủ ngữ ngôi 3 số ít.",
    sourceAnswerEvidence: "Answer: B",
    answerOrigin: "source",
  },
  {
    id: "q2",
    kind: "SingleChoice",
    prompt: "Where does Tom live?",
    context: passage,
    options: [
      { id: "A", text: "In a big city" },
      { id: "B", text: "Near the sea" },
    ],
    acceptedAnswers: ["B"],
    points: 1,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: "Đoạn văn nói 'near the sea'.",
    answerOrigin: "ai",
  },
  {
    id: "q3",
    kind: "TrueFalse",
    prompt: "Tom walks to school alone.",
    context: passage,
    options: [
      { id: "true", text: "True" },
      { id: "false", text: "False" },
    ],
    acceptedAnswers: ["false"],
    points: 1,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: null,
    answerOrigin: "ai",
  },
  {
    id: "q4",
    kind: "MultipleChoice",
    prompt: "Choose TWO things Tom does.",
    context: passage,
    options: [
      { id: "A", text: "Walks to school" },
      { id: "B", text: "Drives a car" },
      { id: "C", text: "Helps in the bakery" },
    ],
    acceptedAnswers: ["A", "C"],
    points: 1,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: null,
    answerOrigin: "source",
    sourceAnswerEvidence: "Key: 4. A, C",
  },
  {
    id: "q5",
    kind: "ShortAnswer",
    prompt: "Write the past form of 'go'.",
    context: "",
    options: [],
    acceptedAnswers: [],
    points: 1,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: null,
    answerOrigin: null,
  },
  {
    id: "q6",
    kind: "FillBlank",
    prompt: "I _____ (be) tired yesterday, so I _____ (go) to bed early.",
    context: "",
    options: [],
    acceptedAnswers: [],
    points: 1,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: "Expected answer: was / went",
    answerOrigin: "ai",
  },
  {
    id: "q7",
    kind: "Essay",
    prompt: "Write 80–100 words about your school.",
    context: "",
    options: [],
    acceptedAnswers: [],
    points: 4,
    sourcePage: 1,
    reviewed: false,
    image: null,
    explanation: null,
    answerOrigin: null,
  },
];
const sourceText =
  "Question 1. She ___ to school every day. A. go B. goes C. going\nAnswer: B\n\n" +
  passage +
  "\nQuestion 2. Where does Tom live? A. In a big city B. Near the sea\n" +
  "Question 3. Tom walks to school alone. True / False\nQuestion 4. Choose TWO things Tom does.\nKey: 4. A, C\n" +
  "Question 5. Write the past form of 'go'.\nQuestion 6. I ..... (be) tired yesterday.\nQuestion 7. Write 80–100 words about your school.";
const review = (status, overrides = {}) => ({
  assignmentId: 5,
  title: "Unit 5 test",
  maxScore: 10,
  assignmentStatus: "Draft",
  configured: true,
  status,
  failure: null,
  sourceName: "unit-5.docx",
  sourceUrl: null,
  sourceSha256: "AB",
  updatedAt: "2026-11-21T00:00:00Z",
  assignmentUpdatedAt: "2026-11-21T00:00:00Z",
  hasSubmissions: false,
  pages: [
    { number: 1, text: sourceText, method: "text", warnings: [], imageUrl: "" },
  ],
  draft: {
    questions: status === "processing" ? questions.slice(0, 2) : questions,
    reviewedPages: [],
    coverageNotes: "",
    extractedBatches: status === "processing" ? 1 : 3,
  },
  ...overrides,
});
const now = new Date().toISOString();
const pondState = {
  dolphin: {
    id: 1,
    name: "Phin",
    species: "bottlenose",
    weightGrams: 5000,
    stage: "baby",
    coinBalance: 20,
    coinsEarnedTotal: 20,
    checkInStreak: 1,
    checkedInToday: true,
    adoptedAt: now,
    updatedAt: now,
    equipment: {
      skin: "natural",
      background: "lagoon",
      hat: null,
      glasses: null,
      neck: null,
      back: null,
      effect: null,
      decor: [],
    },
    hungry: false,
    dailyBurnGrams: 150,
    foodEfficiencyPercent: 90,
    growthLevel: 1,
    storedNutritionGrams: 0,
    upgradeAttempts: 0,
    feedingCycle: 0,
    diet: [],
  },
  items: [],
  recentEntries: [],
  claimedRewards: [],
  species: ["bottlenose"],
  totalDolphins: 1,
  decorSlots: 0,
  rank: 1,
};
const listJson = {
  items: [],
  totalCount: 0,
  pageNumber: 1,
  pageSize: 20,
  totalPages: 1,
};

async function setup(role, width, handler) {
  const context = await browser.newContext({
    viewport: { width, height: 950 },
    timezoneId: "Asia/Ho_Chi_Minh",
    locale: language,
  });
  await context.addInitScript((lang) => {
    try {
      localStorage.setItem("helix.ui.language.v1", lang);
      sessionStorage.setItem("helix_learning_profile_dismissed", "true");
    } catch {}
  }, language);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (/\/api\/assignments\/\d+\/exercise\/feedback$/.test(url.pathname))
      return route.fulfill({
        json: {
          assignmentId: 5,
          summary: {
            total: 0,
            pending: 0,
            approved: 0,
            rejected: 0,
            failed: 0,
            processing: 0,
          },
          items: [],
        },
      });
    if (url.pathname === "/api/student/pond")
      return route.fulfill({ json: pondState });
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
    return handler(route, req, url) ?? route.fulfill({ json: listJson });
  });
  return { page, errors };
}

async function noOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth + 1,
  );
  assert.equal(overflow, false, `${label}: horizontal overflow`);
}

try {
  await mkdir(screenshots, { recursive: true });
  for (let i = 0; i < 120; i++) {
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

  // 1. Mentor editor resumes a file left mid-reading, shows progress, then opens the review.
  for (const width of [390, 1440]) {
    let finished = false;
    const extractCalls = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const { page, errors } = await setup("Mentor", width, (route, req, url) => {
      if (url.pathname === "/api/assignments/5/exercise/review")
        return route.fulfill({
          json: finished ? review("review") : review("processing"),
        });
      const match = url.pathname.match(
        /^\/api\/assignments\/5\/exercise\/extract\/(\d+)$/,
      );
      if (match) {
        extractCalls.push(Number(match[1]));
        return gate.then(() => {
          const batch = Number(match[1]);
          const done = batch + 1 >= 3;
          if (done) finished = true;
          return route.fulfill({
            json: {
              status: done ? "review" : "processing",
              completedBatches: batch + 1,
              totalBatches: 3,
              questionCount: done ? 7 : 4,
              needsReviewCount: 3,
              updatedAt: "2026-11-21T00:00:00Z",
            },
          });
        });
      }
      return undefined;
    });
    await page.goto(`${origin}/mentor/assignments/5/exercise`);
    await page
      .getByText(/AI is reading your exercise file|AI đang đọc tệp đề bài/)
      .waitFor();
    await page.screenshot({
      path: path.join(screenshots, `mentor-reading-${width}.png`),
      fullPage: true,
    });
    release();
    await page
      .getByRole("button", {
        name: /Compare with source|So sánh với đề gốc|Compare/i,
      })
      .first()
      .waitFor();
    assert.deepEqual(extractCalls, [1, 2]);
    await noOverflow(page, `mentor review ${width}`);
    await page.screenshot({
      path: path.join(screenshots, `mentor-review-${width}.png`),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    await page.context().close();
    console.log(
      JSON.stringify({
        scenario: "mentor reading then review",
        width,
        passed: true,
      }),
    );
  }

  // 2. Review states for each question type, with the source panel beside the editor on wide screens.
  for (const width of [768, 1920]) {
    const { page, errors } = await setup("Mentor", width, (route, req, url) => {
      if (url.pathname === "/api/assignments/5/exercise/review")
        return route.fulfill({ json: review("review") });
      return undefined;
    });
    await page.goto(`${origin}/mentor/assignments/5/exercise`);
    const compare = page
      .getByRole("button", { name: /Compare with source|So sánh/i })
      .first();
    await compare.waitFor();
    await compare.click();
    for (const number of [2, 6]) {
      await page
        .getByRole("button", {
          name: new RegExp(`^(Question|Câu) ${number}\\b`),
        })
        .first()
        .click();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(screenshots, `mentor-question${number}-${width}.png`),
        fullPage: true,
      });
    }
    await noOverflow(page, `mentor question types ${width}`);
    assert.deepEqual(errors, []);
    await page.context().close();
    console.log(
      JSON.stringify({
        scenario: "mentor answer origins and source",
        width,
        passed: true,
      }),
    );
  }

  // 3. Student answers each question type; shared passage is labelled.
  const studentExercise = (submitted) => ({
    assignmentId: 5,
    title: "Unit 5 test",
    instructions: null,
    deadline: "2030-10-10T10:00:00Z",
    acceptingAnswers: !submitted,
    questions: questions.map(
      ({
        id,
        kind,
        prompt,
        context,
        options,
        points,
        explanation,
        acceptedAnswers,
      }) => ({
        id,
        kind,
        prompt,
        context,
        options,
        points,
        hasImage: false,
        ...(submitted ? { acceptedAnswers, explanation } : {}),
      }),
    ),
    imageUrls: {},
    answers: submitted
      ? [
          { questionId: "q1", value: "A" },
          { questionId: "q2", value: "B" },
          { questionId: "q7", value: "My school is big." },
        ]
      : [],
    draftUpdatedAt: null,
    submissionId: submitted ? 9 : null,
    submissionStatus: submitted ? "Submitted" : null,
    submissionUpdatedAt: submitted ? "2026-11-21T00:00:00Z" : null,
    serverNow: "2026-11-21T00:00:00Z",
    canWithdraw: false,
    showScoreImmediately: true,
    showFeedbackImmediately: true,
  });
  const exerciseReview = {
    earnedPoints: 1,
    possiblePoints: 6,
    requiresManualGrading: true,
    questions: questions.map((q) => ({
      questionId: q.id,
      kind: q.kind,
      points: q.points,
      isCorrect:
        q.id === "q2"
          ? true
          : q.id === "q1"
            ? false
            : q.kind === "Essay" || q.kind === "FillBlank"
              ? null
              : false,
      earnedPoints: q.id === "q2" ? 1 : 0,
      feedback: null,
    })),
  };
  for (const submitted of [false, true]) {
    for (const width of [390, 1440]) {
      const { page, errors } = await setup(
        "Student",
        width,
        (route, req, url) => {
          if (url.pathname === "/api/assignments/5/exercise")
            return route.fulfill({ json: studentExercise(submitted) });
          if (url.pathname === "/api/assignments")
            return route.fulfill({
              json: {
                ...listJson,
                items: [
                  {
                    id: 5,
                    classId: 1,
                    className: "Class A",
                    title: "Unit 5 test",
                    skillAreaId: 1,
                    skillAreaName: "Reading",
                    deadline: "2030-10-10T10:00:00Z",
                    maxScore: 10,
                    status: "Published",
                    isPastDue: false,
                    hasInteractiveExercise: true,
                    updatedAt: "2026-11-21T00:00:00Z",
                  },
                ],
                totalCount: 1,
              },
            });
          if (/\/api\/submissions\/9\/exercise-review/.test(url.pathname))
            return route.fulfill({ json: exerciseReview });
          if (/\/api\/submissions\/9/.test(url.pathname))
            return route.fulfill({ json: {} });
          return undefined;
        },
      );
      await page.goto(`${origin}/student/assignments/5/exercise`);
      await page
        .getByRole("button", { name: /^(Next|Sau|Tiếp)/i })
        .first()
        .waitFor();
      const next = page
        .getByRole("button", { name: /next question|câu tiếp/i })
        .first();
      await next.click();
      await page.waitForTimeout(150);
      await page.screenshot({
        path: path.join(
          screenshots,
          `student-${submitted ? "result" : "answer"}-q2-${width}.png`,
        ),
        fullPage: true,
      });
      for (let i = 0; i < 4; i++) {
        await next.click();
        await page.waitForTimeout(80);
      }
      await page.screenshot({
        path: path.join(
          screenshots,
          `student-${submitted ? "result" : "answer"}-q6-${width}.png`,
        ),
        fullPage: true,
      });
      await noOverflow(page, `student ${submitted} ${width}`);
      assert.deepEqual(errors, []);
      await page.context().close();
      console.log(
        JSON.stringify({
          scenario: submitted ? "student result" : "student answering",
          width,
          passed: true,
        }),
      );
    }
  }
} catch (error) {
  for (const context of browser?.contexts() ?? [])
    for (const page of context.pages())
      await page
        .screenshot({
          path: path.join(screenshots, "failure.png"),
          fullPage: true,
        })
        .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  vite.kill();
}
