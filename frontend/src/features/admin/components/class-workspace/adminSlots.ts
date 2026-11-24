import type { Session } from "@/features/sessions/types";
import type {
  HopeSessionDetail,
  HopeSessionSlot,
  HopeSessionStatus,
} from "@/features/hope-school/types";

/** The Admin session statuses map onto the statuses the shared lesson rail understands. */
export function railStatus(status: Session["status"]): HopeSessionStatus {
  if (status === "Done") return "Completed";
  if (status === "Cancelled") return "Cancelled";
  return "Scheduled";
}

export function sortSessions(sessions: Session[]): Session[] {
  return [...sessions].sort(
    (a, b) =>
      a.sessionDate.localeCompare(b.sessionDate) ||
      a.startTime.localeCompare(b.startTime) ||
      a.id - b.id,
  );
}

/** Lessons in date order, numbered by the server's class slot number when it has one. */
export function toSlots(sessions: Session[]): HopeSessionSlot[] {
  return sortSessions(sessions).map((session, index) => ({
    sessionId: session.id,
    number: session.classSessionNumber ?? index + 1,
    date: session.sessionDate,
    startTime: session.startTime,
    endTime: session.endTime,
    title: session.title ?? null,
    status: railStatus(session.status),
  }));
}

/** Overview data for the shared read-only overview panel (no roll call or lists). */
export function toOverview(
  session: Session,
  number: number,
): HopeSessionDetail {
  return {
    sessionId: session.id,
    classId: session.classId,
    number,
    date: session.sessionDate,
    startTime: session.startTime,
    endTime: session.endTime,
    title: session.title ?? null,
    status: railStatus(session.status),
    mentorName: session.mentorName || null,
    notes: session.notes ?? null,
    recordingLink: session.recordingLink ?? null,
    meetingLink: session.meetingLink ?? null,
    hasMeetingLink: Boolean(session.meetingLink),
    attendance: [],
    assignments: [],
    materials: [],
  };
}
