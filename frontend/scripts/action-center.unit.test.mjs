import assert from "node:assert/strict";
import test from "node:test";
import {
  setupAction,
  setupCounts,
  setupSummary,
} from "../src/features/coordinator/components/overview/actionCenterModel.ts";
import { parseSetupFilter } from "../src/features/coordinator/types/dashboard.ts";

test("SetupFilter_InvalidOrAbsentValue_DoesNotSilentlyScopeDirectory", () => {
  assert.equal(parseSetupFilter(null), undefined);
  assert.equal(parseSetupFilter("Unknown"), undefined);
  assert.equal(parseSetupFilter("Mentor"), "Mentor");
  assert.equal(parseSetupFilter("All"), "All");
});

const issue = {
  classId: 1,
  className: "ELE-01",
  courseName: "English",
  programName: "Hope",
  programStatus: "Active",
  status: "Upcoming",
  hasDeliveryStarted: false,
  missingMentor: true,
  missingPeriod: true,
  missingSchedule: true,
};

test("NextAction_AllGaps_OffersDeliveryDatesFirst", () => {
  assert.equal(setupAction(issue, "All").section, "period");
});

test("Existing dates outside the Program require review rather than claiming they are missing", () => {
  const row = { ...issue, periodInvalid: true };
  assert.equal(setupAction(row, "Period").labelKey, "overview:reviewDates");
  assert.equal(setupSummary(row, "Period").titleKey, "overview:datesReview");
});

test("Assigned unavailable mentor is a distinct, actionable issue", () => {
  const row = {
    ...issue,
    missingMentor: false,
    mentorUnavailable: true,
    missingPeriod: false,
    missingSchedule: false,
  };
  assert.equal(setupAction(row, "All").labelKey, "overview:replaceMentor");
  assert.equal(
    setupSummary(row, "Mentor").titleKey,
    "overview:mentorUnavailable",
  );
  assert.equal(
    setupAction({ ...row, hasDeliveryStarted: true }, "Mentor").labelKey,
    "overview:reviewClass",
  );
});
test("NextAction_SelectedMentor_OffersMentorAssignment", () => {
  assert.equal(setupAction(issue, "Mentor").section, "mentor");
});
test("NextAction_ScheduleWithoutDates_ExplainsPrerequisite", () => {
  const action = setupAction(issue, "Schedule");
  assert.equal(action.titleKey, "overview:scheduleMissing");
  assert.equal(action.section, "period");
  assert.equal(action.descriptionKey, "overview:datesFirst");
});
test("NextAction_ScheduleWithDates_OffersConfiguration", () => {
  assert.equal(
    setupAction({ ...issue, missingPeriod: false }, "Schedule").section,
    "schedule",
  );
});
test("NextAction_StartedClasses_NeverOffersClassMentorChanges", () => {
  for (const filter of ["All", "Mentor", "Period", "Schedule"]) {
    for (const item of [
      { ...issue, hasDeliveryStarted: true },
      { ...issue, status: "InProgress" },
    ]) {
      assert.equal(setupAction(item, filter).labelKey, "overview:reviewClass");
      assert.equal(setupAction(item, filter).section, "");
    }
  }
});

test("SetupCounts_OverlappingGroups_UsesFullScopeDistinctTotal", () => {
  assert.deepEqual(
    setupCounts({ all: 11, mentor: 8, period: 4, schedule: 3 }),
    { All: 11, Mentor: 8, Period: 4, Schedule: 3 },
  );
});
test("SetupCounts_AbsentOrInconsistentTotals_NeverInventsPreviewCounts", () => {
  for (const counts of [
    undefined,
    { all: 11, mentor: 3, period: 2, schedule: 2 },
    { all: 2, mentor: 3, period: 0, schedule: 0 },
    { all: 1, mentor: -1, period: 1, schedule: 0 },
  ]) {
    assert.deepEqual(setupCounts(counts), {
      All: undefined,
      Mentor: undefined,
      Period: undefined,
      Schedule: undefined,
    });
  }
  assert.equal(
    setupCounts({ all: 0, mentor: 0, period: 0, schedule: 0 }).All,
    0,
  );
});
test("SetupSummary_ScheduleWithoutDates_HeadlineMatchesPrerequisiteAction", () => {
  const summary = setupSummary(issue, "Schedule");
  assert.equal(summary.titleKey, "overview:periodMissing");
  assert.equal(summary.action.labelKey, "overview:setPeriod");
  assert.deepEqual(summary.additionalGapKeys, [
    "overview:gapMentor",
    "overview:gapSchedule",
  ]);
});
test("SetupSummary_MultipleGaps_PreservesSecondaryIssuesWithoutRepeatingHeadline", () => {
  const summary = setupSummary(issue, "Mentor");
  assert.equal(summary.titleKey, "overview:mentorMissing");
  assert.deepEqual(summary.additionalGapKeys, [
    "overview:gapPeriod",
    "overview:gapSchedule",
  ]);
  const started = setupSummary(
    { ...issue, hasDeliveryStarted: true },
    "Schedule",
  );
  assert.equal(started.titleKey, "overview:scheduleMissing");
  assert.equal(started.action.labelKey, "overview:reviewClass");
});
