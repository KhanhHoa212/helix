// Synthetic exercise API fixtures; no project DB records or files are changed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { tmpdir } from "node:os";
import { join } from "node:path";

const origin = "http://127.0.0.1:4199";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4199",
    "--strictPort",
  ],
  { cwd: new URL("..", import.meta.url), stdio: "ignore" },
);
let browser;
const height = (locator) => locator.evaluate((node) => node.clientHeight);
async function fits(locator) {
  assert.equal(
    await locator.evaluate((node) => getComputedStyle(node).resize),
    "none",
  );
  assert.ok(
    await locator.evaluate(
      (node) => node.scrollHeight <= node.clientHeight + 1,
    ),
    "All text must fit without vertical clipping",
  );
}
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
  assert.ok(ready);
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
    await page.route("**/hubs/**", (route) => route.abort());
    let draft = {
      questions: [
        {
          id: "q1",
          kind: "SingleChoice",
          prompt: "Imported question",
          context: "Imported passage",
          options: [
            { id: "A", text: "Water" },
            { id: "B", text: "Fire" },
          ],
          acceptedAnswers: ["A"],
          points: 10,
          sourcePage: 1,
          reviewed: true,
          image: null,
          explanation: null,
        },
        {
          id: "q2",
          kind: "ShortAnswer",
          prompt: "Second question",
          context: "",
          options: [],
          acceptedAnswers: Array.from(
            { length: 14 },
            (_, i) => `Imported answer ${i + 1}`,
          ),
          points: 10,
          sourcePage: 1,
          reviewed: true,
          image: null,
          explanation: null,
        },
      ],
      reviewedPages: [1],
      coverageNotes: "Both questions reviewed",
    };
    const writes = [];
    let assignmentStatus = "Draft";
    await page.route("**/api/**", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/auth/refresh")
        return route.fulfill({
          json: {
            isAuthenticated: true,
            accessToken: "synthetic",
            user: {
              id: 2,
              role: "Mentor",
              status: "Active",
              fullName: "Review Mentor",
              email: "review@example.invalid",
            },
          },
        });
      if (url.pathname.endsWith("/draft")) {
        writes.push(request.postDataJSON());
        draft = writes.at(-1).draft;
        return route.fulfill({ status: 204 });
      }
      if (url.pathname.endsWith("/review"))
        return route.fulfill({
          json: {
            assignmentId: 1,
            title: "Auto-growing exercise fields",
            maxScore: 20,
            assignmentStatus,
            configured: false,
            status: "review",
            sourceName: "example.docx",
            updatedAt: writes.length
              ? "2026-10-14T10:01:00Z"
              : "2026-10-14T10:00:00Z",
            pages: [
              {
                number: 1,
                text: "Source text",
                method: "docx-native",
                warnings: [],
                imageUrl: "",
              },
            ],
            draft,
          },
        });
      if (url.pathname === "/api/notifications/unread-count")
        return route.fulfill({ json: { count: 0 } });
      return route.fulfill({
        json: {
          items: [],
          totalCount: 0,
          pageNumber: 1,
          pageSize: 20,
          totalPages: 1,
        },
      });
    });
    await page.goto(`${origin}/mentor/assignments/1/exercise`);
    const editor = page.getByRole("region", {
      name: "Question editor",
      exact: true,
    });
    const prompt = editor.getByRole("textbox", {
      name: "Question",
      exact: true,
    });
    const option = editor.getByRole("textbox", {
      name: "Option text 1",
      exact: true,
    });
    await option.waitFor();
    const shortHeight = await height(option);
    const multiline =
      "Water\nA longer answer that wraps naturally.\nThird line\nFourth line\nFifth line\nSixth line";
    await option.fill(multiline);
    await fits(option);
    assert.ok(
      (await height(option)) > shortHeight,
      "Pasted multiline answers must grow",
    );
    await option.fill("Water");
    assert.equal(
      await height(option),
      shortHeight,
      "Deleting text must shrink the answer",
    );
    await option.pressSequentially(" and more text");
    await fits(option);
    const wrapped = "A very long imported answer with spaces ".repeat(20);
    await option.fill(wrapped);
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.waitForTimeout(150);
    const wideHeight = await height(option);
    await page.setViewportSize({ width: 375, height: 950 });
    await page.waitForTimeout(150);
    assert.ok(
      (await height(option)) > wideHeight,
      "Narrower fields must reflow and grow",
    );
    await fits(option);
    assert.equal(await option.inputValue(), wrapped);
    await page.setViewportSize({ width, height: 950 });
    await option.fill(multiline);
    const promptBefore = await height(prompt);
    await prompt.fill(
      Array.from({ length: 10 }, (_, i) => `Question line ${i + 1}`).join("\n"),
    );
    await fits(prompt);
    assert.ok((await height(prompt)) > promptBefore);
    await prompt.fill("Imported question");
    const context = editor.getByRole("textbox", {
      name: "Passage / context / shared instructions",
      exact: true,
    });
    await context.fill(
      Array.from({ length: 12 }, (_, i) => `Passage line ${i + 1}`).join("\n"),
    );
    await fits(context);
    const contextToggle = editor
      .locator("summary")
      .filter({ hasText: "Passage / instructions" });
    await contextToggle.click();
    await contextToggle.click();
    await fits(context);
    await context.fill("Imported passage");
    await page.getByRole("button", { name: "Question 2", exact: true }).click();
    const accepted = editor.getByRole("textbox", {
      name: "Accepted answers — one per line",
      exact: true,
    });
    await fits(accepted);
    assert.equal((await accepted.inputValue()).split("\n").length, 14);
    await page.getByRole("button", { name: "Question 1", exact: true }).click();
    assert.equal(
      await option.inputValue(),
      multiline,
      "Switching questions must preserve edited answers",
    );
    await fits(option);
    await page.screenshot({
      path: join(tmpdir(), `helix-exercise-autogrow-${width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    await page
      .getByRole("button", { name: "Save questions", exact: true })
      .click();
    await page
      .getByText("Questions saved. Publish from Assignments when ready.", {
        exact: true,
      })
      .first()
      .waitFor();
    assert.equal(writes[0].draft.questions[0].options[0].text, multiline);
    assignmentStatus = "Published";
    await page.reload();
    await option.waitFor();
    assert.equal(await option.isDisabled(), true);
    await fits(option);
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: grow/shrink, typing/paste, width changes, loaded/hidden fields, retained and saved text, read-only`,
    );
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
