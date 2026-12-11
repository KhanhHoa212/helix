import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "vite";

let vite;

before(async () => {
  vite = await createServer({
    root: new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
    server: { middlewareMode: true },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
    logLevel: "error",
  });
});

after(async () => {
  await vite?.close();
});

test("resolvePointerSwimTarget clamps pointer to pond bounds and respects turn deadzone", async () => {
  const { resolvePointerSwimTarget } = await vite.ssrLoadModule(
    "/src/features/student/pond/pondMotion.ts",
  );
  const bounds = { left: 60, right: 740, top: 110, bottom: 350 };

  // Pointer way outside bounds is clamped safely.
  const clamped = resolvePointerSwimTarget({
    pointerX: 980,
    pointerY: 20,
    fishX: 300,
    fishY: 220,
    currentFace: 1,
    bounds,
  });
  assert.equal(clamped.tx, 740);
  assert.equal(clamped.ty, 110);
  assert.equal(clamped.nextFace, 1);
  assert.equal(clamped.turned, false);

  // Pointer slightly behind within deadzone does not cause flip jitter.
  const inDeadzone = resolvePointerSwimTarget({
    pointerX: 270,
    pointerY: 220,
    fishX: 300,
    fishY: 220,
    currentFace: 1,
    bounds,
  });
  assert.equal(inDeadzone.nextFace, 1);
  assert.equal(inDeadzone.turned, false);

  // Pointer clearly behind flips direction smoothly toward cursor.
  const flipped = resolvePointerSwimTarget({
    pointerX: 160,
    pointerY: 260,
    fishX: 300,
    fishY: 220,
    currentFace: 1,
    bounds,
  });
  assert.equal(flipped.nextFace, -1);
  assert.equal(flipped.turned, true);
  assert.equal(flipped.tz, 0.92);
});
