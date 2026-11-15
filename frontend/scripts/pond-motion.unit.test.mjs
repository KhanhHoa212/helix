import assert from "node:assert/strict";
import test from "node:test";
import { waterDepth } from "../src/features/student/pond/pondMotion.ts";
import {
  decorSlots,
  stageFor,
  foodGrowth,
} from "../src/features/student/pond/pondCatalog.ts";

test("distance reduces size and contrast smoothly and clamps invalid depths", () => {
  const far = waterDepth(0),
    near = waterDepth(1);
  assert.ok(far.scale < near.scale && far.opacity < near.opacity);
  assert.ok(far.scale > 0.5 && far.opacity > 0.5);
  assert.deepEqual(waterDepth(-4), far);
  assert.deepEqual(waterDepth(4), near);
  assert.ok(
    Math.abs(waterDepth(0.499).scale - waterDepth(0.501).scale) < 0.001,
  );
});

test("growth crosses the real stage boundaries and every stage can show all decor", () => {
  const allDecor = decorSlots("baby");
  assert.ok(allDecor >= 17);
  for (const [before, after] of [
    [19999, 20000],
    [59999, 60000],
    [149999, 150000],
  ]) {
    assert.notEqual(stageFor(before), stageFor(after));
    assert.equal(decorSlots(stageFor(after)), allDecor);
  }
  const weight = 59999;
  const grown = weight + foodGrowth(5500, weight);
  assert.equal(stageFor(grown), "adult");
});
