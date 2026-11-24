import { test } from "node:test";
import assert from "node:assert/strict";
import { filterClassCoursework } from "../src/features/student/courseworkModel.ts";

const task = (id, overrides = {}) => ({
  id,
  title: `Work ${id}`,
  status: "Published",
  skillAreaName: "Writing",
  sessionId: 10,
  ...overrides,
});
const filters = {
  scope: "all",
  sessionId: 10,
  status: "all",
  kind: "all",
  skill: "all",
  search: "",
};
const tasks = [
  task(1, { sessionId: null }),
  task(2, { currentSubmission: { status: "Submitted" } }),
  task(3, { currentSubmission: { status: "Returned" } }),
  task(4, { isPastDue: true }),
  task(5, { status: "Draft" }),
  task(6, { sessionId: 20, hasInteractiveExercise: true }),
];
test("class coursework retains legacy unlinked work and other lessons, excluding drafts", () => {
  assert.deepEqual(
    filterClassCoursework(tasks, filters).map((a) => a.id),
    [1, 2, 3, 4, 6],
  );
  assert.deepEqual(
    filterClassCoursework(tasks, { ...filters, scope: "session" }).map(
      (a) => a.id,
    ),
    [2, 3, 4],
  );
});
test("awaiting, returned, pending and overdue are distinct filters", () => {
  for (const [status, expected] of [
    ["graded", [3]],
    ["submitted", [2]],
    ["pending", [1, 4, 6]],
    ["overdue", [4]],
  ]) {
    assert.deepEqual(
      filterClassCoursework(tasks, { ...filters, status }).map((a) => a.id),
      expected,
    );
  }
});
test("combined type, skill and search filters preserve the original data", () => {
  const before = structuredClone(tasks);
  assert.deepEqual(
    filterClassCoursework(tasks, {
      ...filters,
      kind: "online",
      skill: "Writing",
      search: " WORK 6 ",
    }).map((a) => a.id),
    [6],
  );
  assert.deepEqual(tasks, before);
  assert.equal(
    filterClassCoursework(tasks, { ...filters, kind: "file", search: "Work 6" })
      .length,
    0,
  );
});
