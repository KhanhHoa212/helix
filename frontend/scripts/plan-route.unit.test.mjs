// Today's route is drawn as walked: the stops done first, then the open ones in the plan's order (planRoute.ts). Which step counts as
// done is the server's (DailyPlanner.Done, tested in DailyPlanTests.cs); this only orders and numbers what it says.
import assert from "node:assert/strict";
import test from "node:test";
import { routeOrder } from "../src/features/student/self-study/planRoute.ts";

const step = (skill, done) => ({ skill, done });
const skills = (route) => route.map((entry) => entry.item.skill);

test("nothing done keeps the plan's order, numbered from 1", () => {
  const route = routeOrder([
    step("Grammar", false),
    step("Speaking", false),
    step("Listening", false),
  ]);

  assert.deepEqual(skills(route), ["Grammar", "Speaking", "Listening"]);
  assert.deepEqual(
    route.map((entry) => [entry.planIndex, entry.position]),
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
});

test("a later step done first moves ahead, and the open steps keep the suggested order", () => {
  const route = routeOrder([
    step("Grammar", false),
    step("Speaking", true),
    step("Listening", false),
  ]);

  assert.deepEqual(skills(route), ["Speaking", "Grammar", "Listening"]);
  // The plan place still opens the step; the position is the number shown.
  assert.deepEqual(
    route.map((entry) => [entry.planIndex, entry.position]),
    [
      [1, 1],
      [0, 2],
      [2, 3],
    ],
  );
});

test("the done part is one unbroken stretch from the start, and the first open stop is the plan's next step", () => {
  const plans = [
    [false, false, true],
    [true, false, true],
    [false, true, true],
    [true, true, false],
    [true, true, true],
    [false, false, false],
  ];
  for (const done of plans) {
    const items = done.map((d, i) => step(`S${i}`, d));
    const route = routeOrder(items);
    const doneCount = done.filter(Boolean).length;

    assert.ok(route.slice(0, doneCount).every((entry) => entry.item.done));
    assert.ok(route.slice(doneCount).every((entry) => !entry.item.done));
    const nextStepIndex = done.indexOf(false);
    assert.equal(
      route.find((entry) => !entry.item.done)?.planIndex ?? -1,
      nextStepIndex,
    );
  }
});

test("a skill in the plan twice keeps both steps, each in its group", () => {
  const route = routeOrder([
    step("Grammar", false),
    step("Speaking", false),
    step("Grammar", true),
  ]);

  assert.deepEqual(
    route.map((entry) => entry.planIndex),
    [2, 0, 1],
  );
});

test("an empty plan is an empty route", () => {
  assert.deepEqual(routeOrder([]), []);
});
