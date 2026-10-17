import test from "node:test";
import assert from "node:assert/strict";
import { openMaterialPreview } from "../src/features/materials/utils/openMaterialPreview.ts";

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
      open: () => {
        events.push("open");
        return tab;
      },
    };
    await openMaterialPreview(async () => {
      events.push("load");
      return "https://storage.example.test/file.pdf";
    });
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
      }),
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
      open: () => ({
        location: { replace: () => assert.fail("must not navigate") },
        close: () => closed++,
      }),
    };
    await assert.rejects(
      openMaterialPreview(async () => {
        throw new Error("Forbidden");
      }),
      /Forbidden/,
    );
    await assert.rejects(
      openMaterialPreview(async () => "javascript:alert(1)"),
      /unavailable/,
    );
    assert.equal(closed, 2);
  } finally {
    globalThis.window = original;
  }
});
