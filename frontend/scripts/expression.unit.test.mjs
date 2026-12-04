import assert from "node:assert/strict";
import test from "node:test";
import { expressionFor, pitchParam, shiftRate } from "../src/features/student/ai-practice/utils/expression.ts";

test("an excited reaction lifts the voice a little and quickens it", () => {
  assert.deepEqual(expressionFor("Oh, nice! Where did you go?"), { pitchHz: 5, ratePoints: 3 });
});

test("sympathy lowers and slows the voice, even when it ends with a question", () => {
  assert.deepEqual(expressionFor("Oh no, I'm sorry! What happened?"), { pitchHz: -3, ratePoints: -6 });
  assert.deepEqual(expressionFor("I'm sorry to hear that. Are you okay?"), { pitchHz: -3, ratePoints: -6 });
});

test("a plain question lifts the pitch only, and a plain sentence is left alone", () => {
  assert.deepEqual(expressionFor("Do you like coffee?"), { pitchHz: 2, ratePoints: 0 });
  assert.deepEqual(expressionFor("I usually have tea in the morning."), { pitchHz: 0, ratePoints: 0 });
  assert.deepEqual(expressionFor("   "), { pitchHz: 0, ratePoints: 0 });
});

test("the pitch and rate are written the way the speech service reads them", () => {
  assert.equal(pitchParam(5), "+5Hz");
  assert.equal(pitchParam(-3), "-3Hz");
  assert.equal(pitchParam(0), null);
  assert.equal(shiftRate("-12%", 3), "-9%");
  assert.equal(shiftRate("+0%", -6), "-6%");
  assert.equal(shiftRate("+28%", 3), "+30%");
  assert.equal(shiftRate("fast", 3), "fast");
});
