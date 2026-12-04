// Synthetic HTTP fixtures; browser decodes a real PCM WAV without cloud/database writes.
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const origin = "http://127.0.0.1:4198";
const wav = Buffer.alloc(44 + 32000);
wav.write("RIFF");
wav.writeUInt32LE(wav.length - 8, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(16000, 24);
wav.writeUInt32LE(32000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36);
wav.writeUInt32LE(32000, 40);
const picture = new PNG({ width: 200, height: 120 });
picture.data.fill(255);
const wordImage = PNG.sync.write(picture);
const audio = { storageKey: "uploads/listen.wav", fileName: "listen.wav" };
const question = (id) => ({
  id,
  kind: "SingleChoice",
  prompt: `Listen and choose ${id}`,
  context: "",
  options: [
    { id: "A", text: "One" },
    { id: "B", text: "Two" },
  ],
  acceptedAnswers: ["A"],
  points: 5,
  sourcePage: 1,
  reviewed: true,
  image: null,
  explanation: null,
});
const vite = spawn(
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
  await mkdir(join(root, "artifacts/exercise-audio"), { recursive: true });
  for (let n = 0; n < 80; n++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath:
      process.env.HELIX_CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  for (const width of [375, 768, 1440]) {
    let role = "Mentor",
      uploadFails = false,
      audioFails = false,
      uploads = 0,
      releaseUpload;
    let draft = {
      questions: [question("q1"), question("q2")],
      reviewedPages: [],
      coverageNotes: "",
    };
    let version = "2026-11-01T01:00:00Z";
    const audioQueries = [];
    let published = false,
      copyFails = true,
      saveFails = true;
    let libraryReads = [],
      libraryCopies = 0,
      librarySaves = 0;
    const libraryAudio = {
      storageKey: "uploads/library-copy.wav",
      fileName: "library.wav",
    };
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && message.text().includes("same key"))
        errors.push(message.text());
    });
    await page.route("https://audio.invalid/word.png", (route) =>
      route.fulfill({ body: wordImage, contentType: "image/png" }),
    );
    await page.route("https://audio.invalid/clip.wav", (route) => {
      const range = /^bytes=(\d+)-(\d*)$/.exec(
        route.request().headers().range ?? "",
      );
      const start = range ? Number(range[1]) : 0;
      const end = range?.[2]
        ? Math.min(Number(range[2]), wav.length - 1)
        : wav.length - 1;
      return route.fulfill({
        status: range ? 206 : 200,
        body: wav.subarray(start, end + 1),
        contentType: "audio/wav",
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Accept-Ranges": "bytes",
          ...(range
            ? { "Content-Range": `bytes ${start}-${end}/${wav.length}` }
            : {}),
        },
      });
    });
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/assessments/active")
        return route.fulfill({ json: [] });
      if (url.pathname === "/api/learningprofiles/me")
        return route.fulfill({ json: { isCompleted: true } });
      if (url.pathname === "/api/auth/refresh")
        return route.fulfill({
          json: {
            isAuthenticated: true,
            accessToken: "mock",
            user: {
              id: 2,
              role,
              status: "Active",
              fullName: "Audio Review",
              email: "audio@example.invalid",
            },
          },
        });
      if (url.pathname === "/api/materials/5/access-url")
        return route.fulfill({
          json: { url: "https://audio.invalid/clip.wav" },
        });
      if (url.pathname === "/api/materiallibrary") {
        libraryReads.push(Object.fromEntries(url.searchParams));
        return route.fulfill({
          json: {
            breadcrumbs: [],
            folders: { items: [], totalCount: 0, totalPages: 0 },
            files: {
              items: [
                {
                  id: 5,
                  title: "library.wav",
                  fileType: "Audio",
                  skillAreaName: "Listening",
                },
              ],
              totalCount: 1,
              totalPages: 1,
            },
          },
        });
      }
      if (
        url.pathname === "/api/assignments/10/exercise/audio/from-library/5"
      ) {
        libraryCopies++;
        return route.fulfill(
          copyFails
            ? { status: 503, json: { message: "Library copy unavailable" } }
            : { json: libraryAudio },
        );
      }
      if (
        url.pathname === "/api/assignments/10/exercise/audio/save-to-library"
      ) {
        librarySaves++;
        assert.equal(req.postDataJSON().storageKey, libraryAudio.storageKey);
        return route.fulfill(
          saveFails
            ? { status: 503, json: { message: "Library save unavailable" } }
            : { status: 200, json: { id: 5 } },
        );
      }
      if (url.pathname === "/api/assignments/10/exercise/feedback")
        return route.fulfill({
          json: {
            assignmentId: 10,
            items: [],
            summary: {
              approved: 0,
              pending: 0,
              rejected: 0,
              needsReview: 0,
              total: 0,
            },
          },
        });
      if (url.pathname === "/api/assignments/10/exercise/review")
        return route.fulfill({
          json: {
            assignmentId: 10,
            title: "Listening lesson",
            maxScore: 10,
            assignmentStatus: published ? "Published" : "Draft",
            configured: true,
            status: "review",
            failure: null,
            sourceName: "review.docx",
            updatedAt: version,
            assignmentUpdatedAt: version,
            pages: [
              {
                number: 1,
                method: "docx-manual",
                text: "",
                warnings: [],
                imageUrl: "",
              },
              {
                number: 2,
                method: "docx-image",
                text: "Embedded image",
                warnings: [],
                imageUrl: "https://audio.invalid/word.png",
              },
            ],
            draft,
          },
        });
      if (
        url.pathname === "/api/assignments/10/exercise/audio" &&
        req.method() === "POST"
      ) {
        uploads++;
        assert.ok(req.postDataBuffer().includes(Buffer.from("listen.wav")));
        if (releaseUpload)
          await new Promise((resolve) => {
            releaseUpload = resolve;
          });
        return route.fulfill(
          uploadFails
            ? { status: 503, json: { message: "Audio storage unavailable" } }
            : { json: audio },
        );
      }
      if (url.pathname === "/api/assignments/10/exercise/audio/access-url") {
        audioQueries.push(Object.fromEntries(url.searchParams));
        return route.fulfill(
          audioFails
            ? { status: 503, json: { message: "Audio access unavailable" } }
            : { json: "https://audio.invalid/clip.wav" },
        );
      }
      if (url.pathname === "/api/assignments/10/exercise/draft") {
        draft = req.postDataJSON().draft;
        version = "2026-11-01T01:00:01Z";
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/assignments/10/exercise")
        return route.fulfill({
          json: {
            assignmentId: 10,
            title: "Listening lesson",
            deadline: "2030-11-01T17:00:00Z",
            serverNow: "2026-11-01T01:00:00Z",
            acceptingAnswers: true,
            questions: draft.questions.map((q) => ({
              id: q.id,
              kind: q.kind,
              prompt: q.prompt,
              context: q.context,
              options: q.options,
              points: q.points,
              hasImage: false,
              hasAudio: !!q.audio,
            })),
            imageUrls: {},
            answers: [],
            draftUpdatedAt: null,
            submissionId: null,
            canWithdraw: false,
          },
        });
      return route.fulfill({
        json: {
          items: [],
          totalCount: 0,
          pageNumber: 1,
          pageSize: 10,
          totalPages: 1,
        },
      });
    });
    await page.goto(`${origin}/mentor/assignments/10/exercise`);
    // UploadZone wraps the hidden file input in a label that also holds the hint text.
    const upload = page.locator(
      'input[type="file"][accept=".mp3,.wav,.m4a,.ogg"]',
    );
    await upload.setInputFiles({
      name: "wrong.exe",
      mimeType: "audio/wav",
      buffer: wav,
    });
    await page
      .getByRole("alert")
      .filter({ hasText: ".mp3, .wav, .m4a, .ogg" })
      .waitFor();
    assert.equal(uploads, 0);
    await page
      .getByLabel("Question prompt / stem *", { exact: true })
      .fill("Teacher's unsaved listening prompt");
    uploadFails = true;
    await upload.setInputFiles({
      name: "listen.wav",
      mimeType: "audio/wav",
      buffer: wav,
    });
    await page.getByText(/Audio upload failed/).waitFor();
    assert.equal(
      await page
        .getByLabel("Question prompt / stem *", { exact: true })
        .inputValue(),
      "Teacher's unsaved listening prompt",
    );
    uploadFails = false;
    releaseUpload = true;
    await upload.setInputFiles({
      name: "listen.wav",
      mimeType: "audio/wav",
      buffer: wav,
    });
    await page
      .getByRole("button", { name: "Next question", exact: true })
      .waitFor();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("button")].find(
          (b) => b.getAttribute("aria-label") === "Next question",
        )?.disabled,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Question 2", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(
      await page
        .getByLabel("Question prompt / stem *", { exact: true })
        .isDisabled(),
      true,
    );
    releaseUpload();
    releaseUpload = null;
    await page.getByText("listen.wav", { exact: true }).waitFor();
    audioFails = true;
    await page.getByRole("button", { name: "Load audio", exact: true }).click();
    await page.getByText(/Audio could not be loaded or played/).waitFor();
    audioFails = false;
    await page
      .getByRole("region", { name: "Listening audio", exact: true })
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await page.waitForFunction(
      () => document.querySelector("audio")?.readyState >= 1,
    );
    assert.equal(audioQueries.at(-1).storageKey, audio.storageKey);
    // A renewed signed URL should keep the listening position, not jump to the beginning.
    await page.locator("audio").evaluate(async (player) => {
      player.muted = true;
      await player.play();
      player.pause();
      player.currentTime = 0.4;
    });
    await page.waitForFunction(
      () => document.querySelector("audio")?.currentTime >= 0.399,
    );
    await page
      .locator("audio")
      .evaluate((player) => player.dispatchEvent(new Event("error")));
    await page
      .getByRole("region", { name: "Listening audio", exact: true })
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await page.waitForFunction(
      () => document.querySelector("audio")?.currentTime >= 0.399,
    );
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page
      .getByText("Draft saved successfully.", { exact: true })
      .waitFor();
    assert.equal(draft.questions[0].audio.storageKey, audio.storageKey);
    await page.reload();
    await page.getByText("listen.wav", { exact: true }).waitFor();
    await page
      .getByRole("button", {
        name: "Remove audio from this question",
        exact: true,
      })
      .click();
    assert.equal(
      await page.getByText("listen.wav", { exact: true }).count(),
      0,
    );
    await page.reload();
    await page.getByText("listen.wav", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Choose from library", exact: true })
      .click();
    const library = page.getByRole("dialog");
    await library.getByText("library.wav", { exact: true }).waitFor();
    assert.equal(libraryReads.at(-1).fileType, "Audio");
    assert.ok(
      await library
        .locator("ul")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await library
      .getByRole("button", { name: "Load audio", exact: true })
      .click();
    const listeningDialog = page.getByRole("dialog").filter({
      has: page.getByRole("heading", { name: "library.wav", exact: true }),
    });
    await listeningDialog
      .getByRole("button", { name: "Load audio", exact: true })
      .click();
    await page.waitForFunction(
      () => document.querySelector('[role="dialog"] audio')?.readyState >= 1,
    );
    await listeningDialog
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await library
      .getByRole("button", { name: "Use this audio", exact: true })
      .waitFor();

    await library
      .getByRole("button", { name: "Shared library", exact: true })
      .click();
    await page.waitForFunction(
      () => !document.querySelector('[role="dialog"] [aria-busy="true"]'),
    );
    await library
      .getByRole("button", { name: "Use this audio", exact: true })
      .click();
    await library.getByRole("alert").waitFor();
    assert.equal(
      await page.getByText("listen.wav", { exact: true }).count(),
      1,
    );
    copyFails = false;
    await library
      .getByRole("button", { name: "Use this audio", exact: true })
      .click();
    await page.getByText("library.wav", { exact: true }).waitFor();
    assert.equal(libraryCopies, 2);
    await page
      .getByRole("button", { name: "Save to library", exact: true })
      .click();
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Save to library", exact: true })
        .isEnabled(),
      true,
    );
    saveFails = false;
    await page
      .getByRole("button", { name: "Save to library", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Saved to library", exact: true })
      .waitFor();
    assert.equal(librarySaves, 2);
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page
      .getByText("Draft saved successfully.", { exact: true })
      .waitFor();
    assert.equal(draft.questions[0].audio.storageKey, libraryAudio.storageKey);
    await page.reload();
    await page.getByText("library.wav", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page
      .getByRole("button", { name: "Compare with source", exact: true })
      .click();
    await page
      .getByRole("combobox", { name: "Source page or section", exact: true })
      .selectOption("2");
    await page
      .getByRole("button", {
        name: "Use this image in the question",
        exact: true,
      })
      .click();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const previewImage = page.getByAltText(
      "Image/context region shown to students",
      { exact: true },
    );
    await previewImage.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector(
          'img[alt="Image/context region shown to students"]',
        )?.naturalWidth === 200,
    );
    assert.ok(
      await previewImage.evaluate(
        (el) => el.getBoundingClientRect().width <= 200,
      ),
    );
    await page
      .getByRole("button", { name: "Back to editor", exact: true })
      .click();
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page
      .getByText("Draft saved successfully.", { exact: true })
      .waitFor();
    assert.deepEqual(draft.questions[0].image, {
      page: 2,
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    published = true;
    await page.reload();
    await page.getByText("library.wav", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Choose from library", exact: true })
        .count(),
      0,
    );
    assert.equal(await page.locator('input[type="file"]').count(), 0);
    await page
      .getByRole("button", { name: "Save to library", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Saved to library", exact: true })
      .waitFor();
    assert.equal(librarySaves, 3);
    role = "Student";
    await page.reload();
    await page.goto(`${origin}/student/assignments/10/exercise`);
    await page
      .getByRole("heading", { name: "Listening lesson", exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("region", { name: "Listening audio", exact: true })
        .count(),
      1,
    );
    await page.getByRole("button", { name: "Load audio", exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector("audio")?.readyState >= 1,
    );
    assert.deepEqual(audioQueries.at(-1), { questionId: "q1" });
    assert.equal(await page.locator('input[type="file"]').count(), 0);
    assert.ok(
      await page
        .locator("audio")
        .evaluate((el) => el.duration > 0 && el.controls),
    );
    await page.screenshot({
      path: join(root, `artifacts/exercise-audio/student-${width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS ${width}px: audio upload validation/failure, frozen edits during upload, save/reload, safe question binding, personal/shared library Audio filter, copy/save/reload, explicit Word image selection and bounded preview, playable WAV, expired-link retry, Student question-only access (mock API).`,
    );
  }
} finally {
  await browser?.close();
  vite.kill();
}
