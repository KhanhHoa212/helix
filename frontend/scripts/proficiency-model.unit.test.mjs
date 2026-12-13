import assert from "node:assert/strict";
import test from "node:test";
import {
  confidenceStep,
  isLevelConfirmed,
  levelIndex,
  skillRows,
  skillState,
  splitSkills,
} from "../src/features/student/proficiency/proficiencyModel.ts";

const facts = (skill, level, over = {}) => ({
  skill,
  level,
  heldLevel: null,
  status: level ? "Developing" : "NoData",
  confidence: 0.5,
  source: level ? "Placement" : null,
  measuredAt: level ? "2026-11-19T12:57:00Z" : null,
  ...over,
});

test("a level sits on the scale from PreA1 to C2 and anything else has no place", () => {
  assert.equal(levelIndex("PreA1"), 0);
  assert.equal(levelIndex("B1"), 3);
  assert.equal(levelIndex("C2"), 6);
  assert.equal(levelIndex(null), null);
  assert.equal(levelIndex("D1"), null);
  assert.equal(levelIndex(""), null);
});

test("a skill is measured, holding, gathering or not measured", () => {
  assert.equal(skillState(facts("Grammar", "B2")), "measured");
  assert.equal(
    skillState(facts("Grammar", "B2", { heldLevel: "B1" })),
    "holding",
  );
  assert.equal(
    skillState(facts("Grammar", null, { status: "Emerging" })),
    "gathering",
  );
  assert.equal(
    skillState(facts("Grammar", null, { status: "Developing" })),
    "gathering",
  );
  assert.equal(
    skillState(facts("Grammar", null, { status: "NoData" })),
    "unmeasured",
  );
  assert.equal(skillState(null), "unmeasured");
  assert.equal(skillState(undefined), "unmeasured");
});

test("a held level that is not a level does not count as holding", () => {
  assert.equal(
    skillState(facts("Grammar", "B2", { heldLevel: "nonsense" })),
    "measured",
  );
});

test("every skill asked for appears, even without any state", () => {
  const order = ["Grammar", "Vocabulary", "Reading", "Listening"];
  const rows = skillRows([facts("Reading", "C1")], order);
  assert.deepEqual(
    rows.map((r) => [r.skill, r.state, r.level]),
    [
      ["Grammar", "unmeasured", null],
      ["Vocabulary", "unmeasured", null],
      ["Reading", "measured", "C1"],
      ["Listening", "unmeasured", null],
    ],
  );
  assert.deepEqual(
    skillRows(null, order).map((r) => r.state),
    ["unmeasured", "unmeasured", "unmeasured", "unmeasured"],
  );
  assert.deepEqual(skillRows([], []), []);
});

test("skills the page does not list are left out, and the order asked for is kept", () => {
  const rows = skillRows(
    [facts("Speaking", "A2"), facts("Grammar", "B1")],
    ["Grammar"],
  );
  assert.deepEqual(
    rows.map((r) => r.skill),
    ["Grammar"],
  );
});

test("confidence is low, medium or high at the backend's own lines", () => {
  assert.equal(confidenceStep(0), "low");
  assert.equal(confidenceStep(0.29), "low");
  assert.equal(confidenceStep(0.3), "medium");
  assert.equal(confidenceStep(0.59), "medium");
  assert.equal(confidenceStep(0.6), "high");
  assert.equal(confidenceStep(1), "high");
});

test("skills the test covers are listed first, the rest wait as not measured", () => {
  assert.deepEqual(splitSkills(["Grammar", "Vocabulary", "Reading"], null), {
    measured: ["Grammar", "Vocabulary", "Reading"],
    other: ["Listening", "Speaking", "Pronunciation"],
  });
  // Nothing says what the test covers: the four placement skills are assumed.
  assert.deepEqual(splitSkills(null, null).measured, [
    "Grammar",
    "Vocabulary",
    "Reading",
    "Listening",
  ]);
  // Writing is not listed: nothing records Writing evidence yet.
  assert.deepEqual(splitSkills([], undefined).other, [
    "Speaking",
    "Pronunciation",
  ]);
});

test("a skill that already has a level is never hidden in the not measured list", () => {
  const { measured, other } = splitSkills(
    ["Grammar", "Vocabulary", "Reading"],
    [facts("Listening", "B1")],
  );
  assert.ok(measured.includes("Listening"));
  assert.ok(!other.includes("Listening"));
  assert.deepEqual(measured, ["Grammar", "Vocabulary", "Reading", "Listening"]);
});

test("a level is confirmed only when every skill the test measured has a level", () => {
  const covered = ["Grammar", "Vocabulary", "Reading"];
  const all = [
    facts("Grammar", "C2"),
    facts("Vocabulary", "C2"),
    facts("Reading", "C2"),
  ];
  assert.equal(isLevelConfirmed(all, covered), true);
  assert.equal(isLevelConfirmed(all.slice(0, 2), covered), false);
  assert.equal(
    isLevelConfirmed([...all.slice(0, 2), facts("Reading", null)], covered),
    false,
  );
  assert.equal(isLevelConfirmed(null, covered), false);
  assert.equal(isLevelConfirmed(all, []), false);
  assert.equal(isLevelConfirmed(all, undefined), false);
});
