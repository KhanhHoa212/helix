// Actual shared controls with isolated HTTP fixtures; no live records are changed.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const origin = process.env.UI_TEST_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-pagination-materials");
export const fixtureHtml = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shared controls regression</title></head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => type => type;
window.__vite_plugin_react_preamble_installed__ = true;
</script><script type="module">
import React from '/node_modules/.vite/deps/react.js';
import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
import {BrowserRouter} from '/node_modules/.vite/deps/react-router-dom.js';
import {QueryClient,QueryClientProvider} from '/node_modules/.vite/deps/@tanstack_react-query.js';
import {AuthProvider} from '/src/features/auth/AuthContext.tsx';
import Pagination from '/src/components/common/Pagination.tsx';
import {SessionMaterialsTab} from '/src/features/mentor/components/SessionMaterialsTab.tsx';
import '/src/index.css';
import '/node_modules/@fontsource/inter/400.css';
import '/node_modules/@fontsource/inter/500.css';
import '/node_modules/@fontsource/inter/600.css';
import '/node_modules/@fontsource/inter/700.css';
const h=React.createElement, query=new QueryClient({defaultOptions:{queries:{retry:false}}});
function Demo(){
const [page,setPage]=React.useState(1),[size,setSize]=React.useState(20),[count,setCount]=React.useState(2580),[disabled,setDisabled]=React.useState(false),[mentor,setMentor]=React.useState(true);
window.configureReview=(next)=>{if(next.page!==undefined)setPage(next.page);if(next.count!==undefined)setCount(next.count);if(next.disabled!==undefined)setDisabled(next.disabled);if(next.mentor!==undefined)setMentor(next.mentor)};
return h('main',{style:{padding:16,maxWidth:1440,margin:'auto'}},h('h1',{className:'mb-6 text-balance text-xl font-semibold'},'Shared pagination and session materials'),h('section',{id:'pager'},h(Pagination,{page,pageSize:size,totalPages:Math.ceil(count/size),totalCount:count,disabled,onChange:setPage,onPageSizeChange:n=>{setSize(n);setPage(1)}})),h('section',{className:'mt-8'},h(SessionMaterialsTab,{sessionId:3,classId:1,isSessionMentor:mentor})));}
ReactDOM.createRoot(document.getElementById('root')).render(h(QueryClientProvider,{client:query},h(BrowserRouter,null,h(AuthProvider,null,h(Demo)))));
</script></body></html>`;

export async function installFixtures(context) {
  const reads = [];
  let assignmentCount = 0;
  await context.route("**/*microsoft_signalr*.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "export const HubConnectionState={Disconnected:0};export const LogLevel={Warning:3};export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {state:0,on(){},onreconnected(){},off(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
    }),
  );
  await context.route("**/__controls-review", async (r) => {
    const source = await (
      await fetch(
        new URL("/src/features/auth/AuthContext.tsx", r.request().url()),
      )
    ).text();
    const hash = source.match(/@tanstack_react-query\.js\?v=([\w]+)/)?.[1];
    assert.ok(hash, "use the same optimized module identity as the real app");
    return r.fulfill({
      contentType: "text/html",
      body: fixtureHtml.replace(
        /(\/node_modules\/\.vite\/deps\/[^']+\.js)'/g,
        `$1?v=${hash}'`,
      ),
    });
  });
  await context.route("**/api/**", (r) => {
    const url = new URL(r.request().url()),
      path = url.pathname;
    if (!path.startsWith("/api/")) return r.continue();
    assert.equal(
      r.request().method(),
      path.endsWith("/auth/refresh") ? "POST" : "GET",
      "fixtures must not mutate records",
    );
    reads.push(path);
    const empty = {
      items: [],
      totalCount: 0,
      totalPages: 0,
      pageNumber: 1,
      pageSize: 20,
    };
    let json = empty;
    if (path.endsWith("/auth/refresh"))
      json = {
        isAuthenticated: true,
        accessToken: "fixture",
        user: {
          id: 7,
          fullName: "Review",
          email: "review@example.invalid",
          role: "Mentor",
          status: "Active",
        },
      };
    if (path.endsWith("/sessions/3/materials")) json = [];
    if (path.endsWith("/materiallibrary"))
      json = { breadcrumbs: [], folders: empty, files: empty };
    const currentClass = {
      id: 1,
      name: "Foundation B2",
      courseId: 1,
      courseName: "English",
      status: "Active",
      mentorId: 7,
      mentorName: "Review",
      scheduleSlots: [],
      activeEnrollmentsCount: 5,
      sessionsCount: 1,
    };
    const session = {
      id: 3,
      mentorId: 7,
      classId: 1,
      className: "Foundation B2",
      sessionDate: "2030-10-10",
      startTime: "17:00:00",
      endTime: "18:00:00",
      status: "Upcoming",
      updatedAt: "2026-10-20T00:00:00Z",
    };
    if (path === "/api/classes/1") json = currentClass;
    if (path === "/api/classes")
      json = { ...empty, items: [currentClass], totalCount: 1, totalPages: 1 };
    if (path === "/api/sessions/3") json = session;
    if (path === "/api/sessions")
      json = { ...empty, items: [session], totalCount: 1, totalPages: 1 };
    if (path === "/api/assignments/options")
      json = {
        classes: [{ id: 1, name: "Foundation B2" }],
        skillAreas: [{ id: 2, name: "Grammar" }],
      };
    if (path === "/api/skillareas") json = [];
    if (path === "/api/assignments") {
      const pageNumber = Number(url.searchParams.get("pageNumber") || 1),
        pageSize = Number(url.searchParams.get("pageSize") || 20);
      const start = (pageNumber - 1) * pageSize;
      json = {
        ...empty,
        totalCount: assignmentCount,
        totalPages: Math.ceil(assignmentCount / pageSize),
        pageNumber,
        pageSize,
        items: Array.from(
          { length: Math.max(0, Math.min(pageSize, assignmentCount - start)) },
          (_, index) => ({
            id: start + index + 1,
            classId: 1,
            className: "Foundation B2",
            title: `Assignment ${start + index + 1}`,
            skillAreaId: 2,
            skillAreaName: "Grammar",
            deadline: "2030-10-25T16:59:00Z",
            maxScore: 10,
            status: "Published",
            hasInteractiveExercise: true,
            updatedAt: "2026-10-20T00:00:00Z",
            maxSubmissionFiles: 1,
            allowLateSubmission: false,
            latePenaltyPercent: 0,
            allowResubmission: false,
            maxResubmissionCount: 0,
          }),
        ),
      };
    }
    if (path.endsWith("unread-count")) json = { count: 0 };
    return r.fulfill({ json });
  });
  return {
    reads,
    setAssignmentCount: (count) => {
      assignmentCount = count;
    },
  };
}

async function main() {
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    // Routed fixture HTML has no network address; allow its local Vite HMR socket.
    args: [
      "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets",
    ],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 950 },
      reducedMotion: "reduce",
    });
    const { reads, setAssignmentCount } = await installFixtures(context),
      page = await context.newPage(),
      errors = [];
    page.setDefaultTimeout(12000);
    page.on("response", (r) => {
      if (r.status() >= 400) console.error(r.status(), r.url());
    });
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text());
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.goto(origin + "/__controls-review");
    await page
      .getByText("No materials attached yet", { exact: true })
      .waitFor();
    const nav = page.getByRole("navigation", { name: "Pagination" });
    assert.equal(
      await page
        .getByRole("button", { name: "From library", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Attach material", exact: true })
        .count(),
      1,
    );
    await page
      .getByRole("button", { name: "Attach material", exact: true })
      .click();
    await page.getByRole("dialog", { name: "Attach Class Material" }).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page
      .getByRole("button", { name: "From library", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "Add materials to this session" })
      .waitFor();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.ok(reads.some((p) => p === "/api/materials"));
    assert.ok(reads.some((p) => p === "/api/materiallibrary"));
    assert.equal(await nav.locator('[aria-current="page"]').innerText(), "1");
    assert.equal(
      await nav.getByRole("button", { name: "Previous page" }).isDisabled(),
      true,
    );
    assert.deepEqual(
      await nav.locator(".pagination-pages button").allTextContents(),
      ["1", "2", "3", "4", "5", "129"],
    );
    await nav
      .getByRole("button", { name: "Go to page 129", exact: true })
      .click();
    assert.equal(
      await nav.getByRole("button", { name: "Next page" }).isDisabled(),
      true,
    );
    assert.match(await nav.innerText(), /2,561–2,580/);
    await page.evaluate(() => window.configureReview({ page: 64 }));
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-current="page"]')?.textContent === "64",
    );
    assert.deepEqual(
      await nav.locator(".pagination-pages button").allTextContents(),
      ["1", "63", "64", "65", "129"],
    );
    await nav.getByLabel("Items per page").selectOption("50");
    assert.equal(await nav.locator('[aria-current="page"]').innerText(), "1");
    await page.evaluate(() => window.configureReview({ disabled: true }));
    await page.waitForFunction(() => document.querySelector("select").disabled);
    assert.equal(
      await nav.getByRole("button", { name: "Next page" }).isDisabled(),
      true,
    );
    await page.evaluate(() =>
      window.configureReview({ disabled: false, page: 99, count: 13 }),
    );
    await page.waitForFunction(
      () => !document.querySelector(".pagination-position"),
    );
    assert.equal(await nav.getByRole("button").count(), 0);
    assert.match(await nav.innerText(), /1–13/);
    for (const count of [0, 1, 10]) {
      await page.evaluate((count) => window.configureReview({ count }), count);
      await nav.waitFor({ state: "detached" });
    }
    await page.evaluate(() => window.configureReview({ count: 11 }));
    await nav.waitFor();
    assert.match(await nav.innerText(), /1–11/);
    await page.evaluate(() => window.configureReview({ count: 0 }));
    await nav.waitFor({ state: "detached" });
    await page.evaluate(() =>
      window.configureReview({ count: 1284500, page: 1 }),
    );
    await nav.waitFor();
    for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 950 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: join(output, width + ".png"),
        fullPage: true,
      });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `no overflow at ${width}`,
      );
      const next = nav.getByRole("button", { name: "Next page" });
      await next.click();
      await page.waitForFunction(
        () =>
          document.querySelector('[aria-current="page"]')?.textContent === "2",
      );
      await nav.getByRole("button", { name: "Previous page" }).click();
      await page.waitForFunction(
        () =>
          document.querySelector('[aria-current="page"]')?.textContent === "1",
      );
      console.log(
        `PASS controls, material CTA uniqueness and responsive pagination at ${width}px`,
      );
    }
    for (let width = 1440; width >= 375; width -= 20) {
      await page.setViewportSize({ width, height: 950 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `sweep overflow ${width}`,
      );
    }
    await page.setViewportSize({ width: 1440, height: 950 });
    await page
      .locator("#pager")
      .evaluate((el) => (el.style.maxWidth = "360px"));
    assert.equal(
      await nav.locator(".pagination-pages").isVisible(),
      false,
      "compact pagination in a narrow panel on desktop",
    );
    await nav.getByRole("button", { name: "Next page" }).focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-current="page"]')?.textContent === "2",
    );
    await page.evaluate(() => window.configureReview({ mentor: false }));
    await page
      .getByRole("button", { name: "Attach material", exact: true })
      .waitFor({ state: "detached" });
    assert.equal(
      await page
        .getByRole("button", { name: "From library", exact: true })
        .count(),
      0,
    );
    assert.deepEqual(errors, []);
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      for (const count of [1, 10, 11]) {
        setAssignmentCount(count);
        await page.goto(origin + "/mentor/assignments");
        await page
          .getByRole("heading", { name: "Assignment 1", exact: true })
          .waitFor();
        if (count <= 10)
          assert.equal(
            await nav.count(),
            0,
            `hide footer for ${count} records`,
          );
        else await nav.waitFor();
      }
      setAssignmentCount(21);
      await page.reload();
      await page
        .getByRole("heading", { name: "Assignment 1", exact: true })
        .waitFor();
      await nav.getByRole("button", { name: "Next page", exact: true }).click();
      await page
        .getByRole("heading", { name: "Assignment 11", exact: true })
        .waitFor();
      await nav.getByRole("button", { name: "Next page", exact: true }).click();
      await page
        .getByRole("heading", { name: "Assignment 21", exact: true })
        .waitFor();
      await page.evaluate(() => scrollTo(0, 0));
      const footer = await nav.boundingBox(),
        card = await page.locator("article").boundingBox();
      assert.ok(
        footer.y >= card.y + card.height,
        "footer follows the last card",
      );
      assert.ok(
        footer.y + footer.height >= 840,
        "short last page keeps footer at the viewport bottom",
      );
      await page.screenshot({
        path: join(output, `footer-bottom-${width}.png`),
        fullPage: true,
      });
      console.log(
        `PASS ${width}: no footer for 1/10, footer for 11, last-page footer at bottom`,
      );
      await page
        .getByRole("button", { name: "More options", exact: true })
        .click();
      const menu = page.getByRole("menu");
      await menu.waitFor();
      assert.equal(
        await menu
          .getByRole("menuitem", { name: "Files", exact: true })
          .count(),
        0,
      );
      for (const name of [
        "Edit details & deadline",
        "Reuse assignment",
        "Close assignment",
        "Delete assignment",
      ]) {
        assert.equal(
          await menu.getByRole("menuitem", { name, exact: true }).count(),
          1,
        );
      }
      await page.screenshot({
        path: join(output, `menu-no-files-${width}.png`),
      });
      await page.keyboard.press("Escape");
      console.log(
        `PASS ${width}: no Files menu item; all four remaining actions retained`,
      );
    }
    for (const width of [768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      for (const name of [
        "Reuse assignment",
        "Create assignment",
        "Drafts",
        "Practice",
        "More options",
      ]) {
        const button = page.getByRole("button", { name, exact: true }).first();
        await button.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await page.waitForTimeout(180);
        const before = await button.evaluate(
          (el) => getComputedStyle(el).backgroundColor,
        );
        const box = await button.boundingBox();
        await button.hover();
        await page.waitForTimeout(180);
        const after = await button.evaluate(
          (el) => getComputedStyle(el).backgroundColor,
        );
        assert.notEqual(after, before, `visible hover for ${name} at ${width}`);
        const hovered = await button.boundingBox();
        assert.ok(
          Math.abs(box.width - hovered.width) < 1 &&
            Math.abs(box.height - hovered.height) < 1,
          `stable control size for ${name}`,
        );
      }
      console.log(
        `PASS visible/stable action hovers with menus closed at ${width}px`,
      );
    }
    setAssignmentCount(0);
    console.log(
      "PASS edges, stable page windows, size change, clamping, empty/single page, disabled, keyboard, narrow panel and read-only permissions",
    );
    console.log("Screenshots: " + output);
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      for (const [route, emptyTitle, buttons] of [
        [
          "/mentor/assignments",
          "No assignments found",
          ["Reuse assignment", "Create assignment"],
        ],
        [
          "/mentor/classes/1?view=assignments",
          "No assignments found",
          ["Reuse assignment", "Create assignment"],
        ],
        [
          "/mentor/classes/1?view=materials",
          "No materials uploaded",
          ["From library", "Upload Material"],
        ],
        [
          "/mentor/classes/1/sessions/3?tab=materials",
          "No materials attached yet",
          ["From library", "Attach material"],
        ],
      ]) {
        await page.goto(origin + route);
        await page.getByText(emptyTitle, { exact: true }).waitFor();
        for (const name of buttons)
          assert.equal(
            await page.getByRole("button", { name, exact: true }).count(),
            1,
            `${route}: exactly one ${name}`,
          );
        await page.screenshot({
          path: join(
            output,
            `route-${width}-${route.includes("sessions") ? "session" : route.includes("materials") ? "materials" : route.includes("classes") ? "class" : "assignments"}.png`,
          ),
          fullPage: true,
        });
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `no route overflow: ${route}`,
        );
        console.log(`PASS unique CTA group: ${route} at ${width}px`);
        if (route === "/mentor/assignments") {
          const search = page.getByPlaceholder("Search by title...", {
            exact: true,
          });
          await search.fill("No matching assignment");
          await page
            .getByRole("button", { name: "Reset filters", exact: true })
            .click();
          assert.equal(
            await search.inputValue(),
            "",
            "empty-state filter recovery remains functional",
          );
        }
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await main();
