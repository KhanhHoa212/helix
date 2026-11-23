import test from "node:test";
import assert from "node:assert/strict";
import { openMaterialPreview } from "../src/features/materials/utils/openMaterialPreview.ts";
import { canPreviewFile } from "../src/shared/utils/filePreview.ts";

test("Word and other Office documents are download-only; PDF remains viewable", () => {
  for (const name of [
    "answer.doc",
    "answer.DOCX",
    "answer.docm",
    "slides.pptx",
    "sheet.xlsx",
    "unknown",
  ])
    assert.equal(canPreviewFile(name), false);
  for (const name of ["answer.pdf", "answer.PDF", "image.png", "video.mp4"])
    assert.equal(canPreviewFile(name), true);
});

test("Word preview is rejected before opening a tab or requesting an access URL", async () => {
  const original = globalThis.window;
  try {
    globalThis.window = {
      location: { origin: "http://localhost:5173" },
      open: () => assert.fail("Word must never open a preview tab"),
    };
    await assert.rejects(
      openMaterialPreview(
        async () => assert.fail("must not request access"),
        "Docx",
      ),
      /download only/,
    );
  } finally {
    globalThis.window = original;
  }
});

test("preview opens synchronously before waiting for authorized URL", async () => {
  const original = globalThis.window;
  const events = [];
  const tab = {
    opener: {},
    location: { replace: (url) => events.push(url) },
    close: () => events.push("close"),
  };
  try {
    globalThis.window = {
      location: { origin: "http://localhost:5173" },
      open: () => {
        events.push("open");
        return tab;
      },
    };
    await openMaterialPreview(async () => {
      events.push("load");
      return "https://storage.example.test/file.pdf";
    }, "Pdf");
    assert.equal(tab.opener, null);
    assert.deepEqual(events, [
      "open",
      "load",
      "https://storage.example.test/file.pdf",
    ]);
  } finally {
    globalThis.window = original;
  }
});

test("blocked popup reports failure without requesting access", async () => {
  const original = globalThis.window;
  try {
    globalThis.window = { open: () => null };
    await assert.rejects(
      openMaterialPreview(async () => {
        throw new Error("must not load");
      }, "Pdf"),
      /Allow pop-ups/,
    );
  } finally {
    globalThis.window = original;
  }
});

test("failed access or unsafe URL closes the blank tab", async () => {
  const original = globalThis.window;
  let closed = 0;
  try {
    globalThis.window = {
      location: { origin: "http://localhost:5173" },
      open: () => ({
        location: { replace: () => assert.fail("must not navigate") },
        close: () => closed++,
      }),
    };
    await assert.rejects(
      openMaterialPreview(async () => {
        throw new Error("Forbidden");
      }, "Pdf"),
      /Forbidden/,
    );
    await assert.rejects(
      openMaterialPreview(async () => "javascript:alert(1)", "Pdf"),
      /unavailable/,
    );
    assert.equal(closed, 2);
  } finally {
    globalThis.window = original;
  }
});
