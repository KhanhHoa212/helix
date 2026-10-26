import assert from "node:assert/strict";
import test from "node:test";
import { getClassEditorPeriodState } from "../src/features/coordinator/utils/classEditorPeriod.ts";

const parentPeriod = { startDate: "2026-10-01", endDate: "2027-12-31" };
const existing = { startDate: "2026-10-10", endDate: "2026-12-31" };
const base = {
  existing,
  ...existing,
  deliveryStarted: false,
  existingTimetable: false,
  parentPeriod,
};

test("A new blank class requires dates without showing premature errors", () => {
  const state = getClassEditorPeriodState({
    ...base,
    existing: null,
    startDate: "",
    endDate: "",
  });
  assert.equal(state.needsDates, true);
  assert.equal(state.hasBothDates, false);
  assert.equal(state.dateRangeError, null);
});

for (const dates of [
  { startDate: "2026-10-10", endDate: "" },
  { startDate: "", endDate: "2026-12-31" },
]) {
  test(`A partial date range explains both required dates: ${JSON.stringify(dates)}`, () => {
    const state = getClassEditorPeriodState({
      ...base,
      existing: null,
      ...dates,
    });
    assert.equal(
      state.dateRangeError,
      "Both start and end dates are required.",
    );
  });
}

test("End before start is rejected", () => {
  const state = getClassEditorPeriodState({ ...base, endDate: "2026-10-09" });
  assert.equal(
    state.dateRangeError,
    "End date must be on or after start date.",
  );
});

for (const dates of [
  { startDate: "2026-09-30", endDate: "2026-12-31" },
  { startDate: "2026-10-10", endDate: "2028-01-01" },
]) {
  test(`Changed class dates must remain inside the program: ${JSON.stringify(dates)}`, () => {
    const state = getClassEditorPeriodState({ ...base, ...dates });
    assert.match(state.dateRangeError, /Class dates must be within/);
  });
}

test("Parent period boundaries are inclusive", () => {
  const state = getClassEditorPeriodState({ ...base, ...parentPeriod });
  assert.equal(state.dateRangeError, null);
});

for (const parent of [null, undefined]) {
  test(`Unavailable course details are not misreported as missing program dates: ${parent}`, () => {
    const state = getClassEditorPeriodState({
      ...base,
      existing: null,
      parentPeriod: parent,
    });
    assert.equal(state.dateRangeError, null);
  });
}

test("Successfully loaded course with no parent dates explains the actual prerequisite", () => {
  const state = getClassEditorPeriodState({
    ...base,
    existing: null,
    parentPeriod: { startDate: null, endDate: null },
  });
  assert.equal(
    state.dateRangeError,
    "Set the parent program's start and end dates first.",
  );
});

test("Unchanged legacy dates are not blocked by missing parent dates", () => {
  const state = getClassEditorPeriodState({ ...base, parentPeriod: {} });
  assert.equal(state.periodChanged, false);
  assert.equal(state.dateRangeError, null);
});

for (const endDate of ["", "2026-12-30"]) {
  test(`Started class cannot remove or shorten a stored end date: '${endDate}'`, () => {
    const state = getClassEditorPeriodState({
      ...base,
      deliveryStarted: true,
      endDate,
    });
    assert.equal(
      state.dateRangeError,
      "After teaching starts, the end date can only be kept or extended.",
    );
  });
}

for (const endDate of ["2026-12-31", "2027-01-01"]) {
  test(`Started class can keep or extend its stored end date: ${endDate}`, () => {
    const state = getClassEditorPeriodState({
      ...base,
      deliveryStarted: true,
      endDate,
    });
    assert.equal(state.dateRangeError, null);
    assert.match(state.dateRangeHint, /start date is locked/);
  });
}

test("Started legacy class with no dates has no false shortening error or locked-start hint", () => {
  const state = getClassEditorPeriodState({
    ...base,
    existing: { startDate: null, endDate: null },
    startDate: "",
    endDate: "",
    deliveryStarted: true,
  });
  assert.equal(state.needsDates, false);
  assert.equal(state.dateRangeError, null);
  assert.match(state.dateRangeHint, /Set the missing delivery dates/);
  assert.doesNotMatch(state.dateRangeHint, /locked/);
});

test("Started legacy class can restore both missing dates inside its program", () => {
  const state = getClassEditorPeriodState({
    ...base,
    existing: { startDate: null, endDate: null },
    deliveryStarted: true,
  });
  assert.equal(state.needsDates, true);
  assert.equal(state.hasBothDates, true);
  assert.equal(state.dateRangeError, null);
});

test("Started class with only a start date explains restoring end instead of extending a nonexistent one", () => {
  const state = getClassEditorPeriodState({
    ...base,
    existing: { startDate: existing.startDate, endDate: null },
    endDate: "",
    deliveryStarted: true,
  });
  assert.equal(state.dateRangeError, "Both start and end dates are required.");
  assert.match(state.dateRangeHint, /Set the missing end date/);
});

test("Started class with only an end date explains restoring the still-editable start", () => {
  const state = getClassEditorPeriodState({
    ...base,
    existing: { startDate: null, endDate: existing.endDate },
    startDate: "",
    deliveryStarted: true,
  });
  assert.match(state.dateRangeHint, /Set the missing start date/);
  assert.doesNotMatch(state.dateRangeHint, /start date is locked/);
});

test("Existing pre-delivery timetable points users to review-and-replace", () => {
  const state = getClassEditorPeriodState({ ...base, existingTimetable: true });
  assert.match(state.dateRangeHint, /Review and replace timetable/);
});
