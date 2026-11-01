import type { Attendance } from "./types";

/** Missing attribution on an old API response is unverified, never an inferred absence. */
export function attendanceRecordingState(
  record: Attendance,
): "Confirmed" | "NeedsReview" | "NotRecorded" | "NotApplicable" {
  if (record.recordingState) return record.recordingState;
  if (!record.isRecorded) return "NotRecorded";
  return record.recordedBy != null && record.recordedAt != null
    ? "Confirmed"
    : "NeedsReview";
}

export function attendanceChangeNeedsReason(
  record: Attendance,
  next: "Present" | "Absent",
): boolean {
  const state = attendanceRecordingState(record);
  return (
    state === "NeedsReview" || (state === "Confirmed" && record.status !== next)
  );
}
