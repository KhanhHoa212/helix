// Optional local acceptance audit against real converted Hope School DOCX files.
// The input directory is generated outside Git; only public student fields reach the browser.
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const source = process.argv[2];
if (!source)
  throw new Error(
    "Pass the converted-json directory from the Hope DOCX audit.",
  );
const root = path.resolve(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4194";
const captures = path.resolve(root, "artifacts/hope-corpus-ui");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4194",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;
const plain = (value) =>
  value
    .replace(/<\/?u>/g, "")
    .replace(/\s+/g, " ")
    .trim();

try {
  await mkdir(captures, { recursive: true });
  for (let retry = 0; retry < 80; retry++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {
      /* Wait for Vite. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const files = (await readdir(source))
    .filter((name) => name.endsWith(".json"))
    .sort();
  assert.ok(files.length > 0, "No converted Word drafts found.");
  let questionsChecked = 0;
  let longContextsChecked = 0;
  let fillBlanksChecked = 0;
  for (const file of files) {
    const { draft } = JSON.parse(
      await readFile(path.join(source, file), "utf8"),
    );
    const questions = draft.questions.map(
      ({ id, kind, prompt, context, options, points }) => ({
        id,
        kind,
        prompt,
        context,
        options,
        points,
        hasImage: false,
      }),
    );
    assert.ok(questions.length > 0 && questions.length <= 200, file);
    for (const width of [390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        timezoneId: "Asia/Ho_Chi_Minh",
      });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("requestfailed", (request) =>
        errors.push(`${request.url()}: ${request.failure()?.errorText}`),
      );
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.route("**/api/**", (route) => {
        const url = new URL(route.request().url());
        if (!url.pathname.startsWith("/api/")) return route.continue();
        if (url.pathname === "/api/auth/refresh")
          return route.fulfill({
            json: {
              isAuthenticated: true,
              accessToken: "mock",
              user: {
                id: 2,
                role: "Student",
                fullName: "Hope audit",
                email: "audit@example.invalid",
                status: "Active",
              },
            },
          });
        if (url.pathname.endsWith("/exercise"))
          return route.fulfill({
            json: {
              assignmentId: 1,
              title: "Hope School exercise",
              instructions: "Read and answer.",
              deadline: "2030-10-10T10:00:00Z",
              serverNow: new Date().toISOString(),
              acceptingAnswers: true,
              canWithdraw: false,
              questions,
              imageUrls: {},
              answers: [],
              draftUpdatedAt: null,
              submissionId: null,
              submissionStatus: null,
              submissionUpdatedAt: null,
            },
          });
        return route.fulfill({
          json: {
            items: [],
            totalCount: 0,
            pageNumber: 1,
            pageSize: 20,
            totalPages: 0,
          },
        });
      });
      await page.goto(`${origin}/student/assignments/1/exercise`);
      const navigation = page.getByRole("navigation", {
        name: "Question navigation",
      });
      if (width === 390) {
        const toggle = page.getByRole("button", { name: /Question list/ });
        await toggle.waitFor();
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        await page.locator('fieldset[id^="question-"]').first().waitFor();
        await toggle.click();
      }
      try {
        await navigation.waitFor();
      } catch (error) {
        console.error(
          `${file} at ${width}px:`,
          page.url(),
          errors,
          (await page.content()).slice(0, 1200),
        );
        throw error;
      }
      assert.equal(
        await navigation.getByRole("button").count(),
        questions.length,
        file,
      );
      const longest = questions.reduce(
        (best, q, index) =>
          q.context.length > questions[best].context.length ? index : best,
        0,
      );
      const indices =
        width === 390
          ? questions.map((_, index) => index)
          : [...new Set([0, longest, questions.length - 1])];
      for (const index of indices) {
        const q = questions[index];
        await navigation
          .getByRole("button")
          .nth(index)
          .evaluate((button) => button.click());
        const card = page.locator(`fieldset[id="question-${q.id}"]`);
        await card.waitFor();
        const shown = plain(await card.textContent());
        if (q.context)
          assert.ok(
            shown.includes(plain(q.context)),
            `${file} question ${index + 1}: context missing`,
          );
        if (q.kind === "FillBlank") {
          const markers =
            q.prompt
              .replace(/<u>(_{4,}|…[.…]*)<\/u>/g, "$1")
              .match(/(?:_{4,}|…[.…]*|\.{5,})/g) ?? [];
          assert.equal(
            await card.getByRole("textbox").count(),
            Math.max(1, markers.length),
            `${file} question ${index + 1}: wrong blank count`,
          );
          fillBlanksChecked++;
        } else {
          assert.ok(
            shown.includes(plain(q.prompt)),
            `${file} question ${index + 1}: prompt missing`,
          );
          assert.equal(
            await card.locator('input[type="radio"]').count(),
            q.options.length,
            `${file} question ${index + 1}: option count changed`,
          );
          for (const [optionIndex, option] of q.options.entries())
            assert.ok(
              plain(
                await card.locator("label").nth(optionIndex).textContent(),
              ).includes(plain(option.text)),
              `${file} question ${index + 1}: option text missing`,
            );
        }
        if (q.context.length > 600 || q.context.split("\n").length > 8) {
          const passage = card.getByRole("region", {
            name: `Reference text for question ${index + 1}`,
          });
          assert.ok(
            await passage.isVisible(),
            `${file} question ${index + 1}: long passage hidden`,
          );
          const scroll = await passage.evaluate((element) => {
            const overflowing = element.scrollHeight > element.clientHeight;
            element.scrollTop = element.scrollHeight;
            return { overflowing, scrolled: element.scrollTop > 0 };
          });
          if (scroll.overflowing)
            assert.ok(
              scroll.scrolled,
              `${file} question ${index + 1}: cannot scroll full passage`,
            );
          longContextsChecked++;
        }
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          `${file} question ${index + 1}: horizontal overflow at ${width}px`,
        );
        if (
          index === longest &&
          [
            "1n9RNKy88SAl5NLVs5yeMjT2k8vsjgQlY.json",
            "1KEpL6KyMqbdSiygrzr0k_Eto_3gH2Bc2.json",
            "1NcHS1MUeEYx5fNi9pq9rDmqckKJ0_z9k.json",
          ].includes(file)
        ) {
          const sourceRegion = card.getByRole("region", {
            name: `Reference text for question ${index + 1}`,
          });
          if (await sourceRegion.count())
            await sourceRegion.evaluate((element) => {
              element.scrollTop = 0;
            });
          await page.screenshot({
            path: path.join(captures, `${file}-${width}.png`),
            fullPage: true,
          });
        }
        questionsChecked++;
      }
      assert.deepEqual(errors, [], `${file}: browser error`);
      await page.close();
    }
    console.log(`PASS ${file}: ${questions.length} questions`);
  }
  console.log(
    `TOTAL ${files.length} DOCX, ${questionsChecked} question views, ${longContextsChecked} long passages, ${fillBlanksChecked} fill blanks`,
  );
} finally {
  await browser?.close();
  vite.kill();
}
