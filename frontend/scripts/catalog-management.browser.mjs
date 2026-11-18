import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/catalog-management");
await fs.mkdir(output, { recursive: true });
const shell = `
import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';
import App from '/src/app/App.tsx';
import{catalogPreviewStore as store}from'/src/features/coordinator/assessments/preview/catalogPreviewStore.ts';
import{blankQuestion,createEditorDraft,questionPayload,setPayload}from'/src/features/coordinator/assessments/editor/catalogEditorModel.ts';
import{changeLanguage,translate}from'/src/shared/i18n/config.ts';
import'@fontsource/inter/400.css';import'@fontsource/inter/500.css';import'@fontsource/inter/600.css';import'@fontsource/inter/700.css';import'/src/index.css';
function validQuestion(skill='Grammar'){
 const q=blankQuestion('Practice',skill,'B1');
 q.prompt='Which sentence describes this temporary arrangement correctly?';
 q.options.forEach((option,index)=>{option.content=['meet','are meeting','met','have met'][index];option.isCorrect=index===1});
 q.explanation.rationale='The arrangement is temporary, so the present continuous describes it.';
 return q;
}
const blank=await store.saveQuestionDraft(questionPayload(blankQuestion('Practice','Grammar')));
const source=await store.saveQuestionDraft(questionPayload(validQuestion()),{fastApprove:true});
const successorDraft=createEditorDraft('question','Practice',source);successorDraft.questions[0].prompt='Unfinished successor: which sentence describes this temporary arrangement correctly?';
const successor=await store.saveQuestionDraft(questionPayload(successorDraft.questions[0]));
function reading(title,questionCount=1){
 const d=createEditorDraft('questionSet','Practice',null,'Reading');d.title=title;
 d.text='The school library opens at eight in the morning. Students can borrow books after registering at the main desk. The weekly reading club meets on Friday afternoon in the quiet study room.';
 d.questions=Array.from({length:questionCount},()=>validQuestion('Reading'));return setPayload(d);
}
const archived=await store.saveQuestionSetDraft(reading('Archived reading fixture: library timetable',1),{fastApprove:true});
await store.archiveEntry('Practice',archived.id);
const mixed=await store.saveQuestionSetDraft(reading('Mixed-objective reading fixture: library information',2));
const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:999999,email:'catalog-ui@example.invalid',fullName:'Catalog UI Test',role:'Coordinator',status:'Active'}},restore:false})}],{initialEntries:['/coordinator/question-bank?preview=1&bank=Practice']});
window.catalogTest={store,router,changeLanguage,translate,fixtures:{blank,source,successor,archived,mixed}};
createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@catalog-management-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/catalog-management/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "isolated-catalog-management",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@catalog-management-test.js")
          return "\0catalog-management-test.js";
      },
      load(id) {
        if (id === "\0catalog-management-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__catalog-management-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await server.transformIndexHtml("/__catalog-management-test", html),
          );
        });
      },
    },
  ],
});
const checks = [],
  errors = [],
  catalogRequests = [];
let browser, page;
const note = (message) => {
  checks.push(message);
  console.log("PASS " + message);
};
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
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  const tr = (key, params = {}) =>
    page.evaluate(
      ({ key, params }) => window.catalogTest.translate(key, params),
      { key, params },
    );
  const navigate = (target) =>
    page.evaluate(
      (target) =>
        window.catalogTest.router.navigate(target, { flushSync: true }),
      target,
    );
  const row = (id) => page.locator(`[data-catalog-entry="${id}"]`);
  const field = (name) => page.locator(`[data-field="${name}"]`);
  const currentView = () =>
    page.evaluate(() =>
      new URLSearchParams(window.catalogTest.router.state.location.search).get(
        "view",
      ),
    );
  await page.goto(
    `http://127.0.0.1:${vite.httpServer.address().port}/__catalog-management-test`,
  );
  await page.locator("[data-catalog-entry]").first().waitFor();
  const fixtures = await page.evaluate(() => window.catalogTest.fixtures);

  // Levels are chosen under a skill in the sidebar. Start on Reading / A2 so the same-task click below changes the level.
  await page.locator('[data-sidebar-skill="Reading"]').click();
  await page.locator('[data-sidebar-skill-cefr="Reading:A2"]').click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-sidebar-skill-cefr="Reading:A2"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  // Open the add menu first, then dispatch the three real DOM events in one task: no wait may mask a URL race.
  await page
    .getByRole("button", {
      name: await tr("assessments:catalog.actions.addContent"),
      exact: true,
    })
    .click();
  await page.getByRole("menuitem").first().waitFor();
  await page.evaluate(() => {
    const input = document.querySelector("[data-catalog-bank-search]");
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(input, "Rapid return fixture");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector('[data-sidebar-skill-cefr="Reading:B1"]').click();
    [...document.querySelectorAll('[role="menuitem"]')]
      .find(
        (item) =>
          item.textContent.trim() ===
          window.catalogTest.translate(
            "assessments:catalog.actions.addStimulusSet",
          ),
      )
      .click();
  });
  await field("title").waitFor();
  const rapidEditorLocation = await page.evaluate(
    () => window.catalogTest.router.state.location,
  );
  assert.equal(
    new URLSearchParams(rapidEditorLocation.search).get("cefr"),
    "B1",
  );
  assert.equal(
    new URLSearchParams(rapidEditorLocation.state.returnTo.split("?")[1]).get(
      "cefr",
    ),
    "B1",
  );
  await page.locator("[data-authoring-close]").click();
  await page.locator("[data-catalog-bank-search]").waitFor();
  assert.equal(
    await page
      .locator('[data-sidebar-skill-cefr="Reading:B1"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page.locator("[data-catalog-bank-search]").inputValue(),
    "Rapid return fixture",
  );
  note(
    "Same-task search, CEFR change and open-editor events preserve the latest filters on return",
  );

  for (const language of ["en", "vi"]) {
    await page.evaluate(
      (language) => window.catalogTest.changeLanguage(language),
      language,
    );
    await navigate(
      "/coordinator/question-bank?preview=1&bank=Practice&view=archived",
    );
    await row(fixtures.archived.id).waitFor();
    await page
      .getByRole("combobox", {
        name: new RegExp("^" + (await tr("assessments:directory.contentType"))),
      })
      .selectOption("reading");
    await row(fixtures.archived.id).waitFor();
    assert.equal(await currentView(), "archived");
    const visibleIds = await page
      .locator("[data-catalog-entry]")
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.catalogEntry));
    assert.ok(visibleIds.includes(fixtures.archived.id));
    assert.ok(!visibleIds.includes(fixtures.mixed.id));
    await row(fixtures.archived.id)
      .getByRole("button", {
        name: await tr("assessments:reviewFlow.newDraft"),
        exact: true,
      })
      .click();
    await field("title").waitFor();
    assert.equal(
      await field("title").inputValue(),
      fixtures.archived.set.title,
    );
    assert.equal(
      await field("text").inputValue(),
      fixtures.archived.set.stimulus.text,
    );
    assert.equal(
      await page
        .getByText(await tr("assessments:authoring.setNotFound"), {
          exact: true,
        })
        .count(),
      0,
    );
    if (language === "en")
      await page.screenshot({
        path: path.join(output, "archived-set-editor.png"),
      });
    await page.locator("[data-authoring-close]").click();
    await row(fixtures.archived.id).waitFor();
    assert.equal(await currentView(), "archived");
    note(
      `${language}: archived Reading remains filtered and opens a successor editor with its source passage`,
    );

    await navigate(
      "/coordinator/question-bank?preview=1&bank=Practice&view=needsReview",
    );
    await page
      .getByRole("combobox", {
        name: new RegExp("^" + (await tr("assessments:directory.contentType"))),
      })
      .selectOption("reading");
    await row(fixtures.mixed.id).waitFor();
    assert.equal(await currentView(), "needsReview");
    await page
      .getByRole("heading", {
        name: await tr("assessments:catalog.coverageBanner.bankOverview"),
        exact: true,
      })
      .waitFor();
    await page
      .getByText(
        await tr("assessments:catalog.coverageBanner.bankOverviewHint"),
        { exact: true },
      )
      .waitFor();
    note(
      `${language}: Drafts plus Reading preserves the selected view and labels whole-bank statistics explicitly`,
    );

    const code = "Q-" + String(fixtures.blank.item.questionId).padStart(5, "0");
    await navigate(
      "/coordinator/question-bank?preview=1&bank=Practice&view=needsReview&q=" +
        encodeURIComponent(code),
    );
    const blankRow = row(fixtures.blank.id);
    await blankRow.waitFor();
    assert.equal(
      await blankRow
        .getByRole("button", {
          name: await tr("assessments:catalog.actions.approveItem"),
          exact: true,
        })
        .isDisabled(),
      true,
    );
    await blankRow.getByRole("checkbox").check();
    await page
      .getByRole("button", {
        name: await tr("assessments:catalog.actions.fastApproveSelected", {
          count: 1,
        }),
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog", {
      name: await tr("assessments:authoring.approveTitle"),
      exact: true,
    });
    await dialog.waitFor();
    await dialog
      .getByText(
        await tr("assessments:authoring.reviewCounts", {
          ready: 0,
          warnings: 0,
          blocked: 1,
        }),
        { exact: true },
      )
      .waitFor();
    await dialog
      .getByText(await tr("assessments:catalog.linter.promptRequired"), {
        exact: true,
      })
      .waitFor();
    // With nothing approvable the confirm button explains itself instead of reading "Approve 0 items".
    const notReady = dialog.getByRole("button", {
      name: await tr("assessments:reviewCheck.notReadyButton"),
      exact: true,
    });
    await notReady.waitFor();
    assert.equal(await notReady.isDisabled(), true);
    if (language === "en")
      await page.screenshot({
        path: path.join(output, "blocked-approval.png"),
      });
    await dialog
      .getByRole("button", {
        name: await tr("assessments:authoring.reviewEditBlocked"),
        exact: true,
      })
      .click();
    await field("questions.0.prompt").waitFor();
    assert.equal(await field("questions.0.prompt").inputValue(), "");
    assert.equal(
      await page
        .getByRole("dialog", {
          name: await tr("assessments:authoring.approveTitle"),
          exact: true,
        })
        .count(),
      0,
    );
    await page.locator("[data-authoring-close]").click();
    await blankRow.waitFor();
    const blankStatus = await page.evaluate(
      (id) =>
        window.catalogTest.store.getEntryById("Practice", id).item.reviewStatus,
      fixtures.blank.id,
    );
    assert.equal(blankStatus, "Draft");
    note(
      `${language}: blocked draft cannot be approved; confirmation shows fresh reasons and opens that draft for correction`,
    );
  }

  await page.evaluate(() => window.catalogTest.changeLanguage("en"));
  const sourceCode =
    "Q-" + String(fixtures.source.item.questionId).padStart(5, "0");
  await navigate(
    "/coordinator/question-bank?preview=1&bank=Practice&status=Approved&q=" +
      encodeURIComponent(sourceCode),
  );
  await row(fixtures.source.id).waitFor();
  await row(fixtures.source.id)
    .getByRole("button", {
      name: await tr("assessments:reviewFlow.newDraft"),
      exact: true,
    })
    .click();
  await field("questions.0.prompt").waitFor();
  assert.equal(
    await field("questions.0.prompt").inputValue(),
    fixtures.successor.item.prompt,
  );
  await page
    .locator("form footer")
    .getByRole("button", {
      name: await tr("assessments:authoring.saveDraft"),
      exact: true,
    })
    .click();
  await row(fixtures.source.id).waitFor();
  const siblings = await page.evaluate(
    (family) =>
      window.catalogTest.store
        .getInitialEntriesSnapshot({ bankType: "Practice" })
        .filter(
          (entry) =>
            entry.entryKind === "question" && entry.item.questionId === family,
        ),
    fixtures.source.item.questionId,
  );
  assert.equal(siblings.length, 2);
  assert.deepEqual(
    siblings.map((entry) => entry.item.versionNumber).sort(),
    [1, 2],
  );
  assert.equal(
    siblings.find((entry) => entry.item.reviewStatus === "Draft").id,
    fixtures.successor.id,
  );
  note(
    "Creating a version from an approved row resumes its existing unfinished draft without adding a sibling version",
  );

  await navigate(
    "/coordinator/question-bank?preview=1&bank=Practice&skill=Reading",
  );
  await row(fixtures.mixed.id).waitFor();
  const reading = await page.evaluate(() =>
    window.catalogTest.store
      .getInitialTaxonomySnapshot("Practice")
      .skills.find((skill) => skill.skillCode === "Reading"),
  );
  assert.ok(reading.stimulusSetCount >= 1);
  assert.ok(reading.totalCount >= reading.stimulusSetCount);
  await page
    .getByText(
      await tr("assessments:catalog.coverageBanner.stimulusSetsCount", {
        count: reading.stimulusSetCount,
      }),
      { exact: true },
    )
    .waitFor();
  await page.screenshot({
    path: path.join(output, "distinct-reading-sets.png"),
  });
  note("Reading overview shows unique set counts and Skill + CEFR breakdown");
  assert.deepEqual(errors, []);
  assert.deepEqual(catalogRequests, []);
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify({ checks, errors, catalogRequests }, null, 2),
  );
} catch (error) {
  await page
    ?.screenshot({ path: path.join(output, "failure.png") })
    .catch(() => {});
  await fs.writeFile(
    path.join(output, "failure.json"),
    JSON.stringify(
      {
        message: error.stack,
        checks,
        errors,
        catalogRequests,
        location: await page
          ?.evaluate(() => window.catalogTest?.router?.state.location)
          .catch(() => null),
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
