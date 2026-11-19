// Real shared header, synthetic sessions/API; no live account or database writes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const origin = "http://127.0.0.1:4198";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4198",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;
try {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* startup */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const { browserHash } = JSON.parse(
    await readFile(
      join(root, "node_modules/.vite/deps/_metadata.json"),
      "utf8",
    ),
  );
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const [role, path] of [
    ["Mentor", "/mentor/assignments"],
    ["Admin", "/admin/users"],
    ["Coordinator", "/coordinator/programs"],
    ["HopeSchoolRepresentative", "/hope-school-rep/import/history"],
    ["Student", "/student/courses"],
  ]) {
    const page = await browser.newPage({
      locale: "en-GB",
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    await page.addInitScript(() => {
      window.localStorage.setItem("helix.ui.language.v1", "en");
    });
    page.on("pageerror", (e) => errors.push(e.message));
    const bootstrap = `
      import React from '/node_modules/.vite/deps/react.js?v=${browserHash}';
      import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js?v=${browserHash}';
      import {BrowserRouter} from '/node_modules/.vite/deps/react-router-dom.js?v=${browserHash}';
      import {QueryClient,QueryClientProvider} from '/node_modules/.vite/deps/@tanstack_react-query.js?v=${browserHash}';
      import AppShell from '/src/layouts/AppShell.tsx';
      import {AuthProvider} from '/src/features/auth/AuthContext.tsx';
      import '/src/index.css';
      const h=React.createElement;
      const session={isAuthenticated:true,accessToken:'synthetic',user:{id:2,role:${JSON.stringify(role)},status:'Active',fullName:'Header Review',email:'review@example.invalid'}};
      ReactDOM.createRoot(document.getElementById('root')).render(h(React.StrictMode,null,h(BrowserRouter,null,h(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false}}})},h(AuthProvider,{initialSession:session,restore:false},h(AppShell,null,h('main',{style:{height:'1700px',padding:'24px'}},'Header regression fixture')))))));
    `;
    await page.route("**/src/main.tsx*", (r) =>
      r.fulfill({ contentType: "text/javascript", body: bootstrap }),
    );
    await page.route("https://fonts.googleapis.com/**", (r) =>
      r.fulfill({ contentType: "text/css", body: "" }),
    );
    await page.route("**/*microsoft_signalr*.js*", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: "export const LogLevel={Warning:3}; export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
      }),
    );
    await page.route("**/api/**", (r) => {
      const p = new URL(r.request().url()).pathname;
      if (!p.startsWith("/api/")) return r.continue();
      return r.fulfill({
        json: p.endsWith("unread-count")
          ? { count: 0 }
          : p.endsWith("learningprofiles/me")
            ? { id: 1, isCompleted: true }
            : p.includes("assessments")
              ? []
              : { items: [], totalCount: 0, totalPages: 1 },
      });
    });
    await page.goto(origin + path);
    const nav = page.getByRole("navigation", {
      name: "Primary navigation",
      exact: true,
    });
    await nav.waitFor();
    const groups = nav.locator(":scope > div");
    const positions = () =>
      groups.evaluateAll((nodes) =>
        nodes.map((n) => {
          const r = n.getBoundingClientRect();
          return { x: r.x, width: r.width };
        }),
      );
    const baseline = await positions();
    for (const group of await groups.all()) {
      const trigger = group.locator(":scope > a, :scope > button");
      await trigger.hover();
      await page.waitForTimeout(200);
      assert.deepEqual(
        await positions(),
        baseline,
        `${role}: hover must not move navigation`,
      );
      const bars = await groups.evaluateAll((nodes) =>
        nodes.map((n) => {
          const bar = n.querySelector(
            ":scope > a > span.absolute, :scope > button > span.absolute",
          );
          return {
            opacity: getComputedStyle(bar).opacity,
            color: getComputedStyle(bar).backgroundColor,
          };
        }),
      );
      assert.equal(bars.filter((b) => b.opacity === "1").length, 1);
      assert.notEqual(
        bars.find((b) => b.opacity === "1").color,
        "rgba(0, 0, 0, 0)",
      );
      assert.equal(
        new URL(page.url()).pathname,
        path,
        "Hover must not navigate",
      );
      if (await trigger.getAttribute("aria-controls")) {
        const chevron = trigger.locator("svg.lucide-chevron-down");
        assert.equal(
          await chevron.evaluate((n) => getComputedStyle(n).transform),
          "matrix(-1, 0, 0, -1, 0, 0)",
          "Open navigation chevron must point up",
        );
        const panel = page.locator(
          `#${await trigger.getAttribute("aria-controls")}`,
        );
        assert.equal(await trigger.getAttribute("aria-expanded"), "true");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(200);
        assert.equal(
          await panel.isVisible(),
          false,
          "Escape must close under a stationary pointer",
        );
        assert.equal(
          await chevron.evaluate((n) => {
            const matrix = new DOMMatrixReadOnly(getComputedStyle(n).transform);
            return matrix.a > 0.99 && matrix.d > 0.99;
          }),
          true,
          "Closed navigation chevron must point down",
        );
        await page.mouse.move(5, 400);
        await trigger.focus();
        await trigger.press("Enter");
        await page.waitForTimeout(200);
        assert.equal(
          new URL(page.url()).pathname,
          path,
          "Disclosure must not navigate",
        );
        assert.equal(
          await panel
            .locator("a")
            .first()
            .evaluate((n) => n === document.activeElement),
          true,
        );
        if ((await panel.locator("a").count()) > 1) {
          await page.keyboard.press("Tab");
          assert.equal(
            await panel
              .locator("a")
              .nth(1)
              .evaluate((n) => n === document.activeElement),
            true,
          );
        }
        await page.keyboard.press("Escape");
        assert.equal(
          await trigger.evaluate((n) => n === document.activeElement),
          true,
        );
        await trigger.press("ArrowDown");
        assert.equal(
          await panel
            .locator("a")
            .first()
            .evaluate((n) => n === document.activeElement),
          true,
        );
        await page.keyboard.press("Escape");
        await page
          .locator("main")
          .first()
          .click({ position: { x: 10, y: 100 } });
        assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      }
    }
    for (const width of [375, 768, 1024, 1081, 1104, 1280, 1281, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.mouse.move(5, 400);
      await page.waitForTimeout(200);
      assert.equal(
        await page
          .locator("header.sticky")
          .evaluate((n) => n.scrollWidth > innerWidth + 1),
        false,
        `${role}: header overflow at ${width}`,
      );
      const layout = await page
        .locator("header.sticky > div")
        .first()
        .evaluate((n) => {
          const bounds = n.getBoundingClientRect();
          const first = n.firstElementChild.getBoundingClientRect();
          const last = n.lastElementChild.getBoundingClientRect();
          return {
            width: bounds.width,
            leftInset: first.left - bounds.left,
            rightInset: bounds.right - last.right,
          };
        });
      const inset = width >= 1024 ? 32 : width >= 640 ? 24 : 16;
      assert.equal(
        layout.width,
        width,
        `${role}: full-width header at ${width}`,
      );
      assert.equal(layout.leftInset, inset, `${role}: left gutter at ${width}`);
      assert.equal(
        layout.rightInset,
        inset,
        `${role}: right gutter at ${width}`,
      );
      const toggle = page.getByRole("button", {
        name: "Open navigation",
        exact: true,
      });
      if (await toggle.isVisible()) {
        await toggle.click();
        await page
          .getByRole("navigation", { name: "Mobile navigation", exact: true })
          .waitFor();
        await page.keyboard.press("Escape");
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      }
      if (width === 375 || width === 1440 || width === 1920)
        await page.locator("header.sticky").screenshot({
          path: join(tmpdir(), `helix-header-fixed-${role}-${width}.png`),
        });
    }
    const disclosures = nav.locator("button[aria-controls]");
    if ((await disclosures.count()) > 1) {
      await disclosures.first().focus();
      await disclosures.first().press("ArrowDown");
      await disclosures.nth(1).focus();
      assert.equal(
        await disclosures.first().getAttribute("aria-expanded"),
        "false",
        "Focusing a different group must close the old dropdown",
      );
    }
    if (await disclosures.count()) {
      const disclosure = disclosures.first();
      await disclosure.focus();
      await disclosure.press("Enter");
      const panel = page.locator(
        `#${await disclosure.getAttribute("aria-controls")}`,
      );
      const child = panel.locator("a").first();
      const target = await child.getAttribute("href");
      await child.click();
      await page.waitForURL(origin + target);
      assert.equal(
        await nav.locator('button[aria-expanded="true"]').count(),
        0,
        "Following a child link must dismiss the dropdown",
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${role}: hover, stable geometry, Escape, keyboard, outside click and 9 widths (synthetic API).`,
    );
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
