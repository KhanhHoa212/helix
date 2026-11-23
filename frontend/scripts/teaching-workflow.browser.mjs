// Routed overview regression; deterministic HTTP contracts, no school data writes.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { installWorkspaceFixtures } from "./teaching-workspace.browser.mjs";
const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const out = "artifacts/session-overview";
await mkdir(out, { recursive: true });
const labels = JSON.parse(
  await readFile("src/shared/i18n/locales/vi.json", "utf8"),
).mentor;
const browser = await chromium.launch({ channel: "chrome", headless: true }),
  checks = [];
try {
  for (const width of [375, 917, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "vi"),
    );
    const state = await installWorkspaceFixtures(context),
      writes = [],
      errors = [];
    state.sessions = state.sessions.map((s) => ({
      ...s,
      mentorName: "Nguyen Phuc Hao",
      notes: "Preserve the existing teaching notes.",
    }));
    await context.route(
      "**/api/sessions/901/teaching-details",
      async (route) => {
        const body = route.request().postDataJSON();
        writes.push(body);
        Object.assign(state.sessions[0], body, {
          updatedAt: "2026-11-16T14:00:01Z",
        });
        await route.fulfill({
          json: { ...state.sessions[0], classSessionNumber: null },
        });
      },
    );
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      origin + "/mentor/classes/13/sessions/901?view=session&tab=overview",
    );
    const overview = page.locator("[data-session-overview]");
    await overview.waitFor();
    assert.equal(
      await page.getByText(labels.workflowTitle, { exact: true }).count(),
      0,
    );
    assert.equal(await overview.locator("textarea").count(), 0);
    assert.equal(
      await overview.getByRole("button").count(),
      1,
    );
    await overview
      .getByRole("button", { name: labels.editDetails, exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.locator("textarea").count(), 0);
    const meeting = dialog.getByRole("textbox", {
      name: labels.meetingLinkGoogleMeetZoom,
      exact: true,
    });
    const recording = dialog.getByRole("textbox", {
      name: labels.recordingLink,
      exact: true,
    });
    await meeting.fill("http://meet.example.test/unsafe");
    assert.equal(await meeting.evaluate((e) => e.validity.valid), false);
    assert.equal(writes.length, 0);
    await meeting.fill("https://meet.google.com/abc-defg-hij");
    await recording.fill("https://example.test/lesson-recording");
    assert.equal(writes.length, 0, "Editing links does not autosave");
    await dialog
      .getByRole("button", { name: labels.saveChanges, exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].notes, "Preserve the existing teaching notes.");
    assert.equal(writes[0].meetingLink, "https://meet.google.com/abc-defg-hij");
    await page.reload();
    await overview.waitFor();
    assert.equal(
      await overview
        .getByRole("link", { name: labels.joinClassroom, exact: true })
        .getAttribute("href"),
      writes[0].meetingLink,
    );
    assert.equal(
      await overview
        .getByRole("link", { name: labels.workflowWatchRecording, exact: true })
        .getAttribute("href"),
      writes[0].recordingLink,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    await page.screenshot({
      path: `${out}/overview-${width}.png`,
      fullPage: true,
    });
    state.sessions[0].mentorId = 99;
    await page.reload();
    await overview.waitFor();
    assert.equal(
      await overview
        .getByRole("button", { name: labels.editDetails, exact: true })
        .count(),
      0,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(state.unexpected, []);
    checks.push(
      `${width}px: compact information/links only; explicit save, HTTPS validation, note preservation, reload, read-only access and no overflow`,
    );
    console.log("PASS", checks.at(-1));
    await context.close();
  }
  await writeFile(`${out}/result.json`, JSON.stringify(checks, null, 2));
} finally {
  await browser.close();
}
