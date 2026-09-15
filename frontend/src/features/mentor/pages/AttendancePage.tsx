import { useMemo, useState } from "react";
import {
  Button,
  Field,
  InlineNotice,
  PageHeader,
  Section,
  Toast,
  fieldControlClassName,
} from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import Pagination from "@/components/common/Pagination";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Attendance, AttendanceStatus } from "@/features/attendance/types";
import type { FeedbackMessage, PagedResponse } from "@/shared/types/api";

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
export default function AttendancePage() {
  const [sessionId, setSessionId] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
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
        ? attendanceApi.list(
            Number(sessionId),
            { pageNumber, pageSize },
            { signal },
          )
        : Promise.resolve<PagedResponse<Attendance>>({
            items: [],
            pageNumber: 1,
            pageSize,
            totalCount: 0,
            totalPages: 1,
          }),
    [sessionId, pageNumber, pageSize],
  );
  const editableToday = selectedSession?.sessionDate === localDate();
  const update = async (
    row: Attendance,
    status: AttendanceStatus,
    note = row.note,
  ) => {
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
        text: value.message,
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
            onChange={(event) => {
              setSessionId(event.target.value);
              setPageNumber(1);
            }}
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
        ) : !pageItems(resource.data).length ? (
          <EmptyState title="No enrolled students" />
        ) : (
          <>
            <div className="grid gap-2">
              {pageItems(resource.data).map((row) => (
                <article
                  key={row.studentId}
                  className="grid grid-cols-[minmax(180px,1fr)_minmax(220px,1fr)] items-center gap-4 border-b border-line px-2 py-3 last:border-b-0 max-md:grid-cols-1"
                >
                  <div>
                    <strong>{row.studentName}</strong>
                    <small>
                      {row.isRecorded ? "Recorded" : "Not recorded"}
                    </small>
                  </div>
                  <select
                    className={fieldControlClassName}
                    aria-label={`Attendance status for ${row.studentName}`}
                    value={row.status}
                    disabled={
                      !editableToday || row.isLocked || busyId === row.studentId
                    }
                    onChange={(event) =>
                      update(row, event.target.value as AttendanceStatus)
                    }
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
            <Pagination
              page={pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={pageSize}
              onChange={setPageNumber}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPageNumber(1);
              }}
            />
          </>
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
