import assert from "node:assert/strict";
import test from "node:test";
import {
  minutesLeft,
  placementAttemptKind,
  shouldExplainSkippedResult,
} from "../src/features/student/placement/placementAttemptLabels.ts";

const attempt = (estimatedCefr, completionReason, notReachedLevel = null) => ({
  estimatedCefr,
  completionReason,
  notReachedLevel,
});

test("an attempt with a level is a level, whatever ended it", () => {
  for (const reason of [
    "StableEvidence",
    "MaximumItems",
    "StudentFinished",
    "TimeExpired",
    null,
  ]) {
    assert.equal(placementAttemptKind(attempt("A2", reason)), "level");
  }
});

test("without a level, the reason says whether the student stopped, time ran out, or the test ran its course", () => {
  assert.equal(
    placementAttemptKind(attempt(null, "StudentFinished")),
    "endedEarly",
  );
  assert.equal(
    placementAttemptKind(attempt(null, "TimeExpired")),
    "timeExpired",
  );
  for (const reason of ["MaximumItems", "StableEvidence", "PoolExhausted"]) {
    assert.equal(placementAttemptKind(attempt(null, reason)), "noLevel");
  }
});

test("an unreadable or unknown reason without a level is described as no level, not guessed", () => {
  assert.equal(placementAttemptKind(attempt(null, null)), "noLevel");
  assert.equal(placementAttemptKind(attempt(null, "SomethingNew")), "noLevel");
});

test("the 'level comes from an older test' note is only for a completed test that could not set a level", () => {
  assert.equal(shouldExplainSkippedResult(attempt(null, "MaximumItems")), true);
  assert.equal(shouldExplainSkippedResult(attempt(null, null)), true);
  assert.equal(
    shouldExplainSkippedResult(attempt(null, "StudentFinished")),
    false,
  );
  assert.equal(shouldExplainSkippedResult(attempt(null, "TimeExpired")), false);
  assert.equal(
    shouldExplainSkippedResult(attempt("B1", "StableEvidence")),
    false,
  );
});

test("a test that answered enough but reached no level is 'not yet at level X', whatever ended it", () => {
  for (const reason of ["MaximumItems", "StudentFinished", "TimeExpired", null])
    assert.equal(
      placementAttemptKind(attempt(null, reason, "A1")),
      "belowRange",
    );
  // A level always wins: the level that was reached is what the student sees.
  assert.equal(
    placementAttemptKind(attempt("A2", "MaximumItems", "A1")),
    "level",
  );
});

test("a test that reached no level after enough answers still explains where the shown level comes from", () => {
  assert.equal(
    shouldExplainSkippedResult(attempt(null, "StudentFinished", "A1")),
    true,
  );
});

test("minutes left rounds up while time remains and is unknown once it is over", () => {
  const now = Date.parse("2026-11-17T10:00:00Z");
  const at = (ms) => new Date(now + ms).toISOString();
  assert.equal(minutesLeft(at(30 * 60000), now), 30);
  assert.equal(minutesLeft(at(30 * 60000 - 1), now), 30);
  assert.equal(minutesLeft(at(61000), now), 2);
  assert.equal(minutesLeft(at(1), now), 1);
  assert.equal(minutesLeft(at(0), now), null);
  assert.equal(minutesLeft(at(-5000), now), null);
  assert.equal(minutesLeft(null, now), null);
  assert.equal(minutesLeft(undefined, now), null);
  assert.equal(minutesLeft("not a date", now), null);
});
