import { test } from "node:test";
import assert from "node:assert/strict";
import { exerciseReturnTo } from "../src/features/exercises/navigation.ts";

test("preserves known Mentor workspace context and filters", () => {
  for (const path of [
    "/mentor/assignments?search=reading&page=2",
    "/mentor/classes/1/sessions/3?tab=exercises",
    "/mentor/classes/1?tab=assignments",
    "/mentor/session?class=1",
  ]) {
    assert.equal(exerciseReturnTo(path), path);
  }
});
test("rejects external, recursive, malformed and other-role destinations", () => {
  for (const path of [
    undefined,
    null,
    4,
    {},
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/student",
    "/mentor/assignments/11/exercise",
    "/mentor/classes/../../admin",
    "javascript:alert(1)",
  ]) {
    assert.equal(exerciseReturnTo(path), "/mentor/assignments");
  }
});
