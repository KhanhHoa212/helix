// Synthetic API/transport regression: never writes to the configured project DB.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url);
const origin = process.env.HELIX_REVIEW_ORIGIN || "http://127.0.0.1:4198";
const server = process.env.HELIX_REVIEW_ORIGIN
  ? null
  : spawn(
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
const baseline = process.argv.includes("--baseline");
let browser;
const paged = (items) => ({
  items,
  totalCount: items.length,
  pageNumber: 1,
  pageSize: 20,
  totalPages: 1,
});
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch(origin)).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Vite startup */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready, "The review dev server must be available");
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://fonts.googleapis.com/**", (route) =>
      route.fulfill({ contentType: "text/css", body: "" }),
    );
    // Exercise the real React hook with a controllable slow transport, including
    // StrictMode cleanup before start() resolves. No sockets or emails are sent.
    await page.route("**/*microsoft_signalr*.js*", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
        export class HubConnection {}
        export const HubConnectionState = {Disconnected:0, Connecting:1, Connected:2};
        export const LogLevel = {Warning:3};
        const stats = window.__hubStats = {active:0, starts:0, stops:0, peak:0, connections:[]};
        export class HubConnectionBuilder {
          withUrl(){return this} withAutomaticReconnect(){return this} configureLogging(){return this}
          build(){
            const c = {state:0, on(name,cb){this.handler=cb}, onreconnected(cb){this.reconnected=cb},
              start(){stats.starts++; this.state=1; return new Promise(resolve=>{
                this.resolve=resolve; this.timer=setTimeout(()=>{this.state=2; stats.active++;
                  stats.peak=Math.max(stats.peak,stats.active); resolve()},200)})},
              stop(){stats.stops++; clearTimeout(this.timer); if(this.state===2)stats.active--;
                this.state=0; this.resolve?.(); return Promise.resolve()}
            }; stats.connections.push(c); return c;
          }
        }
      `,
      }),
    );
    const writes = [];
    let rejectSave = true;
    const row = {
      id: 11,
      classId: 1,
      className: "Foundation A1",
      title: "Existing draft",
      skillAreaId: 2,
      skillAreaName: "Reading",
      deadline: "2027-10-23T08:28:00Z",
      status: "Draft",
      maxScore: 10,
      maxSubmissionFiles: 1,
      allowResubmission: false,
      maxResubmissionCount: 0,
      allowLateSubmission: false,
      latePenaltyPercent: 0,
      updatedAt: "2026-10-13T10:00:00Z",
    };
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (!url.pathname.startsWith("/api/")) return route.continue();
      let json;
      if (url.pathname === "/api/auth/refresh")
        json = {
          isAuthenticated: true,
          accessToken: "synthetic",
          user: {
            id: 2,
            role: "Mentor",
            status: "Active",
            fullName: "Review Mentor",
            email: "review@example.invalid",
          },
        };
      else if (url.pathname === "/api/assignments/options")
        json = {
          classes: [
            { id: 1, name: "Foundation A1" },
            { id: 3, name: "Other class" },
          ],
          skillAreas: [{ id: 2, name: "Reading" }],
        };
      else if (url.pathname.endsWith("/exercise/review"))
        json = {
          assignmentId: 11,
          title: row.title,
          assignmentStatus: "Draft",
          status: "none",
          maxScore: 10,
          configured: true,
          pages: [],
          draft: { questions: [], reviewedPages: [], coverageNotes: "" },
        };
      else if (url.pathname === "/api/assignments" && req.method() === "GET")
        json = paged([row]);
      else if (
        url.pathname.startsWith("/api/assignments") &&
        ["POST", "PUT"].includes(req.method())
      ) {
        writes.push(req.postDataJSON());
        if (rejectSave)
          return route.fulfill({
            status: 409,
            json: { message: "Synthetic stale-version conflict" },
          });
        json = { ...row, ...req.postDataJSON() };
      } else if (url.pathname === "/api/notifications/unread-count")
        json = { count: 0 };
      else json = paged([]);
      await route.fulfill({ json });
    });
    await page.goto(`${origin}/mentor/assignments`);
    await page
      .getByRole("combobox", { name: "Items per page", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Create assignment",
      exact: true,
    });
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .selectOption("1");
    await dialog
      .getByRole("combobox", { name: "Skill area", exact: true })
      .selectOption("2");
    await dialog
      .getByRole("textbox", { name: "Assignment title", exact: true })
      .fill("Preserve typed assignment");
    await dialog
      .locator('input[type="datetime-local"]')
      .fill("2027-10-23T15:28");
    await dialog.screenshot({
      path: join(
        tmpdir(),
        `helix-assignment-${baseline ? "before" : "after"}-${width}.png`,
      ),
    });
    const toggle = dialog.getByRole("button", { name: /additional options/i });
    for (let repeat = 0; repeat < 3; repeat++) {
      await toggle.click();
      await dialog
        .getByRole("textbox", { name: "Instructions (Optional)", exact: true })
        .fill("Keep these instructions too");
      await toggle.click();
      assert.equal(
        await dialog
          .getByRole("textbox", { name: "Assignment title", exact: true })
          .inputValue(),
        "Preserve typed assignment",
      );
      assert.equal(
        await dialog
          .getByRole("combobox", { name: "Class", exact: true })
          .inputValue(),
        "1",
      );
      assert.equal(
        await dialog
          .getByRole("combobox", { name: "Skill area", exact: true })
          .inputValue(),
        "2",
      );
      assert.equal(
        await dialog.locator('input[type="datetime-local"]').inputValue(),
        "2027-10-23T15:28",
      );
    }
    await toggle.focus();
    await toggle.press("Enter");
    await dialog
      .getByRole("textbox", { name: "Instructions (Optional)", exact: true })
      .waitFor();
    await toggle.press("Enter");
    assert.equal(
      await dialog
        .getByRole("textbox", { name: "Assignment title", exact: true })
        .inputValue(),
      "Preserve typed assignment",
    );
    await dialog
      .getByRole("radio", { name: "File submission", exact: true })
      .check();
    await dialog
      .getByRole("button", { name: "Create draft", exact: true })
      .click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "Synthetic stale-version conflict" })
      .waitFor();
    assert.equal(writes[0].title, "Preserve typed assignment");
    assert.equal(writes[0].instructions, "Keep these instructions too");
    assert.equal(
      await dialog
        .getByRole("textbox", { name: "Assignment title", exact: true })
        .inputValue(),
      writes[0].title,
    );
    rejectSave = false;
    await dialog
      .getByRole("button", { name: "Create draft", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.waitForURL("**/mentor/assignments");
    assert.deepEqual(
      writes[1],
      writes[0],
      "Retry must submit exactly the retained form",
    );
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .click();
    assert.equal(
      await dialog
        .getByRole("textbox", { name: "Assignment title", exact: true })
        .inputValue(),
      "",
      "A new assignment must not reuse a submitted draft",
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await page
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await page
      .getByRole("menuitem", { name: "Edit details & deadline", exact: true })
      .click();
    const edit = page.getByRole("dialog", {
      name: "Edit assignment details",
      exact: true,
    });
    await edit.getByRole("button", { name: /additional options/i }).click();
    await edit.getByRole("button", { name: /additional options/i }).click();
    assert.equal(
      await edit
        .getByRole("textbox", { name: "Assignment title", exact: true })
        .inputValue(),
      row.title,
    );
    await edit.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.waitForTimeout(500);
    const initial = await page.evaluate(() => ({
      ...window.__hubStats,
      connections: undefined,
    }));
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    );
    assert.equal(overflow, false, `Document must not overflow at ${width}px`);
    await page.evaluate(() =>
      window.history.pushState({}, "", "/mentor/grading"),
    );
    await page.evaluate(() =>
      window.dispatchEvent(new PopStateEvent("popstate")),
    );
    await page.waitForTimeout(500);
    const afterRoute = await page.evaluate(() => ({
      ...window.__hubStats,
      connections: undefined,
    }));
    console.log(
      JSON.stringify({
        width,
        baseline,
        form: "retained",
        initialHub: initial,
        afterRouteHub: afterRoute,
        errors,
      }),
    );
    if (!baseline) {
      assert.equal(
        initial.active,
        1,
        "StrictMode must not leave a second live hub",
      );
      assert.equal(
        afterRoute.active,
        1,
        "Route changes must not leak hub connections",
      );
      assert.equal(
        afterRoute.starts,
        initial.starts,
        "Route changes must not restart the hub",
      );
      await page.evaluate(() => {
        const c = window.__hubStats.connections.find(
          (item) => item.state === 2,
        );
        c.handler({
          title: "Notification delivery regression",
          content: "Real hook, synthetic transport",
          linkUrl: "/mentor/assignments",
        });
      });
      await page
        .getByText("Notification delivery regression", { exact: true })
        .waitFor();
      await page.getByRole("button", { name: "View", exact: true }).click();
      await page.waitForURL("**/mentor/assignments");
      await page.locator('header button[aria-haspopup="menu"]').click();
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.waitForURL("**/welcome");
      await page.waitForTimeout(300);
      assert.equal(
        await page.evaluate(() => window.__hubStats.active),
        0,
        "Unmount must stop the live hub",
      );
      await page.evaluate(() =>
        window.__hubStats.connections.forEach((c) =>
          c.handler({ title: "Stale notification must be ignored" }),
        ),
      );
      assert.equal(
        await page
          .getByText("Stale notification must be ignored", { exact: true })
          .count(),
        0,
      );
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser?.close();
  server?.kill();
}
