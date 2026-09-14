import React, { useMemo, useState } from "react";
import {
  Button,
  ConflictMessage,
  Field,
  InlineNotice,
  PageHeader,
  Section,
  Toast,
} from "../../components/UI";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "../../components/AsyncStates";
import { sessionsApi } from "../../features/sessions/api/sessionsApi";
import { attendanceApi } from "../../features/attendance/api/attendanceApi";
import { pageItems, useApiResource } from "../../shared/hooks/useApiResource";
import { normalizeApiError } from "../../shared/api/apiError";

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
export default function AttendancePage() {
  const [sessionId, setSessionId] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const sessions = useApiResource(
    (signal) => sessionsApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
  );
  const selectedSession = useMemo(
    () =>
      pageItems(sessions.data).find(
        (item) => String(item.id) === String(sessionId),
      ),
    [sessions.data, sessionId],
  );
  const resource = useApiResource(
    (signal) =>
      sessionId
        ? attendanceApi.list(sessionId, { signal })
        : Promise.resolve([]),
    [sessionId],
  );
  const editableToday = selectedSession?.sessionDate === localDate();
  const update = async (row, status, note = row.note) => {
    if (busyId || !editableToday || row.isLocked) return;
    setBusyId(row.studentId);
    try {
      await attendanceApi.update(row.sessionId, row.studentId, {
        status,
        note: note || null,
        expectedUpdatedAt: row.updatedAt || null,
      });
      setFeedback({
        tone: "success",
        text: `Attendance updated for ${row.studentName}.`,
      });
      resource.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text:
          value.status === 409 ? (
            <ConflictMessage
              message={value.message}
              onReload={resource.reload}
            />
          ) : (
            value.message
          ),
      });
    } finally {
      setBusyId(null);
    }
  };
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="Attendance"
        description="Attendance can only be edited on the session's calendar date."
      />
      <Section>
        <Field label="Session">
          <select
            value={sessionId}
            onChange={(event) => setSessionId(event.target.value)}
          >
            <option value="">Select a session</option>
            {pageItems(sessions.data).map((item) => (
              <option key={item.id} value={item.id}>
                {item.sessionDate} · {item.className} · {item.startTime}
              </option>
            ))}
          </select>
        </Field>
        {selectedSession && !editableToday ? (
          <InlineNotice title="Attendance is read-only">
            This session is not scheduled for today.
          </InlineNotice>
        ) : null}
        {!sessionId ? (
          <EmptyState
            title="Select a session"
            description="Choose a session to view attendance."
          />
        ) : resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : !(resource.data || []).length ? (
          <EmptyState title="No enrolled students" />
        ) : (
          <div className="attendance-list">
            {resource.data.map((row) => (
              <article key={row.studentId} className="attendance-row">
                <div>
                  <strong>{row.studentName}</strong>
                  <small>{row.isRecorded ? "Recorded" : "Not recorded"}</small>
                </div>
                <select
                  aria-label={`Attendance status for ${row.studentName}`}
                  value={row.status}
                  disabled={
                    !editableToday || row.isLocked || busyId === row.studentId
                  }
                  onChange={(event) => update(row, event.target.value)}
                >
                  {["Present", "Late", "Absent", "Excused"].map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={
                    !editableToday || row.isLocked || busyId === row.studentId
                  }
                  onClick={() => update(row, row.status)}
                >
                  {busyId === row.studentId ? "Saving…" : "Save"}
                </Button>
              </article>
            ))}
          </div>
        )}
      </Section>
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
