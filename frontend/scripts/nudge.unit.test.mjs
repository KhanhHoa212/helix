import assert from "node:assert/strict";
import test from "node:test";
import { NUDGE_PHRASES, nudgeStage, youCouldSay } from "../src/features/student/ai-practice/utils/nudge.ts";

test("nobody is nudged while they are still thinking", () => {
  assert.equal(nudgeStage(0, true), 0);
  assert.equal(nudgeStage(7, true), 0);
  assert.equal(nudgeStage(11, false), 0);
});

test("a beginner is helped sooner than a stronger learner, in two steps only", () => {
  assert.equal(nudgeStage(8, true), 1);
  assert.equal(nudgeStage(15, true), 1);
  assert.equal(nudgeStage(16, true), 2);
  assert.equal(nudgeStage(120, true), 2);
  assert.equal(nudgeStage(12, false), 1);
  assert.equal(nudgeStage(23, false), 1);
  assert.equal(nudgeStage(24, false), 2);
});

test("the nudge lines are short, kind and the suggestion is introduced like a friend would", () => {
  assert.ok(NUDGE_PHRASES.length >= 3);
  for (const line of NUDGE_PHRASES) assert.ok(line.length < 40 && !line.includes("?"));
  assert.equal(youCouldSay("I like tea."), "You could say: I like tea.");
});
