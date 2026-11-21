// Real app/components; synthetic HTTP only. No production records are modified.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:4251";
const output = join(tmpdir(), "helix-workbridge-toasts");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4251",
    "--strictPort",
  ],
  { cwd: new URL("..", import.meta.url), stdio: "ignore" },
);
let browser;
try {
  await mkdir(output, { recursive: true });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
    reducedMotion: "reduce",
  });
  await context.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.startsWith("/api/")) return route.continue();
    let json = {
      items: [],
      totalCount: 0,
      totalPages: 1,
      pageNumber: 1,
      pageSize: 20,
    };
    if (path === "/api/auth/refresh")
      json = {
        isAuthenticated: true,
        accessToken: "fixture",
        user: {
          id: 7,
          fullName: "Toast review",
          email: "toast@example.invalid",
          role: "Mentor",
          status: "Active",
        },
      };
    if (path.endsWith("unread-count")) json = { count: 0 };
    if (path.endsWith("skillareas")) json = [];
    return route.fulfill({ json });
  });
  await context.route("**/*microsoft_signalr*.js*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "export const HubConnectionState={Disconnected:0};export const LogLevel={Warning:3,Error:4,Critical:5};export class DefaultHttpClient{send(){return Promise.resolve({statusCode:200})}}export class HttpError extends Error{}export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){return {state:0,on(){},onreconnected(){},onclose(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}}",
    }),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("PAGE ERROR", error.message);
  });
  page.setDefaultTimeout(25000);
  const visible = page.locator(
    '[data-sonner-toast][data-mounted="true"]:not([data-removed="true"])',
  );
  async function open() {
    await page.goto(`${origin}/mentor/assignments`);
    await page
      .getByRole("heading", { name: "Assignments", exact: true })
      .waitFor();
    await page.evaluate(async () => {
      window.notify = (await import("/src/shared/utils/toast.ts")).toast;
    });
    await page.mouse.move(10, 900);
  }
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 950 });
    await open();
    await page.evaluate(() => {
      window.notify.success("Assignment deleted successfully.", {
        duration: 60000,
      });
      window.notify.error("Could not save changes", {
        description: "Your changes are preserved. Please try again.",
        duration: 60000,
      });
      window.notify.info(
        "A long notification " + "with readable details ".repeat(10),
        { duration: 60000 },
      );
    });
    await visible.nth(2).waitFor();
    await page.waitForTimeout(100);
    const boxes = await visible.evaluateAll((nodes) =>
      nodes
        .map((node) => {
          const r = node.getBoundingClientRect(),
            s = getComputedStyle(node);
          return {
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            radius: s.borderRadius,
            background: s.backgroundColor,
          };
        })
        .sort((a, b) => a.top - b.top),
    );
    assert.equal(boxes.length, 3);
    const header = await page.locator("header").first().boundingBox();
    assert.ok(header, "app header exists for the overlap regression");
    assert.ok(
      boxes[0].top >= header.y + header.height + 16,
      `toast clears the entire app header by at least 16px at ${width}px`,
    );
    for (let i = 0; i < boxes.length; i++) {
      assert.ok(
        boxes[i].left >= 0 && boxes[i].right <= width,
        `toast stays in viewport ${width}`,
      );
      assert.equal(boxes[i].radius, "16px");
      assert.equal(boxes[i].background, "rgb(255, 255, 255)");
      if (i) {
        const gap = boxes[i].top - boxes[i - 1].bottom;
        assert.ok(
          gap >= 7 && gap <= 14,
          `tight stack gap (${gap.toFixed(1)}px) at ${width}px; boxes=${JSON.stringify(boxes.map((b) => ({ top: b.top, bottom: b.bottom, h: b.bottom - b.top })))}`,
        );
      }
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: join(output, `${width}.png`),
      fullPage: true,
    });
    console.log(
      `PASS three readable stacked toasts, WorkBridge surface, top offset and no overflow at ${width}px`,
    );
  }
  await open();
  await page.evaluate(() => {
    window.seen = new Set();
    window.maxActive = 0;
    const read = () => {
      const nodes = [
        ...document.querySelectorAll(
          '[data-sonner-toast]:not([data-removed="true"])',
        ),
      ];
      window.maxActive = Math.max(window.maxActive, nodes.length);
      nodes.forEach((node) =>
        window.seen.add(node.querySelector("[data-title]")?.textContent),
      );
    };
    new MutationObserver(read).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    for (let i = 1; i <= 10; i++)
      window.notify.success(`Burst ${i}`, { duration: 600 });
  });
  await page.waitForFunction(() => window.seen.size === 10);
  assert.ok(await page.evaluate(() => window.maxActive <= 3));
  await page.waitForFunction(
    () =>
      !document.querySelector('[data-sonner-toast]:not([data-removed="true"])'),
  );
  console.log(
    "PASS ten rapid operations: all ten appear, maximum three active, all expire",
  );

  await open();
  await page.evaluate(async () => {
    const loadedModule = (file) =>
      performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .find((url) => url.includes(`/deps/${file}?`));
    const reactModule = await import(loadedModule("react.js"));
    const React = reactModule.default ?? reactModule;
    const clientModule = await import(loadedModule("react-dom_client.js"));
    const { createRoot } = clientModule.default ?? clientModule;
    const { Toast } = await import("/src/components/ui/index.tsx");
    const host = document.createElement("div");
    document.body.append(host);
    function LegacyCaller() {
      const [notice, setNotice] = React.useState(null);
      window.legacyNotify = setNotice;
      return notice
        ? React.createElement(
            Toast,
            { onClose: () => setNotice(null), duration: 60000 },
            notice,
          )
        : null;
    }
    window.legacyRoot = createRoot(host);
    window.legacyRoot.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(LegacyCaller),
      ),
    );
  });
  await page.waitForFunction(() => typeof window.legacyNotify === "function");
  for (let i = 1; i <= 3; i++) {
    await page.evaluate(() =>
      window.legacyNotify("Assignment deleted successfully."),
    );
    await page.waitForFunction(
      (count) =>
        document.querySelectorAll(
          '[data-sonner-toast]:not([data-removed="true"])',
        ).length === count,
      i,
    );
  }
  await page.evaluate(() => window.legacyRoot.unmount());
  assert.equal(await visible.count(), 3);
  await page
    .getByRole("button", { name: "Dismiss notification" })
    .first()
    .click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-sonner-toast]:not([data-removed="true"])',
      ).length === 2,
  );
  await page
    .getByRole("link", { name: "Overview", exact: true })
    .first()
    .click();
  await page.waitForURL("**/mentor");
  assert.equal(await visible.count(), 2);
  console.log(
    "PASS legacy caller repeated identical messages, StrictMode dedup, independent dismiss, unmount and navigation persistence",
  );

  await open();
  await page.evaluate(() =>
    window.notify.success("Read this notification", { duration: 1000 }),
  );
  await visible.first().waitFor();
  await visible.first().hover();
  await page.waitForTimeout(1400);
  assert.equal(await visible.count(), 1);
  await page.mouse.move(10, 900);
  await page.waitForFunction(
    () =>
      !document.querySelector('[data-sonner-toast]:not([data-removed="true"])'),
  );
  console.log("PASS hover pauses expiry, resumes after pointer leaves");

  await page.evaluate(() => {
    window.actionClicks = 0;
    window.notify.info("View updated assignment", {
      duration: 60000,
      action: {
        label: "View",
        onClick: () => window.actionClicks++,
      },
    });
    window.notify.success("Second", { duration: 60000 });
    window.notify.success("Third", { duration: 60000 });
    window.notify.success("Waiting fourth", { duration: 60000 });
  });
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByText("Waiting fourth", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.actionClicks), 1);
  // Clearing the auth session must also clear overflow, not replay it to the
  // next user of a shared machine.
  await page.evaluate(() =>
    window.notify.success("Pending fifth", { duration: 60000 }),
  );
  const account = page.getByRole("button", {
    name: "Account menu: Toast review",
  });
  await account.focus();
  await account.press("Enter");
  const signOut = page.getByRole("button", { name: "Sign out", exact: true });
  await signOut.focus();
  await signOut.press("Enter");
  await page.waitForURL("**/login");
  await page.waitForFunction(
    () =>
      !document.querySelector('[data-sonner-toast]:not([data-removed="true"])'),
  );
  await page.waitForTimeout(250);
  assert.equal(await visible.count(), 0);
  console.log(
    "PASS real action handler releases a slot; logout clears visible and queued messages",
  );
  assert.deepEqual(errors, []);
  console.log(`Screenshots: ${output}`);
} finally {
  await browser?.close();
  vite.kill();
}
