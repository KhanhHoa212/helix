import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  UserCheck,
  Video,
  XCircle,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { Attendance } from "@/features/attendance/types";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import {
  useApiResource,
  pageItems,
  pageCount,
} from "@/shared/hooks/useApiResource";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { SessionResources } from "@/features/materials/components/SessionResources";
import { useTranslation } from "@/shared/i18n";
import { collectPagedItems } from "@/shared/api/collectPagedItems";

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
  const { user } = useAuth();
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
  const classSessions = useApiResource(
    (signal) =>
      collectPagedItems((pageNumber) =>
        sessionsApi.list(
          { classId, pageNumber, pageSize: 100, excludeCancelled: true },
          { signal },
        ),
      ),
    [classId],
    { enabled: valid && correctClass && !session.error },
  );
  const sessionAttendance = useApiResource(
    async (signal) => {
      const paged = await attendanceApi.list(
        sessionId,
        { pageSize: 100 },
        { signal },
      );
      return (
        pageItems<Attendance>(paged).find(
          (a) => a.studentId === user?.id && a.isRecorded,
        ) ?? null
      );
    },
    [sessionId, user?.id],
    { enabled: valid && correctClass && !session.error },
  );
  const sortedClassSlots = useMemo(() => {
    const items = (classSessions.data ?? []).filter(
      (s) => s.status !== "Cancelled",
    );
    return [...items].sort(
      (a, b) =>
        a.sessionDate.localeCompare(b.sessionDate) ||
        a.startTime.localeCompare(b.startTime) ||
        a.id - b.id,
    );
  }, [classSessions.data]);
  const [viewMode, setViewMode] = useState<"slot" | "attendance">("slot");

  return (
    <div className="flex min-h-[calc(100dvh-170px)] min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        {valid && correctClass && session.data && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setViewMode((prev) =>
                  prev === "attendance" ? "slot" : "attendance",
                )
              }
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                viewMode === "attendance"
                  ? "border-brand-600 bg-brand-700 text-white shadow-2xs"
                  : "border-line bg-white text-ink hover:border-brand-300 hover:text-brand-700"
              }`}
            >
              <ClipboardCheck size={14} aria-hidden="true" />
              {viewMode === "attendance"
                ? t("studentSession:backWorkspace")
                : t("studentSession:attendanceReport")}
            </button>
            <Link
              to="/student/courses"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700"
            >
              <GraduationCap size={14} aria-hidden="true" />
              {t("studentSession:myClasses")}
            </Link>
            <Link
              to={`/student/assignments?classId=${classId}`}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700"
            >
              <FileText size={14} aria-hidden="true" />
              {t("studentSession:allAssignments")}
            </Link>
          </div>
        )}
      </div>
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
            {/* Edunext-style Class Slots Switcher */}
            {sortedClassSlots.length > 1 && (
              <nav
                aria-label={t("studentSession:classSlots")}
                className="rounded-2xl border border-line bg-white p-3.5 shadow-2xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                    {session.data.className} ·{" "}
                    {t("studentSession:slotCount", {
                      count: sortedClassSlots.length,
                    })}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    {t("studentSession:selectSlot")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sortedClassSlots.map((slot, idx) => {
                    const slotNum = slot.classSessionNumber ?? idx + 1;
                    const active = slot.id === sessionId;
                    const done = slot.status === "Done";
                    return (
                      <Link
                        key={slot.id}
                        to={`/student/classes/${classId}/sessions/${slot.id}`}
                        onClick={() => setViewMode("slot")}
                        aria-current={
                          active && viewMode === "slot" ? "page" : undefined
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          active && viewMode === "slot"
                            ? "border-brand-600 bg-brand-700 text-white shadow-2xs"
                            : done
                              ? "border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100"
                              : "border-line bg-surface-muted text-ink hover:border-brand-300"
                        }`}
                      >
                        <span>
                          {t("studentSession:slotNumber", { number: slotNum })}
                        </span>
                        <span
                          className={`text-[10px] ${
                            active && viewMode === "slot"
                              ? "text-brand-100"
                              : "text-ink-muted"
                          }`}
                        >
                          · {formatDate(slot.sessionDate)}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </nav>
            )}

            {classSessions.error && (
              <ErrorState
                error={classSessions.error}
                onRetry={classSessions.reload}
              />
            )}
            {viewMode === "attendance" ? (
              classSessions.loading ? (
                <SkeletonState />
              ) : classSessions.error ? null : (
                <StudentAttendanceReport
                  classes={[
                    {
                      classId,
                      className: session.data.className,
                      mentorName: session.data.mentorName,
                      sessions:
                        sortedClassSlots.length > 0
                          ? sortedClassSlots
                          : [session.data],
                    },
                  ]}
                  initialClassId={classId}
                  showClassFilter={false}
                />
              )
            ) : (
              <>
                <header className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-2xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-brand-700">
                          {session.data.className}
                        </p>
                        {session.data.classSessionNumber != null && (
                          <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-800">
                            {t("studentSession:slotNumber", {
                              number: session.data.classSessionNumber,
                            })}
                          </span>
                        )}
                      </div>
                      <h1 className="mt-1 break-words text-xl font-bold text-ink [overflow-wrap:anywhere]">
                        {session.data.title || t("studentSession:lesson")}
                      </h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={session.data.status} />
                      {session.data.meetingLink &&
                        /^https?:\/\//i.test(session.data.meetingLink) && (
                          <Button
                            size="sm"
                            icon={Video}
                            onClick={() =>
                              window.open(
                                session.data?.meetingLink || undefined,
                                "_blank",
                                "noopener,noreferrer",
                              )
                            }
                          >
                            {t("studentSession:joinLive")}
                          </Button>
                        )}
                    </div>
                  </div>
                  <div className="grid gap-2 text-sm text-ink-muted sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 pt-2 border-t border-line/60">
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

                    {/* Attendance Status Pill */}
                    <div className="sm:ml-auto inline-flex flex-wrap items-center gap-1.5">
                      <UserCheck
                        size={15}
                        className="text-brand-700"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-ink">
                        {t("studentSession:attendance")}:
                      </span>
                      {sessionAttendance.loading ? (
                        <span className="text-xs text-ink-muted">
                          {t("studentSession:checking")}
                        </span>
                      ) : sessionAttendance.error ? (
                        <ErrorState
                          error={sessionAttendance.error}
                          onRetry={sessionAttendance.reload}
                        />
                      ) : sessionAttendance.data ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            sessionAttendance.data.status === "Present"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : sessionAttendance.data.status === "Late"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : sessionAttendance.data.status === "Excused"
                                  ? "border-sky-200 bg-sky-50 text-sky-800"
                                  : "border-rose-200 bg-rose-50 text-rose-800"
                          }`}
                        >
                          {sessionAttendance.data.status === "Present" ? (
                            <CheckCircle2 size={12} aria-hidden="true" />
                          ) : sessionAttendance.data.status === "Absent" ? (
                            <XCircle size={12} aria-hidden="true" />
                          ) : (
                            <Clock size={12} aria-hidden="true" />
                          )}
                          {t(
                            (
                              {
                                Present: "common:status.present",
                                Absent: "common:status.absent",
                                Late: "common:status.late",
                                Excused: "common:status.excused",
                              } as const
                            )[sessionAttendance.data.status],
                          )}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                          {session.data.status === "Upcoming"
                            ? t("studentSession:notTaken")
                            : t("studentSession:pendingRecord")}
                        </span>
                      )}
                    </div>
                  </div>
                  {sessionAttendance.data?.note && (
                    <p className="text-xs text-ink-muted bg-surface-muted rounded-lg px-3 py-2 border border-line/60">
                      {t("studentSession:attendanceNote", {
                        note: sessionAttendance.data.note,
                      })}
                    </p>
                  )}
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
                            <div className="flex items-center gap-1.5">
                              {item.currentSubmission?.status === "Returned" &&
                                item.currentSubmission.currentGrade && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">
                                    <Award size={12} aria-hidden="true" />
                                    {
                                      item.currentSubmission.currentGrade.score
                                    }{" "}
                                    / {item.maxScore}
                                  </span>
                                )}
                              <StatusBadge
                                status={
                                  item.currentSubmission?.status || item.status
                                }
                              />
                            </div>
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
            )}
          </>
        )
      )}
    </div>
  );
}
