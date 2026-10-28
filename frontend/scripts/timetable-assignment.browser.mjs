// Real routed UI with isolated HTTP fixtures. No live school data is changed.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const origin = process.env.HELIX_WORKSPACE_ORIGIN || "http://127.0.0.1:5173";
const output = join(tmpdir(), "helix-timetable-assignment-20261027");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 1100, 1440, 1920]) {
    const context = await browser.newContext({
      locale: "en-GB",
      viewport: { width, height: 1000 },
    });
    await context.addInitScript(() =>
      localStorage.setItem("helix.ui.language.v1", "en"),
    );
    await installFixtures(context, "Coordinator");
    const items = [
      {
        id: 3,
        classId: 1,
        className: "Class A",
        mentorId: 7,
        mentorName: "Mentor A",
        sessionDate: "2026-12-11",
        startTime: "19:00:00",
        endTime: "20:00:00",
        classSessionNumber: 8,
        status: "Upcoming",
        updatedAt: "2026-10-27T00:00:00Z",
      },
      {
        id: 4,
        classId: 2,
        className: "Class B",
        mentorId: 8,
        mentorName: "Mentor B",
        sessionDate: "2026-12-11",
        startTime: "19:00:00",
        endTime: "20:30:00",
        classSessionNumber: 9,
        status: "Upcoming",
        updatedAt: "2026-10-27T00:00:00Z",
      },
    ];
    const writes = [],
      errors = [];
    await context.route("**/api/timetable/configuration", (route) =>
      route.fulfill({
        json: {
          version: null,
          isDefault: true,
          slots: [
            { number: 1, startTime: "07:00:00", endTime: "09:00:00" },
            { number: 2, startTime: "19:00:00", endTime: "20:30:00" },
          ],
        },
      }),
    );
    await context.route("**/api/sessions/options", (route) =>
      route.fulfill({
        json: {
          classes: [1, 2, 3].map((id, index) => ({
            id,
            name: "Class " + "ABC"[index],
            courseId: id === 3 ? 2 : 1,
            courseName: "English",
            programId: id === 3 ? 2 : 1,
            programName: id === 3 ? "Advanced" : "Hope",
            canSchedule: true,
          })),
          mentors: [7, 8, 9].map((id, index) => ({
            id,
            name: "Mentor " + "ABC"[index],
          })),
        },
      }),
    );
    await context.route(/\/api\/sessions(?:\?|$)/, async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (request.method() === "POST") {
        const input = request.postDataJSON();
        writes.push(input);
        const conflict = items.some(
          (item) =>
            item.sessionDate === input.sessionDate &&
            item.startTime.slice(0, 5) < input.endTime &&
            item.endTime.slice(0, 5) > input.startTime &&
            (item.classId === input.classId ||
              item.mentorId === input.mentorId),
        );
        if (conflict)
          return route.fulfill({
            status: 409,
            json: {
              message:
                "The class or assigned mentor already has an overlapping session.",
            },
          });
        const session = {
          ...input,
          id: items.length + 20,
          className: "Class C",
          mentorName: "Mentor C",
          status: "Upcoming",
          classSessionNumber: 10,
          updatedAt: "2026-10-27T00:00:00Z",
        };
        items.push(session);
        return route.fulfill({ status: 201, json: session });
      }
      const filtered = items.filter(
        (item) =>
          (!url.searchParams.get("fromDate") ||
            item.sessionDate >= url.searchParams.get("fromDate")) &&
          (!url.searchParams.get("toDate") ||
            item.sessionDate <= url.searchParams.get("toDate")) &&
          (!url.searchParams.get("classId") ||
            item.classId === Number(url.searchParams.get("classId"))) &&
          (!url.searchParams.get("mentorId") ||
            item.mentorId === Number(url.searchParams.get("mentorId"))) &&
          (!url.searchParams.get("programId") ||
            (item.classId === 3 ? 2 : 1) ===
              Number(url.searchParams.get("programId"))) &&
          (!url.searchParams.get("courseId") ||
            (item.classId === 3 ? 2 : 1) ===
              Number(url.searchParams.get("courseId"))),
      );
      return route.fulfill({
        json: {
          items: filtered,
          totalPages: 1,
          totalCount: filtered.length,
          pageNumber: 1,
          pageSize: 100,
        },
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      origin + "/coordinator/sessions?week=2026-12-07&programId=1&courseId=1",
    );
    await page
      .getByRole("button", { name: /^Class A, Session 8,/ })
      .filter({ visible: true })
      .waitFor();
    assert.equal(
      await page.getByText("Saved time", { exact: true }).count(),
      0,
    );
    if (width >= 1100) {
      const board = page.getByTestId("timetable-desktop");
      assert.equal(
        await board
          .locator("strong")
          .filter({ hasText: /^Time slot 2$/ })
          .count(),
        1,
      );
      const parentA = page
        .getByRole("button", { name: /^Class A, Session 8,/ })
        .filter({ visible: true })
        .locator("..");
      assert.equal(
        await parentA
          .getByRole("button", { name: /^Class B, Session 9,/ })
          .count(),
        1,
      );
    }
    const openAssignment = async (date, slot) => {
      const label =
        "Create session on " +
        date +
        (width >= 1100 ? ", Time slot " + slot : "");
      await page
        .getByRole("button", { name: label, exact: true })
        .filter({ visible: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Create session",
        exact: true,
      });
      if (width < 1100)
        await dialog
          .getByRole("combobox", { name: "School time slot", exact: true })
          .selectOption(String(slot));
      assert.equal(
        await dialog
          .getByRole("combobox", { name: "School time slot", exact: true })
          .inputValue(),
        String(slot),
      );
      return dialog;
    };
    let dialog = await openAssignment("2026-12-07", 1);
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .selectOption("3");
    await dialog
      .getByRole("combobox", { name: "Mentor", exact: true })
      .selectOption("9");
    await dialog
      .getByRole("button", { name: "Create session", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(items.length, 3);
    assert.equal(new URL(page.url()).searchParams.has("programId"), false);
    assert.equal(new URL(page.url()).searchParams.has("courseId"), false);
    await page.goto(
      origin + "/coordinator/sessions?week=2026-12-07&classId=1&mentorId=7",
    );
    await page
      .getByRole("button", { name: /^Class A, Session 8,/ })
      .filter({ visible: true })
      .waitFor();
    dialog = await openAssignment("2026-12-11", 2);
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "Class", exact: true })
        .isEnabled(),
      true,
    );
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .selectOption("1");
    await dialog
      .getByRole("combobox", { name: "Mentor", exact: true })
      .selectOption("9");
    await dialog
      .getByRole("button", { name: "Create session", exact: true })
      .click();
    await dialog
      .getByText(
        "The class or assigned mentor already has an overlapping session.",
        { exact: true },
      )
      .waitFor();
    assert.equal(items.length, 3);
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .selectOption("3");
    await dialog
      .getByRole("combobox", { name: "Mentor", exact: true })
      .selectOption("7");
    const secondConflict = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/sessions" &&
        response.request().method() === "POST" &&
        response.status() === 409,
    );
    await dialog
      .getByRole("button", { name: "Create session", exact: true })
      .click();
    await secondConflict;
    assert.equal(items.length, 3);
    await dialog
      .getByRole("combobox", { name: "Mentor", exact: true })
      .selectOption("9");
    await dialog
      .getByRole("button", { name: "Create session", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(items.length, 4);
    assert.equal(new URL(page.url()).searchParams.has("classId"), false);
    assert.equal(new URL(page.url()).searchParams.has("mentorId"), false);
    const card = page
      .getByRole("button", { name: /^Class A, Session 8,/ })
      .filter({ visible: true });
    await card.click();
    const details = page.getByRole("dialog", { name: "Class A", exact: true });
    await details
      .getByRole("button", { name: "Assign another class", exact: true })
      .click();
    dialog = page.getByRole("dialog", { name: "Create session", exact: true });
    await dialog.waitFor();
    assert.equal(
      await dialog
        .getByRole("combobox", { name: "School time slot", exact: true })
        .inputValue(),
      "2",
    );
    assert.equal(
      await dialog.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
      false,
    );
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: join(output, "assignments-" + width + ".png"),
      fullPage: true,
    });
    dialog = await openAssignment("2026-12-07", 1);
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .selectOption("3");
    await dialog
      .getByRole("combobox", { name: "Mentor", exact: true })
      .selectOption("9");
    await dialog.getByLabel(/^Date/).fill("2026-12-15");
    await dialog
      .getByRole("button", { name: "Create session", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).searchParams.get("week"), "2026-12-15");
    await page
      .getByRole("button", { name: /^Class C, Session 10, 2026-12-15/ })
      .filter({ visible: true })
      .waitFor();
    assert.deepEqual(errors, []);
    assert.equal(writes.length, 5);
    await context.close();
    console.log(
      "PASS " +
        width +
        "px: default hours, one row per start, empty/occupied assignment, resource conflicts and other-class option.",
    );
  }
} finally {
  await browser.close();
}
console.log("Screenshots: " + output);
