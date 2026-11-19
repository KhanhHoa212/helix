import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

// Contract fixtures exercise the actual components without connecting to the shared database.
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/adaptive-placement");
await fs.mkdir(output, { recursive: true });
const en = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/en.json"), "utf8"),
).assessments.adaptive;
const vi = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/vi.json"), "utf8"),
).assessments.adaptive;
const shell = `import React from'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';
import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import AdaptivePlacementPage from'/src/features/student/placement/pages/AdaptivePlacementPage.tsx';
import{PlacementDeliverySettings}from'/src/features/coordinator/assessments/components/PlacementDeliverySettings.tsx';import{PlacementPoolHealth}from'/src/features/coordinator/assessments/components/PlacementPoolHealth.tsx';import{changeLanguage}from'/src/shared/i18n/config.ts';import'/src/index.css';
const cache=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
const router=createMemoryRouter([{path:'/adaptive/:attemptId',element:React.createElement(AdaptivePlacementPage)},{path:'/configuration',element:React.createElement('div',{className:'p-4'},React.createElement(PlacementPoolHealth),React.createElement(PlacementDeliverySettings))},{path:'/student/learning',element:React.createElement('p',null,'Learning hub destination')}],{initialEntries:[new URLSearchParams(location.search).has('configuration')?'/configuration':'/adaptive/901']});
window.adaptiveTest={router,changeLanguage,cache};createRoot(document.getElementById('root')).render(React.createElement(QueryClientProvider,{client:cache},React.createElement(RouterProvider,{router})));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@adaptive-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/adaptive-placement/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "adaptive-placement-contract-test",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@adaptive-test.js") return "\0adaptive-test.js";
      },
      load(id) {
        if (id === "\0adaptive-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith("/__adaptive-test")) return next();
          res.setHeader("Content-Type", "text/html");
          res.end(await server.transformIndexHtml("/__adaptive-test", html));
        });
      },
    },
  ],
});
const skills = ["Grammar", "Vocabulary", "Reading", "Listening"];
// Listening is deferred, so placement configuration and capacity cover the three active skills.
// The delivery mocks keep a Listening block: that UI path stays in the product for old attempts.
const activeSkills = ["Grammar", "Vocabulary", "Reading"];
// What the server sends back for a published v3 version (PlacementEstimatorSettings); v2 versions carry none.
const estimator = {
  guess: 0.25,
  slope: 2,
  offset: 0.5,
  slip: 0.03,
  priorSd: 1.6,
  stopSd: 0.55,
  seenSetWeight: 0.6,
  repeatAnswerWeight: 0.5,
  finalSd: 0.8,
};
const policy = {
  startingLevel: "A1",
  allowedLevels: ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"],
  minimumItems: 16,
  maximumItems: 32,
  minimumItemsPerSkill: 4,
  minutes: 30,
  audioGrants: 2,
  routingWindowItems: 2,
  upThresholdPercent: 75,
  downThresholdPercent: 50,
  minimumItemsPerBand: 2,
};
const summary = { ...policy, skills };
const question = (id, n) => ({
  itemId: id,
  type: "SingleChoice",
  prompt: `Question ${n}: when does the school library open?`,
  options: [
    {
      optionKey: "A",
      content: `At eight o'clock in the morning, before the first lesson starts.`,
    },
    { optionKey: "B", content: "At nine o'clock." },
  ],
  selectedKeys: [],
});
let state = {
  attemptId: 901,
  status: "Running",
  revision: 0,
  serverTime: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 1800000).toISOString(),
  submittedItems: 0,
  deliveredItems: 2,
  perItem: false,
  policy: summary,
  block: {
    id: 601,
    sequenceNo: 1,
    skillCode: "Reading",
    passage:
      "The library opens at eight o'clock. Students may borrow books before their first lesson. This longer passage remains readable on a small screen.",
    hasAudio: false,
    audioGrantsUsed: 0,
    audioGrantsAllowed: 2,
    lastAudioRequestKey: null,
    questions: [question(701, 1), question(702, 2)],
  },
};
const result = {
  attemptId: 901,
  studentId: 801,
  completedAt: "2026-11-06T03:00:00Z",
  status: "Completed",
  completionReason: "StudentFinished",
  estimationStatus: "InsufficientEvidence",
  estimatedCefr: null,
  earned: 2,
  maximum: 4,
  methodVersion: "adaptive-placement-rule-v1",
  skills: skills.map((s, i) => ({
    skillAreaId: 100 + i,
    skillCode: s,
    count: i < 2 ? 0 : 2,
    earned: i < 2 ? 0 : 1,
    maximum: i < 2 ? 0 : 2,
    supportedQuestionLevel: null,
    bands: i < 2 ? [] : [{ level: "A1", count: 2, earned: 1, maximum: 2 }],
  })),
};
let configuration = {
  publishedId: null,
  versionNumber: null,
  publishedAt: null,
  legacyRetired: false,
  policy: null,
  capacity: [],
  skills: activeSkills,
  algorithm: null,
  v3Available: true,
};
let ready = false,
  failNext = true,
  loseAudioResponse = true,
  slowSave = true;
const calls = [],
  errors = [],
  checks = [];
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
let browser, page;
try {
  await vite.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ??
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    locale: "vi-VN",
    timezoneId: "America/Los_Angeles",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem("helix.ui.language.v1"))
      localStorage.setItem("helix.ui.language.v1", "en");
  });
  let perItemMode = false;
  const feedbackLanguages = new Set();
  await context.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      p = url.pathname,
      isApi = p.startsWith("/api/"),
      body = request.method() === "POST" ? request.postDataJSON() : null;
    if (!isApi) return route.continue();
    calls.push({ path: p, method: request.method(), body });
    if (p === "/api/AdaptivePlacement/attempts/901")
      return reply(route, { ...state, serverTime: new Date().toISOString() });
    if (p.endsWith("/901/answers")) {
      if (slowSave) {
        slowSave = false;
        await new Promise((r) => setTimeout(r, 1100));
      }
      for (const a of body.answers)
        state.block.questions.find((q) => q.itemId === a.itemId).selectedKeys =
          a.optionKeys;
      state.revision++;
      return reply(route, state);
    }
    if (p.endsWith("/901/next")) {
      if (perItemMode) {
        assert.equal(
          body.answers.length,
          1,
          "Per-item submission sent another question's answer.",
        );
        assert.equal(body.answers[0].itemId, 705);
        state = {
          ...state,
          revision: state.revision + 1,
          submittedItems: 1,
          deliveredItems: 2,
          block: { ...state.block, questions: [question(706, 6)] },
        };
        return reply(route, state);
      }
      if (failNext) {
        failNext = false;
        return reply(
          route,
          {
            success: false,
            message: "Temporary test outage",
            code: "ADAPTIVE_REVISION_CONFLICT",
          },
          409,
        );
      }
      state = {
        ...state,
        revision: state.revision + 1,
        submittedItems: 2,
        deliveredItems: 4,
        block: {
          id: 602,
          sequenceNo: 2,
          skillCode: "Listening",
          passage: null,
          hasAudio: true,
          audioGrantsUsed: 0,
          audioGrantsAllowed: 2,
          lastAudioRequestKey: null,
          questions: [question(703, 3), question(704, 4)],
        },
      };
      return reply(route, state);
    }
    if (p.endsWith("/901/feedback")) {
      assert.notEqual(
        state.status,
        "Running",
        "AI feedback was requested during the test.",
      );
      const language = url.searchParams.get("language") ?? "en";
      if (request.method() === "POST") feedbackLanguages.add(language);
      return reply(route, {
        status: feedbackLanguages.has(language) ? "Completed" : "Pending",
        language,
        model: "browser-fixture",
        errorCode: null,
        content: feedbackLanguages.has(language)
          ? {
              summary: "This observation is grounded in your saved response.",
              strengths: ["One supported strength."],
              practiceSuggestions: ["Review the tested verb form."],
              evidence: [
                {
                  itemId: 701,
                  observation: "Your saved example can be reviewed.",
                },
              ],
            }
          : null,
      });
    }
    if (p.endsWith("/901/review")) {
      assert.notEqual(
        state.status,
        "Running",
        "Answer review was requested during the test.",
      );
      return reply(
        route,
        [701, 702].map((itemId, index) => ({
          itemId,
          blockId: 601,
          skillCode: "Grammar",
          prompt: question(itemId, index + 1).prompt,
          type: "SingleChoice",
          targetCefr: "A1",
          options: question(itemId, index + 1).options,
          selectedKeys: ["A"],
          correctKeys: ["A"],
          explanation: {
            rationale: "An approved explanation grounded in the grammar rule.",
          },
          earned: 1,
          maximum: 1,
          passage: null,
          hasAudio: false,
          transcript: null,
        })),
      );
    }
    if (p.endsWith("/901/audio")) {
      if (body.requestKey !== state.block.lastAudioRequestKey)
        state.block.audioGrantsUsed++;
      state.block.lastAudioRequestKey = body.requestKey;
      if (loseAudioResponse) {
        loseAudioResponse = false;
        return reply(
          route,
          { success: false, message: "Synthetic lost grant response" },
          503,
        );
      }
      return reply(route, {
        url: "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAESsAAABAAgAZGF0YQAAAAA=",
        grantNumber: state.block.audioGrantsUsed,
        allowedGrants: 2,
        expiresAt: new Date(Date.now() + 90000).toISOString(),
      });
    }
    if (p.endsWith("/901/finish")) {
      state = {
        ...state,
        status: "Completed",
        revision: state.revision + 1,
        block: null,
      };
      return reply(route, state);
    }
    if (p.endsWith("/901/cancel")) {
      state = {
        ...state,
        status: "Cancelled",
        revision: state.revision + 1,
        block: null,
      };
      return reply(route, state);
    }
    if (p.endsWith("/901/result")) return reply(route, result);
    if (p.endsWith("/availability"))
      return reply(route, {
        available: false,
        isLive: true,
        reason: "ADAPTIVE_ALREADY_FINISHED",
        resumeAttemptId: null,
        latestResultAttemptId: 901,
        policy: summary,
      });
    if (p === "/api/QuestionCatalog/Placement/delivery")
      return reply(route, configuration);
    const capacity = () =>
      activeSkills.map((s) => ({
        skillCode: s,
        questionCount: ready ? 12 : 0,
        groupCount: ready ? 6 : 0,
        minimumGroupLoad: ready ? 4 : null,
        startingLevelQuestionCount: ready ? 4 : 0,
        startingLevelRequired: 4,
        thinLevels: [],
        // Groups per level: A1 and A2 are shallow (fewer than 12), B1 is deep enough for retakes.
        groupsByLevel: ready ? { A1: 3, A2: 5, B1: 14 } : {},
      }));
    if (p.endsWith("/delivery/preview")) return reply(route, capacity());
    if (p.endsWith("/delivery/publish")) {
      configuration = {
        ...configuration,
        publishedId: 77,
        versionNumber: 1,
        publishedAt: new Date().toISOString(),
        // Left out, the server publishes the probability measurement (v3) once the database accepts it.
        algorithm: body.algorithm ?? "adaptive-placement-rule-v3",
        policy: {
          ...body.policy,
          estimator:
            (body.algorithm ?? "adaptive-placement-rule-v3") ===
            "adaptive-placement-rule-v3"
              ? estimator
              : null,
        },
        capacity: capacity(),
        v3Available: true,
      };
      return reply(route, configuration);
    }
    if (p.endsWith("/delivery/activate")) {
      configuration = { ...configuration, legacyRetired: true };
      return reply(route, configuration);
    }
    throw new Error("Unexpected test request " + p);
  });
  page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const base = `http://127.0.0.1:${vite.httpServer.address().port}/__adaptive-test`;
  await page.goto(base);
  await page.getByRole("heading", { name: en.title, exact: true }).waitFor();
  const radios = page.getByRole("radio");
  await radios.nth(0).check();
  await page.waitForRequest((r) => r.url().endsWith("/901/answers"));
  assert.equal(
    await radios.nth(2).isEnabled(),
    true,
    "Autosave blocked answer editing",
  );
  await radios.nth(2).check();
  await page.waitForResponse((r) => r.url().endsWith("/901/answers"));
  await page.waitForFunction(
    () =>
      document.querySelector('[role="status"]')?.textContent ===
      "Answers saved",
  );
  await page.waitForFunction(() =>
    window.adaptiveTest.cache
      .getQueryData(["adaptive-placement", "state", 901])
      ?.block.questions.every((q) => q.selectedKeys.length === 1),
  );
  assert.deepEqual(
    state.block.questions.map((q) => q.selectedKeys),
    [["A"], ["A"]],
  );
  await page.reload();
  await page.getByRole("heading", { name: en.title, exact: true }).waitFor();
  assert.equal(await page.getByRole("radio").nth(0).isChecked(), true);
  assert.equal(await page.getByRole("radio").nth(2).isChecked(), true);
  note(
    "Editing during autosave retains both answers; reload restores server drafts.",
  );
  await page.getByRole("radio").nth(3).check();
  // There is no Leave button any more (Quit ends the test), but moving to another page still guards unsaved answers.
  await page.evaluate(() =>
    window.adaptiveTest.router.navigate("/student/learning"),
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: en.saveAndLeave, exact: true })
    .click();
  await page.getByText("Learning hub destination", { exact: true }).waitFor();
  assert.deepEqual(state.block.questions[1].selectedKeys, ["B"]);
  await page.evaluate(() =>
    window.adaptiveTest.router.navigate("/adaptive/901"),
  );
  await page.getByRole("heading", { name: en.title, exact: true }).waitFor();
  assert.equal(await page.getByRole("radio").nth(3).isChecked(), true);
  await page.getByRole("radio").nth(2).check();
  await page.waitForFunction(
    () =>
      document.querySelector('[role="status"]')?.textContent ===
      "Answers saved",
  );
  note(
    "Leaving the page saves pending changes before navigation and resume keeps them.",
  );
  for (const language of ["en", "vi"]) {
    await page.evaluate((l) => window.adaptiveTest.changeLanguage(l), language);
    for (const width of [390, 768, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        true,
        `Page overflow at ${language}/${width}`,
      );
      await page.screenshot({
        path: path.join(output, `student-${language}-${width}.png`),
        fullPage: true,
      });
    }
  }
  await page.evaluate(() => window.adaptiveTest.changeLanguage("en"));
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: en.next, exact: true }).click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByRole("radio").nth(0).isChecked(), true);
  await page.getByRole("button", { name: en.retry, exact: true }).click();
  await page.locator('[data-adaptive-block="602"]').waitFor();
  assert.equal(calls.filter((c) => c.path.endsWith("/901/next")).length, 2);
  note(
    "Failed group submission preserves answers and retries the same action.",
  );
  await page.getByRole("button", { name: en.openAudio, exact: true }).click();
  await page.getByRole("alert").waitFor();
  await page.getByRole("button", { name: en.openAudio, exact: true }).click();
  await page.locator("audio").waitFor();
  const grants = calls.filter((c) => c.path.endsWith("/901/audio"));
  assert.equal(grants[0].body.requestKey, grants[1].body.requestKey);
  assert.equal(state.block.audioGrantsUsed, 1);
  await page.reload();
  await page
    .getByRole("button", { name: en.restoreAudio, exact: true })
    .click();
  await page.locator("audio").waitFor();
  assert.equal(state.block.audioGrantsUsed, 1);
  note(
    "Listening group shares its audio counter and restores the last access after reload.",
  );
  // Ending early is only offered once the minimum number of questions is answered.
  const finishButton = page.getByRole("button", {
    name: en.finish,
    exact: true,
  });
  assert.equal(await finishButton.isDisabled(), true);
  assert.equal(
    await page
      .getByText(
        en.finishLocked
          .replace("{{min}}", String(policy.minimumItems))
          .replace("{{done}}", String(state.submittedItems)),
        { exact: true },
      )
      .count(),
    1,
    "The finish button did not say why it is off",
  );
  state = { ...state, submittedItems: policy.minimumItems };
  await page.reload();
  await page.locator('[data-adaptive-block="602"]').waitFor();
  assert.equal(await finishButton.isEnabled(), true);
  assert.equal(await page.getByText(en.finishLocked.split("{{")[0]).count(), 0);
  await finishButton.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: en.finish, exact: true })
    .click();
  await page.locator('[data-adaptive-result="901"]').waitFor();
  assert.match(
    await page.locator('[data-adaptive-result="901"]').innerText(),
    /10:00/,
    "Result time did not use Vietnam time in a Los Angeles browser",
  );
  assert.equal(
    await page.getByText(en.notEnoughEvidence, { exact: true }).count(),
    1,
  );
  assert.equal(await page.getByText(en.noEvidence, { exact: true }).count(), 2);
  // The raw total sits quietly under its own label, and the reason says the student chose to stop.
  assert.equal(await page.getByText(en.rawScore, { exact: true }).count(), 1);
  assert.equal(
    await page.getByText(en.reasons.StudentFinished, { exact: true }).count(),
    1,
  );
  assert.equal(await page.getByText(/official CEFR certificate/i).count(), 0);
  await page
    .getByText("This observation is grounded in your saved response.", {
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", { name: en.viewEvidence, exact: true })
    .click();
  await page.locator("#placement-review-701").waitFor();
  assert.equal(
    await page
      .getByText(en.correctAnswer + " · " + en.yourAnswer, { exact: true })
      .count(),
    2,
  );
  await page.evaluate(() => window.adaptiveTest.changeLanguage("vi"));
  await page.getByRole("heading", { name: vi.aiTitle, exact: true }).waitFor();
  await page.waitForFunction(() =>
    document.body.textContent.includes(
      "This observation is grounded in your saved response.",
    ),
  );
  assert.equal(feedbackLanguages.has("vi"), true);
  await page.setViewportSize({ width: 390, height: 900 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    true,
  );
  await page.screenshot({
    path: path.join(output, "review-vi-mobile.png"),
    fullPage: true,
  });
  await page.evaluate(() => window.adaptiveTest.changeLanguage("en"));
  await page.setViewportSize({ width: 1366, height: 900 });
  note(
    "Post-completion AI feedback keeps evidence links, language-specific results and approved answer explanations.",
  );
  await page.screenshot({
    path: path.join(output, "insufficient-evidence-result.png"),
    fullPage: true,
  });
  note(
    "Early completion shows insufficient evidence and leaves unmeasured skills empty.",
  );
  // A test that answered enough yet reached no level says which level it did not reach, not "not enough evidence".
  result.notReachedLevel = "A1";
  await page.reload();
  await page.locator('[data-adaptive-result="901"]').waitFor();
  await page
    .getByText(en.notReachedTitle.replace("{{level}}", "A1"), { exact: true })
    .waitFor();
  assert.equal(
    await page.getByText(en.notEnoughEvidence, { exact: true }).count(),
    0,
  );
  assert.equal(
    await page
      .getByText(en.notReachedHelp.replace("{{level}}", "A1"), { exact: true })
      .count(),
    1,
  );
  result.notReachedLevel = null;
  await page.reload();
  await page.locator('[data-adaptive-result="901"]').waitFor();
  note(
    "A test that answered enough but reached no level says which level it did not reach.",
  );
  // A v3 result: every skill has a level and an uncertainty, the overall level is the average of the three, and skills far apart say so.
  const earlierResult = structuredClone(result);
  const v3Skill = (i, code, count, earned, level, mean, sd) => ({
    skillAreaId: 100 + i,
    skillCode: code,
    count,
    earned,
    maximum: count,
    supportedQuestionLevel: level,
    posteriorMean: mean,
    posteriorSd: sd,
    bands: [{ level: level ?? "B1", count, earned, maximum: count }],
  });
  Object.assign(result, {
    methodVersion: "adaptive-placement-rule-v3",
    estimationStatus: "Provisional",
    estimatedCefr: "B2",
    completionReason: "StableEvidence",
    skillSpread: 3,
    skills: [
      v3Skill(0, "Grammar", 10, 10, "C1", 5.1, 0.5),
      v3Skill(1, "Vocabulary", 9, 5, "A2", 2.2, 1.1),
      v3Skill(2, "Reading", 5, 3, null, 3.0, 1.4),
    ],
  });
  await page.reload();
  await page.locator('[data-adaptive-result="901"]').waitFor();
  await page
    .getByText(en.estimatedOverall.replace("{{level}}", "B2"), { exact: true })
    .waitFor();
  assert.equal(
    await page.getByText(en.overallIsAverage, { exact: true }).count(),
    1,
  );
  assert.equal(
    await page.getByText(en.overallIsCautious, { exact: true }).count(),
    0,
    "A v3 result still called its overall level the lowest skill",
  );
  assert.equal(
    await page.getByText(en.skillsAhead.split("{{")[0]).count(),
    0,
    "A v3 result still listed skills ahead of the overall level",
  );
  assert.equal(await page.locator("[data-skills-far-apart]").count(), 1);
  assert.equal(
    await page.locator('[data-skill-uncertain="Vocabulary"]').count(),
    1,
  );
  assert.equal(
    await page.locator('[data-skill-uncertain="Reading"]').count(),
    1,
  );
  assert.equal(
    await page.locator('[data-skill-uncertain="Grammar"]').count(),
    0,
  );
  assert.equal(
    await page.getByText(en.skillUncertain, { exact: true }).count(),
    1,
  );
  assert.equal(
    await page.getByText(en.skillTooFew, { exact: true }).count(),
    1,
  );
  await page.screenshot({
    path: path.join(output, "v3-result.png"),
    fullPage: true,
  });
  for (const key of Object.keys(result)) delete result[key];
  Object.assign(result, earlierResult);
  await page.reload();
  await page.locator('[data-adaptive-result="901"]').waitFor();
  note(
    "A v3 result shows the overall level as an average, calls out uncertain skills and skills far apart, and drops the v2 'lowest skill' wording.",
  );
  perItemMode = true;
  state = {
    ...state,
    status: "Running",
    submittedItems: 0,
    deliveredItems: 1,
    perItem: true,
    revision: 100,
    expiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
    block: {
      id: 604,
      sequenceNo: 1,
      skillCode: "Grammar",
      passage: null,
      hasAudio: false,
      audioGrantsUsed: 0,
      audioGrantsAllowed: 2,
      lastAudioRequestKey: null,
      questions: [question(705, 5)],
    },
  };
  await page.goto(base);
  await page.locator('[name="answer-705"]').first().waitFor();
  assert.equal(await page.getByRole("radio").count(), 2);
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: en.next, exact: true }).click();
  await page.locator('[name="answer-706"]').first().waitFor();
  assert.equal(await page.locator('[name="answer-705"]').count(), 0);
  assert.equal(await page.getByRole("radio").first().isChecked(), false);
  assert.equal(await page.getByText("A1", { exact: true }).count(), 0);
  assert.equal(
    await page.getByText(en.correctAnswer, { exact: true }).count(),
    0,
  );
  note(
    "A single answer advances within the same group, resets answer state and keeps CEFR/correctness hidden.",
  );
  // Quitting asks first, then ends the test with no result: the page says so and never asks for a result.
  const resultCalls = calls.filter((c) =>
    c.path.endsWith("/901/result"),
  ).length;
  await page.getByRole("button", { name: en.quit, exact: true }).click();
  const quitDialog = page.getByRole("dialog");
  await quitDialog.getByText(en.quitHelp, { exact: true }).waitFor();
  await quitDialog
    .getByRole("button", { name: en.keepWorking, exact: true })
    .click();
  await quitDialog.waitFor({ state: "hidden" });
  assert.equal(state.status, "Running", "Keep working must not quit");
  await page.getByRole("button", { name: en.quit, exact: true }).click();
  await quitDialog
    .getByRole("button", { name: en.quitConfirm, exact: true })
    .click();
  await page.locator('[data-adaptive-cancelled="901"]').waitFor();
  assert.equal(state.status, "Cancelled");
  await page.getByText(en.cancelledTitle, { exact: true }).waitFor();
  assert.equal(
    calls.filter((c) => c.path.endsWith("/901/result")).length,
    resultCalls,
    "A cancelled test asked for a result",
  );
  note("Quitting asks first, ends the test with no result and says so.");
  await page.goto(base + "?configuration=1");
  await page
    .getByRole("button", { name: en.configuration, exact: true })
    .click();
  const settings = page.getByRole("dialog");
  await settings.getByLabel(en.fields.maximumItems, { exact: true }).fill("8");
  assert.equal(
    await settings
      .getByRole("button", { name: en.checkCoverage, exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(
    await settings
      .getByRole("button", { name: en.publish, exact: true })
      .isDisabled(),
    true,
  );
  await settings.getByLabel(en.fields.maximumItems, { exact: true }).fill("32");
  await settings
    .getByRole("button", { name: en.checkCoverage, exact: true })
    .click();
  await settings
    .getByText(en.coverageMissing, { exact: true })
    .first()
    .waitFor();
  assert.equal(
    await settings
      .getByRole("button", { name: en.publish, exact: true })
      .isDisabled(),
    true,
  );
  ready = true;
  await settings
    .getByRole("button", { name: en.checkCoverage, exact: true })
    .click();
  await settings.getByRole("button", { name: en.publish, exact: true }).click();
  await settings
    .getByRole("button", { name: en.activate, exact: true })
    .waitFor();
  assert.equal(configuration.legacyRetired, false);
  assert.equal(
    await settings
      .getByRole("button", { name: en.publish, exact: true })
      .isDisabled(),
    true,
  );
  note(
    "Invalid limits/missing pool block publication; publishing alone does not activate or create repeat policies.",
  );
  // The published version says which measurement it uses, and explains the one that has no step thresholds.
  assert.equal(
    (await page.getByText(en.algorithmV3, { exact: false }).count()) >= 1,
    true,
    "The settings did not name the probability measurement",
  );
  assert.equal(
    await page.getByText(en.routingHelpEstimator, { exact: true }).count(),
    1,
  );
  assert.equal(await page.locator("[data-v3-unavailable]").count(), 0);
  note(
    "Settings name the published measurement (v3) and explain it instead of the step thresholds.",
  );
  // The parameters it runs with are listed for reference, collapsed, and nothing there can be edited.
  const parameters = page.locator("[data-estimator-parameters]");
  assert.equal(
    await parameters.count(),
    1,
    "v3 settings did not list the parameters",
  );
  assert.equal(await parameters.evaluate((node) => node.open), false);
  await parameters.locator("summary").click();
  assert.equal(await parameters.evaluate((node) => node.open), true);
  assert.equal(
    await parameters.locator("[data-estimator-parameter]").count(),
    9,
  );
  assert.equal(
    await parameters.locator("input, select, textarea, button").count(),
    0,
  );
  const stopSd = await parameters
    .locator('[data-estimator-parameter="stopSd"]')
    .innerText();
  assert.ok(stopSd.includes(en.estimatorFields.stopSd.label));
  assert.ok(stopSd.includes("0.55"), stopSd);
  // Opened on a phone, the list fits the width and reads in a single column.
  await page.setViewportSize({ width: 390, height: 900 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    true,
  );
  await parameters.screenshot({
    path: path.join(output, "coordinator-estimator-parameters-390.png"),
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  assert.match(
    await parameters.locator('[data-estimator-parameter="guess"]').innerText(),
    /0\.25/,
  );
  // A version that runs the ladder (v2) has no such parameters, so the block is not shown for it.
  const v3Configuration = configuration;
  configuration = {
    ...configuration,
    algorithm: "adaptive-placement-rule-v2",
    policy: { ...configuration.policy, estimator: null },
  };
  await page.evaluate(() => window.adaptiveTest.cache.invalidateQueries());
  await page.waitForFunction(
    () => document.querySelectorAll("[data-estimator-parameters]").length === 0,
  );
  configuration = v3Configuration;
  await page.evaluate(() => window.adaptiveTest.cache.invalidateQueries());
  await page.waitForFunction(
    () => document.querySelectorAll("[data-estimator-parameters]").length === 1,
  );
  note(
    "Settings list the probability measurement's parameters read-only for a v3 version and hide them for v2.",
  );
  await settings
    .getByRole("button", { name: en.activate, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: en.activate, exact: true })
    .click();
  await page.getByText(en.live, { exact: false }).waitFor();
  assert.equal(configuration.legacyRetired, true);
  // Retake depth is advice only: shallow levels are listed, a deep one is not, and nothing blocks publishing.
  const depth = page.locator("[data-retake-depth]");
  await depth.waitFor();
  assert.match(await depth.innerText(), /Grammar A1 \(3\)/);
  assert.match(await depth.innerText(), /Reading A2 \(5\)/);
  assert.doesNotMatch(await depth.innerText(), /B1 \(14\)/);
  note(
    "Retake depth lists levels with fewer than 12 question groups as a warning only.",
  );
  for (const language of ["en", "vi"]) {
    await page.evaluate((l) => window.adaptiveTest.changeLanguage(l), language);
    await page.setViewportSize({ width: 390, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
    );
    await page.screenshot({
      path: path.join(output, `coordinator-settings-${language}-390.png`),
      fullPage: true,
    });
  }
  assert.equal(
    await page
      .getByRole("button", { name: vi.publish, exact: true })
      .isDisabled(),
    true,
  );
  note(
    "Activation requires its own confirmation; settings and Student forms fit EN/VI mobile and desktop.",
  );
  assert.deepEqual(errors, []);
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify({ checks, errors, requests: calls }, null, 2),
  );
} catch (error) {
  if (page)
    await page
      .screenshot({ path: path.join(output, "failure.png"), fullPage: true })
      .catch(() => {});
  await fs.writeFile(path.join(output, "failure.txt"), String(error.stack));
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
