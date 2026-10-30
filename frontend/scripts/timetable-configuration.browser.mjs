// Routed application and real components with isolated HTTP fixtures; no live database writes.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { installFixtures } from "./session-workflow.browser.mjs";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-school-timetable-20261026");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const longName =
  "Communication B2 – Advanced English Communication and Academic Presentation";
const configuration = {
  version: null,
  isDefault: true,
  slots: [
    { number: 1, startTime: "07:00:00", endTime: "09:00:00" },
    { number: 2, startTime: "14:00:00", endTime: "15:30:00" },
  ],
};
try {
  for (const width of process.env.HELIX_TIMETABLE_WIDTHS?.split(",").map(
    Number,
  ) ?? [375, 768, 1024, 1100, 1280, 1440, 1920]) {
    const context = await browser.newContext({
      locale: "en-GB",
      viewport: { width, height: 1000 },
    });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    await installFixtures(context, "Coordinator");
    let current = structuredClone(configuration),
      stale = false;
    const writes = [],
      errors = [];
    await context.route("**/api/timetable/configuration", async (route) => {
      if (route.request().method() === "PUT") {
        const body = route.request().postDataJSON();
        writes.push(body);
        if (stale)
          return route.fulfill({
            status: 409,
            json: {
              message:
                "The slot configuration changed. Reload it before saving again.",
            },
          });
        current = {
          version: "00000000-0000-0000-0000-000000000002",
          slots: body.slots,
        };
      }
      return route.fulfill({ json: current });
    });
    await context.route("**/api/sessions/options", (route) =>
      route.fulfill({
        json: {
          classes: [
            {
              id: 1,
              name: longName,
              courseId: 1,
              courseName: "English",
              programId: 1,
              programName: "Hope",
              canSchedule: true,
            },
          ],
          mentors: [{ id: 7, name: "Nguyen Phuc Hao" }],
        },
      }),
    );
    await context.route(/\/api\/sessions\?/, (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 3,
              classSessionNumber: 8,
              classId: 1,
              className: longName,
              mentorId: 7,
              mentorName: "Nguyen Phuc Hao",
              sessionDate: "2026-12-11",
              startTime: "07:00:00",
              endTime: "09:00:00",
              status: "Upcoming",
              updatedAt: "2026-10-26T00:00:00Z",
              meetingLink: "https://meet.google.com/abc-defg-hij",
            },
            {
              id: 4,
              classSessionNumber: 10,
              classId: 1,
              className: "Afternoon class",
              mentorId: 7,
              mentorName: "Nguyen Phuc Hao",
              sessionDate: "2026-12-13",
              startTime: "14:00:00",
              endTime: "15:30:00",
              status: "Upcoming",
            },
            {
              id: 5,
              classSessionNumber: 9,
              classId: 1,
              className: "Legacy class",
              mentorId: 7,
              mentorName: "Nguyen Phuc Hao",
              sessionDate: "2026-12-12",
              startTime: "10:15:00",
              endTime: "11:45:00",
              status: "Done",
            },
          ],
          totalPages: 1,
          totalCount: 3,
          pageNumber: 1,
          pageSize: 100,
        },
      }),
    );
    const page = await context.newPage();
    if (width === 1440) await page.clock.install();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/coordinator/sessions?week=2026-12-07");
    await page
      .getByRole("button", { name: /Legacy class, Session 9,/ })
      .filter({ visible: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: /Legacy class, Session 9,/ })
        .filter({ visible: true })
        .getByText("Saved time", { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByText(
          /^(Room 302|Present|Absent|Core Lesson & Practice|Midterm Practice Test)$/,
        )
        .count(),
      0,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(
      await page
        .locator('button[aria-label^="' + longName + '"]')
        .filter({ visible: true })
        .evaluateAll((cards) =>
          cards.map((card) => card.scrollWidth > card.clientWidth),
        ),
      [false],
    );
    const onlineCard = page
      .getByRole("button", {
        name: new RegExp("^" + longName + ", Session 8,"),
      })
      .filter({ visible: true });
    await onlineCard.getByText("Session 8", { exact: true }).waitFor();
    await onlineCard.getByText("Online", { exact: true }).waitFor();
    assert.equal(
      await onlineCard
        .getByText("Online", { exact: true })
        .locator('[aria-hidden="true"]')
        .count(),
      1,
    );
    const offlineCard = page
      .getByRole("button", { name: /^Afternoon class, Session 10,/ })
      .filter({ visible: true });
    await offlineCard.getByText("Session 10", { exact: true }).waitFor();
    assert.equal(
      await offlineCard.getByText("Online", { exact: true }).count(),
      0,
    );
    await page.screenshot({
      path: join(output, "timetable-" + width + ".png"),
      fullPage: true,
    });
    if (width >= 1440) {
      const bounds = await offlineCard.boundingBox();
      assert.ok(
        bounds && bounds.height <= 118,
        "Ordinary session cards should remain compact; measured height: " +
          bounds?.height,
      );
    }
    await page
      .getByRole("button", { name: "Configure slots", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "School-wide time slots" });
    await dialog.getByText(/The current school schedule is loaded/).waitFor();
    assert.equal(await dialog.locator('input[type="time"]').count(), 4);
    await dialog
      .getByRole("button", { name: "Remove slot 2", exact: true })
      .click();
    await dialog.getByRole("button", { name: "Add slot", exact: true }).click();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Save slots", exact: true })
        .isDisabled(),
      true,
    );
    const times = dialog.locator('input[type="time"]');
    await times.nth(2).fill("05:00");
    await times.nth(3).fill("06:00");
    assert.equal(
      await dialog
        .getByRole("button", { name: "Save slots", exact: true })
        .isEnabled(),
      true,
    );
    assert.equal(
      await dialog.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
      false,
    );
    assert.equal(
      await times.evaluateAll((inputs) =>
        inputs.some((input, index) => {
          if (index % 2 || !inputs[index + 1]) return false;
          return (
            input.getBoundingClientRect().right >
            inputs[index + 1].getBoundingClientRect().left
          );
        }),
      ),
      false,
      "Start/end time controls must not overlap",
    );
    await page.screenshot({
      path: join(output, "slot-editor-" + width + ".png"),
      fullPage: true,
    });
    await dialog
      .getByRole("button", { name: "Save slots", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].slots.length, 2);
    assert.deepEqual(writes[0].slots, [
      { number: 1, startTime: "05:00", endTime: "06:00" },
      { number: 2, startTime: "07:00", endTime: "09:00" },
    ]);
    assert.equal(writes[0].expectedVersion, configuration.version);
    await page
      .getByRole("button", { name: "Configure slots", exact: true })
      .click();
    stale = true;
    await dialog.locator('input[type="time"]').last().fill("17:30");
    if (width === 1440) {
      current = { ...current, version: "00000000-0000-0000-0000-000000000003" };
      const backgroundRead = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/timetable/configuration" &&
          response.request().method() === "GET",
      );
      await page.clock.fastForward(31_000);
      await backgroundRead;
      assert.equal(
        await dialog.locator('input[type="time"]').last().inputValue(),
        "17:30",
      );
    }
    await dialog
      .getByRole("button", { name: "Save slots", exact: true })
      .click();
    await dialog
      .getByText(
        "The slot configuration changed. Reload it before saving again.",
        { exact: true },
      )
      .waitFor();
    assert.equal(
      writes[1].expectedVersion,
      "00000000-0000-0000-0000-000000000002",
    );
    assert.equal(
      await dialog.locator('input[type="time"]').last().inputValue(),
      "17:30",
    );
    current = { version: null, slots: [] };
    await page.reload();
    await page
      .getByRole("button", {
        name: new RegExp("^" + longName + ", Session 8,"),
      })
      .filter({ visible: true })
      .getByText("Session 8", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: /Legacy class, Session 9,/ })
      .filter({ visible: true })
      .getByText("Session 9", { exact: true })
      .waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      "PASS " +
        width +
        "px: configured rows, exact saved time, long card containment, slot save, conflict retains edits.",
    );
  }
} finally {
  await browser.close();
}
console.log("Screenshots: " + output);
