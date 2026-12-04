import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceTotals,
  assignmentTotal,
  readMonitoringScope,
} from "../src/features/coordinator/types/monitoring.ts";
import {
  percentage,
  vietnamDate,
} from "../src/features/coordinator/dashboard-preview/sampleData.ts";

test("LiveAttendance_UnknownRecords_DoNotBecomeAbsence", () => {
  const value = attendanceTotals({
    present: 8,
    late: 1,
    absent: 1,
    excused: 0,
    unrecorded: 2,
  });
  assert.deepEqual(value, { recorded: 10, attended: 9, expected: 12 });
  assert.equal(percentage(value.attended, value.recorded), 90);
  assert.equal(percentage(0, 0), null);
});
test("LiveAssignments_ExclusiveStates_FormCorrectDenominator", () => {
  assert.equal(
    assignmentTotal({
      missing: 2,
      awaitingGrade: 3,
      unreleased: 1,
      returned: 4,
    }),
    10,
  );
});
test("LiveScope_InvalidAndSampleParams_DoNotLeakToLiveRequest", () => {
  assert.deepEqual(
    readMonitoringScope(
      new URLSearchParams(
        "programId=-1&courseId=NaN&weeks=3&page=0&pageSize=999&sampleProgram=Hope",
      ),
    ),
    {
      programId: undefined,
      courseId: undefined,
      weeks: 8,
      pageNumber: 1,
      pageSize: 20,
    },
  );
  assert.deepEqual(
    readMonitoringScope(
      new URLSearchParams("programId=1&courseId=2&weeks=4&page=3&pageSize=50"),
    ),
    { programId: 1, courseId: 2, weeks: 4, pageNumber: 3, pageSize: 50 },
  );
});

test("Percentage_NoEvidence_PreservesUnknownInsteadOfZero", () => {
  assert.equal(percentage(0, 0), null);
  assert.equal(percentage(0, 20), 0);
});

test("VietnamDate_UtcBoundary_UsesVietnamCalendarDay", () => {
  assert.equal(vietnamDate(new Date("2026-10-02T17:30:00Z")), "2026-10-03");
  assert.equal(vietnamDate(new Date("2026-10-02T16:59:00Z")), "2026-10-02");
});
