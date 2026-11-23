// Real routed form, isolated HTTP fixtures. No live database/storage writes.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = path.resolve("artifacts/class-material-upload");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
    });
    await installFixtures(context, "Mentor");
    const page = await context.newPage();
    const errors = [];
    const posts = [];
    let completeUpload;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/skillareas", (route) =>
      route.fulfill({ json: [{ id: 2, name: "Reading" }] }),
    );
    await page.route("**/api/materials**", async (route) => {
      if (new URL(route.request().url()).pathname !== "/api/materials")
        return route.fallback();
      if (route.request().method() === "POST") {
        posts.push(route.request().postData());
        const status = await new Promise((resolve) => {
          completeUpload = resolve;
        });
        return route.fulfill({
          status,
          json:
            status === 200
              ? {
                  id: 80,
                  title: "Original title",
                  fileType: "Pdf",
                  skillAreaId: 2,
                }
              : { message: "Upload failed. Please try again." },
        });
      }
      return route.fulfill({
        json: {
          items: [],
          totalCount: 0,
          pageSize: 20,
          pageNumber: 1,
          totalPages: 0,
        },
      });
    });
    await page.goto(`${origin}/mentor/classes/1?view=materials`);
    const openUpload = () =>
      page
        .getByRole("button", { name: "Upload Material", exact: true })
        .click();
    await openUpload();
    const dialog = page.getByRole("dialog", {
      name: "Upload Class Material",
      exact: true,
    });
    const title = dialog.getByLabel("Material Title *", { exact: true });
    const description = dialog.getByLabel("Description (Optional)", {
      exact: true,
    });
    await title.fill("Original title");
    await description.fill("Original description");
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "owned.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF"),
    });

    const submit = async () => {
      const request = page.waitForRequest(
        (r) =>
          new URL(r.url()).pathname === "/api/materials" &&
          r.method() === "POST",
      );
      await dialog
        .getByRole("button", { name: "Upload Material", exact: true })
        .click();
      await request;
      await dialog
        .getByRole("button", { name: "Uploading…", exact: true })
        .waitFor();
      assert.ok(
        await dialog
          .locator("input, select, textarea, button")
          .evaluateAll((fields) =>
            fields.every((field) => field.matches(":disabled")),
          ),
        "All form controls, Cancel and Close must be disabled while uploading",
      );
      await page.keyboard.press("Escape");
      assert.equal(await dialog.isVisible(), true);
      assert.equal(await title.inputValue(), "Original title");
      assert.equal(await description.inputValue(), "Original description");
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
    };

    await submit();
    await page.screenshot({
      path: path.join(output, `pending-${width}.png`),
      fullPage: true,
    });
    completeUpload(503);
    await dialog
      .getByRole("button", { name: "Upload Material", exact: true })
      .waitFor();
    assert.equal(await title.isEnabled(), true);
    assert.equal(await title.inputValue(), "Original title");
    assert.equal(await description.inputValue(), "Original description");
    assert.equal(
      await dialog
        .locator('input[type="file"]')
        .evaluate((input) => input.files[0]?.name),
      "owned.pdf",
    );

    await submit();
    completeUpload(200);
    await dialog.waitFor({ state: "hidden" });
    assert.equal(posts.length, 2);
    assert.ok(
      posts.every(
        (body) =>
          body.includes("Original title") &&
          body.includes("Original description") &&
          body.includes("owned.pdf"),
      ),
    );
    await openUpload();
    assert.equal(await title.inputValue(), "");
    assert.equal(await description.inputValue(), "");

    // The external-link variant must lock and retain its URL on failure too.
    await title.fill("Original title");
    await description.fill("Original description");
    await dialog.getByLabel("Type", { exact: true }).selectOption("Link");
    const url = dialog.getByLabel("External Resource URL *", { exact: true });
    await url.fill("https://example.invalid/lesson");
    await submit();
    completeUpload(503);
    await dialog
      .getByRole("button", { name: "Upload Material", exact: true })
      .waitFor();
    assert.equal(await url.inputValue(), "https://example.invalid/lesson");
    assert.equal(await url.isEnabled(), true);
    assert.equal(posts.length, 3);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `PASS class material upload ${width}px: pending controls locked; file/link failures retain all input; retry and success reset work`,
    );
  }
} finally {
  await browser.close();
}
