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
const patchObjectives = (nodes) =>
  nodes.forEach((n) => {
    n.skillAreaId += 1000;
    if (n.children) patchObjectives(n.children);
  });
patchObjectives(summary.objectives);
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
let browser, page;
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
    if (p.endsWith("/checks"))
      return send({
        id: 72,
        executionStatus: "Succeeded",
        contentFingerprint: "synthetic-check",
        errorCode: null,
        findings: [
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
    if (p.endsWith("/proposals/p1/draft")) {
      const payload = req.postDataJSON().question;
      const entry = {
        entryKind: "question",
        id: "q-60001",
        item: {
          ...sourceEntry.item,
          ...payload,
          id: 60001,
          contentJobId: 11,
          reviewStatus: "Draft",
          originKind: "AI",
          updatedAt: "2026-11-06T00:00:02Z",
        },
      };
      entries.push(entry);
      job.manifest.proposals[0].savedEntryId = entry.id;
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
  await page
    .getByRole("button", {
      name: en.assessments.aiWorkspace.addSource,
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles({
      name: "grammar.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(source.segments[0].text),
    });
  await page.getByRole("dialog").waitFor({ state: "detached" });
  for (const skill of ["Grammar", "Vocabulary", "Reading", "Listening"]) {
    await page
      .getByRole("button", {
        name: en.assessments.aiWorkspace[`skill${skill}`],
        exact: true,
      })
      .click();
  }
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
    .getByRole("button", {
      name: en.assessments.aiWorkspace.skillGrammar,
      exact: true,
    })
    .click();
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
        name: en.assessments.aiWorkspace.approveSelected,
        exact: true,
      })
      .count(),
    0,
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
  await page.goto(url + "?job=11");
  await page.locator("[data-ai-proposal]").waitFor();
  note(
    "document upload/generation/save are API calls; a fresh page restores the persisted job and generated drafts",
  );
  await page.evaluate(() => window.liveTest.changeLanguage("vi"));
  await page
    .getByRole("heading", {
      name: vi.assessments.live.addFromDocument,
      exact: true,
    })
    .waitFor();
  await page.screenshot({
    path: path.join(out, "document-workspace-vi.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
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
