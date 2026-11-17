import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

// The Student learning hub must say what it really knows. While the student's data is loading, or failed to load,
// it must not show a suggestion, a streak, a level or "not tested yet" that nobody measured.
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/learning-hub");
await fs.mkdir(output, { recursive: true });
const shell = `import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import App from'/src/app/App.tsx';import{changeLanguage,translate}from'/src/shared/i18n/config.ts';import'@fontsource/inter/400.css';import'@fontsource/inter/600.css';import'/src/index.css';const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:777001,email:'hub-test@example.invalid',fullName:'Hub UI Test',role:'Student',status:'Active'}},restore:false})}],{initialEntries:['/student/learning']});window.hubTest={changeLanguage,translate,router};createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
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
let contextMode = "empty"; // hold | error | empty | mistake
let availabilityMode = "ok"; // ok | error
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
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/hubs/")) {
      requests.push(url.pathname);
      if (url.pathname === "/api/student/ai-practice/context") {
        if (contextMode === "hold")
          await new Promise((resolve) => held.push(resolve));
        if (contextMode === "error")
          return reply(route, { message: "Temporary service error" }, 500);
        return reply(
          route,
          contextMode === "mistake" ? contexts.mistake : contexts.empty,
        );
      }
      // A completed learning profile keeps the "complete your profile" dialog out of the way.
      if (url.pathname.toLowerCase() === "/api/learningprofiles/me")
        return reply(route, { id: 1, studentId: 777001, isCompleted: true });
      if (url.pathname === "/api/AdaptivePlacement/availability")
        return availabilityMode === "error"
          ? reply(route, { message: "Temporary service error" }, 500)
          : reply(route, {
              available: true,
              isLive: true,
              reason: null,
              resumeAttemptId: null,
              latestResultAttemptId: null,
              policy: null,
            });
      if (url.pathname.endsWith("/history"))
        return reply(route, {
          items: [],
          pageNumber: 1,
          pageSize: 10,
          totalCount: 0,
          totalPages: 0,
        });
      if (url.pathname === "/api/skillareas")
        return reply(route, [
          { id: 1, name: "Grammar" },
          { id: 2, name: "Vocabulary" },
        ]);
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
  page.setDefaultTimeout(12000);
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
    "studentHome:hub.streakStart",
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
    "loading shows a placeholder, with no suggestion, streak, week, level or buttons",
  );

  // 2. Loaded, and the student has nothing recorded: the suggestion is the first conversation, and nothing is made up.
  assert.equal(await count(await tr("studentHome:hub.nextStepFirstTitle")), 1);
  assert.equal(await count(await tr("studentHome:hub.coachNote")), 0);
  assert.equal(await count(await tr("studentHome:hub.streakStart")), 1);
  assert.equal(await count(await tr("studentHome:hub.thisWeek")), 1);
  assert.equal(await count(await tr("studentHome:hub.levelNotMeasured")), 1);
  await state()
    .getByRole("button", {
      name: await tr("studentHome:hub.start"),
      exact: true,
    })
    .click();
  assert.match(await search(), /category=roleplay/);
  note(
    "an empty history suggests a first conversation and shows no coach note",
  );

  // 3. Loaded with a recorded mistake: the suggestion reviews it, and the real streak and mentor note appear.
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
  assert.equal(
    await count(await tr("studentHome:hub.streakDays", { count: 3 })),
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
  assert.match(await search(), /category=workout/);
  note(
    "a recorded mistake is suggested for review, with the real streak and mentor note",
  );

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
    "studentHome:hub.streakStart",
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

  // 5. The placement status failed to load: do not claim the student has not been tested.
  await load("empty", "error");
  await waitState("ready");
  assert.equal(
    await count(await tr("studentHome:hub.placementUnavailable")),
    1,
  );
  assert.equal(await count(await tr("assessments:adaptive.takeTestPrompt")), 0);
  availabilityMode = "ok";
  await page
    .getByRole("button", {
      name: await tr("common:actions.retry"),
      exact: true,
    })
    .click();
  await page
    .getByText(await tr("assessments:adaptive.takeTestPrompt"))
    .waitFor();
  assert.equal(
    await count(await tr("studentHome:hub.placementUnavailable")),
    0,
  );
  note(
    "an unknown placement status is not shown as 'not tested yet', and retry recovers",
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
