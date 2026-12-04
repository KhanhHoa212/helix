import assert from "node:assert/strict";
import test from "node:test";
import { NOISY_ROOM_FLOOR, silenceMsForLevel } from "../src/features/student/ai-practice/hooks/voiceActivity.ts";

test("the wait before a turn is sent depends on the level only", () => {
  assert.equal(silenceMsForLevel("A1"), 2200);
  assert.equal(silenceMsForLevel("a2"), 1800);
  assert.equal(silenceMsForLevel("B1"), 1300);
  assert.equal(silenceMsForLevel(undefined), 1300);
});

test("a room this noisy is offered tap to talk", () => {
  assert.equal(NOISY_ROOM_FLOOR, 22);
});
