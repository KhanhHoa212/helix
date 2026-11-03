import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Calendar, Clock } from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  useApiResource,
  pageItems,
  pageCount,
} from "@/shared/hooks/useApiResource";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { SessionResources } from "@/features/materials/components/SessionResources";
import { useTranslation } from "@/shared/i18n";

export default function SessionWorkspacePage() {
  const params = useParams();
  return (
    <SessionWorkspace
      key={`${params.classId}:${params.sessionId}`}
      rawClassId={params.classId}
      rawSessionId={params.sessionId}
    />
  );
}

function SessionWorkspace({
  rawClassId,
  rawSessionId,
}: {
  rawClassId?: string;
  rawSessionId?: string;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const classId = Number(rawClassId),
    sessionId = Number(rawSessionId);
  const valid = [rawClassId, rawSessionId].every(
    (value) =>
      /^\d+$/.test(value || "") &&
      Number.isSafeInteger(Number(value)) &&
      Number(value) > 0,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const session = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    { enabled: valid },
  );
  const correctClass = session.data?.classId === classId;
  const assignments = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { classId, sessionId, pageNumber: page, pageSize },
        { signal },
      ),
    [classId, sessionId, page, pageSize],
    { enabled: valid && correctClass && !session.error },
  );

  return (
    <div className="flex min-h-[calc(100dvh-170px)] min-w-0 flex-col gap-5">
      <Link
        to={
          session.data
            ? `/student/timetable?week=${session.data.sessionDate}`
            : "/student/timetable"
        }
        className="inline-flex min-h-9 items-center gap-2 self-start text-sm font-medium text-brand-800 hover:underline"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        {t("studentSession:back")}
      </Link>
      {!valid ? (
        <EmptyState
          title={t("studentSession:invalid")}
          description={t("studentSession:chooseSlot")}
        />
      ) : session.error ? (
        <ErrorState error={session.error} onRetry={session.reload} />
      ) : session.loading ? (
        <SkeletonState />
      ) : !correctClass ? (
        <EmptyState
          title={t("studentSession:notFound")}
          description={t("studentSession:correctSlot")}
        />
      ) : (
        session.data && (
          <>
            <header className="space-y-3 border-b border-line pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink-muted">
                    {session.data.className}
                  </p>
                  <h1 className="mt-1 break-words text-xl font-bold text-ink [overflow-wrap:anywhere]">
                    {session.data.title || t("studentSession:lesson")}
                  </h1>
                </div>
                <StatusBadge status={session.data.status} />
              </div>
              <div className="grid gap-2 text-sm text-ink-muted sm:flex sm:flex-wrap sm:gap-x-5">
                <span className="inline-flex items-center gap-2">
                  <Calendar size={16} aria-hidden="true" />
                  {formatDate(session.data.sessionDate)}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock size={16} aria-hidden="true" />
                  {session.data.startTime.slice(0, 5)}–
                  {session.data.endTime.slice(0, 5)}
                </span>
                <span>
                  {t("studentSession:mentor", {
                    name: session.data.mentorName,
                  })}
                </span>
              </div>
            </header>
            <SessionResources key={sessionId} sessionId={sessionId} />
            <section
              aria-label={t("studentSession:assignments")}
              className="flex-1 space-y-4"
            >
              <h2 className="text-base font-semibold text-ink">
                {t("studentSession:assignments")}
              </h2>
              {assignments.loading ? (
                <SkeletonState />
              ) : assignments.error ? (
                <ErrorState
                  error={assignments.error}
                  onRetry={assignments.reload}
                />
              ) : !pageItems(assignments.data).length ? (
                <EmptyState
                  title={t("studentSession:empty")}
                  description={t("studentSession:publishedHere")}
                />
              ) : (
                <ul className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {pageItems(assignments.data).map((item) => (
                    <li
                      key={item.id}
                      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-ink-muted">
                          {item.hasInteractiveExercise
                            ? t("studentSession:online")
                            : t("studentSession:file")}
                        </span>
                        <StatusBadge
                          status={item.currentSubmission?.status || item.status}
                        />
                      </div>
                      <h3 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-ink-muted">
                        {t("studentSession:due", {
                          deadline: formatDateTime(item.deadline),
                          score: item.maxScore,
                        })}
                      </p>
                      <div className="mt-auto flex justify-end border-t border-line pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={ArrowRight}
                          onClick={() =>
                            navigate(
                              `/student/assignments/${item.id}${item.hasInteractiveExercise ? "/exercise" : ""}?sessionId=${sessionId}&classId=${classId}`,
                            )
                          }
                        >
                          {item.currentSubmission &&
                          item.currentSubmission.status !== "NotSubmitted"
                            ? t("studentSession:viewSubmission")
                            : item.hasInteractiveExercise
                              ? t("studentSession:openTest")
                              : t("studentSession:openAssignment")}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {!assignments.error && (
              <Pagination
                page={page}
                totalPages={pageCount(assignments.data)}
                totalCount={assignments.data?.totalCount}
                pageSize={pageSize}
                onChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />
            )}
          </>
        )
      )}
    </div>
  );
}
