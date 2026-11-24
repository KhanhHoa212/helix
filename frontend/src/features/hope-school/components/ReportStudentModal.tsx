import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Mail,
  Phone,
  UserRound,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { Badge, Button, Modal, statusTone } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeAccountStatus } from "../display";
import { formatSchedule, formatTimeRange } from "../reportFormat";
import { reportStudentQuery, type ReportStudentTarget } from "../reportQueries";
import StudentAvatar from "./StudentAvatar";
import { assignmentStyle, attendanceStyle } from "./report/statusStyles";

function Stat({
  label,
  value,
  note,
  danger,
}: {
  label: string;
  value: ReactNode;
  note: string;
  danger?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-3 ${danger ? "border-rose-200 bg-rose-50/60" : "border-line bg-white"}`}
    >
      <p className="text-[11px] font-semibold text-ink-subtle">{label}</p>
      <p
        className={`mt-0.5 text-xl font-extrabold tabular-nums ${danger ? "text-rose-700" : "text-ink"}`}
      >
        {value}
      </p>
      <p
        className={`text-[11px] ${danger ? "font-medium text-rose-700" : "text-ink-muted"}`}
      >
        {note}
      </p>
    </div>
  );
}

/**
 * One Hope student inside one shared class: every session with its attendance and every
 * published assignment with its result. Nothing from the student's other classes is shown.
 */
export default function ReportStudentModal({
  target,
  onClose,
}: {
  target: ReportStudentTarget | null;
  onClose: () => void;
}) {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const [tab, setTab] = useState<"sessions" | "assignments">("sessions");
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(10);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentPageSize, setAssignmentPageSize] = useState(10);

  const targetKey = `${target?.studentId ?? ""}:${target?.classId ?? ""}`;
  const [previousTargetKey, setPreviousTargetKey] = useState(targetKey);
  if (previousTargetKey !== targetKey) {
    setPreviousTargetKey(targetKey);
    setSessionPage(1);
    setAssignmentPage(1);
  }

  // The page only mounts this (lazy) modal with a target; the placeholder keeps hooks unconditional.
  const query = useQuery({
    ...reportStudentQuery(user?.id, target ?? { classId: 0, studentId: 0 }),
    enabled: target !== null,
  });
  const d = query.data;
  const close = () => {
    setTab("sessions");
    setSessionPage(1);
    setAssignmentPage(1);
    onClose();
  };

  const totalSessionPages = Math.max(
    1,
    Math.ceil((d?.sessions.length ?? 0) / sessionPageSize),
  );
  const pagedSessions = (d?.sessions ?? []).slice(
    (sessionPage - 1) * sessionPageSize,
    sessionPage * sessionPageSize,
  );

  const totalAssignmentPages = Math.max(
    1,
    Math.ceil((d?.assignments.length ?? 0) / assignmentPageSize),
  );
  const pagedAssignments = (d?.assignments ?? []).slice(
    (assignmentPage - 1) * assignmentPageSize,
    assignmentPage * assignmentPageSize,
  );

  return (
    <Modal
      open={target !== null}
      onClose={close}
      size="lg"
      title={d?.fullName ?? tr("hopeRep:studentDetailTitle")}
      description={
        d
          ? `${d.className} · ${d.courseName}`
          : tr("hopeRep:reportStudentIntro")
      }
      footer={
        <div className="flex w-full justify-end">
          <Button variant="outline" size="sm" onClick={close}>
            {tr("hopeRep:close")}
          </Button>
        </div>
      }
    >
      {query.isPending && target && (
        <LoadingState label={tr("hopeRep:reportStudentLoading")} />
      )}
      {query.isError && (
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      )}
      {d && (
        <div className="space-y-5">
          {/* Student and class */}
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl border border-line bg-slate-50/60 p-4">
              <StudentAvatar name={d.fullName} size="lg" />
              <div className="min-w-0 space-y-1 text-xs text-ink-muted">
                <Badge tone={statusTone(d.accountStatus)}>
                  {hopeAccountStatus(d.accountStatus)}
                </Badge>
                <p className="flex min-w-0 items-center gap-1.5">
                  <Mail size={13} className="shrink-0" />
                  <span className="truncate">{d.email}</span>
                </p>
                {d.phone && (
                  <p className="flex items-center gap-1.5">
                    <Phone size={13} className="shrink-0" />
                    {d.phone}
                  </p>
                )}
                <p className="flex items-center gap-1.5">
                  <CalendarCheck size={13} className="shrink-0" />
                  {tr("hopeRep:enrolledOn", { date: formatDate(d.enrolledAt) })}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1.5 rounded-xl border border-line p-4 text-xs">
              <dt className="text-ink-subtle">{tr("hopeRep:classMentor")}</dt>
              <dd className="flex items-center gap-1.5 font-semibold text-ink">
                <UserRound size={13} className="text-ink-subtle" />
                {d.classInfo.mentorName ?? tr("hopeRep:mentorUnassigned")}
              </dd>
              <dt className="text-ink-subtle">{tr("hopeRep:classSchedule")}</dt>
              <dd className="text-ink">
                {formatSchedule(d.classInfo.schedule) ??
                  tr("hopeRep:scheduleUnknown")}
              </dd>
              <dt className="text-ink-subtle">{tr("hopeRep:classPeriod")}</dt>
              <dd className="text-ink">
                {d.classStartDate
                  ? formatDate(d.classStartDate)
                  : tr("hopeRep:tbd")}{" "}
                –{" "}
                {d.classEndDate
                  ? formatDate(d.classEndDate)
                  : tr("hopeRep:tbd")}
              </dd>
              <dt className="text-ink-subtle">{tr("hopeRep:classSize")}</dt>
              <dd className="text-ink">
                {tr("hopeRep:classSizeValue", {
                  active: d.classInfo.activeEnrollments,
                  capacity: d.classInfo.capacity,
                })}
              </dd>
              <dt className="text-ink-subtle">{tr("hopeRep:classProgress")}</dt>
              <dd className="text-ink font-semibold">
                {tr("hopeRep:classProgressValue", {
                  held: d.classInfo.heldSessions,
                  total: d.classInfo.totalSessions,
                })}
              </dd>
            </dl>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat
              label={tr("hopeRep:reportAttendanceRate")}
              value={
                d.attendance.rate === null
                  ? "—"
                  : formatPercent(d.attendance.rate)
              }
              note={tr("hopeRep:attendedOf", {
                attended: d.attendance.present + d.attendance.late,
                counted:
                  d.attendance.present +
                  d.attendance.late +
                  d.attendance.absent,
              })}
            />
            <Stat
              label={tr("hopeRep:absencesLabel")}
              value={tr("hopeRep:absenceSessionsNote", {
                count: d.absence.absences,
              })}
              note={
                d.absence.exceedsLimit
                  ? tr("hopeRep:absenceExceededNote", {
                      allowed: d.absence.allowedAbsences,
                    })
                  : tr("hopeRep:absenceAllowedNote", {
                      allowed: d.absence.allowedAbsences,
                    })
              }
              danger={d.absence.exceedsLimit}
            />
            <Stat
              label={tr("hopeRep:reportCompletionRate")}
              value={
                d.assignmentTotals.completionRate === null
                  ? "—"
                  : formatPercent(d.assignmentTotals.completionRate)
              }
              note={
                d.assignmentTotals.due === 0
                  ? tr("hopeRep:reportNoDeadlines")
                  : tr("hopeRep:reportAssignmentDetail", {
                      submitted: d.assignmentTotals.submitted,
                      due: d.assignmentTotals.due,
                    })
              }
            />
          </div>

          {/* Sessions / assignments */}
          <div>
            <div
              role="group"
              aria-label={tr("hopeRep:reportStudentIntro")}
              className="mb-3 flex gap-1 border-b border-line"
            >
              {(
                [
                  ["sessions", tr("hopeRep:sessionsTab"), d.sessions.length],
                  [
                    "assignments",
                    tr("hopeRep:assignmentsTab"),
                    d.assignments.length,
                  ],
                ] as const
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                  className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                    tab === value
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-ink-muted hover:text-ink"
                  }`}
                >
                  {value === "sessions" ? (
                    <CalendarCheck size={14} />
                  ) : (
                    <ClipboardList size={14} />
                  )}
                  {label}
                  <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-ink-muted">
                    {formatNumber(count)}
                  </span>
                </button>
              ))}
            </div>

            {tab === "sessions" &&
              (d.sessions.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-subtle">
                  {tr("hopeRep:reportNoSessions")}
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="relative overflow-auto rounded-lg border border-line">
                    <table className="w-full min-w-[620px] text-left text-xs">
                      <thead className="sticky top-0 z-[1] bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                        <tr>
                          <th scope="col" className="w-10 px-3 py-2">
                            #
                          </th>
                          <th scope="col" className="px-3 py-2">
                            {tr("hopeRep:sessionDate")}
                          </th>
                          <th scope="col" className="px-3 py-2">
                            {tr("hopeRep:sessionTopic")}
                          </th>
                          <th scope="col" className="px-3 py-2">
                            {tr("hopeRep:reportAttendanceRate")}
                          </th>
                          <th scope="col" className="px-3 py-2">
                            {tr("hopeRep:sessionNote")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {pagedSessions.map((s, index) => {
                          const rowNumber =
                            (sessionPage - 1) * sessionPageSize + index + 1;
                          const style = attendanceStyle[s.attendance];
                          return (
                            <tr
                              key={s.sessionId}
                              className={
                                s.attendance === "Absent"
                                  ? "bg-rose-50/40"
                                  : undefined
                              }
                            >
                              <td className="px-3 py-2 text-ink-subtle tabular-nums">
                                {rowNumber}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2">
                                <span className="font-semibold text-ink">
                                  {formatDate(s.date)}
                                </span>
                                <span className="block text-[11px] text-ink-subtle">
                                  {formatTimeRange(s.startTime, s.endTime)}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-ink-muted">
                                {s.title || "—"}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${style.tone}`}
                                >
                                  {tr(style.key)}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-ink-muted">
                                {s.note || "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {totalSessionPages > 1 && (
                    <Pagination
                      page={sessionPage}
                      totalPages={totalSessionPages}
                      totalCount={d.sessions.length}
                      pageSize={sessionPageSize}
                      onChange={setSessionPage}
                      onPageSizeChange={(newSize) => {
                        setSessionPageSize(newSize);
                        setSessionPage(1);
                      }}
                      hideOnSinglePage={false}
                    />
                  )}
                </div>
              ))}

            {tab === "assignments" &&
              (d.assignments.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-subtle">
                  {tr("hopeRep:noAssignmentsYet")}
                </p>
              ) : (
                <div className="space-y-3">
                  <ul className="divide-y divide-line overflow-auto rounded-lg border border-line">
                    {pagedAssignments.map((a) => {
                      const style = assignmentStyle[a.status];
                      return (
                        <li
                          key={a.assignmentId}
                          className="space-y-1.5 px-3.5 py-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-ink">
                                {a.title}
                              </p>
                              <p className="flex flex-wrap items-center gap-x-3 text-[11px] text-ink-muted">
                                <span className="inline-flex items-center gap-1">
                                  <Clock size={11} />
                                  {tr("hopeRep:assignmentDeadline", {
                                    time: formatDateTime(a.deadline),
                                  })}
                                </span>
                                {a.submittedAt && (
                                  <span className="inline-flex items-center gap-1">
                                    <CheckCircle2 size={11} />
                                    {tr("hopeRep:assignmentSubmittedAt", {
                                      time: formatDateTime(a.submittedAt),
                                    })}
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {a.score !== null && (
                                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 tabular-nums">
                                  {tr("hopeRep:assignmentScore", {
                                    score: formatNumber(a.score),
                                    max: formatNumber(a.maxScore),
                                  })}
                                </span>
                              )}
                              <Badge tone={style.tone}>{tr(style.key)}</Badge>
                            </div>
                          </div>
                          {(a.status === "Graded" || a.status === "Returned") &&
                            a.score === null && (
                              <p className="text-[11px] italic text-ink-subtle">
                                {tr("hopeRep:scoreNotReleased")}
                              </p>
                            )}
                          {a.feedback && (
                            <p className="whitespace-pre-line rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-ink-muted">
                              {a.feedback}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {totalAssignmentPages > 1 && (
                    <Pagination
                      page={assignmentPage}
                      totalPages={totalAssignmentPages}
                      totalCount={d.assignments.length}
                      pageSize={assignmentPageSize}
                      onChange={setAssignmentPage}
                      onPageSizeChange={(newSize) => {
                        setAssignmentPageSize(newSize);
                        setAssignmentPage(1);
                      }}
                      hideOnSinglePage={false}
                    />
                  )}
                </div>
              ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
