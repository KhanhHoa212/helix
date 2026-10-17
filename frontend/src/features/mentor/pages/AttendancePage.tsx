import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Field,
  PageHeader,
  Section,
  fieldControlClassName,
} from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { SessionStudentsTab } from "@/features/mentor/components/SessionStudentsTab";
import { useAuth } from "@/features/auth/AuthContext";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";

export default function AttendancePage() {
  const { sessionId: routeSessionId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const sessionId = Number(routeSessionId);
  const hasSession = Number.isSafeInteger(sessionId) && sessionId > 0;
  const [pageNumber, setPageNumber] = useState(1);
  const sessions = useApiResource(
    (signal) =>
      sessionsApi.list({ pageNumber, pageSize: DEFAULT_PAGE_SIZE }, { signal }),
    [pageNumber],
  );
  const detail = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    { enabled: hasSession },
  );
  const rows = pageItems(sessions.data);
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="Attendance"
        description="Attendance opens at session start and closes at midnight, Vietnam time."
      />
      <Section>
        {sessions.error ? (
          <ErrorState error={sessions.error} onRetry={sessions.reload} />
        ) : (
          <Field label="Session">
            <select
              className={fieldControlClassName}
              value={hasSession ? String(sessionId) : ""}
              disabled={sessions.loading}
              onChange={(event) =>
                navigate(
                  event.target.value
                    ? `/mentor/attendance/${event.target.value}`
                    : "/mentor/attendance",
                )
              }
            >
              <option value="">Select a session</option>
              {hasSession && !rows.some((row) => row.id === sessionId) && (
                <option value={sessionId}>
                  {detail.data
                    ? `${detail.data.sessionDate} · ${detail.data.className}`
                    : `Session ${sessionId}`}
                </option>
              )}
              {rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.sessionDate} · {row.className} · {row.startTime}
                </option>
              ))}
            </select>
          </Field>
        )}
        {sessions.data && (
          <Pagination
            page={pageNumber}
            totalPages={pageCount(sessions.data)}
            totalCount={sessions.data.totalCount}
            pageSize={DEFAULT_PAGE_SIZE}
            onChange={setPageNumber}
          />
        )}
        {!hasSession ? (
          <EmptyState
            title="Select a session"
            description="Choose a session to view attendance."
          />
        ) : detail.error ? (
          <ErrorState error={detail.error} onRetry={detail.reload} />
        ) : detail.loading ? (
          <SkeletonState />
        ) : detail.data ? (
          <SessionStudentsTab
            key={sessionId}
            sessionId={sessionId}
            classId={detail.data.classId}
            isSessionMentor={detail.data.mentorId === user?.id}
          />
        ) : null}
      </Section>
    </>
  );
}
