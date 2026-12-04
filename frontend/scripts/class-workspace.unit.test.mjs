import assert from "node:assert/strict";
import test from "node:test";
import { getClassWorkspaceState } from "../src/features/coordinator/utils/classWorkspaceState.ts";

const configured = {
  status: "Upcoming",
  programStatus: "Active",
  courseStatus: "Active",
  hasDeliveryStarted: false,
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  mentor: { id: 7 },
  scheduleSlots: [
    { dayOfWeek: "Monday", startTime: "19:00:00", endTime: "20:30:00" },
  ],
  nonCancelledSessionsCount: 0,
  canReassignMentor: true,
  canGenerateSessions: true,
};
test("Draft preparation remains neutral and selects the first missing configuration", () => {
  const state = getClassWorkspaceState({
    ...configured,
    programStatus: "Draft",
    startDate: null,
    endDate: null,
    mentor: null,
    scheduleSlots: [],
  });
  assert.equal(state.context, "preparation");
  assert.equal(state.draftProgram, true);
  assert.equal(state.nextSection, "period");
  assert.equal(state.canGenerate, false);
});
test("Legacy text is not a saved template for bulk generation", () => {
  const state = getClassWorkspaceState({
    ...configured,
    scheduleSlots: [],
    schedulePattern: "Monday 19:00",
  });
  assert.equal(state.hasTemplate, false);
  assert.equal(state.nextSection, "schedule");
  assert.equal(state.canGenerate, false);
});

test("A stored MentorId does not make an unavailable mentor ready for generation", () => {
  const state = getClassWorkspaceState({
    ...configured,
    mentorAvailable: false,
  });
  assert.equal(state.hasMentor, false);
  assert.equal(state.nextSection, "mentor");
  assert.equal(state.canGenerate, false);
});
test("Actual individually-added sessions do not require a weekly template", () => {
  const state = getClassWorkspaceState({
    ...configured,
    scheduleSlots: [],
    nonCancelledSessionsCount: 2,
  });
  assert.equal(state.hasSessions, true);
  assert.equal(state.nextSection, null);
  assert.equal(state.context, "preparation");
});
for (const patch of [{ hasDeliveryStarted: true }, { status: "InProgress" }]) {
  test(`Started teaching locks bulk generation and the weekly template but keeps mentor reassignment open (server-authoritative): ${JSON.stringify(patch)}`, () => {
    const state = getClassWorkspaceState({ ...configured, ...patch });
    assert.equal(state.context, "delivery");
    assert.equal(state.canAssignMentor, true);
    assert.equal(state.canGenerate, false);
    assert.equal(state.canEditTemplate, false);
  });
}
for (const patch of [
  { status: "Completed" },
  { status: "Archived" },
  { programStatus: "Completed" },
  { programStatus: "Archived" },
  { courseStatus: "Archived" },
]) {
  test(`Closed configuration stays reference-only: ${JSON.stringify(patch)}`, () => {
    const state = getClassWorkspaceState({ ...configured, ...patch });
    assert.equal(state.context, "history");
    assert(state.closedReason);
    assert.equal(state.canAssignMentor, false);
    assert.equal(state.canGenerate, false);
    assert.equal(state.canEditTemplate, false);
  });
}
test("UI never overrides a server capability denial", () => {
  const state = getClassWorkspaceState({
    ...configured,
    canReassignMentor: false,
    canGenerateSessions: false,
  });
  assert.equal(state.canAssignMentor, false);
  assert.equal(state.canGenerate, false);
});
test("A stored template alone is not a timetable", () => {
  const state = getClassWorkspaceState(configured);
  assert.equal(state.hasSessions, false);
  assert.equal(state.nextSection, "sessions");
  assert.equal(state.canGenerate, true);
});
