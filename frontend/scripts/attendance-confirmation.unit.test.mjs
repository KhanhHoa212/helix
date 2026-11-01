import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceRecordingState,
  attendanceChangeNeedsReason,
} from "../src/features/attendance/presentation.ts";

test("an unrecorded legacy fallback status is never an absence decision", () => {
  assert.equal(
    attendanceRecordingState({ status: "Absent", isRecorded: false }),
    "NotRecorded",
  );
});
test("old automatic or unattributed rows remain unverified", () => {
  assert.equal(
    attendanceRecordingState({
      status: "Absent",
      isRecorded: true,
      recordedAt: "2026-11-01T00:00:00Z",
      recordedBy: null,
    }),
    "NeedsReview",
  );
});
test("explicit server verification state wins over stored outcome or metadata", () => {
  assert.equal(
    attendanceRecordingState({
      status: null,
      isRecorded: false,
      recordingState: "NeedsReview",
    }),
    "NeedsReview",
  );
  assert.equal(
    attendanceRecordingState({
      status: "Absent",
      isRecorded: true,
      recordingState: "Confirmed",
    }),
    "Confirmed",
  );
  assert.equal(
    attendanceRecordingState({
      status: null,
      isRecorded: false,
      recordingState: "NotRecorded",
    }),
    "NotRecorded",
  );
});
test("manual attribution supports a pre-upgrade server without inventing attendance", () => {
  assert.equal(
    attendanceRecordingState({
      status: "Present",
      isRecorded: true,
      recordedBy: 7,
      recordedAt: "2026-11-01T00:00:00Z",
    }),
    "Confirmed",
  );
});

test("a review or changed decision needs a reason; first recording does not", () => {
  assert.equal(
    attendanceChangeNeedsReason(
      { status: null, isRecorded: false, recordingState: "NotRecorded" },
      "Absent",
    ),
    false,
  );
  assert.equal(
    attendanceChangeNeedsReason(
      { status: null, isRecorded: false, recordingState: "NeedsReview" },
      "Absent",
    ),
    true,
  );
  assert.equal(
    attendanceChangeNeedsReason(
      { status: "Absent", isRecorded: true, recordingState: "Confirmed" },
      "Present",
    ),
    true,
  );
  assert.equal(
    attendanceChangeNeedsReason(
      { status: "Absent", isRecorded: true, recordingState: "Confirmed" },
      "Absent",
    ),
    false,
  );
  assert.equal(
    attendanceChangeNeedsReason(
      {
        status: "Absent",
        isRecorded: true,
        recordedBy: null,
        recordedAt: "2026-11-01T00:00:00Z",
      },
      "Absent",
    ),
    true,
  );
});

test("verification-pending rows are a subset of pending, never an extra denominator", async () => {
  const { attendanceTotals } = await import(
    "../src/features/monitoring/types.ts"
  );
  assert.deepEqual(
    attendanceTotals({
      present: 15,
      late: 0,
      absent: 2,
      excused: 0,
      unrecorded: 3,
      needsReviewRecords: 2,
    }),
    { attended: 15, recorded: 17, expected: 20 },
  );
});
