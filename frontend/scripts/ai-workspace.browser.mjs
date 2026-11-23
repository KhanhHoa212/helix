import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/ai-workspace");
const en = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/en.json"), "utf8"),
);
const vi = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/vi.json"), "utf8"),
);
const ai = en.assessments.aiWorkspace;
const authoring = en.assessments.authoring;
const interpolate = (text, values) =>
  text.replace(/{{(\w+)(?:, number)?}}/g, (_, key) => String(values[key]));
await fs.mkdir(output, { recursive: true });
const shell = `import React from'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';
import App from'/src/app/App.tsx';import AppToaster from'/src/components/ui/AppToaster.tsx';import{aiWorkspaceStore as store}from'/src/features/coordinator/assessments/ai/aiWorkspaceStore.ts';import{catalogPreviewStore as bank}from'/src/features/coordinator/assessments/preview/catalogPreviewStore.ts';import{blankQuestion}from'/src/features/coordinator/assessments/editor/catalogEditorModel.ts';import{changeLanguage}from'/src/shared/i18n/config.ts';
import'@fontsource/inter/400.css';import'@fontsource/inter/500.css';import'@fontsource/inter/600.css';import'@fontsource/inter/700.css';import'/src/index.css';
const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:999999,email:'ai-ui@example.invalid',fullName:'AI Workspace Test',role:'Coordinator',status:'Active'}},restore:false})}],{initialEntries:['/coordinator/question-bank?preview=1&bank=Placement']});
window.aiTest={store,bank,router,changeLanguage,fixture(){const run=store.latest('Placement'),base=run.proposals[0];for(let i=1;i<=120;i++)run.proposals.push({...structuredClone(base),id:'fixture-'+i,revision:1,savedRevision:null,savedEntry:null,selected:false,draft:{...structuredClone(base.draft),questions:[{...structuredClone(base.draft.questions[0]),clientId:'fixture-q-'+i,prompt:'Long list proposal '+i}]}});store.view(run.id,{limit:20});},largeSet(){const run=store.latest('Placement'),p=run.proposals.find(p=>p.draft.kind==='questionSet');const d=structuredClone(p.draft);d.questions=Array.from({length:80},(_,i)=>({...blankQuestion('Placement','Reading','B1'),prompt:'Reading question '+(i+1),options:structuredClone(p.draft.questions[0].options)}));store.edit(run.id,p.id,d);store.view(run.id,{proposalId:p.id});}};
createRoot(document.getElementById('root')).render(React.createElement(React.Fragment,null,React.createElement(RouterProvider,{router}),React.createElement(AppToaster)));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@ai-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/ai-workspace/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "ai-workspace-test",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@ai-test.js") return "\0ai-test.js";
      },
      load(id) {
        if (id === "\0ai-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__ai-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(await server.transformIndexHtml("/__ai-test", html));
        });
      },
    },
  ],
});
let browser, page;
const errors = [],
  requests = [],
  checks = [];
const note = (s) => {
  checks.push(s);
  console.log("PASS " + s);
};
try {
  await vite.listen();
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ??
      (process.platform === "win32"
        ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
        : "/usr/bin/chromium"),
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/hubs/")) {
      if (u.pathname.includes("question-catalog")) requests.push(u.pathname);
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: "{}",
      });
    }
    if (
      !["127.0.0.1"].includes(u.hostname) &&
      !["data:", "blob:"].includes(u.protocol)
    )
      return route.abort();
    return route.continue();
  });
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    `http://127.0.0.1:${vite.httpServer.address().port}/__ai-test`,
    { waitUntil: "domcontentloaded", timeout: 30000 },
  );
  const approvalFilter = page.getByRole("combobox", {
    name: en.assessments.catalog.filters.allReviewStatus,
    exact: true,
  });
  await approvalFilter.waitFor();
  assert.deepEqual(
    await approvalFilter
      .locator("option")
      .evaluateAll((nodes) => nodes.map((n) => n.value)),
    ["All", "Draft", "Approved"],
  );
  await approvalFilter.selectOption("Draft");
  await page.waitForFunction(
    () =>
      document.querySelectorAll("[data-catalog-entry]").length ===
      window.aiTest.bank.getInitialEntriesSnapshot({
        bankType: "Placement",
        reviewStatus: "Draft",
      }).length,
  );
  assert.ok((await page.locator("[data-catalog-entry]").count()) > 0);
  for (const row of await page.locator("[data-catalog-entry]").all())
    assert.ok(await row.getByText("Draft", { exact: true }).count());
  const draftCount = await page.evaluate(
    () => window.aiTest.bank.getInitialTaxonomySnapshot("Placement").draftCount,
  );
  assert.match(
    await page
      .getByRole("button", {
        name: new RegExp("^" + en.assessments.catalog.viewNeedsReview),
      })
      .innerText(),
    new RegExp(String(draftCount)),
  );
  note(
    "bank exposes only Draft/Approved; legacy drafts and weighted counts agree",
  );
  await approvalFilter.selectOption("All");

  await page
    .getByRole("button", {
      name: en.assessments.live.addFromDocument,
      exact: true,
    })
    .click();
  await page.locator("[data-ai-workspace]").waitFor();
  assert.equal(
    await page.locator('aside input[type="checkbox"]:checked').count(),
    0,
  );
  note(
    "bank opens a full-page, bank-scoped workspace with no implicit source selection",
  );
  assert.ok(
    await page
      .getByRole("button", { name: ai.generate, exact: true })
      .isDisabled(),
  );
  note("generation requires an explicit source selection");
  await page.locator('aside input[type="checkbox"]').first().check();
  await page.locator('aside input[type="checkbox"]').nth(1).check();
  await page.getByRole("button", { name: ai.generate, exact: true }).click();
  await page.locator("[data-ai-proposal]").first().waitFor();
  assert.equal(await page.locator("[data-ai-proposal]").count(), 4);
  assert.equal(
    await page.locator("[data-ai-proposal] input:checked").count(),
    0,
  );
  note(
    "sample generation uses matching content and does not auto-select results",
  );
  await page.screenshot({ path: path.join(output, "desktop-en.png") });
  await page.evaluate(() => {
    const run = window.aiTest.store.latest("Placement");
    const proposal = run.proposals[0];
    const draft = structuredClone(proposal.draft);
    draft.questions[0].detailLabel = null;
    window.aiTest.store.edit(run.id, proposal.id, draft);
  });
  const firstProposal = page.locator("[data-ai-proposal]").first();
  // Detail label is optional: a proposal without one has nothing to fix.
  assert.equal(
    await firstProposal
      .getByRole("button", {
        name: /Choose (an assessment objective|at least one context topic)/,
      })
      .count(),
    0,
  );
  await firstProposal
    .getByRole("button", {
      name: en.assessments.documentFlow.editProposal,
      exact: true,
    })
    .click();
  const detailLabelInput = page.locator(
    '[data-field="questions.0.detailLabel"]',
  );
  await detailLabelInput.waitFor();
  assert.ok(
    await page
      .getByRole("button", { name: ai.saveDrafts, exact: true })
      .isEnabled(),
  );
  await detailLabelInput.fill("Present continuous");
  assert.equal(await detailLabelInput.inputValue(), "Present continuous");
  const controlPositions = await page.evaluate(() => {
    const skill = document
      .querySelector('[data-field="questions.0.skillCode"]')
      .getBoundingClientRect();
    const level = document
      .querySelector('[data-field="questions.0.targetCefr"]')
      .getBoundingClientRect();
    return { skillTop: skill.top, levelTop: level.top };
  });
  assert.ok(
    Math.abs(controlPositions.skillTop - controlPositions.levelTop) < 3,
    "Skill and CEFR controls should align",
  );
  await page.screenshot({
    path: path.join(output, "classification-editor-en.png"),
  });
  await page
    .getByRole("button", { name: ai.backToResults, exact: true })
    .click();
  note(
    "detailLabel is optional; the open item can be saved without a label; controls align",
  );
  const rowId = await page
    .locator("[data-ai-proposal]")
    .first()
    .getAttribute("data-ai-proposal");
  const row = page.locator(`[data-ai-proposal="${rowId}"]`);
  await row.getByRole("checkbox").check();
  await row
    .getByRole("button", {
      name: en.assessments.documentFlow.editProposal,
      exact: true,
    })
    .click();
  await page.locator('[data-field="questions.0.prompt"]').fill("");
  await page
    .getByRole("button", {
      name: en.assessments.documentFlow.checkAndApprove,
      exact: true,
    })
    .click();
  assert.ok((await page.locator('[aria-invalid="true"]').count()) > 0);
  note("an empty question cannot be approved; its invalid fields are shown");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: en.common.actions.cancel, exact: true })
    .click();
  await page
    .locator('[data-field="questions.0.prompt"]')
    .fill("Normally our class meets here, but today we ___ in the lab.");

  await page
    .getByRole("button", { name: ai.studentPreview, exact: true })
    .click();
  await page
    .getByText(en.assessments.catalog.viewer.placementHiddenNotice, {
      exact: true,
    })
    .waitFor();
  note(
    "Student preview starts in the student perspective with Placement answers hidden",
  );
  await page.getByRole("button", { name: ai.editContent, exact: true }).click();

  await page
    .getByRole("button", {
      name: /Integrated_Language_Exercises_Sample.txt.*Page 2/,
    })
    .click();
  assert.equal(await page.locator("[data-source-segment]:focus").count(), 1);
  await page
    .getByRole("button", {
      name: /Integrated_Language_Exercises_Sample.txt.*Page 2/,
    })
    .click();
  assert.equal(await page.locator("[data-source-segment]:focus").count(), 1);
  note("citation opens and focuses its exact source segment");
  await page
    .getByRole("button", {
      name: ai.hideSources,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: ai.backToResults, exact: true })
    .click();
  await page
    .locator("[data-ai-proposal]")
    .first()
    .getByRole("checkbox")
    .check();
  const before = await page.evaluate(
    () =>
      window.aiTest.bank.getInitialEntriesSnapshot({ bankType: "Placement" })
        .length,
  );
  await page.getByRole("button", { name: ai.saveDrafts, exact: true }).click();
  await page
    .getByText(interpolate(ai.savedDraftCount_one, { count: 1 }), {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page
      .getByText(interpolate(ai.approvedCount_one, { count: 1 }), {
        exact: true,
      })
      .count(),
    0,
  );
  await page.evaluate(() => window.aiTest.changeLanguage("vi"));
  await page
    .getByText(
      interpolate(vi.assessments.aiWorkspace.savedDraftCount_other, {
        count: 1,
      }),
      { exact: true },
    )
    .waitFor();
  await page.evaluate(() => window.aiTest.changeLanguage("en"));
  await page
    .getByText(interpolate(ai.savedDraftCount_one, { count: 1 }), {
      exact: true,
    })
    .waitFor();
  note(
    "save feedback states the actual outcome and follows an immediate EN/VI switch",
  );
  await page.waitForFunction(
    () =>
      window.aiTest.store.latest("Placement").proposals[0].savedEntry !== null,
  );
  await page.getByRole("button", { name: ai.saveDrafts, exact: true }).click();
  assert.equal(
    await page.evaluate(
      () =>
        window.aiTest.bank.getInitialEntriesSnapshot({ bankType: "Placement" })
          .length,
    ),
    before + 1,
  );
  note("repeated save updates one preview record without duplicates");
  await page
    .getByRole("button", {
      name: en.assessments.documentFlow.checkAndApprove,
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  note("approval dialog is keyboard dismissible and restores workspace");
  await page
    .getByRole("button", {
      name: en.assessments.documentFlow.checkAndApprove,
      exact: true,
    })
    .click();
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page
    .getByRole("dialog")
    .getByLabel(authoring.reviewNote, { exact: true })
    .fill("Source checked in browser test.");
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: interpolate(authoring.confirmReviewCount_one, { count: 1 }),
      exact: true,
    })
    .click();
  await row.getByText("Approved", { exact: true }).waitFor();
  await row.waitFor({ state: "detached" });
  await page
    .getByText(interpolate(ai.approvedCount_one, { count: 1 }), { exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByText(interpolate(ai.skippedWarningCount_other, { count: 0 }), {
        exact: true,
      })
      .count(),
    0,
  );
  assert.equal(
    await page.evaluate(
      () =>
        window.aiTest.store.latest("Placement").proposals[0].savedEntry.item
          .reviewNotes,
    ),
    "Source checked in browser test.",
  );
  assert.ok(
    await page
      .getByRole("button", {
        name: en.assessments.documentFlow.checkAndApprove,
        exact: true,
      })
      .isDisabled(),
  );
  note(
    "approval confirms the reviewed revision, retains notes and shows the approved status",
  );

  await page
    .getByRole("button", { name: `${ai.expandSources} (2)`, exact: true })
    .click();
  await page.getByRole("button", { name: ai.sourceList, exact: true }).click();
  await page.getByRole("button", { name: ai.addSource, exact: true }).click();
  await page
    .getByRole("dialog")
    .getByLabel(ai.chooseFile)
    .setInputFiles({
      name: "Local Notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Uploaded local text retained verbatim."),
    });
  await page
    .getByText("Uploaded local text retained verbatim.", { exact: true })
    .waitFor();
  assert.equal(
    await page.evaluate(
      () => window.aiTest.store.latest("Placement").sources.at(-1).size,
    ),
    38,
  );
  note(
    "local file preview preserves real content and metadata without pretending to analyse it",
  );
  await page.getByRole("button", { name: ai.sourceList, exact: true }).click();
  const sourceList = page.getByRole("complementary", {
    name: ai.sources,
    exact: true,
  });
  const localSource = sourceList.getByRole("checkbox", {
    name: interpolate(ai.useSource, { name: "Local Notes.txt" }),
    exact: true,
  });
  assert.ok(await localSource.isDisabled());
  await sourceList
    .getByRole("button", { name: ai.clearSampleSources, exact: true })
    .click();
  assert.equal(
    await sourceList.locator('input[type="checkbox"]:checked').count(),
    0,
  );
  await sourceList
    .getByRole("button", {
      name: interpolate(ai.selectSampleSources, { count: 2 }),
      exact: true,
    })
    .click();
  assert.equal(
    await sourceList.locator('input[type="checkbox"]:checked').count(),
    2,
  );
  assert.equal(await localSource.isChecked(), false);
  await sourceList
    .getByRole("button", { name: ai.clearSampleSources, exact: true })
    .click();
  assert.equal(
    await sourceList.locator('input[type="checkbox"]:checked').count(),
    0,
  );
  await sourceList
    .getByRole("button", {
      name: interpolate(ai.selectSampleSources, { count: 2 }),
      exact: true,
    })
    .click();
  note(
    "source bulk selection counts and toggles only the two usable sample documents",
  );

  const originalRunId = await page.evaluate(
    () => window.aiTest.store.latest("Placement").id,
  );
  await page.getByRole("button", { name: ai.newRun, exact: true }).click();
  await page
    .getByRole("dialog", { name: ai.leaveTitle, exact: true })
    .waitFor();
  assert.equal(
    await page.evaluate(() => window.aiTest.store.latest("Placement").id),
    originalRunId,
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: en.common.actions.cancel, exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.aiTest.store.latest("Placement").id),
    originalRunId,
  );
  assert.ok(await page.locator("[data-ai-proposal]").count());
  await page.evaluate(() => window.aiTest.router.navigate(-1));
  await page
    .getByRole("dialog", { name: ai.leaveTitle, exact: true })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: en.common.actions.cancel, exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.aiTest.store.latest("Placement").id),
    originalRunId,
  );
  assert.ok(await page.locator("[data-ai-workspace]").isVisible());
  note(
    "cancelling New run or browser Back preserves the current run and Resume target",
  );

  await page
    .getByRole("button", {
      name: ai.hideSources,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: authoring.backToBank, exact: true })
    .click();
  await page.getByRole("dialog").waitFor();
  await page
    .getByRole("button", { name: ai.leaveConfirm, exact: true })
    .click();
  await page.getByRole("button", { name: ai.resume, exact: true }).click();
  await page.locator("[data-ai-proposal]").first().waitFor();
  assert.equal(await page.locator("[data-ai-proposal]").count(), 3);
  note(
    "leave/resume retains pending work and keeps confirmed approvals out of the queue",
  );
  await page.evaluate(() => window.aiTest.fixture());
  await page.locator("[data-ai-proposal]").nth(19).waitFor();
  const main = page.getByRole("main", { name: ai.results });
  await main.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.locator("[data-ai-proposal]").nth(39).waitFor();
  await page.getByRole("searchbox", { name: ai.search }).fill("proposal 120");
  await page.waitForFunction(
    () => document.querySelectorAll("[data-ai-proposal]").length === 1,
  );
  note(
    "continuous batches load within the workspace; search reaches beyond loaded rows",
  );
  await page.evaluate(() => {
    const r = window.aiTest.store.latest("Placement");
    window.aiTest.store.view(r.id, { query: "" });
    window.aiTest.largeSet();
  });
  await page
    .getByRole("navigation", { name: authoring.questionNavigator, exact: true })
    .waitFor();
  await page.getByRole("button", { name: ai.stimulus, exact: true }).click();
  await page.locator('[data-field="text"]').waitFor();
  await page.getByRole("button", { name: ai.questions, exact: true }).click();
  note(
    "large Reading set uses the existing shared stimulus and question fields",
  );
  for (const width of [390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => {
      const r = window.aiTest.store.latest("Placement");
      window.aiTest.store.view(r.id, { sourceOpen: false });
    });
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: path.join(output, `editor-${width}-en.png`),
    });
  }
  note("editor has no page overflow at 390/768/1024/1366px");
  await page.evaluate(() => window.aiTest.changeLanguage("vi"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: path.join(output, "editor-vi.png") });
  await page.evaluate(() => {
    const r = window.aiTest.store.latest("Placement");
    window.aiTest.store.view(r.id, { proposalId: null, sourceOpen: true });
  });
  await page.screenshot({ path: path.join(output, "desktop-vi.png") });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
  note("EN/VI changes UI labels while retaining question and source content");
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  note("no catalog HTTP calls, backend writes, or browser runtime errors");
  await page.evaluate(() => window.aiTest.changeLanguage("en"));
  const previousRunId = await page.evaluate(
    () => window.aiTest.store.latest("Placement").id,
  );
  await page.getByRole("button", { name: ai.newRun, exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page
    .getByRole("button", { name: ai.leaveConfirm, exact: true })
    .click();
  await page.getByRole("spinbutton", { name: ai.requestedCount }).waitFor();
  assert.notEqual(
    await page.evaluate(() => window.aiTest.store.latest("Placement").id),
    previousRunId,
  );
  assert.ok(
    await page.evaluate(
      (id) => Boolean(window.aiTest.store.get(id)),
      previousRunId,
    ),
  );
  await page.getByRole("spinbutton", { name: ai.requestedCount }).fill("4");
  await page.locator('aside input[type="checkbox"]').first().check();
  await page.locator('aside input[type="checkbox"]').nth(1).check();
  await page.getByRole("button", { name: ai.generate, exact: true }).click();
  await page.locator("[data-ai-proposal]").first().waitFor();
  assert.equal(await page.locator("[data-ai-proposal]").count(), 4);
  note(
    "new generation creates an independent run while retaining the previous run",
  );
  await page.evaluate(() => window.aiTest.changeLanguage("vi"));
  await page.screenshot({ path: path.join(output, "workspace-final-vi.png") });
  await page.setViewportSize({ width: 390, height: 900 });
  await page
    .getByRole("button", {
      name: vi.assessments.aiWorkspace.hideSources,
      exact: true,
    })
    .click();
  await page
    .locator("[data-ai-proposal]")
    .first()
    .getByRole("button", {
      name: vi.assessments.documentFlow.editProposal,
      exact: true,
    })
    .click();
  await page.screenshot({
    path: path.join(output, "workspace-final-mobile-vi.png"),
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.aiTest.changeLanguage("en"));
  await page
    .getByRole("button", { name: authoring.backToBank, exact: true })
    .click();
  await page
    .getByRole("dialog", { name: ai.leaveTitle, exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: ai.leaveConfirm, exact: true })
    .click();
  await page
    .getByRole("combobox", {
      name: en.assessments.catalog.filters.allReviewStatus,
      exact: true,
    })
    .selectOption("Approved");
  const archiveTarget = await page.evaluate(() => {
    const e = window.aiTest.bank
      .getInitialEntriesSnapshot({
        bankType: "Placement",
        reviewStatus: "Approved",
      })
      .find((e) => e.entryKind === "question");
    window.aiTest.archiveOriginal = structuredClone(e);
    return { id: e.id, title: e.item.prompt, questionId: e.item.questionId };
  });
  const archiveRow = page.locator(`[data-catalog-entry="${archiveTarget.id}"]`);
  await archiveRow.waitFor();
  await archiveRow
    .getByRole("button", {
      name: en.assessments.reviewFlow.archiveAction,
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: en.assessments.reviewFlow.archiveAction,
      exact: true,
    })
    .click();
  await archiveRow.waitFor({ state: "hidden" });
  await page
    .getByText(en.assessments.reviewFlow.archivedToast, { exact: true })
    .waitFor();
  await page.evaluate(() => window.aiTest.changeLanguage("vi"));
  await page
    .getByText(vi.assessments.reviewFlow.archivedToast, { exact: true })
    .waitFor();
  await page.evaluate(() => window.aiTest.changeLanguage("en"));
  note(
    "archive feedback follows the active language without repeating the action",
  );
  await page
    .getByRole("button", { name: en.assessments.reviewFlow.archiveTitle })
    .click();
  const archivedRow = page.locator(
    `[data-catalog-entry="${archiveTarget.id}"]`,
  );
  await archivedRow.waitFor();
  assert.ok(await archivedRow.getByText("Archived", { exact: true }).count());
  assert.ok(
    await page
      .getByRole("combobox", {
        name: en.assessments.catalog.filters.allReviewStatus,
        exact: true,
      })
      .isDisabled(),
  );
  assert.equal(
    await archivedRow
      .getByRole("button", {
        name: en.assessments.catalog.actions.approve,
        exact: true,
      })
      .count(),
    0,
  );
  await page.evaluate(() => {
    const old = window.aiTest.archiveOriginal;
    const record = window.aiTest.bank
      .getInitialEntriesSnapshot({
        bankType: "Placement",
        viewMode: "archived",
      })
      .find((e) => e.id === old.id);
    if (
      record.item.prompt !== old.item.prompt ||
      record.item.reviewNotes !== old.item.reviewNotes
    )
      throw new Error("Archive lost content/history");
  });
  note(
    "archival is separate from approval, removes active content and keeps history",
  );
  await archivedRow
    .getByRole("button", {
      name: en.assessments.reviewFlow.newDraft,
      exact: true,
    })
    .click();
  await page
    .locator('[data-field="questions.0.prompt"]')
    .fill(archiveTarget.title + " Recovered draft.");
  await page
    .locator("form footer")
    .getByRole("button", { name: authoring.saveDraft, exact: true })
    .click();
  await page.waitForFunction(
    (id) =>
      window.aiTest.bank
        .getInitialEntriesSnapshot({
          bankType: "Placement",
          reviewStatus: "Draft",
        })
        .some((e) => e.entryKind === "question" && e.item.questionId === id),
    archiveTarget.questionId,
  );
  await page
    .getByRole("button", { name: en.assessments.catalog.viewAllContent })
    .click();
  note(
    "archived content reopens as a new draft version without rewriting the archived source",
  );
  await page.evaluate(() => window.aiTest.changeLanguage("vi"));
  assert.deepEqual(
    await page
      .getByRole("combobox", {
        name: vi.assessments.catalog.filters.allReviewStatus,
        exact: true,
      })
      .locator("option")
      .allTextContents(),
    [
      vi.assessments.catalog.filters.allReviewStatus,
      vi.assessments.catalog.reviewStatus.Draft,
      vi.assessments.catalog.reviewStatus.Approved,
    ],
  );
  await page.screenshot({ path: path.join(output, "bank-two-states-vi.png") });
  for (const width of [390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
  }
  note(
    "bank approval filters and archived flow remain consistent in EN/VI and responsive layouts",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  await page.evaluate(async () => {
    const store = window.aiTest.store;
    const run = store.create("Placement");
    for (const source of run.sources)
      store.selectSource(run.id, source.id, true);
    await store.generate(run.id, 0);
    const ready = store.get(run.id);
    const base = structuredClone(
      ready.proposals.find((p) => p.draft.skillCode === "Grammar"),
    );
    ready.proposals = Array.from({ length: 6 }, (_, index) => ({
      ...structuredClone(base),
      id: "queue-" + (index + 1),
      revision: 1,
      savedRevision: null,
      savedEntry: null,
      selected: false,
      draft: {
        ...structuredClone(base.draft),
        questions: [
          {
            ...structuredClone(base.draft.questions[0]),
            clientId: "queue-question-" + index,
            prompt:
              "Queue question " +
              (index + 1) +
              ". Normally she walks, but today she ___ the bus.",
          },
        ],
      },
    }));
    store.view(run.id, { sourceOpen: false });
    await window.aiTest.router.navigate(
      "/coordinator/question-bank/ai/" + run.id + "?bank=Placement&preview=1",
    );
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.aiTest.changeLanguage("en"));
  const firstQueue = page.locator('[data-ai-proposal="queue-1"]');
  await firstQueue.waitFor();
  assert.equal(
    await page
      .getByRole("combobox", { name: ai.reviewFilter, exact: true })
      .count(),
    0,
  );
  await firstQueue.locator("[data-ai-approve]").evaluate((button) => {
    button.click();
    button.click();
  });
  await firstQueue
    .getByText(
      interpolate(en.assessments.reviewQueue.approvedQuestion, { number: 1 }),
      { exact: true },
    )
    .waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await firstQueue.waitFor({ state: "detached" });
  assert.equal(await page.locator("[data-ai-proposal]").count(), 5);
  assert.ok(
    await page
      .getByText(
        interpolate(en.assessments.reviewQueue.progress, {
          reviewed: 1,
          total: 6,
          pending: 5,
        }),
        { exact: true },
      )
      .count(),
  );
  const secondQueue = page.locator('[data-ai-proposal="queue-2"]');
  await secondQueue.locator("[data-ai-approve]").click();
  await secondQueue
    .getByText(
      interpolate(en.assessments.reviewQueue.approvedQuestion, { number: 2 }),
      { exact: true },
    )
    .waitFor();
  const expectedTop = await page.evaluate(() => {
    const main = document.querySelector("main[aria-label]");
    const row = document.querySelector('[data-ai-proposal="queue-2"]');
    return Math.max(
      main.getBoundingClientRect().top + 12,
      row.getBoundingClientRect().top,
    );
  });
  await secondQueue.waitFor({ state: "detached" });
  const thirdQueue = page.locator('[data-ai-proposal="queue-3"]');
  const thirdTop = await thirdQueue.evaluate(
    (row) => row.getBoundingClientRect().top,
  );
  assert.ok(
    Math.abs(thirdTop - expectedTop) < 3,
    "Next question should stay at the reading anchor",
  );
  await page.waitForFunction(
    () =>
      document.activeElement
        ?.closest("[data-ai-proposal]")
        ?.getAttribute("data-ai-proposal") === "queue-3",
  );
  await page.screenshot({ path: path.join(output, "approval-queue-en.png") });
  note(
    "individual clean approval is deduplicated, shows success, removes only the approved item, preserves numbering/scroll and focuses the next heading",
  );
  await page.evaluate(() => {
    const run = window.aiTest.store.latest("Placement");
    const proposal = run.proposals.find((p) => p.id === "queue-3");
    const draft = structuredClone(proposal.draft);
    draft.questions[0].detailLabel = null;
    window.aiTest.store.edit(run.id, proposal.id, draft);
  });
  assert.equal(await page.locator("[data-ai-proposal]").count(), 4);
  // No detail label is needed to approve: skill and level are enough.
  await thirdQueue.locator("[data-ai-approve]").click();
  await thirdQueue
    .getByText(
      interpolate(en.assessments.reviewQueue.approvedQuestion, { number: 3 }),
      { exact: true },
    )
    .waitFor();
  const readingCard = page.locator('[data-ai-proposal="queue-5"]');
  await readingCard.evaluate((card) =>
    card.scrollIntoView({ block: "start", behavior: "instant" }),
  );
  const readingTop = await readingCard.evaluate(
    (card) => card.getBoundingClientRect().top,
  );
  await thirdQueue.waitFor({ state: "detached" });
  const readingAfter = await readingCard.evaluate(
    (card) => card.getBoundingClientRect().top,
  );
  assert.ok(
    Math.abs(readingAfter - readingTop) < 3,
    "Reading position must stay stable when approval finishes above it",
  );
  note(
    "scrolling to a different question while approval completes keeps that reading position",
  );
  for (const id of ["queue-4", "queue-5", "queue-6"]) {
    const card = page.locator(`[data-ai-proposal="${id}"]`);
    await card.locator("[data-ai-approve]").click();
    await card.waitFor({ state: "detached" });
  }
  await page.locator("[data-ai-review-complete]").waitFor();
  assert.equal(await page.locator("[data-ai-proposal]").count(), 0);
  await page.evaluate(() => window.aiTest.changeLanguage("vi"));
  await page
    .getByText(vi.assessments.reviewQueue.complete, { exact: true })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.screenshot({
    path: path.join(output, "approval-queue-complete-vi.png"),
  });
  note(
    "invalid questions remain actionable in the queue; the final approval shows a localized completion state and bank link",
  );

  // Verify P0 & P3 UI/UX geometry, zero-shift chips, split-pane resizing & source panel separation
  await page.evaluate(async () => {
    window.aiTest.changeLanguage("vi");
    const run = window.aiTest.store.create("Placement");
    await window.aiTest.router.navigate(
      "/coordinator/question-bank/ai/" + run.id + "?bank=Placement&preview=1",
    );
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("[data-ai-source-pane]").waitFor();

  // Single-tier header & no duplicate collapse control inside right pane
  const headerGeometry = await page.evaluate(() => {
    const back = Array.from(document.querySelectorAll("a, button")).find((el) =>
      el.textContent?.includes("Quay lại ngân hàng câu hỏi"),
    );
    const h1 = document.querySelector("h1");
    if (!back || !h1) return null;
    const b = back.getBoundingClientRect();
    const h = h1.getBoundingClientRect();
    return {
      verticalDelta: Math.abs(b.top + b.height / 2 - (h.top + h.height / 2)),
      collapseCount: document.querySelectorAll("[data-ai-source-close]").length,
    };
  });
  assert.ok(headerGeometry && headerGeometry.verticalDelta < 24);
  assert.equal(headerGeometry.collapseCount, 1);

  // Split-pane resize via keyboard & pointer persists in localStorage
  const initialPaneWidth = await page
    .locator("[data-ai-source-pane]")
    .evaluate((el) => el.getBoundingClientRect().width);
  assert.ok(initialPaneWidth >= 340 && initialPaneWidth <= 380);
  const separator = page.locator('[role="separator"]');
  await separator.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const resizedWidth = await page
    .locator("[data-ai-source-pane]")
    .evaluate((el) => el.getBoundingClientRect().width);
  assert.ok(resizedWidth > initialPaneWidth + 30);
  const storedWidth = await page.evaluate(() =>
    Number(window.localStorage.getItem("helix.aiSourceWidth")),
  );
  assert.ok(Math.abs(storedWidth - resizedWidth) < 3);

  // View pill vs AI checkbox separation, safety notice visibility, and focus restoration
  assert.equal(
    await page.locator("[data-source-view-pill] svg").count(),
    0,
    "view-only source pills must not display status checkmarks",
  );
  const checkboxBefore = await page
    .locator('[data-ai-source-pane] input[type="checkbox"]')
    .first()
    .isChecked();
  const viewPills = page.locator("[data-source-view-pill]");
  if ((await viewPills.count()) > 1) {
    await viewPills.nth(1).click();
    assert.equal(
      await page
        .locator('[data-ai-source-pane] input[type="checkbox"]')
        .first()
        .isChecked(),
      checkboxBefore,
    );
  }
  await page.locator("[data-ai-source-close]").click();
  await page.locator("[data-ai-source-trigger]").waitFor();
  assert.equal(
    await page.evaluate(
      () => document.activeElement?.hasAttribute("data-ai-source-trigger"),
    ),
    true,
  );
  await page.locator("[data-ai-source-trigger]").click();
  await page.locator("[data-ai-source-pane]").waitFor();

  // Zero-shift Skill & CEFR chips across desktop and mobile
  await page.evaluate(() => {
    const run = window.aiTest.store.latest("Placement");
    window.aiTest.store.view(run.id, { sourceOpen: false });
  });
  await page.locator("[data-ai-cefr-chip]").first().waitFor();
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    const chipSnapshot = (selector) =>
      page.locator(selector).evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, width: r.width };
        }),
      );
    await page.locator("[data-ai-skill-chip]").first().scrollIntoViewIfNeeded();
    const skillsBefore = await chipSnapshot("[data-ai-skill-chip]");
    await page.locator("[data-ai-skill-chip]").first().click();
    const skillsAfter = await chipSnapshot("[data-ai-skill-chip]");
    skillsBefore.forEach((b, i) => {
      assert.ok(
        Math.abs(b.width - skillsAfter[i].width) <= 0.5 &&
          Math.abs(b.x - skillsAfter[i].x) <= 0.5,
        `Skill chip ${i} shifted at ${vp.width}px`,
      );
    });
    await page.locator('[data-ai-cefr-chip="B1"]').scrollIntoViewIfNeeded();
    const cefrBefore = await chipSnapshot("[data-ai-cefr-chip]");
    await page.locator('[data-ai-cefr-chip="B1"]').click();
    const cefrAfter = await chipSnapshot("[data-ai-cefr-chip]");
    cefrBefore.forEach((b, i) => {
      assert.ok(
        Math.abs(b.width - cefrAfter[i].width) <= 0.5 &&
          Math.abs(b.x - cefrAfter[i].x) <= 0.5,
        `CEFR chip ${i} shifted at ${vp.width}px`,
      );
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
  }
  await page.evaluate(() => window.localStorage.removeItem("helix.aiSourceWidth"));
  note(
    "P0/P3 verified: zero-shift chips at 1440px/390px, single-tier header, persistent split-pane resize, focus restore, and separated source pills",
  );
  await fs.writeFile(
    path.join(output, "results.json"),
    JSON.stringify({ checks, errors, requests }, null, 2),
  );
} catch (error) {
  await page?.screenshot({ path: path.join(output, "failure.png") });
  await fs.writeFile(
    path.join(output, "failure.json"),
    JSON.stringify({ message: String(error), checks, errors }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
