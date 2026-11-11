import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = path.join(root, "artifacts/catalog-live");
await fs.mkdir(out, { recursive: true });
const en = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/en.json"), "utf8"),
);
const vi = JSON.parse(
  await fs.readFile(path.join(root, "src/shared/i18n/locales/vi.json"), "utf8"),
);
const shell = `import React from'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';
import App from'/src/app/App.tsx';import AppToaster from'/src/components/ui/AppToaster.tsx';import{changeLanguage}from'/src/shared/i18n/config.ts';
import'/src/index.css';
const job=new URLSearchParams(window.location.search).get('job');
const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:999999,email:'catalog-live@example.invalid',fullName:'Catalog Integration Test',role:'Coordinator',status:'Active'}},restore:false})}],{initialEntries:[job?'/coordinator/question-bank/ai/job-'+job+'?bank=Placement':'/coordinator/question-bank?bank=Placement']});
window.liveTest={router,changeLanguage};createRoot(document.getElementById('root')).render(React.createElement(React.Fragment,null,React.createElement(RouterProvider,{router}),React.createElement(AppToaster)));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@catalog-live-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/catalog-live/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "catalog-live-test",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@catalog-live-test.js") return "\0catalog-live-test.js";
      },
      load(id) {
        if (id === "\0catalog-live-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith("/__catalog-live-test")) return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await server.transformIndexHtml("/__catalog-live-test", html),
          );
        });
      },
    },
  ],
});
const { catalogPreviewStore: fixtures } = await vite.ssrLoadModule(
  "/src/features/coordinator/assessments/preview/catalogPreviewStore.ts",
);
const sourceEntry = structuredClone(
  fixtures
    .getInitialEntriesSnapshot({ bankType: "Placement" })
    .find((e) => e.entryKind === "question" && e.item.skillCode === "Grammar"),
);
sourceEntry.id = "q-50001";
sourceEntry.item = {
  ...sourceEntry.item,
  id: 50001,
  skillAreaId: 1006,
  reviewStatus: "Draft",
  eligibilityStatus: "Unvalidated",
  sealedAt: null,
  updatedAt: "2026-11-06T00:00:00+00:00",
};
const summary = structuredClone(
  fixtures.getInitialTaxonomySnapshot("Placement"),
);
summary.skills.forEach((s) => (s.skillAreaId += 1000));
let entries = [sourceEntry],
  job = null,
  schemaUnavailable = false,
  savePayload = null;
const source = {
  id: 501,
  name: "grammar.txt",
  size: 120,
  extractionStatus: "Completed",
  warnings: [],
  segments: [
    {
      id: 2001,
      pageNumber: null,
      location: "Document text",
      text: "The present continuous describes temporary actions. Choose an appropriate tense to describe what is happening today.",
    },
  ],
};
const calls = [],
  errors = [],
  checks = [];
let browser,
  page,
  blockSecondDocument = false,
  continuedBatchQuery,
  reviewFailure = true,
  secondReviewFailure = false;
const note = (text) => {
  checks.push(text);
  console.log("PASS " + text);
};
const paged = (items) => ({
  items,
  totalCount: items.length,
  pageNumber: 1,
  pageSize: 20,
  totalPages: items.length ? 1 : 0,
  hasNextPage: false,
});
try {
  await vite.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_PATH ??
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem("helix.ui.language.v1"))
      localStorage.setItem("helix.ui.language.v1", "en");
  });
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      p = url.pathname,
      m = req.method();
    if (!p.startsWith("/api/") && !p.startsWith("/hubs/"))
      return route.continue();
    const send = (data, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: status === 204 ? undefined : JSON.stringify(data),
      });
    if (!p.includes("/QuestionCatalog/")) return send({}, 404);
    calls.push(m + " " + p);
    if (p.endsWith("/summary")) {
      if (schemaUnavailable)
        return send(
          {
            success: false,
            message: "Upgrade required",
            code: "CATALOG_SCHEMA_REQUIRED",
          },
          409,
        );
      return send({
        ...summary,
        bankType: p.includes("/Practice/") ? "Practice" : "Placement",
        totalItems: entries.length,
        approvedCount: entries.filter((e) => e.item.reviewStatus === "Approved")
          .length,
        draftCount: entries.filter((e) => e.item.reviewStatus === "Draft")
          .length,
      });
    }
    if (p.endsWith("/document-jobs") && m === "GET")
      return send(
        paged(
          job
            ? [
                {
                  id: job.id,
                  status: job.status,
                  mode: job.settings.mode,
                  updatedAt: "2026-11-06T00:00:00Z",
                },
              ]
            : [],
        ),
      );
    if (p.endsWith("/entries") && m === "GET") return send(paged(entries));
    if (p.endsWith("/questions") && m === "POST") {
      savePayload = req.postDataJSON();
      const next = {
        ...structuredClone(sourceEntry),
        id: "q-50002",
        item: {
          ...sourceEntry.item,
          ...savePayload,
          id: 50002,
          reviewStatus: "Draft",
          updatedAt: "2026-11-06T00:00:01+00:00",
        },
      };
      entries.push(next);
      return send({
        entryId: next.id,
        versionId: 50002,
        updatedAt: next.item.updatedAt,
      });
    }
    if (
      p.endsWith("/checks") &&
      secondReviewFailure &&
      p.includes("/q-60002/")
    ) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return send({
        id: 73,
        executionStatus: "Failed",
        contentFingerprint: "synthetic-check",
        findings: [],
        errorCode: "CATALOG_AI_RATE_LIMITED",
      });
    }
    if (p.endsWith("/checks") && reviewFailure) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return send({
        id: 71,
        executionStatus: "Failed",
        contentFingerprint: "synthetic-check",
        findings: [],
        errorCode: "CATALOG_AI_UNAVAILABLE",
      });
    }
    if (p.endsWith("/checks"))
      return send({
        id: 72,
        executionStatus: "Succeeded",
        contentFingerprint: "synthetic-check",
        errorCode: null,
        findings:
          blockSecondDocument && p.includes("/q-60002/")
            ? [
                {
                  code: "AI_AMBIGUOUS_QUESTION",
                  severity: "blocker",
                  message: "Synthetic ambiguous question",
                  field: "prompt",
                },
              ]
            : [
                {
                  code: "AI_EXPLANATION_UNSUPPORTED",
                  severity: "warning",
                  message: "Check the rule",
                  evidence:
                    "Synthetic evidence: verify this grammar rule before approval.",
                  field: "explanation",
                },
              ],
      });
    if (p.endsWith("/approve")) {
      const entry = entries.find((e) => p.includes(`/entries/${e.id}/`));
      entry.item.reviewStatus = "Approved";
      entry.item.eligibilityStatus = "Eligible";
      return send({
        entryId: entry.id,
        versionId: entry.item.id,
        updatedAt: entry.item.updatedAt,
      });
    }
    if (p.includes("/entries/q-") && m === "GET") {
      const entry = entries.find((e) => p.endsWith("/" + e.id));
      return entry ? send(entry) : send({ message: "Removed entry" }, 404);
    }
    if (p.includes("/entries/q-") && m === "DELETE") {
      entries = entries.filter((e) => !p.endsWith("/" + e.id));
      return send(null, 204);
    }
    if (p.endsWith("/documents") && m === "POST") return send(source);
    if (p.endsWith("/document-jobs") && m === "POST") {
      job = {
        id: 11,
        bankType: "Placement",
        status: "Queued",
        errorCode: null,
        leaseUntil: null,
        settings: req.postDataJSON(),
        sources: [source],
        manifest: {
          model: "synthetic-test",
          promptVersion: "test-v1",
          partial: false,
          proposals: [],
        },
      };
      return send(job);
    }
    if (p.endsWith("/document-jobs/11/run")) {
      if (url.searchParams.has("expectedCompletedBatches")) {
        continuedBatchQuery = url.searchParams.get("expectedCompletedBatches");
        const next = structuredClone(job.manifest.proposals[0]);
        next.proposal.id = "p2";
        next.proposal.question.prompt =
          "Question from the remaining source section.";
        next.proposal.references = [
          { segmentId: 2002, quote: "The next source section." },
        ];
        next.savedEntryId = null;
        job.manifest.proposals.push(next);
        Object.assign(job.manifest, {
          processedSegments: 2,
          totalSegments: 2,
          completedBatches: 2,
          hasMoreSources: false,
        });
        return send(job);
      }
      job.status = "Review";
      job.manifest.proposals = [
        {
          proposal: {
            id: "p1",
            entryKind: "question",
            question: {
              ...sourceEntry.item,
              id: null,
              supersedesVersionId: null,
              expectedUpdatedAt: null,
              originKind: "AI",
              prompt: "Generated draft from the selected source.",
              bankType: "Placement",
            },
            set: null,
            references: [
              {
                segmentId: 2001,
                quote: "The present continuous describes temporary actions.",
              },
            ],
            warnings: [],
          },
          savedEntryId: null,
        },
      ];
      return send(job);
    }
    if (p.endsWith("/document-jobs/11")) return send(job);
    const discarded = p.match(/\/proposals\/(p\d+)$/);
    if (discarded && m === "DELETE") {
      job.manifest.proposals.find(
        (item) => item.proposal.id === discarded[1],
      ).discarded = true;
      return send(null, 204);
    }
    const proposalMatch = p.match(/\/proposals\/p(\d+)\/draft$/);
    if (proposalMatch) {
      const number = Number(proposalMatch[1]);
      const payload = req.postDataJSON().question;
      const entry = {
        entryKind: "question",
        id: "q-" + (60000 + number),
        item: {
          ...sourceEntry.item,
          ...payload,
          id: 60000 + number,
          contentJobId: 11,
          reviewStatus: "Draft",
          originKind: "AI",
          updatedAt: "2026-11-06T00:00:02Z",
        },
      };
      entries = entries.filter((item) => item.id !== entry.id);
      entries.push(entry);
      job.manifest.proposals.find(
        (item) => item.proposal.id === "p" + number,
      ).savedEntryId = entry.id;
      return send(entry);
    }
    return send({ message: "Unhandled isolated test endpoint" }, 404);
  });
  page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(60000);
  const url = `http://127.0.0.1:${vite.httpServer.address().port}/__catalog-live-test`;
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator('[data-catalog-entry="q-50001"]').waitFor();
  assert.equal(
    await page
      .getByText(en.assessments.authoring.previewNotice, { exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("button", {
      name: en.assessments.catalog.actions.addQuestion,
      exact: true,
    })
    .click();
  await page
    .locator('[data-field="questions.0.prompt"]')
    .fill("A newly authored question using server skill IDs.");
  await page
    .getByRole("button", {
      name: en.assessments.authoring.saveDraft,
      exact: true,
    })
    .click();
  await page.locator('[data-catalog-entry="q-50002"]').waitFor();
  assert.equal(savePayload.skillAreaId, 1006);
  note(
    "default route uses the real API contract and server-provided skill IDs; no prototype notice or mock fallback",
  );
  const row = page.locator('[data-catalog-entry="q-50001"]');
  await row
    .getByRole("button", {
      name: en.assessments.catalog.actions.approveItem,
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByText(
      en.assessments.reviewCheck.progress
        .replace("{{completed, number}}", "0")
        .replace("{{total, number}}", "1"),
    )
    .waitFor();
  assert.equal(
    await dialog
      .getByRole("button", {
        name: en.assessments.reviewCheck.checkingButton,
        exact: true,
      })
      .isDisabled(),
    true,
  );
  await dialog
    .getByText(en.assessments.reviewCheck.failedTitle, { exact: true })
    .waitFor();
  await dialog
    .getByText(en.assessments.live.errors.CATALOG_AI_UNAVAILABLE, {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await dialog
      .getByRole("button", {
        name: en.assessments.authoring.reviewEditBlocked,
        exact: true,
      })
      .count(),
    0,
  );
  assert.equal(await dialog.getByRole("button").last().isDisabled(), true);
  await page.screenshot({ path: path.join(out, "ai-check-outage-en.png") });
  await page.evaluate(() => window.liveTest.changeLanguage("vi"));
  await dialog
    .getByText(vi.assessments.live.errors.CATALOG_AI_UNAVAILABLE, {
      exact: true,
    })
    .waitFor();
  await page.screenshot({ path: path.join(out, "ai-check-outage-vi.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  );
  await page.screenshot({
    path: path.join(out, "ai-check-outage-mobile-vi.png"),
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.liveTest.changeLanguage("en"));
  reviewFailure = false;
  await dialog
    .getByRole("button", {
      name: en.assessments.reviewCheck.retry,
      exact: true,
    })
    .click();
  note(
    "unfinished checks cannot be approved and provider outages show a retry action without asking to edit content",
  );
  await dialog
    .getByText(
      "Synthetic evidence: verify this grammar rule before approval.",
      { exact: true },
    )
    .waitFor();
  await dialog.getByRole("checkbox").last().check();
  assert.ok(await dialog.getByRole("button").last().isDisabled());
  await dialog
    .locator("textarea")
    .fill("Verified the rule and corrected its explanation.");
  await dialog.getByRole("button").last().click();
  await dialog.waitFor({ state: "detached" });
  note(
    "approval displays AI findings/evidence and requires a recorded decision for warnings",
  );
  await row
    .getByRole("button", { name: en.common.actions.delete, exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button").last().click();
  await row.waitFor({ state: "detached" });
  note("approved content has the same simple delete action as drafts");
  await page
    .getByRole("button", {
      name: en.assessments.live.addFromDocument,
      exact: true,
    })
    .click();
  await page.locator("[data-ai-workspace]").waitFor();
  assert.equal(await page.locator('aside input[type="checkbox"]').count(), 0);
  assert.equal(await page.getByRole("radio").count(), 0);
  await page.getByLabel(en.assessments.aiWorkspace.chooseFile).setInputFiles({
    name: "grammar.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(source.segments[0].text),
  });
  await page
    .getByRole("button", {
      name: new RegExp(en.assessments.live.generateMode),
    })
    .waitFor();
  assert.equal(
    await page
      .getByRole("combobox", { name: en.assessments.aiWorkspace.levels })
      .count(),
    0,
  );
  assert.equal(
    await page.getByLabel(en.assessments.live.autoClassifyLabel).isChecked(),
    false,
  );
  const readingChip = page.getByRole("button", {
    name: en.assessments.aiWorkspace.skillReading,
    exact: true,
  });
  assert.equal(await readingChip.isDisabled(), false);
  await page.getByLabel(en.assessments.live.autoClassifyLabel).check();
  assert.equal(await readingChip.isDisabled(), true);
  await page.getByLabel(en.assessments.live.autoClassifyLabel).uncheck();
  assert.equal(await readingChip.isDisabled(), false);
  assert.equal(
    await page.getByText(en.assessments.live.modeHintExtract).count(),
    0,
  );
  await page
    .getByRole("spinbutton", {
      name: en.assessments.live.requestedQuestions,
    })
    .fill("0");
  await page
    .getByRole("button", {
      name: en.assessments.live.documentGenerate,
      exact: true,
    })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: en.assessments.live.documentSettingsInvalid })
    .waitFor();
  assert.equal(
    calls.filter(
      (call) => call === "POST /api/QuestionCatalog/Placement/document-jobs",
    ).length,
    0,
  );
  await page
    .getByRole("spinbutton", {
      name: en.assessments.live.requestedQuestions,
    })
    .fill("10");
  await page
    .getByRole("button", {
      name: en.assessments.aiWorkspace.retry,
      exact: true,
    })
    .evaluate((button) => {
      button.click();
      button.click();
    });
  await page.locator("[data-ai-proposal]").waitFor();
  assert.equal(
    calls.filter(
      (call) => call === "POST /api/QuestionCatalog/Placement/document-jobs",
    ).length,
    1,
  );
  assert.equal(
    await page
      .getByRole("button", {
        name: en.assessments.documentFlow.checkAndApprove,
        exact: true,
      })
      .count(),
    1,
  );
  assert.equal(job.settings.autoClassify, false);
  assert.deepEqual(job.settings.skills, ["Grammar", "Vocabulary", "Reading"]);
  assert.equal(job.settings.levels.length, 7);
  await page
    .locator("[data-ai-proposal]")
    .getByRole("button", { name: /grammar.txt/ })
    .click();
  await page.locator("[data-source-segment]:focus").waitFor();
  note(
    "document upload keeps the Coordinator's own skill and level selection; result cards open exact source evidence",
  );
  await page.locator('[data-ai-proposal] input[type="checkbox"]').check();
  await page
    .getByRole("button", {
      name: en.assessments.aiWorkspace.saveDrafts,
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () =>
      document.body.textContent.includes("Saved as draft") ||
      document
        .querySelector("[data-ai-proposal]")
        ?.textContent.includes("Saved"),
  );
  assert.equal(job.manifest.proposals[0].savedEntryId, "q-60001");
  reviewFailure = true;
  await page.locator("[data-ai-proposal]").locator("[data-ai-approve]").click();
  await page
    .locator("[data-ai-proposal]")
    .getByText(en.assessments.reviewCheck.failedTitle, { exact: true })
    .waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(
    await page
      .locator("[data-ai-proposal]")
      .getByRole("button", {
        name: en.assessments.live.errors.CATALOG_AI_UNAVAILABLE,
        exact: true,
      })
      .count(),
    0,
  );
  await page
    .locator("[data-ai-proposal]")
    .getByText(en.assessments.reviewCheck.retryApprove, { exact: true })
    .waitFor();
  reviewFailure = false;
  await page.locator("[data-ai-proposal]").locator("[data-ai-approve]").click();
  note(
    "per-question approval distinguishes provider outages from editable content errors and offers retry",
  );
  await page
    .getByRole("dialog")
    .getByText(
      "Synthetic evidence: verify this grammar rule before approval.",
      { exact: true },
    )
    .waitFor();
  await page.getByRole("dialog").getByRole("checkbox").last().check();
  assert.ok(
    await page.getByRole("dialog").getByRole("button").last().isDisabled(),
  );
  await page
    .getByRole("dialog")
    .locator("textarea")
    .fill("Source and explanation checked in the document workspace.");
  await page.getByRole("dialog").getByRole("button").last().click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.locator("[data-ai-review-complete]").waitFor();
  assert.equal(await page.locator("[data-ai-proposal]").count(), 0);
  note(
    "approved document results leave the waiting queue after recording warning evidence and a required review note",
  );
  await page.goto(url + "?job=11");
  await page.locator("[data-ai-review-complete]").waitFor();
  note(
    "a fresh page restores the persisted approval and shows completion without repeating approved proposals",
  );
  await page.evaluate(() => window.liveTest.changeLanguage("vi"));
  await page
    .getByRole("heading", {
      name: vi.assessments.live.addFromDocument,
      exact: true,
    })
    .waitFor();
  await page
    .getByText(vi.assessments.reviewQueue.complete, { exact: true })
    .waitFor();
  await page.screenshot({
    path: path.join(out, "document-workspace-vi.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const hideSources = page.getByRole("button", {
    name: vi.assessments.aiWorkspace.hideSources,
    exact: true,
  });
  if (await hideSources.isVisible()) await hideSources.click();
  await page.locator("[data-ai-review-complete]").waitFor({ state: "visible" });
  await page.screenshot({
    path: path.join(out, "document-workspace-mobile-vi.png"),
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  entries = entries.filter((entry) => entry.id !== "q-60001");
  await page.goto(url + "?job=11");
  await page.locator("[data-ai-proposal]").waitFor();
  const savesBefore = calls.filter((call) =>
    call.endsWith("/proposals/p1/draft"),
  ).length;
  await page.locator('[data-ai-proposal] input[type="checkbox"]').check();
  await page
    .getByRole("button", {
      name: vi.assessments.aiWorkspace.saveDrafts,
      exact: true,
    })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: vi.assessments.live.errors.CATALOG_SAVED_ENTRY_REMOVED })
    .waitFor();
  assert.equal(
    calls.filter((call) => call.endsWith("/proposals/p1/draft")).length,
    savesBefore,
  );
  note(
    "a removed saved proposal has an actionable message and cannot be recreated by retrying Save",
  );

  job.status = "Failed";
  job.errorCode = "CATALOG_AI_NOT_CONFIGURED";
  job.manifest.proposals = [];
  job.manifest.partial = true;
  for (const [language, copy] of [
    ["en", en],
    ["vi", vi],
  ]) {
    await page.evaluate(
      (language) => window.liveTest.changeLanguage(language),
      language,
    );
    await page.goto(url + "?job=11");
    await page
      .getByRole("alert")
      .filter({
        hasText: copy.assessments.live.errors.CATALOG_AI_NOT_CONFIGURED,
      })
      .waitFor();
    assert.equal(await page.getByText(/0\s*\/\s*10/).count(), 0);
  }
  note(
    "AI configuration failures use EN/VI connection guidance and never display a misleading 0/10 filtered result",
  );

  await page.evaluate(() => window.liveTest.changeLanguage("en"));
  entries[0].item.reviewStatus = "Approved";
  await page.goto(url);
  await page
    .locator('[data-catalog-entry] input[type="checkbox"]')
    .first()
    .check();
  await page
    .getByRole("button", {
      name: en.assessments.live.removeSelected.replace(
        "{{count, number}}",
        "1",
      ),
      exact: true,
    })
    .waitFor();
  note(
    "bulk deletion calls approved content selected items rather than drafts",
  );
  source.segments.push({
    id: 2002,
    pageNumber: null,
    location: "Next section",
    text: "The next source section.",
  });
  const initialProposal = {
    proposal: {
      id: "p1",
      entryKind: "question",
      question: {
        ...structuredClone(sourceEntry.item),
        prompt: "Original question before continuing.",
        id: null,
        originKind: "AI",
      },
      set: null,
      references: [{ segmentId: 2001, quote: source.segments[0].text }],
      warnings: [],
    },
    savedEntryId: null,
  };
  job.status = "Review";
  job.errorCode = null;
  Object.assign(job.manifest, {
    proposals: [initialProposal],
    processedSegments: 1,
    totalSegments: 2,
    completedBatches: 1,
    hasMoreSources: true,
  });
  await page.goto(url + "?job=11");
  const firstProposal = page.locator('[data-ai-proposal="p1"]');
  await firstProposal
    .getByRole("button", {
      name: en.assessments.documentFlow.editProposal,
      exact: true,
    })
    .click();
  await page
    .locator('[data-field="questions.0.prompt"]')
    .fill("Coordinator edit before processing the remaining source.");
  await page
    .getByRole("button", {
      name: en.assessments.aiWorkspace.backToResults,
      exact: true,
    })
    .click();
  await firstProposal.getByRole("checkbox").check();
  await page
    .getByRole("button", {
      name: en.assessments.documentFlow.continue,
      exact: true,
    })
    .click();
  await page.locator('[data-ai-proposal="p2"]').waitFor();
  await firstProposal
    .getByText("Coordinator edit before processing the remaining source.", {
      exact: true,
    })
    .waitFor();
  assert.ok(await firstProposal.getByRole("checkbox").isChecked());
  assert.equal(continuedBatchQuery, "1");
  assert.equal(
    await page
      .getByRole("button", {
        name: en.assessments.documentFlow.continue,
        exact: true,
      })
      .count(),
    0,
  );
  note(
    "processing remaining source sections appends results and retains edits and selection",
  );
  blockSecondDocument = true;
  secondReviewFailure = true;
  await page.locator('[data-ai-proposal="p2"]').getByRole("checkbox").check();
  await page
    .getByRole("button", {
      name: en.assessments.documentFlow.checkAndApprove,
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByText(en.assessments.live.errors.CATALOG_AI_RATE_LIMITED, {
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: en.assessments.reviewCheck.retry,
      exact: true,
    })
    .waitFor();
  const successfulChecksBeforeRetry = calls.filter(
    (call) =>
      call === "POST /api/QuestionCatalog/Placement/entries/q-60001/checks",
  ).length;
  secondReviewFailure = false;
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: en.assessments.reviewCheck.retry,
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByText(en.assessments.live.findings.AI_AMBIGUOUS_QUESTION, {
      exact: true,
    })
    .waitFor();
  assert.equal(
    calls.filter(
      (call) =>
        call === "POST /api/QuestionCatalog/Placement/entries/q-60001/checks",
    ).length,
    successfulChecksBeforeRetry,
  );
  note(
    "retrying a mixed batch preserves successful AI checks and only rechecks interrupted items",
  );
  await page.getByRole("dialog").getByRole("checkbox").first().uncheck();
  await page.getByRole("dialog").getByRole("checkbox").last().check();
  await page
    .getByRole("dialog")
    .locator("textarea")
    .fill(
      "Checked the supported question; the other question remains blocked.",
    );
  await page.getByRole("dialog").getByRole("button").last().click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await firstProposal.getByText("Approved", { exact: true }).waitFor();
  await page
    .locator('[data-ai-proposal="p2"]')
    .getByText("Draft", { exact: true })
    .waitFor();
  await page
    .locator('[data-ai-proposal="p2"]')
    .getByText(en.assessments.live.findings.AI_AMBIGUOUS_QUESTION, {
      exact: true,
    })
    .waitFor();
  note(
    "mixed approval completes valid items and leaves blocked drafts with visible reasons",
  );
  await page
    .locator('[data-ai-proposal="p2"]')
    .getByRole("button", { name: /Remove proposal/ })
    .click();
  await page.getByRole("dialog").getByRole("button").last().click();
  await page.locator('[data-ai-proposal="p2"]').waitFor({ state: "detached" });
  await page.goto(url + "?job=11");
  await page.locator("[data-ai-review-complete]").waitFor();
  assert.equal(await page.locator('[data-ai-proposal="p1"]').count(), 0);
  assert.equal(await page.locator('[data-ai-proposal="p2"]').count(), 0);
  assert.ok(entries.some((entry) => entry.id === "q-60002"));
  note(
    "discarded proposals stay removed after reload while their saved bank entries remain available",
  );
  await page.evaluate(() => window.liveTest.changeLanguage("vi"));
  schemaUnavailable = true;
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("alert")
    .filter({ hasText: vi.assessments.live.errors.CATALOG_SCHEMA_REQUIRED })
    .waitFor();
  assert.equal(await page.locator("[data-catalog-entry]").count(), 0);
  note(
    "schema errors show an unavailable state without sample questions or false zero results",
  );
  assert.deepEqual(errors, []);
  await fs.writeFile(
    path.join(out, "results.json"),
    JSON.stringify({ checks, calls, errors }, null, 2),
  );
} catch (error) {
  await page
    ?.screenshot({ path: path.join(out, "failure.png"), fullPage: true })
    .catch(() => {});
  await fs.writeFile(
    path.join(out, "failure.json"),
    JSON.stringify({ message: error.stack, checks, calls, errors }, null, 2),
  );
  throw error;
} finally {
  await browser?.close();
  await vite.close();
}
