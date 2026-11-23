// Routed UI with isolated HTTP/file responses. Does not write live DB or R2 data.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { installFixtures } from "./session-workflow.browser.mjs";

const origin = process.env.HELIX_UI_ORIGIN || "http://127.0.0.1:5173";
const output = path.resolve("artifacts/file-actions");
await mkdir(output, { recursive: true });
const materials = [
  { id: 41, title: "Guide.pdf", fileType: "Pdf" },
  { id: 42, title: "Worksheet.docx", fileType: "Docx" },
  { id: 43, title: "Reading website", fileType: "Link" },
].map((m) => ({
  ...m,
  classId: 1,
  skillAreaId: 2,
  skillAreaName: "Reading",
  level: "Beginner",
}));
const paged = (items) => ({
  items,
  pageNumber: 1,
  pageSize: 20,
  totalCount: items.length,
  totalPages: items.length ? 1 : 0,
});
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [375, 1440])
    for (const view of ["class", "session", "library", "attachments"]) {
      const context = await browser.newContext({
        locale: "en-GB",
        viewport: { width, height: 950 },
      });
      await context.addInitScript(() =>
        localStorage.setItem("helix.ui.language.v1", "en"),
      );
      await installFixtures(context, "Mentor");
      const errors = [],
        fileRequests = [];
      let failDownload = true;
      await context.route("https://files.example.invalid/word.docx", (route) =>
        route.fulfill({
          contentType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          headers: {
            "Content-Disposition": 'attachment; filename="Worksheet.docx"',
          },
          body: "PK synthetic owned Word download",
        }),
      );
      await context.route("https://files.example.invalid/guide.pdf", (route) =>
        route.fulfill({
          contentType: "application/pdf",
          headers: { "Content-Disposition": 'inline; filename="Guide.pdf"' },
          body: "%PDF-1.4\n%%EOF",
        }),
      );
      await context.route("https://reading.example.invalid/lesson", (route) =>
        route.fulfill({ contentType: "text/html", body: "Reading resource" }),
      );
      await context.route("**/api/**", async (route) => {
        const url = new URL(route.request().url()),
          pathname = url.pathname;
        const access =
          pathname.match(/^\/api\/materials\/(\d+)\/access-url$/) ??
          pathname.match(
            /^\/api\/assignments\/\d+\/attachments\/(\d+)\/access-url$/,
          );
        if (access) {
          fileRequests.push({
            id: Number(access[1]),
            download: url.searchParams.get("download") === "true",
          });
          if (Number(access[1]) === 42) {
            assert.equal(
              url.searchParams.get("download"),
              "true",
              "Word must request a signed attachment, not preview",
            );
            if (failDownload)
              return route.fulfill({
                status: 503,
                json: { message: "Synthetic download unavailable." },
              });
          }
          const signedUrl =
            Number(access[1]) === 42
              ? "https://files.example.invalid/word.docx"
              : Number(access[1]) === 43
                ? "https://reading.example.invalid/lesson"
                : "https://files.example.invalid/guide.pdf";
          return pathname.includes("/attachments/")
            ? route.fulfill({ contentType: "text/plain", body: signedUrl })
            : route.fulfill({ json: { url: signedUrl } });
        }
        if (/^\/api\/assignments\/\d+\/attachments$/.test(pathname))
          return route.fulfill({
            json: materials
              .filter((m) => m.fileType !== "Link")
              .map((m) => ({ id: m.id, fileName: m.title })),
          });
        if (pathname === "/api/materials")
          return route.fulfill({ json: paged(materials) });
        if (pathname === "/api/sessions/3/materials")
          return route.fulfill({
            json: materials.map((material) => ({
              material,
              sessionId: 3,
              materialId: material.id,
            })),
          });
        if (pathname === "/api/materiallibrary")
          return route.fulfill({
            json: {
              breadcrumbs: [],
              folders: paged([]),
              files: paged(materials),
            },
          });
        return route.fallback();
      });
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(12000);
      await page.goto(
        origin +
          (view === "attachments"
            ? "/mentor/assignments"
            : view === "library"
              ? "/mentor/materials"
              : view === "session"
                ? "/mentor/classes/1/sessions/3?view=session&tab=materials"
                : "/mentor/classes/1?view=materials"),
      );
      if (view === "attachments")
        await page
          .getByRole("button", { name: "View files", exact: true })
          .first()
          .click();
      await page.getByText("Worksheet.docx", { exact: true }).waitFor();
      const row = (name) =>
        page
          .locator(
            view === "attachments"
              ? '[role="dialog"] li'
              : view === "library"
                ? 'section[aria-label="Files"] li'
                : "tbody tr",
          )
          .filter({ hasText: name });
      const word = row("Worksheet.docx");
      assert.equal(
        await word
          .getByRole("button", { name: /Preview|View file|Open file/ })
          .count(),
        0,
      );
      const download = word.getByRole("button", {
        name: view === "library" ? "Download file Worksheet.docx" : "Download",
        exact: true,
      });
      assert.equal(await download.count(), 1);
      let popups = 0;
      page.on("popup", () => popups++);
      await download.click();
      await page
        .getByText("Synthetic download unavailable.", { exact: true })
        .waitFor();
      assert.equal(
        popups,
        0,
        "A failed Word download must not leave a blank preview tab",
      );
      failDownload = false;
      const downloaded = page.waitForEvent("download");
      await download.click();
      assert.equal((await downloaded).suggestedFilename(), "Worksheet.docx");
      assert.equal(popups, 0, "Word download must not open a preview tab");
      const pdfPopup = page.waitForEvent("popup");
      await row("Guide.pdf")
        .getByRole("button", {
          name: view === "attachments" ? "View file" : "Preview file Guide.pdf",
          exact: true,
        })
        .click();
      const preview = await pdfPopup;
      await preview.waitForURL("https://files.example.invalid/guide.pdf");
      await preview.close();
      assert.equal(fileRequests.at(-1).download, false);
      if (view !== "attachments") {
        const link = row("Reading website");
        assert.equal(
          await link.getByRole("button", { name: /Preview file/ }).count(),
          0,
        );
        assert.equal(
          await link
            .getByRole("button", {
              name:
                view === "library" ? "Open link Reading website" : "Open link",
              exact: true,
            })
            .count(),
          1,
        );
      }
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      assert.deepEqual(errors, []);
      await page.screenshot({
        path: path.join(output, `${view}-${width}.png`),
        fullPage: true,
      });
      await context.close();
      console.log(
        `PASS ${view} ${width}px: Word download only, failed download/retry, no Word popup, PDF preview preserved, link action not duplicated`,
      );
    }
} finally {
  await browser.close();
}
