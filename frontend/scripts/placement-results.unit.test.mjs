import assert from "node:assert/strict";
import test from "node:test";
import {
  parsePlacementSkills,
  placementSkillCode,
} from "../src/features/coordinator/assessments/placementResultsModel.ts";

const areas = [
  { id: 7, name: "Grammar" },
  { id: 12, name: "Listening" },
  { id: 99, name: "Reading" },
];
test("skill scores read grader PascalCase JSON and API camelCase without guessing skill IDs", () => {
  const old = parsePlacementSkills(
    '{"7":{"Earned":3,"Max":4,"Percent":75}}',
    areas,
  );
  const current = parsePlacementSkills(
    { 7: { earned: 3, max: 4, percent: 75 } },
    areas,
  );
  assert.deepEqual(old, current);
  assert.equal(old[0].code, "Grammar");
  assert.equal(old[0].percent, 75);
  assert.equal(
    parsePlacementSkills({ 7: { earned: 3, max: 4 } }, [])[0].code,
    null,
  );
});
test("real zero is retained but zero denominator, missing and nonnumeric data stay unknown", () => {
  assert.equal(
    parsePlacementSkills({ 12: { earned: 0, max: 5 } }, areas)[0].percent,
    0,
  );
  for (const value of [
    { earned: 0, max: 0 },
    { earned: 8, max: 5 },
    { earned: -1, max: 5 },
    { earned: "3", max: 5 },
    { earned: NaN, max: 5 },
    null,
  ]) {
    const score = parsePlacementSkills({ 12: value }, areas)[0];
    assert.equal(score.percent, null);
    assert.equal(score.earned, null);
  }
});
test("malformed score containers cannot crash result rendering", () => {
  for (const raw of ["broken", "null", "[]", [], null, undefined, 17])
    assert.deepEqual(parsePlacementSkills(raw, areas), []);
});
test("skill percentage is derived from valid earned/max evidence with bounded precision", () => {
  assert.equal(
    parsePlacementSkills({ 99: { earned: 1, max: 3, percent: 999 } }, areas)[0]
      .percent,
    33.33,
  );
});
test("skill display names recognize English and Vietnamese while unrelated skills stay authored", () => {
  assert.equal(placementSkillCode("Ngữ pháp"), "Grammar");
  assert.equal(placementSkillCode("Đọc hiểu"), "Reading");
  assert.equal(placementSkillCode("Nghe hiểu"), "Listening");
  assert.equal(placementSkillCode("Writing"), null);
});
