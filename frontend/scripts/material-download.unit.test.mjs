import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

// Resolve the application's @/ alias exactly as Vite does in the browser.
const server = await createServer({
  // A private cache: sharing node_modules/.vite breaks a running dev server ("Outdated Optimize Dep").
  cacheDir: "artifacts/material-download-unit/.vite",
  server: { middlewareMode: true },
  appType: "custom",
});
let downloadMaterial, materialDownloadName;
try {
  ({ downloadMaterial, materialDownloadName } = await server.ssrLoadModule(
    "/src/features/materials/utils/downloadMaterial.ts",
  ));
} finally {
  await server.close();
}

test("download names keep the real file extension without duplicating it", () => {
  assert.equal(materialDownloadName("Unit 3", "Pdf"), "Unit 3.pdf");
  assert.equal(
    materialDownloadName("Worksheet.DOCX", "Docx"),
    "Worksheet.DOCX",
  );
  assert.equal(materialDownloadName("Lesson", "Video"), "Lesson.mp4");
  assert.equal(materialDownloadName(" ", "Pdf"), "download.pdf");
});

test("unsafe URL fails before creating a download", async () => {
  await assert.rejects(
    downloadMaterial("javascript:alert(1)", "file.pdf"),
    /unavailable/,
  );
});

test("signed attachment download uses navigation without cross-origin fetch or buffering", async () => {
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;
  const events = [];
  const anchor = {
    click: () => events.push("click"),
    remove: () => events.push("remove"),
  };
  try {
    globalThis.fetch = () => assert.fail("Signed download must not need CORS");
    globalThis.document = {
      createElement: () => anchor,
      body: { appendChild: () => events.push("append") },
    };
    await downloadMaterial("https://storage.example.test/signed", "test.pdf");
    assert.equal(anchor.href, "https://storage.example.test/signed");
    assert.equal(anchor.download, "test.pdf");
    assert.deepEqual(events, ["append", "click", "remove"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("failed browser click cleans up the temporary anchor", async () => {
  const originalDocument = globalThis.document;
  let removed = false;
  try {
    globalThis.document = {
      createElement: () => ({
        click: () => {
          throw new Error("Browser failure");
        },
        remove: () => {
          removed = true;
        },
      }),
      body: { appendChild: () => {} },
    };
    await assert.rejects(
      downloadMaterial("https://storage.example.test/signed", "file.pdf"),
      /Browser failure/,
    );
    assert.equal(removed, true);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});
