import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTO_RELOAD_KEY,
  isChunkLoadError,
  shouldAutoReload,
} from "../src/features/system-error/errorKind.ts";

test("isChunkLoadError recognises failed dynamic imports", () => {
  assert.equal(
    isChunkLoadError(
      new TypeError("Failed to fetch dynamically imported module: http://x/a.js"),
    ),
    true,
  );
  assert.equal(isChunkLoadError(new Error("Importing a module script failed.")), true);
  assert.equal(isChunkLoadError(new Error("error loading dynamically imported module")), true);
  assert.equal(isChunkLoadError({ name: "ChunkLoadError", message: "x" }), true);
  assert.equal(isChunkLoadError(new Error("Unable to preload CSS for /assets/a.css")), true);
});

test("isChunkLoadError ignores other errors", () => {
  assert.equal(isChunkLoadError(new Error("Cannot read properties of undefined")), false);
  assert.equal(isChunkLoadError(null), false);
  assert.equal(isChunkLoadError("text"), false);
});

test("shouldAutoReload allows one reload per window", () => {
  assert.equal(shouldAutoReload(100_000, null), true);
  assert.equal(shouldAutoReload(100_000, 80_000), false);
  assert.equal(shouldAutoReload(100_000, 60_000), true);
  assert.equal(shouldAutoReload(100_000, 95_000, 1_000), true);
});

test("AUTO_RELOAD_KEY is stable", () => {
  assert.equal(AUTO_RELOAD_KEY, "helix.error.autoReloadAt");
});
