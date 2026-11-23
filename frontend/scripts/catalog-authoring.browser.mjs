import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/catalog-authoring");
await fs.mkdir(output, { recursive: true });
const shell = `import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import App from '/src/app/App.tsx';import{catalogPreviewStore as store}from'/src/features/coordinator/assessments/preview/catalogPreviewStore.ts';import{changeLanguage}from'/src/shared/i18n/config.ts';import'@fontsource/inter/400.css';import'@fontsource/inter/500.css';import'@fontsource/inter/600.css';import'@fontsource/inter/700.css';import'/src/index.css';const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:999999,email:'catalog-ui@example.invalid',fullName:'Catalog UI Test',role:'Coordinator',status:'Active'}},restore:false})}],{initialEntries:['/coordinator/question-bank?preview=1&bank=Practice']});window.catalogTest={store,router,changeLanguage};createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@catalog-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/catalog-authoring/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "isolated-catalog-ui",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@catalog-test.js") return "\0catalog-test.js";
      },
      load(id) {
        if (id === "\0catalog-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__catalog-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(await server.transformIndexHtml("/__catalog-test", html));
        });
      },
    },
  ],
});
let browser, page;
const checks = [],
  errors = [],
  catalogRequests = [];
try {
  await vite.listen();
  const executablePath =
    process.env.CHROME_PATH ??
    (process.platform === "win32"
      ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
      : "/usr/bin/chromium");
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/hubs/")) {
      if (url.pathname.includes("question-catalog"))
        catalogRequests.push(url.pathname);
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: '{"message":"Isolated UI test. No backend request was executed."}',
      });
    }
    if (
      url.hostname !== "127.0.0.1" &&
      !["blob:", "data:"].includes(url.protocol)
    )
      return route.abort();
    return route.continue();
  });
  page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (dialog) => dialog.accept());
  const click = async (name) => {
    const footerAction = page
      .locator("form footer")
      .getByRole("button", { name, exact: true });
    if (await footerAction.count()) return footerAction.click();
    return page.getByRole("button", { name, exact: true }).click();
  };
  // Every way to add content lives in one menu.
  const addContent = async (item) => {
    await page
      .getByRole("button", { name: "Add content", exact: true })
      .click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  };
  // Required fields append a decorative "*" (aria-hidden) to the label text; match it as an optional suffix.
  const label = (name) =>
    page.getByLabel(
      new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s*\\*)?$`),
    );
  const field = (name) => page.locator(`[data-field="${name}"]`);
  // Questions inside a set keep their CEFR/objective/topic fields collapsed until expanded.
  const openProperties = async () => {
    const expand = page.getByRole("button", {
      name: "Expand properties",
      exact: true,
    });
    for (let i = 0; i < 10 && (await expand.count()); i++)
      await expand.first().click();
  };
  const note = (text) => {
    checks.push(text);
    console.log(`PASS ${text}`);
  };
  const evaluate = (fn) => page.evaluate(fn);
  async function layout(name) {
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const metrics = await evaluate(() => {
      const dialogs = [...document.querySelectorAll('[role="dialog"]')];
      const node = dialogs.at(-1) ?? document.querySelector("form[aria-label]");
      const footer = node.querySelector("footer")?.getBoundingClientRect();
      const bounds = node.getBoundingClientRect();
      return {
        nodeTag: node.tagName,
        nodeClass: node.className,
        dialogsCount: dialogs.length,
        width: innerWidth,
        height: innerHeight,
        documentWidth: document.documentElement.scrollWidth,
        right: bounds.right,
        left: bounds.left,
        footerBottom: footer?.bottom,
        footerTop: footer?.top,
      };
    });
    assert.ok(
      metrics.documentWidth <= metrics.width + 1,
      JSON.stringify(metrics),
    );
    assert.ok(
      metrics.left >= -1 && metrics.right <= metrics.width + 1,
      JSON.stringify(metrics),
    );
    assert.ok(
      metrics.footerBottom <= metrics.height + 1 && metrics.footerTop > 0,
      JSON.stringify(metrics),
    );
    if (metrics.width <= 390) {
      assert.ok(
        metrics.footerBottom - metrics.footerTop <= 130,
        "Mobile actions should leave room for editing",
      );
    }
    if (
      metrics.width >= 1024 &&
      (await page.locator("[data-authoring-question]").count())
    ) {
      const narrow = await page
        .locator("[data-authoring-question] select")
        .evaluateAll((nodes) =>
          nodes.some((n) => n.getBoundingClientRect().width < 200),
        );
      assert.equal(
        narrow,
        false,
        "Set properties must size to the pane rather than three viewport columns",
      );
    }
    const mobileNavigation = page.locator("[data-authoring-mobile-nav]");
    if (metrics.width < 1024 && (await mobileNavigation.isVisible())) {
      await mobileNavigation.getByRole("button").nth(1).click();
      await page.waitForFunction(() => {
        const area = document
          .querySelector("[data-authoring-scroll]")
          .getBoundingClientRect();
        const question = document
          .querySelector("[data-authoring-question]")
          .getBoundingClientRect();
        return question.top >= area.top - 1 && question.top < area.bottom - 20;
      });
      await mobileNavigation.getByRole("button").nth(0).click();
    }
    await page.screenshot({ path: path.join(output, `${name}.png`) });
  }
  await page.goto(
    `http://127.0.0.1:${vite.httpServer.address().port}/__catalog-test`,
    { waitUntil: "domcontentloaded", timeout: 30000 },
  );
  await addContent("Create question");
  await page.getByRole("dialog").waitFor();
  assert.ok(
    await evaluate(() =>
      document
        .querySelector('[role="dialog"]')
        .contains(document.activeElement),
    ),
  );
  assert.equal(
    await evaluate(() => getComputedStyle(document.body).overflow),
    "hidden",
  );
  const headerAboveShell = await evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const heading = dialog.querySelector("form h1").getBoundingClientRect();
    return dialog.contains(
      document.elementFromPoint(
        heading.x + heading.width / 2,
        heading.y + heading.height / 2,
      ),
    );
  });
  assert.ok(
    headerAboveShell,
    "Editor title must not be covered by the app header",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent?.trim()),
    "Add content",
  );
  assert.notEqual(
    await evaluate(() => getComputedStyle(document.body).overflow),
    "hidden",
  );
  await addContent("Create question");
  note(
    "editor portals above header, owns initial focus, closes on Esc and restores focus/scroll",
  );
  await page.getByRole("dialog").getByRole("button").last().focus();
  await page.keyboard.press("Tab");
  assert.ok(
    await evaluate(() =>
      document
        .querySelector('[role="dialog"]')
        .contains(document.activeElement),
    ),
  );
  assert.equal(await field("questions.0.targetCefr").inputValue(), "");
  assert.equal(await field("questions.0.detailLabel").inputValue(), "");
  assert.equal(
    await page.locator('input[aria-label^="Mark option"]:checked').count(),
    0,
  );
  assert.equal(await page.locator('[aria-invalid="true"]').count(), 0);
  note(
    "fresh question has no invented CEFR, detail label, answer or premature error",
  );
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await layout(`question-en-${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await label("Question").fill(
    "Choose all sentences that use the present perfect correctly.",
  );
  await label("Answer format").selectOption("MultipleChoice");
  await label("Mark option A as correct").check();
  await label("Mark option B as correct").check();
  await label("Answer format").selectOption("SingleChoice");
  await page
    .getByRole("dialog", { name: "Change the answer format?", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 1);
  assert.equal(await label("Answer format").inputValue(), "MultipleChoice");
  assert.equal(
    await page.locator('input[aria-label^="Mark option"]:checked').count(),
    2,
  );
  note(
    "Esc dismisses only the answer-format confirmation and preserves correct options",
  );
  await click("Add option");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 2);
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 1);
  assert.equal(
    await page.locator('input[aria-label^="Mark option"]:checked').count(),
    2,
  );
  note(
    "nested discard confirmation and Esc preserve the edited multiple-answer question",
  );
  await click("Save and approve…");
  await page.waitForFunction(
    () => document.activeElement?.id === "authoring-questions-0-targetCefr",
  );
  await label("Target CEFR level").selectOption("B1");
  await field("questions.0.detailLabel").fill("Present perfect");
  for (const [i, key] of ["A", "B", "C", "D", "E"].entries())
    await label(`Option ${key} text`).fill(
      [
        "I have lived here since 2020.",
        "She has already finished her homework.",
        "He go to school every day.",
        "They is learning English.",
        "We are enjoy English classes.",
      ][i],
    );
  await label("Answer explanation").fill(
    "A and B correctly use have or has with a past participle.",
  );
  await click("Save and approve…");
  assert.equal(await page.getByRole("dialog").count(), 2);
  assert.equal(
    await page
      .getByRole("button", { name: "Save and approve", exact: true })
      .isDisabled(),
    true,
  );
  const above = await evaluate(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const r = dialog.getBoundingClientRect();
    return dialog.contains(
      document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
    );
  });
  assert.ok(above);
  await page.keyboard.press("Escape");
  note(
    "review validates and focuses fields; its portal stays above the editor and needs acknowledgement",
  );
  await evaluate(() => {
    const h = window.catalogTest;
    h.originalSave = h.store.saveQuestionDraft;
    h.store.saveQuestionDraft = async () => {
      throw new Error("Synthetic UI failure");
    };
  });
  await click("Save draft");
  await page.getByRole("alert").filter({ hasText: "Could not save" }).waitFor();
  assert.match(await label("Question").inputValue(), /present perfect/);
  await evaluate(() => {
    const h = window.catalogTest;
    h.calls = 0;
    h.store.saveQuestionDraft = async (...args) => {
      h.calls++;
      await new Promise((resolve) => setTimeout(resolve, 500));
      return h.originalSave(...args);
    };
    const button = [...document.querySelectorAll("button")].find(
      (b) => b.innerText === "Save draft",
    );
    button.click();
    button.click();
  });
  assert.equal(await evaluate(() => window.catalogTest.calls), 1);
  assert.ok(await label("Question").isDisabled());
  await page.getByRole("dialog").waitFor({ state: "detached" });
  const savedQuestion = await evaluate(() =>
    window.catalogTest.store
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .find(
        (e) =>
          e.entryKind === "question" &&
          e.item.prompt.startsWith("Choose all sentences"),
      ),
  );
  assert.equal(savedQuestion.item.options.length, 5);
  assert.deepEqual(
    savedQuestion.item.options
      .filter((o) => o.isCorrect)
      .map((o) => o.optionKey),
    ["A", "B"],
  );
  assert.equal(savedQuestion.item.detailLabel, "Present perfect");
  assert.equal(savedQuestion.item.contentHash, null);
  note(
    "failed save retains content; rapid duplicate saves perform one operation and preserve five options",
  );

  await page.getByRole("searchbox").fill("Garden");
  // Level filtering lives under a skill in the sidebar: choose Reading, then its B1 pill.
  await page.locator('[data-sidebar-skill="Reading"]').click();
  await page.locator('[data-sidebar-skill-cefr="Reading:B1"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-sidebar-skill-cefr="Reading:B1"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  await addContent("Create reading or listening set");
  await field("title").fill("Garden browser regression fixture");
  await label("Reading passage").fill(
    "Every Saturday, students meet at the garden behind the library. The workshop starts at half past seven. Volunteers bring water bottles. Tools are provided by the school. Students must register by Thursday.",
  );
  await openProperties();
  await field("questions.0.targetCefr").selectOption("A2");
  await field("questions.0.detailLabel").fill("Specific detail");
  await label("Question").fill("When does the workshop start?");
  assert.equal(await field("questions.0.targetCefr").inputValue(), "A2");
  await click("Add question");
  await openProperties();
  assert.equal(await field("questions.1.targetCefr").inputValue(), "A2");
  await field("questions.1.targetCefr").selectOption("C1");
  await label("Question").fill("What is the purpose of this notice?");
  await click("Move question 2 up");
  assert.equal(
    await label("Question").inputValue(),
    "What is the purpose of this notice?",
  );
  await click("Question 2");
  assert.equal(
    await label("Question").inputValue(),
    "When does the workshop start?",
  );
  await openProperties();
  assert.equal(await field("questions.1.targetCefr").inputValue(), "A2");
  await click("Duplicate");
  await click("Remove question");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  assert.equal(
    await page.getByRole("button", { name: "Question 3", exact: true }).count(),
    0,
  );
  note(
    "set defaults only affect new questions; reorder, duplication and deletion retain each question's values",
  );
  // The shared content type is a segmented radio group (it was a <select>).
  await page
    .getByRole("radiogroup", { name: "Shared content type", exact: true })
    .getByRole("radio", { name: "Listening", exact: true })
    .click();
  await click("Change content type");
  assert.equal(await page.locator("audio[src]").count(), 0);
  await openProperties();
  assert.equal(
    await field("questions.1.detailLabel").inputValue(),
    "Specific detail",
  );
  const n = 16000,
    wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + n * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(n * 2, 40);
  await label("Choose audio file").setInputFiles({
    name: "broken.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from("not audio"),
  });
  await page
    .getByRole("alert")
    .filter({ hasText: "browser could not read" })
    .first()
    .waitFor();
  await label("Choose audio file").setInputFiles({
    name: `long-audio-${"classroom-material-".repeat(7)}.wav`,
    mimeType: "audio/wav",
    buffer: wav,
  });
  await page.waitForFunction(
    () => document.querySelector("audio")?.duration === 1,
  );
  await label("Audio transcript").fill(
    "Welcome to the community garden workshop.",
  );
  await page.getByRole("tab", { name: "Preview", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('[role="tabpanel"]:not([hidden]) audio')
        ?.duration === 1,
  );
  assert.ok(
    await evaluate(async () => {
      const player = document.querySelector(
        '[role="tabpanel"]:not([hidden]) audio',
      );
      await player.play();
      const playing = !player.paused;
      player.pause();
      return playing;
    }),
  );
  await page.getByRole("tab", { name: "Edit content", exact: true }).click();
  assert.equal(
    await field("title").inputValue(),
    "Garden browser regression fixture",
  );
  note(
    "shared-skill change updates child questions; invalid audio errors and real one-second playback work in preview",
  );
  for (const language of ["en", "vi"]) {
    await page.evaluate(
      (lang) => window.catalogTest.changeLanguage(lang),
      language,
    );
    for (const [width, height] of [
      [1440, 900],
      [1366, 768],
      [1024, 900],
      [768, 1024],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await layout(`set-${language}-${width}`);
    }
  }
  assert.equal(
    await field("title").inputValue(),
    "Garden browser regression fixture",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  const independent = await evaluate(() => {
    const source = document.querySelector("[data-authoring-source]"),
      questions = document.querySelector("[data-authoring-question]");
    const previous = source.scrollTop;
    questions.scrollTop = questions.scrollHeight;
    return source.scrollTop === previous && questions.scrollTop > 0;
  });
  assert.ok(independent);
  await page.evaluate(() => window.catalogTest.changeLanguage("en"));
  await click("Save draft");
  await page.locator("[data-catalog-bank-search]").waitFor();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-sidebar-skill-cefr="Reading:B1"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  assert.equal(
    await page.locator("[data-catalog-bank-search]").inputValue(),
    "Garden",
  );
  assert.equal(await page.locator('[data-active-cefr-filter="B1"]').count(), 1);
  const savedSet = await evaluate(() =>
    window.catalogTest.store
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .find(
        (e) =>
          e.entryKind === "questionSet" &&
          e.set.title === "Garden browser regression fixture",
      ),
  );
  assert.equal(savedSet.set.questions.length, 2);
  assert.deepEqual(
    savedSet.set.questions.map((q) => q.targetCefr),
    ["C1", "A2"],
  );
  assert.equal(savedSet.set.stimulus.durationSeconds, 1);
  await page.evaluate(
    (id) =>
      window.catalogTest.router.navigate(
        `/coordinator/question-bank/sets/${id}?preview=1&bank=Practice`,
      ),
    savedSet.id,
  );
  await page.waitForFunction(
    () => document.querySelector("audio")?.duration === 1,
  );
  await field("title").fill("Unsaved edit");
  await page.evaluate(() => window.catalogTest.router.navigate("/coordinator"));
  await page
    .getByRole("dialog", { name: "Discard unsaved changes?", exact: true })
    .waitFor();
  await click("Keep editing");
  assert.equal(await field("title").inputValue(), "Unsaved edit");
  await click("Back to question bank");
  await click("Discard changes");
  note(
    "EN/VI layouts fit four viewport sizes; panes scroll independently; saved audio reopens and return filters survive",
  );
  await page.getByRole("button", { name: "Add content", exact: true }).click();
  await page
    .getByRole("menuitem", { name: "Add from document", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("menuitem", { name: "Import from file", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("menuitem", { name: "Add from document", exact: true })
      .count(),
    1,
  );
  await page.keyboard.press("Escape");
  note("document extraction and generation share one entry point");
  assert.deepEqual(catalogRequests, []);
  assert.deepEqual(errors, []);
  note(
    "all authoring tests use zero catalog API calls and produce no JavaScript page errors",
  );
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify({ checks, catalogRequests, errors }, null, 2),
  );
} catch (error) {
  await fs.writeFile(
    path.join(output, "failure.json"),
    JSON.stringify(
      {
        message: error.stack,
        checks,
        errors,
        catalogRequests,
        location: await page
          ?.evaluate(() => window.catalogTest?.router?.state?.location)
          .catch(() => null),
        fields: await page
          ?.evaluate(() =>
            [...document.querySelectorAll("select[aria-label]")].map((n) => ({
              label: n.getAttribute("aria-label"),
              value: n.value,
            })),
          )
          .catch(() => []),
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
