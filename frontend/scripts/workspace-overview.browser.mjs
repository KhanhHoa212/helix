// Real routed UI, isolated HTTP fixtures. No live school data is changed.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { installWorkspaceFixtures } from "./teaching-workspace.browser.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-workspace-overview-20261027");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
    });
    const initialVersion = "2026-10-27T01:00:00Z";
    const state = await installWorkspaceFixtures(context, {
      sessions: Array.from({ length: 20 }, (_, index) => ({
        id: 901 + index,
        classId: 13,
        className: "Communication B2",
        mentorId: 2,
        mentorName: "Workspace Mentor",
        classSessionNumber: index + 1,
        sessionDate: `2026-12-${String(index + 1).padStart(2, "0")}`,
        startTime: "07:00:00",
        endTime: "09:00:00",
        title: `Lesson ${index + 1}`,
        notes: "TeachingAgendaWithoutSpaces".repeat(18),
        status: [8, 11].includes(index) ? "Done" : "Upcoming",
        meetingLink: "https://meet.google.com/abc-defg-hij",
        updatedAt: initialVersion,
      })),
    });
    const classReads = [],
      writes = [],
      errors = [];
    await context.route(/\/api\/classes(?:\?|$)/, (route) => {
      classReads.push(new URL(route.request().url()));
      return route.fulfill({
        json: {
          items: [
            {
              id: 13,
              name: "Communication B2",
              courseName: "English",
              mentorId: 99,
              status: "Upcoming",
              capacity: 15,
              activeEnrollmentsCount: 0,
              sessionsCount: 20,
            },
          ],
          totalCount: 1,
          totalPages: 1,
          pageNumber: 1,
          pageSize: 10,
        },
      });
    });
    let release, onWrite;
    await context.route(
      "**/api/sessions/901/teaching-details",
      async (route) => {
        const body = route.request().postDataJSON();
        writes.push(body);
        await new Promise((resolve) => {
          release = resolve;
          onWrite?.();
        });
        if (body.expectedUpdatedAt !== state.sessions[0].updatedAt)
          return route.fulfill({
            status: 409,
            json: {
              message:
                "The session was changed by another request. Refresh and try again.",
            },
          });
        Object.assign(state.sessions[0], body, {
          updatedAt: "2026-10-27T03:00:00Z",
        });
        return route.fulfill({ json: state.sessions[0] });
      },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    const tab = (name) =>
      page
        .getByRole("navigation", { name: "Session workspace", exact: true })
        .getByRole("button", { name, exact: true });
    await page.goto(origin + "/mentor/classes/13");
    await page
      .getByRole("button", { name: "Edit details", exact: true })
      .waitFor();
    assert.equal(await tab("Overview").getAttribute("aria-current"), "page");
    assert.equal(
      await page
        .getByRole("link", { name: "Join Classroom", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Create assignment", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .locator("[data-workspace-scroll]")
        .evaluate((node) => node.scrollWidth > node.clientWidth),
      false,
      "Overview must contain long notes without horizontal overflow",
    );
    await page.screenshot({
      path: join(output, `overview-${width}.png`),
      fullPage: true,
    });

    await page.goto(origin + "/mentor/classes/13/sessions/912?tab=unknown");
    await page.getByText("Slot 12 / 20", { exact: true }).waitFor();
    assert.equal(await tab("Overview").getAttribute("aria-current"), "page");
    if (width < 900)
      await page
        .getByRole("button", { name: "Show session slots", exact: true })
        .click();
    await page
      .locator("#session-slots")
      .getByRole("button", { name: "Past", exact: true })
      .click();
    await page.getByText("Slot 12 / 20", { exact: true }).waitFor();
    await page
      .locator('#session-slots button[title="Lesson 12"][aria-current="true"]')
      .waitFor();
    if (width < 900)
      await page
        .getByRole("button", { name: "Collapse slots", exact: true })
        .click();

    await page.goto(
      origin + "/mentor/classes/13/sessions/901?view=session&tab=exercises",
    );
    await page
      .getByRole("button", { name: "Create assignment", exact: true })
      .waitFor();
    assert.equal(
      await tab(width < 640 ? "Exercises" : "Quizzes & Exercises").getAttribute(
        "aria-current",
      ),
      "page",
    );
    await page
      .getByRole("button", {
        name: "Change class: Communication B2",
        exact: true,
      })
      .click();
    await page
      .locator("#workspace-class-switcher")
      .getByRole("button", { name: /Communication B2/ })
      .click();
    await page.waitForURL("**/mentor/classes/13/sessions/901?view=session&tab=overview");
    await tab("Overview").and(page.locator('[aria-current="page"]')).waitFor();
    await page
      .getByRole("button", { name: "Edit details", exact: true })
      .waitFor();
    assert.equal(await tab("Overview").getAttribute("aria-current"), "page");

    await page
      .getByRole("button", { name: "Edit details", exact: true })
      .click();
    const title = page.getByRole("textbox", {
      name: "Session Topic / Title",
      exact: true,
    });
    await title.fill("My unsaved lesson title");
    Object.assign(state.sessions[0], {
      title: "Another coordinator's update",
      updatedAt: "2026-10-27T02:00:00Z",
    });
    // The existing refresh control is hidden at mobile widths. Invoke the same
    // invalidation handler to reproduce a background refresh while editing.
    await page
      .locator('button[aria-label="Refresh workspace data"]')
      .evaluate((button) => button.click());
    await page
      .getByRole("heading", {
        name: "Another coordinator's update",
        exact: true,
      })
      .first()
      .waitFor();
    assert.equal(await title.inputValue(), "My unsaved lesson title");
    const firstWrite = new Promise((resolve) => {
      onWrite = resolve;
    });
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await firstWrite;
    assert.equal(await title.isDisabled(), true);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].expectedUpdatedAt, initialVersion);
    await page
      .locator("form")
      .filter({ has: title })
      .evaluate((form) => {
        form.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      });
    assert.equal(
      writes.length,
      1,
      "Double submission must not create another mutation",
    );
    release();
    await page
      .getByRole("dialog")
      .getByText(
        "The session was changed by another request. Refresh and try again.",
        { exact: true },
      )
      .waitFor();
    assert.equal(await title.inputValue(), "My unsaved lesson title");
    assert.equal(state.sessions[0].title, "Another coordinator's update");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page
      .getByRole("button", { name: "Edit details", exact: true })
      .click();
    await title.fill("Reviewed lesson title");
    const nextWrite = new Promise((resolve) => {
      onWrite = resolve;
    });
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await nextWrite;
    assert.equal(writes[1].expectedUpdatedAt, "2026-10-27T02:00:00Z");
    release();
    await page
      .getByRole("button", { name: "Edit details", exact: true })
      .waitFor();
    await page
      .getByRole("heading", { name: "Reviewed lesson title", exact: true })
      .first()
      .waitFor();

    await page.goto(origin + "/mentor/classes");
    await page
      .getByRole("heading", { name: "Communication B2", exact: true })
      .waitFor();
    assert.ok(classReads.length >= 3);
    assert.equal(
      classReads.some((url) => url.searchParams.has("mentorId")),
      false,
      "Mentor class lists must use server-authorized scope, including individual session assignments",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(state.unexpected, []);
    await context.close();
    console.log(
      `PASS ${width}px: default/invalid tab → Overview, explicit Exercises, class switch, filtered/deep-link ordinal, one join action, edit version/conflict/retry, busy form and assigned-class scope.`,
    );
  }
} finally {
  await browser.close();
}
console.log("Screenshots: " + output);
