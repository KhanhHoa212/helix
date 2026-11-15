import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "artifacts/placement-results");
await fs.mkdir(output, { recursive: true });
const shell = `import React from 'react';import{createRoot}from'react-dom/client';import{createMemoryRouter,RouterProvider}from'react-router-dom';import App from'/src/app/App.tsx';import{changeLanguage,translate}from'/src/shared/i18n/config.ts';import'@fontsource/inter/400.css';import'@fontsource/inter/600.css';import'/src/index.css';const router=createMemoryRouter([{path:'*',element:React.createElement(App,{initialSession:{user:{id:999999,email:'placement-test@example.invalid',fullName:'Placement UI Test',role:'Coordinator',status:'Active'}},restore:false})}],{initialEntries:['/coordinator/assessments/results']});window.placementTest={changeLanguage,translate,router};createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));`;
const html =
  '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@placement-results-test.js"></script></body></html>';
const vite = await createServer({
  root,
  cacheDir: "artifacts/placement-results/.vite",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "placement-results-isolated",
      enforce: "pre",
      resolveId(id) {
        if (id === "/@placement-results-test.js")
          return "\0placement-results-test.js";
      },
      load(id) {
        if (id === "\0placement-results-test.js") return shell;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/__placement-results-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await server.transformIndexHtml("/__placement-results-test", html),
          );
        });
      },
    },
  ],
});
const skills = {
  1: { Earned: 3, Max: 4, Percent: 75 },
  2: { Earned: 2, Max: 4, Percent: 50 },
  3: { Earned: 0, Max: 4, Percent: 0 },
  4: { Earned: 0, Max: 0, Percent: 0 },
};
const rows = Array.from({ length: 16 }, (_, i) => ({
  studentId: 101 + i,
  fullName: i === 0 ? "Alice Tran" : "Student " + (i + 1),
  email: `learner${i + 1}@example.invalid`,
  status:
    i === 1 || i === 12 || i === 13
      ? "InProgress"
      : i >= 14
        ? "NotStarted"
        : "Completed",
  hasResult: i < 12,
  attemptId: i < 12 ? 201 + i : i < 14 ? 201 + i : null,
  assessmentId: 1,
  assessmentTitle:
    "Original English placement assessment · School & Campus Life",
  percent: i === 0 ? 0 : i < 12 ? 80 : null,
  totalScore: i === 0 ? 0 : i < 12 ? 8 : null,
  maxScore: i < 12 ? 10 : null,
  cefrLevel: i < 12 ? "B1" : null,
  skillScores: i < 12 ? JSON.stringify(skills) : null,
  testedAt: i < 12 ? "2026-11-04T18:30:00Z" : null,
  startedAt: i < 14 ? "2026-11-04T18:00:00Z" : null,
  programId: (i % 2) + 1,
}));
let mode = "normal",
  skillError = false,
  detailError = false,
  browser,
  page;
const requests = [],
  errors = [],
  checks = [];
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
    timezoneId: "America/Los_Angeles",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.setItem("helix.ui.language.v1", "en"),
  );
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/hubs/")) {
      requests.push(url.pathname + url.search);
      if (url.pathname === "/api/programs")
        return reply(route, {
          items: [
            { id: 1, name: "Hope English 2026" },
            {
              id: 2,
              name: "A long authored program title to check filter width without expanding the page",
            },
          ],
          pageNumber: 1,
          pageSize: 100,
          totalCount: 2,
          totalPages: 1,
        });
      if (url.pathname === "/api/skillareas")
        return skillError
          ? reply(route, { message: "Skill names unavailable" }, 500)
          : reply(route, [
              { id: 1, name: "Grammar" },
              { id: 2, name: "Vocabulary" },
              { id: 3, name: "Reading" },
              { id: 4, name: "Listening" },
            ]);
      if (url.pathname === "/api/assessments/placement-overview") {
        if (mode === "error")
          return reply(
            route,
            { message: "Temporary placement service error" },
            500,
          );
        const q = url.searchParams,
          search = (q.get("search") ?? "").toLowerCase();
        const scope =
          mode === "empty"
            ? []
            : rows.filter(
                (r) =>
                  (!q.has("programId") ||
                    r.programId === Number(q.get("programId"))) &&
                  `${r.fullName} ${r.email}`.toLowerCase().includes(search),
              );
        const scored = scope.filter((r) => r.hasResult);
        const summary = {
          totalStudents: scope.length,
          resultCount: scored.length,
          inProgressCount: scope.filter((r) => r.status === "InProgress")
            .length,
          completedCount: scope.filter((r) => r.status === "Completed").length,
          notStartedCount: scope.filter((r) => r.status === "NotStarted")
            .length,
          expiredCount: 0,
          averagePercent: scored.length
            ? scored.reduce((n, r) => n + r.percent, 0) / scored.length
            : null,
        };
        const filtered = scope.filter(
          (r) =>
            (!q.has("hasResult") ||
              r.hasResult === (q.get("hasResult") === "true")) &&
            (!q.has("status") || r.status === q.get("status")),
        );
        const pageNumber = Number(q.get("pageNumber") ?? 1),
          pageSize = Number(q.get("pageSize") ?? 10);
        return reply(route, {
          items: filtered.slice(
            (pageNumber - 1) * pageSize,
            pageNumber * pageSize,
          ),
          summary,
          pageNumber,
          pageSize,
          totalCount: filtered.length,
          totalPages: Math.ceil(filtered.length / pageSize),
        });
      }
      const student = Number(url.pathname.match(/students\/(\d+)/)?.[1]);
      const row = rows.find((r) => r.studentId === student);
      if (url.pathname.endsWith("/placement-history") && row)
        return reply(route, [
          {
            ...row,
            totalScore: row.totalScore,
            maxScore: 10,
            attemptId: row.attemptId,
            testedAt: row.testedAt,
          },
          {
            ...row,
            totalScore: 4,
            maxScore: 10,
            percent: 40,
            attemptId: 9999,
            assessmentTitle: "Earlier authored assessment",
            testedAt: "2026-10-01T18:30:00Z",
          },
        ]);
      if (url.pathname.endsWith("/latest-result") && row) {
        if (detailError)
          return reply(
            route,
            { message: "Detail temporarily unavailable" },
            500,
          );
        const old = url.searchParams.get("attemptId") === "9999";
        return reply(route, {
          attemptId: old ? 9999 : row.attemptId,
          totalScore: old ? 4 : row.totalScore,
          maxScore: 10,
          percent: old ? 40 : row.percent,
          cefrLevel: "B1",
          skillScores: old
            ? { 1: { earned: 1, max: 2, percent: 50 } }
            : {
                1: { earned: 3, max: 4, percent: 75 },
                2: { earned: 2, max: 4, percent: 50 },
                3: { earned: 0, max: 4, percent: 0 },
                4: { earned: 0, max: 0, percent: 0 },
              },
          answersRevealed: true,
        });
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
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  const tr = (key, params = {}) =>
    page.evaluate(
      ({ key, params }) => window.placementTest.translate(key, params),
      { key, params },
    );
  const button = async (key) =>
    page.getByRole("button", { name: await tr(key), exact: true });
  const metric = (name) => page.locator(`[data-placement-metric="${name}"]`);
  await page.goto(
    `http://127.0.0.1:${vite.httpServer.address().port}/__placement-results-test`,
  );
  await page.locator('[data-placement-student="101"]').waitFor();
  assert.equal(
    await page
      .getByRole("combobox", {
        name: await tr("assessments:resultsView.show"),
        exact: true,
      })
      .inputValue(),
    "HasResult",
  );
  assert.ok(requests.some((r) => r.includes("hasResult=true")));
  assert.equal(await page.locator("[data-placement-student]").count(), 10);
  assert.match(await metric("resultCount").innerText(), /12/);
  assert.match(
    await page.locator('[data-placement-student="101"]').innerText(),
    /0%/,
  );
  await page
    .locator('[data-placement-student="101"]')
    .getByText(await tr("assessments:catalog.shortSkillName.Grammar"), {
      exact: true,
    })
    .waitFor();
  assert.match(
    await page.locator('[data-placement-student="101"]').innerText(),
    /75%/,
  );
  note(
    "default lists scored students, shows raw scores and parses PascalCase skills; true zero is retained",
  );
  await (await button("common:pagination.nextPage")).click();
  await page.locator('[data-placement-student="111"]').waitFor();
  assert.equal(await page.locator("[data-placement-student]").count(), 2);
  assert.match(await metric("resultCount").innerText(), /12/);
  note("paging changes rows without changing scope metrics");
  await page
    .getByRole("combobox", {
      name: await tr("assessments:resultsView.show"),
      exact: true,
    })
    .selectOption("InProgress");
  await page.locator('[data-placement-student="102"]').waitFor();
  assert.equal(await page.locator("[data-placement-student]").count(), 3);
  assert.match(await metric("resultCount").innerText(), /12/);
  await page
    .locator('[data-placement-student="102"]')
    .getByRole("button")
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByText(await tr("assessments:resultsView.retryHelp"), { exact: true })
    .waitFor();
  await dialog
    .getByRole("combobox", {
      name: await tr("assessments:resultsView.attempt"),
      exact: true,
    })
    .waitFor();
  assert.ok(
    requests.some((r) =>
      r.includes("students/102/latest-result?attemptId=202"),
    ),
  );
  assert.ok((await dialog.innerText()).includes("05/11/2026"));
  await dialog
    .getByRole("combobox", {
      name: await tr("assessments:resultsView.attempt"),
      exact: true,
    })
    .selectOption("9999");
  await dialog
    .getByText("Earlier authored assessment", { exact: true })
    .waitFor();
  assert.ok(requests.some((r) => r.includes("attemptId=9999")));
  assert.ok((await dialog.innerText()).includes("40%"));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  note(
    "retake preserves scored attempt; detail/history use explicit attempt IDs and Vietnam date in a US timezone",
  );
  for (const lang of ["en", "vi"]) {
    await page.evaluate(
      (lang) => window.placementTest.changeLanguage(lang),
      lang,
    );
    await (await button("assessments:resultsView.reset")).click();
    await page.locator('[data-placement-student="101"]').waitFor();
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (width < 768) {
        assert.equal(
          await page.locator('[data-placement-student="101"]').isVisible(),
          false,
        );
        assert.equal(
          await page
            .locator('[data-placement-mobile-student="101"]')
            .isVisible(),
          true,
        );
      }
      await page.screenshot({
        path: path.join(output, `${lang}-${width}.png`),
        fullPage: true,
      });
    }
    note(
      `${lang}: responsive result list and compact metrics fit 390/768/1024/1440px`,
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (lang === "en")
      await page
        .getByRole("combobox", {
          name: await tr("assessments:resultsView.show"),
          exact: true,
        })
        .selectOption("All");
  }
  const response = page.waitForResponse(
    (r) =>
      r.url().includes("placement-overview") &&
      new URL(r.url()).searchParams.get("search") === "Alice",
  );
  await page.getByRole("searchbox").fill("Alice");
  await response;
  await page.waitForFunction(
    () => document.querySelectorAll("[data-placement-student]").length === 1,
  );
  assert.match(await metric("resultCount").innerText(), /1/);
  note("live search resets paging and updates both summary and list scope");
  await (await button("assessments:resultsView.reset")).click();
  await page.locator('[data-placement-student="101"]').waitFor();
  await page
    .getByRole("combobox", {
      name: await tr("assessments:programCohort"),
      exact: true,
    })
    .selectOption("2");
  await page.waitForFunction(
    () => document.querySelectorAll("[data-placement-student]").length === 6,
  );
  await page
    .locator('[data-placement-student="102"]')
    .getByRole("button")
    .click();
  await page.getByRole("dialog").getByRole("combobox").waitFor();
  assert.ok(requests.some((r) => r.includes("placement-history?programId=2")));
  await page.keyboard.press("Escape");
  note("program filter scopes results and history consistently");
  mode = "empty";
  await (await button("common:actions.refresh")).click();
  await page
    .getByRole("heading", {
      name: await tr("assessments:resultsView.filteredResultsEmpty"),
      exact: true,
    })
    .waitFor();
  assert.match(await metric("averagePercent").innerText(), /—/);
  assert.match(await metric("resultCount").innerText(), /0/);
  await page.screenshot({
    path: path.join(output, "empty-vi.png"),
    fullPage: true,
  });
  mode = "error";
  await (await button("common:actions.refresh")).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Temporary placement service error" })
    .waitFor();
  assert.match(await metric("resultCount").innerText(), /—/);
  note(
    "empty data stays distinct from zero scores and API failures; no demo fallback",
  );
  mode = "normal";
  skillError = true;
  detailError = true;
  await page.reload();
  await page.locator('[data-placement-student="102"]').waitFor();
  await page
    .locator('[data-placement-student="102"]')
    .getByText(await tr("assessments:resultsView.skillsUnavailable"), {
      exact: true,
    })
    .waitFor();
  await page
    .locator('[data-placement-student="102"]')
    .getByRole("button")
    .click();
  const failedDetail = page
    .getByRole("dialog")
    .getByRole("alert")
    .filter({ hasText: "Detail temporarily unavailable" });
  await failedDetail.waitFor();
  detailError = false;
  await failedDetail.getByRole("button").click();
  await page
    .getByRole("dialog")
    .getByText("Original English placement assessment · School & Campus Life", {
      exact: true,
    })
    .waitFor();
  skillError = false;
  await page
    .getByRole("dialog")
    .getByRole("alert")
    .filter({ hasText: await tr("assessments:resultsView.skillsError") })
    .getByRole("button")
    .click();
  await page.getByRole("dialog").getByText("75%", { exact: true }).waitFor();
  await page.screenshot({
    path: path.join(output, "detail-vi.png"),
    fullPage: true,
  });
  note(
    "detail and skill lookup failures are explicit, retryable, and do not invent scores",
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
