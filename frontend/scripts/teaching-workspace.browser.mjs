// Real React UI + synthetic HTTP contracts. No project database/storage writes.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const stamp = "2026-10-22T03:00:00Z";
const classItem = {
  id: 13,
  name: "Communication B2",
  courseName: "English Communication",
  mentorId: 2,
  status: "Upcoming",
  capacity: 15,
  activeEnrollmentsCount: 0,
};
const sessions = Array.from({ length: 10 }, (_, index) => ({
  id: 901 + index,
  classId: 13,
  className: classItem.name,
  mentorId: 2,
  sessionDate: new Date(Date.UTC(2026, 9, 25 + index * 7))
    .toISOString()
    .slice(0, 10),
  startTime: "07:00:00",
  endTime: "09:00:00",
  title: null,
  status: index === 6 ? "Cancelled" : "Upcoming",
  updatedAt: stamp,
}));
const titles = [
  "Everyday conversations: reading comprehension",
  "Past simple and past continuous",
  "A weekend to remember — written reflection and supporting examples",
];
const makeAssignments = () =>
  titles.map((title, index) => ({
    id: 11 + index,
    classId: 13,
    sessionId: 901,
    className: classItem.name,
    title,
    skillAreaId: index + 1,
    skillAreaName: ["Reading", "Grammar", "Writing"][index],
    deadline: `2026-10-${25 + index * 2}T16:59:00Z`,
    status: index === 0 ? "Published" : "Draft",
    maxScore: index === 2 ? 20 : 10,
    hasInteractiveExercise: index < 2,
    allowResubmission: false,
    maxResubmissionCount: 0,
    maxSubmissionFiles: 1,
    allowLateSubmission: false,
    latePenaltyPercent: 0,
    updatedAt: stamp,
  }));
const paged = (items, pageSize = 10) => ({
  items,
  totalCount: items.length,
  pageSize,
  pageNumber: 1,
  totalPages: 1,
});

export async function installWorkspaceFixtures(context, state = {}) {
  state.rows ??= makeAssignments();
  state.mode ??= "data";
  state.writes ??= [];
  state.unexpected ??= [];
  state.sessions ??= sessions;
  state.sessionRequests ??= [];
  await context.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
  await context.route("**/*microsoft_signalr*.js*", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
    export const HubConnectionState={Disconnected:0,Connected:1};
    export const LogLevel={Warning:3};
    export class HubConnectionBuilder {
      withUrl(){return this} withAutomaticReconnect(){return this} configureLogging(){return this}
      build(){return {state:0,on(){},onreconnected(){},start(){return Promise.resolve()},stop(){return Promise.resolve()}}}
    }
  `,
    }),
  );
  await context.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      method = request.method();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const pathname = url.pathname.toLowerCase();
    if (pathname === "/api/auth/refresh")
      return route.fulfill({
        json: {
          isAuthenticated: true,
          accessToken: "synthetic-workspace",
          user: {
            id: 2,
            role: "Mentor",
            status: "Active",
            fullName: "Workspace Mentor",
            email: "mentor@example.invalid",
          },
        },
      });
    if (pathname.includes("/notifications/hub")) return route.abort();
    if (pathname === "/api/notifications/unread-count")
      return route.fulfill({ json: { count: 0 } });
    if (pathname.startsWith("/api/notifications"))
      return route.fulfill({ json: paged([]) });
    if (pathname === "/api/classes")
      return route.fulfill({
        json: paged([
          {
            ...classItem,
            sessionsCount: state.sessions.filter(
              (row) => row.status !== "Cancelled",
            ).length,
          },
        ]),
      });
    if (pathname === "/api/classes/13")
      return route.fulfill({
        json: {
          ...classItem,
          sessionsCount: state.sessions.length,
          nonCancelledSessionsCount: state.sessions.filter(
            (row) => row.status !== "Cancelled",
          ).length,
        },
      });
    if (pathname === "/api/sessions") {
      const pageNumber = Number(url.searchParams.get("pageNumber") || 1);
      const pageSize = Number(url.searchParams.get("pageSize") || 10);
      const excludeCancelled =
        url.searchParams.get("excludeCancelled") === "true";
      state.sessionRequests.push({ pageNumber, pageSize, excludeCancelled });
      const filtered = state.sessions.filter(
        (row) =>
          (!excludeCancelled || row.status !== "Cancelled") &&
          (!url.searchParams.get("status") ||
            row.status === url.searchParams.get("status")),
      );
      return route.fulfill({
        json: {
          ...paged(filtered, pageSize),
          pageNumber,
          totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
          items: filtered.slice(
            (pageNumber - 1) * pageSize,
            pageNumber * pageSize,
          ),
        },
      });
    }
    if (/^\/api\/sessions\/\d+$/.test(pathname))
      return route.fulfill({
        json: state.sessions.find(
          (row) => row.id === Number(pathname.split("/").at(-1)),
        ),
      });
    if (/^\/api\/sessions\/\d+\/materials$/.test(pathname) && method === "GET")
      return route.fulfill({ json: [] });
    if (pathname === "/api/assignments/options")
      return route.fulfill({
        json: {
          classes: [{ id: 13, name: classItem.name }],
          skillAreas: [
            { id: 1, name: "Reading" },
            { id: 2, name: "Grammar" },
            { id: 3, name: "Writing" },
          ],
        },
      });
    if (pathname === "/api/assignments" && method === "GET") {
      if (url.searchParams.get("unassignedOnly") === "true")
        return route.fulfill({ json: paged([]) });
      const sessionId = Number(url.searchParams.get("sessionId"));
      if (sessionId && state.mode === "loading")
        await new Promise((resolve) => setTimeout(resolve, 1500));
      if (sessionId && state.mode === "error")
        return route.fulfill({
          status: 503,
          json: { message: "Assignment service unavailable" },
        });
      return route.fulfill({
        json: paged(
          state.mode === "empty" || (sessionId && sessionId !== 901)
            ? []
            : state.rows,
        ),
      });
    }
    if (/^\/api\/assignments\/\d+$/.test(pathname) && method === "GET")
      return route.fulfill({
        json: state.rows.find(
          (row) => row.id === Number(pathname.split("/").at(-1)),
        ),
      });
    if (
      pathname.startsWith("/api/assignments/") &&
      ["PUT", "POST", "DELETE"].includes(method)
    ) {
      state.writes.push({
        method,
        path: pathname,
        body: request.postData() ? request.postDataJSON() : null,
      });
      const id = Number(pathname.split("/")[3]);
      const row = state.rows.find((row) => row.id === id);
      assert.ok(row, `Known assignment required: ${pathname}`);
      if (method === "DELETE") {
        state.rows = state.rows.filter((row) => row.id !== id);
        return route.fulfill({ status: 204 });
      }
      const body = request.postDataJSON();
      assert.equal(body.expectedUpdatedAt, row.updatedAt);
      if (pathname.endsWith("/publish")) row.status = "Published";
      else if (pathname.endsWith("/close")) row.status = "Closed";
      else Object.assign(row, body);
      return route.fulfill({ json: row });
    }
    if (method !== "GET") state.unexpected.push(`${method} ${pathname}`);
    return route.fulfill({ json: paged([]) });
  });
  return state;
}

async function checkSlotLayout(browser, origin, out) {
  for (const [width, height] of [
    [375, 640],
    [768, 640],
    [1024, 640],
    [1280, 640],
    [1920, 900],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      timezoneId: "Asia/Bangkok",
    });
    const twentySlots = Array.from({ length: 20 }, (_, index) => ({
      ...sessions[index % 10],
      status: "Upcoming",
      id: 901 + index,
      sessionDate: new Date(Date.UTC(2026, 9, 25 + index * 7))
        .toISOString()
        .slice(0, 10),
    }));
    const state = await installWorkspaceFixtures(context, {
      sessions: [
        ...twentySlots,
        ...twentySlots.slice(0, 10).map((row, index) => ({
          ...row,
          id: 800 + index,
          status: "Cancelled",
        })),
      ],
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const target = `${origin}/mentor/classes/13?view=session`;
    await page.goto(target);
    await page
      .getByRole("heading", { name: classItem.name, exact: true })
      .waitFor();
    if (width < 900)
      await page
        .getByRole("button", { name: "Show session slots", exact: true })
        .click();
    const panel = page.locator("#session-slots");
    await panel.locator('button[title="Slot #10"]').waitFor();
    await page.screenshot({
      path: join(out, `slot-layout-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
    const nested = await panel.evaluate((root) =>
      [root, ...root.querySelectorAll("*")]
        .filter((node) => {
          const style = getComputedStyle(node);
          const rect = node.getBoundingClientRect();
          return (
            rect.width > 1 &&
            rect.height > 1 &&
            /auto|scroll|hidden/.test(style.overflowY) &&
            node.scrollHeight > node.clientHeight + 1
          );
        })
        .map((node) => ({ tag: node.tagName, className: node.className })),
    );
    assert.deepEqual(
      nested,
      [],
      `Slot list must not scroll or clip inside its panel at ${width}×${height}`,
    );
    assert.equal(await panel.locator('button[title^="Slot #"]').count(), 10);
    const footer = panel.getByRole("navigation", {
      name: "Slot pages",
      exact: true,
    });
    await footer
      .getByRole("button", { name: "Next page", exact: true })
      .click();
    await panel.locator('button[title="Slot #20"]').waitFor();
    assert.equal(
      await panel.locator('button[title^="Slot #"]').count(),
      10,
      "Exactly ten rows, not a previous selection plus ten new rows",
    );
    await page.getByText("Slot 11 / 20", { exact: true }).waitFor();
    assert.equal(
      await footer
        .getByRole("button", { name: "Next page", exact: true })
        .isDisabled(),
      true,
    );
    await panel.locator('button[title="Slot #12"]').click();
    await page.waitForURL("**/sessions/912?view=session&tab=overview");
    if (width < 900)
      await page
        .getByRole("button", { name: "Show session slots", exact: true })
        .click();
    await footer
      .getByRole("button", { name: "Previous page", exact: true })
      .click();
    await panel.locator('button[title="Slot #1"]').waitFor();
    assert.equal(await panel.locator('button[title^="Slot #"]').count(), 10);
    await page.getByText("Slot 01 / 20", { exact: true }).waitFor();

    if (width >= 768) {
      await footer
        .getByRole("button", { name: "Next page", exact: true })
        .click();
      await panel.locator('button[title="Slot #20"]').waitFor();
      state.sessions = state.sessions.slice(0, 10);
      await page
        .getByRole("button", { name: "Refresh workspace data", exact: true })
        .click();
      await panel.locator('button[title="Slot #1"]').waitFor();
      await footer.waitFor({ state: "detached" });
      assert.equal(await panel.locator('button[title^="Slot #"]').count(), 10);
      assert.equal(
        await footer.count(),
        0,
        "Clamp a removed last page and hide single-page navigation",
      );
      assert.equal(
        await page.getByText(/No session slots scheduled yet/).count(),
        0,
      );
    }

    // Class picker must paint above the sidebar, not behind it (the reported overlap).
    await panel.getByRole("button", { name: "Upcoming", exact: true }).click();
    await page.getByText("Selected session", { exact: true }).waitFor();
    assert.equal(
      await panel.locator('button[title^="Slot #"]').count(),
      0,
      "A filtered position must not be presented as the original class slot number",
    );
    assert.equal(
      (
        await page
          .getByRole("navigation", { name: "Class workspace", exact: true })
          .getByRole("button", { name: /Slots/ })
          .innerText()
      ).replace(/\s+/g, ""),
      `Slots${state.sessions.filter((row) => row.status !== "Cancelled").length}`,
    );
    await panel.getByRole("button", { name: "All", exact: true }).click();
    await panel.locator('button[title="Slot #1"]').waitFor();
    await page
      .getByRole("button", {
        name: `Change class: ${classItem.name}`,
        exact: true,
      })
      .click();
    const picker = page.locator("#workspace-class-switcher");
    await picker.getByRole("button", { name: /Communication B2/ }).waitFor();
    const uncovered = await picker.evaluate((root) => {
      const rect = root.getBoundingClientRect();
      if (
        rect.left < 0 ||
        rect.right > innerWidth ||
        rect.top < 0 ||
        rect.bottom > innerHeight
      )
        return false;
      return [...root.querySelectorAll("button")].every((button) => {
        const r = button.getBoundingClientRect();
        return root.contains(
          document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
        );
      });
    });
    assert.equal(
      uncovered,
      true,
      `Class picker must remain above slot/content layers at ${width}px`,
    );
    await page.screenshot({
      path: join(out, `class-picker-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    assert.equal(
      state.sessionRequests.every(
        (request) => request.pageSize === 100 && request.excludeCancelled,
      ),
      true,
      "The complete non-cancelled timetable is read for whole-class progress, then shown ten rows per page",
    );
    for (const [label, title] of [
      ["Materials", "Class Materials"],
      ["Assignments", "Class Assignments"],
    ]) {
      await page
        .getByRole("navigation", { name: "Class workspace", exact: true })
        .getByRole("button", { name: new RegExp(label) })
        .click();
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      assert.equal(
        await page.locator("h1").count(),
        1,
        "Embedded Class views must not duplicate the page h1",
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      const nestedViewScroll = await page
        .locator("[data-workspace-scroll]")
        .evaluate(
          (root) =>
            [...root.querySelectorAll("*")].filter((node) => {
              const rect = node.getBoundingClientRect();
              return (
                rect.width > 1 &&
                rect.height > 1 &&
                /auto|scroll/.test(getComputedStyle(node).overflowY) &&
                node.scrollHeight > node.clientHeight + 1
              );
            }).length,
        );
      assert.equal(
        nestedViewScroll,
        0,
        "Class view content uses the workspace scroll owner, not nested scroll panes",
      );
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(state.writes, []);
    await context.close();
    console.log(
      `PASS slot layout ${width}×${height}: 10/20 slots, paging/selection, no nested slot scroll, unobscured class picker, embedded Class views.`,
    );
  }
}

async function run() {
  const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
  const out = join(tmpdir(), "helix-workspace-redesign");
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    await checkSlotLayout(browser, origin, out);
    if (process.argv.includes("--layout-only")) return;
    for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
      const context = await browser.newContext({
        viewport: { width, height: 950 },
        timezoneId: "Asia/Bangkok",
      });
      const state = await installWorkspaceFixtures(context);
      const page = await context.newPage();
      const errors = [];
      const transport = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("requestfailed", (request) =>
        transport.push({
          path: new URL(request.url()).pathname,
          failure: request.failure()?.errorText,
        }),
      );
      page.on("response", (response) => {
        if (response.status() >= 400)
          transport.push({
            path: new URL(response.url()).pathname,
            status: response.status(),
          });
      });
      const target = `${origin}/mentor/classes/13/sessions/901?view=session&tab=exercises`;
      await page.goto(target);
      await page
        .getByRole("heading", { name: titles[0], exact: true })
        .waitFor()
        .catch(async (error) => {
          await page.screenshot({
            path: join(out, `failure-${width}.png`),
            fullPage: true,
          });
          console.error({
            url: page.url(),
            headings: await page.locator("h1,h2").allTextContents(),
            errors,
            transport,
          });
          throw error;
        });
      assert.equal(await page.locator("h1").count(), 1);
      assert.equal(
        await page
          .getByRole("button", { name: "Create assignment", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await page
          .getByRole("navigation", { name: "Class workspace", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await page
          .getByRole("navigation", { name: "Slot pages", exact: true })
          .count(),
        0,
      );
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      const tabs = await page
        .getByRole("navigation", { name: "Session workspace", exact: true })
        .evaluate((node) => ({
          width: node.clientWidth,
          content: node.scrollWidth,
        }));
      assert.ok(
        tabs.content <= tabs.width + 1,
        `Session tabs fit at ${width}px`,
      );
      await page.screenshot({
        path: join(out, `after-${width}.png`),
        fullPage: true,
      });

      const more = page.getByRole("button", {
        name: `More options for ${titles[0]}`,
        exact: true,
      });
      await more.click();
      const menu = page.getByRole("menu");
      assert.equal(
        await menu
          .getByRole("menuitem", { name: "Publish to class", exact: true })
          .count(),
        0,
      );
      assert.equal(
        await menu
          .getByRole("menuitem", { name: "Files", exact: true })
          .count(),
        0,
      );
      await menu
        .getByRole("menuitem", { name: "Edit details & deadline", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Edit assignment details", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await more.click();
      const box = await menu.boundingBox();
      assert.ok(
        box.x >= 0 && box.x + box.width <= width,
        `Action menu fits at ${width}px`,
      );
      await page.keyboard.press("Escape");
      assert.equal(await more.getAttribute("aria-expanded"), "false");

      await page
        .getByRole("button", { name: "Create assignment", exact: true })
        .click();
      const create = page.getByRole("dialog", {
        name: "Create assignment",
        exact: true,
      });
      await create.waitFor();
      await create.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(
        state.writes.length,
        0,
        "Opening/closing UI must not write data",
      );

      await page
        .getByRole("button", { name: "Reuse assignment", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Reuse assignment", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();

      if (width < 900) {
        const slotsTrigger = page.getByRole("button", {
          name: "Show session slots",
          exact: true,
        });
        await slotsTrigger.click();
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#session-slots").count(), 0);
        assert.equal(
          await slotsTrigger.evaluate(
            (node) => node === document.activeElement,
          ),
          true,
        );
      }

      if (width === 375) {
        const original = { ...state.rows[1] };
        Object.assign(state.rows[1], {
          title:
            "A detailed assignment title with supporting examples and additional instructions "
              .repeat(3)
              .slice(0, 200),
          maxScore: 1284500,
        });
        state.rows[0].maxScore = 0;
        await page.reload();
        await page
          .getByRole("heading", { name: state.rows[1].title, exact: true })
          .waitFor();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
        Object.assign(state.rows[1], original);
        state.rows[0].maxScore = 10;
        state.mode = "loading";
        await page.reload();
        await page
          .getByRole("status", { name: "Loading assignments", exact: true })
          .waitFor();
        state.mode = "data";
        await page
          .getByRole("heading", { name: titles[0], exact: true })
          .waitFor();
      }

      if (width < 900)
        await page
          .getByRole("button", { name: "Show session slots", exact: true })
          .click();
      await page.locator('#session-slots button[title="Slot #2"]').click();
      await page.waitForURL("**/sessions/902?view=session&tab=exercises");
      await page
        .getByText(
          "No assignments in this slot. Create an assignment or reuse one from your classes.",
          { exact: true },
        )
        .waitFor();
      if (width < 900)
        assert.equal(await page.locator("#session-slots").count(), 0);

      state.mode = "error";
      await page.goto(target);
      await page
        .getByText("Assignment service unavailable", { exact: true })
        .waitFor();
      state.mode = "data";
      await page
        .getByRole("button", { name: "Try again", exact: true })
        .click();
      await page
        .getByRole("heading", { name: titles[0], exact: true })
        .waitFor();
      const fileMenu = page.getByRole("button", {
        name: `More options for ${titles[2]}`,
        exact: true,
      });
      await fileMenu.click();
      await page
        .getByRole("menuitem", { name: "Publish to class", exact: true })
        .click();
      const confirm = page.getByRole("dialog", {
        name: "Publish assignment?",
        exact: true,
      });
      await confirm
        .getByRole("button", { name: "Publish", exact: true })
        .click();
      await page
        .getByText("Assignment published to class.", { exact: true })
        .waitFor();
      await page
        .getByRole("article")
        .filter({ hasText: titles[2] })
        .getByRole("button", { name: "Grade", exact: true })
        .waitFor();
      assert.equal(state.writes.length, 1);
      await page.goto(`${origin}/mentor/classes/13/sessions/907?view=session`);
      await page
        .getByText("This session was cancelled", { exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Create assignment", exact: true })
          .count(),
        0,
      );
      await page
        .getByRole("button", { name: "Back to class schedule", exact: true })
        .click();
      await page.waitForURL(`${origin}/mentor/classes/13?view=session`);
      if (width < 900)
        await page
          .getByRole("button", { name: "Show session slots", exact: true })
          .click();
      assert.equal(
        await page
          .locator('#slot-status-filter option[value="Cancelled"]')
          .count(),
        0,
      );
      assert.equal(
        await page
          .locator("#session-slots")
          .getByText("Cancelled", { exact: true })
          .count(),
        0,
      );
      state.sessions = state.sessions.map((row) => ({
        ...row,
        status: "Cancelled",
      }));
      await page.goto(`${origin}/mentor/classes/13?view=session`);
      await page.getByText(/No session slots scheduled yet/).waitFor();
      assert.equal(await page.locator("#session-slots").count(), 0);
      assert.deepEqual(state.unexpected, []);
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${width}px: real workspace layout, unique actions, menus, edit/create dialogs, slot routing, empty/error/retry and publish (synthetic HTTP; no DB writes).`,
      );
      await context.close();
    }
    console.log(`Screenshots: ${out}`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await run();
