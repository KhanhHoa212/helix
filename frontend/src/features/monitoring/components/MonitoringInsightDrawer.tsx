import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X, ArrowLeft } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import Pagination from "@/components/common/Pagination";
import { useMonitoring } from "../context";
import {
  attendanceTotals,
  assignmentTotal,
  type MonitoringParams,
  type MonitoringInsightKind,
} from "../types";
import { percentage } from "../format";
import { Percent, WidgetState } from "./MonitoringStates";
import type { InspectMonitoring } from "./MonitoringEvidenceDrawer";
export interface MonitoringInsightSelection {
  kind: MonitoringInsightKind;
  trigger: HTMLElement | null;
  fromDate?: string;
  toDate?: string;
  problem?: string;
}
export function MonitoringInsightDrawer({
  selection,
  scope,
  onClose,
  inspect,
}: {
  selection: MonitoringInsightSelection;
  scope: MonitoringParams;
  onClose: () => void;
  inspect: InspectMonitoring;
}) {
  const { t } = useTranslation();
  const { api, audience } = useMonitoring();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [sessionPage, setSessionPage] = useState(1);
  const [mentorId, setMentorId] = useState<number>();
  const [problem, setProblem] = useState(
    selection.problem ?? (selection.kind === "grades" ? "Returned" : "All"),
  );
  const input = {
    ...scope,
    fromDate: selection.fromDate ?? scope.fromDate,
    toDate: selection.toDate ?? scope.toDate,
    search: undefined,
    sort: undefined,
    problem: problem === "All" ? undefined : problem,
    kind: selection.kind,
    mentorId,
    sessionPageNumber: sessionPage,
    pageNumber: page,
    pageSize: 20,
  };
  const resource = useApiResource(
    (signal) => api.insight(input, { signal }),
    [input],
    { queryKey: [audience, user?.id, "monitoring-insight", input] },
  );
  const value = resource.data;
  const evidence = value?.evidence;
  const a = evidence ? attendanceTotals(evidence.attendance) : null;
  const due = evidence ? assignmentTotal(evidence.assignments) : 0;
  const rows =
    selection.kind === "attendance"
      ? evidence?.attendanceRows
      : evidence?.assignmentRows;
  const filters =
    selection.kind === "attendance"
      ? ["All", "Present", "Absent", "Unrecorded"]
      : selection.kind === "grades"
        ? ["Returned", "LowScore"]
        : [
            "All",
            "Submitted",
            "MissingWork",
            "AwaitingGrade",
            "Unreleased",
            "Returned",
          ];
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[9998] bg-slate-950/25" />
        <Dialog.Popup
          finalFocus={() => selection.trigger}
          className="fixed inset-y-0 right-0 z-[9999] flex w-[760px] max-w-full flex-col border-l border-line bg-white shadow-xl"
        >
          <header className="flex items-start justify-between gap-3 border-b border-line p-5">
            <div>
              <Dialog.Title className="text-xl font-bold text-brand-950">
                {t(`monitoring:detail.${selection.kind}`)}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-ink-muted">
                {t("monitoring:detail.scopeHelp")}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label={t("monitoring:closeEvidence")}
              className="rounded-lg p-2 hover:bg-slate-100"
            >
              <X size={20} />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            {resource.loading || resource.error ? (
              <WidgetState
                loading={resource.loading}
                error={Boolean(resource.error)}
                retry={resource.reload}
              />
            ) : (
              value && (
                <>
                  <p className="rounded-lg bg-brand-50 p-3 text-xs text-ink-muted">
                    {formatDate(value.context.fromDate)} –{" "}
                    {formatDate(value.context.toDate)} ·{" "}
                    {t("monitoring:detail.vietnamTime")}
                  </p>
                  {value.attention && (
                    <>
                      <p className="text-sm text-ink-muted">
                        {t("monitoring:detail.attentionCount", {
                          count: value.attentionStudents,
                          cases: value.attention.totalCount,
                        })}
                      </p>
                      <p className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                        {t("monitoring:dashboard.criteria")}
                      </p>
                      <label className="block text-xs font-semibold text-ink-muted">
                        {t("monitoring:detail.filter")}
                        <select
                          aria-label={t("monitoring:detail.filter")}
                          value={problem}
                          onChange={(e) => {
                            setProblem(e.target.value);
                            setPage(1);
                          }}
                          className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                        >
                          {["All", "MissingWork", "LowScore", "Absent"].map(
                            (p) => (
                              <option key={p} value={p}>
                                {t(`monitoring:detail.status.${p as "All"}`)}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      {!value.attention.items.length ? (
                        <WidgetState
                          empty={t("monitoring:dashboard.noAttention")}
                        />
                      ) : (
                        <ul className="divide-y divide-line rounded-xl border border-line px-3">
                          {value.attention.items.map((item) => (
                            <li
                              key={`${item.classId}:${item.studentId}`}
                              className="space-y-2 py-4 text-sm"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <strong>{item.name}</strong>
                                <button
                                  className="text-xs font-semibold text-brand-700"
                                  onClick={(e) =>
                                    inspect(
                                      {
                                        classId: item.classId,
                                        className: item.className,
                                        name: item.name,
                                        studentId: item.studentId,
                                      },
                                      e.currentTarget,
                                    )
                                  }
                                >
                                  {t("monitoring:inspect")}
                                </button>
                              </div>
                              <p className="text-xs text-ink-muted">
                                {item.className} · {item.courseName} ·{" "}
                                {item.programName}
                              </p>
                              <div className="flex flex-wrap gap-2 text-xs">
                                {item.missingAssignments > 0 && (
                                  <span className="rounded bg-amber-50 px-2 py-1 text-amber-800">
                                    {t("monitoring:dashboard.missingReason", {
                                      count: item.missingAssignments,
                                    })}
                                  </span>
                                )}
                                {item.lowResults >= 2 && (
                                  <span className="rounded bg-rose-50 px-2 py-1 text-rose-700">
                                    {t("monitoring:dashboard.lowReason", {
                                      count: item.lowResults,
                                    })}
                                  </span>
                                )}
                                {item.absenceLimit != null &&
                                  item.absences > 0 &&
                                  item.absences >= item.absenceLimit && (
                                    <span className="rounded bg-rose-50 px-2 py-1 text-rose-700">
                                      {t("monitoring:dashboard.absentReason", {
                                        count: item.absences,
                                        limit: item.absenceLimit,
                                      })}
                                    </span>
                                  )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <Pagination
                        page={value.attention.pageNumber}
                        pageSize={value.attention.pageSize}
                        totalPages={value.attention.totalPages}
                        totalCount={value.attention.totalCount}
                        onChange={setPage}
                      />
                    </>
                  )}
                  {evidence && (
                    <>
                      <div className="grid grid-cols-3 gap-2 rounded-xl border border-line p-3 text-sm">
                        <Stat label={t("monitoring:attendanceRate")}>
                          <Percent
                            value={
                              a ? percentage(a.attended, a.recorded) : null
                            }
                          />
                        </Stat>
                        <Stat label={t("monitoring:submittedWork")}>
                          <Percent
                            value={percentage(
                              due - evidence.assignments.missing,
                              due,
                            )}
                          />
                        </Stat>
                        <Stat label={t("monitoring:dashboard.grades")}>
                          <Percent
                            value={evidence.publishedMeanPercent ?? null}
                          />
                        </Stat>
                      </div>
                      <p className="text-xs leading-relaxed text-ink-muted">
                        {selection.kind === "grades"
                          ? t("monitoring:detail.gradeHelp", {
                              count: evidence.publishedResults ?? 0,
                            })
                          : selection.kind === "attendance"
                            ? t("monitoring:dashboard.attendanceHelp")
                            : t("monitoring:dashboard.workHelp")}
                      </p>
                      {selection.kind === "grades" &&
                        value.skills.length > 0 && (
                          <section>
                            <h3 className="mb-2 font-semibold">
                              {t("monitoring:detail.skills")}
                            </h3>
                            <div className="divide-y divide-line rounded-lg border border-line px-3">
                              {value.skills.map((s) => (
                                <div
                                  key={s.skill}
                                  className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                                >
                                  <span>{s.skill}</span>
                                  <span>
                                    <Percent value={s.meanPercent} /> ·{" "}
                                    {t("monitoring:dashboard.samples", {
                                      count: s.samples,
                                    })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </section>
                        )}
                      <label className="block text-xs font-semibold text-ink-muted">
                        {t("monitoring:detail.filter")}
                        <select
                          aria-label={t("monitoring:detail.filter")}
                          className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                          value={problem}
                          onChange={(e) => {
                            setProblem(e.target.value);
                            setPage(1);
                          }}
                        >
                          {filters.map((p) => (
                            <option key={p} value={p}>
                              {t(`monitoring:detail.status.${p as "All"}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!rows?.items.length ? (
                        <WidgetState empty={t("monitoring:detail.empty")} />
                      ) : (
                        <ul className="divide-y divide-line rounded-xl border border-line px-4">
                          {selection.kind === "attendance"
                            ? evidence.attendanceRows?.items.map((row) => (
                                <li
                                  key={`${row.sessionId}:${row.studentId}`}
                                  className="space-y-1 py-4 text-sm"
                                >
                                  <div className="flex flex-wrap justify-between gap-2">
                                    <strong>
                                      {row.title ||
                                        t("monitoring:sessionNumber", {
                                          id: row.sessionId,
                                        })}
                                    </strong>
                                    <span className="text-xs text-ink-muted">
                                      {row.recordingSource === "NeedsReview"
                                        ? t("monitoring:attendanceNeedsReview")
                                        : t(
                                            `monitoring:evidenceStatus.${(row.status ?? "Unrecorded") as "Present"}`,
                                          )}
                                    </span>
                                  </div>
                                  <p>
                                    {row.studentName} · {row.className}
                                  </p>
                                  <p className="text-xs text-ink-muted">
                                    {formatDate(row.date)} ·{" "}
                                    {row.startTime.slice(0, 5)}–
                                    {row.endTime.slice(0, 5)}
                                  </p>
                                </li>
                              ))
                            : evidence.assignmentRows?.items.map((row) => (
                                <li
                                  key={`${row.assignmentId}:${row.studentId}`}
                                  className="space-y-2 py-4 text-sm"
                                >
                                  <div className="flex flex-wrap justify-between gap-2">
                                    <strong>{row.title}</strong>
                                    <span className="text-xs text-ink-muted">
                                      {t(
                                        `monitoring:evidenceStatus.${row.status}`,
                                      )}
                                    </span>
                                  </div>
                                  <p>
                                    {row.studentName} · {row.className}
                                  </p>
                                  <p className="text-xs text-ink-muted">
                                    {t("monitoring:deadlineAt", {
                                      time: formatDateTime(row.deadline),
                                    })}
                                  </p>
                                  {row.returnedScorePercent !== null && (
                                    <strong className="block">
                                      <Percent
                                        value={row.returnedScorePercent}
                                      />
                                    </strong>
                                  )}
                                  {row.returnedFeedback && (
                                    <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3">
                                      {row.returnedFeedback}
                                    </p>
                                  )}
                                </li>
                              ))}
                        </ul>
                      )}
                      {rows && (
                        <Pagination
                          page={rows.pageNumber}
                          pageSize={rows.pageSize}
                          totalPages={rows.totalPages}
                          totalCount={rows.totalCount}
                          onChange={setPage}
                        />
                      )}
                    </>
                  )}
                  {selection.kind === "teaching" && (
                    <>
                      <div className="grid grid-cols-3 gap-3 rounded-xl border border-line p-3 text-sm">
                        <Stat label={t("monitoring:detail.ended")}>
                          {formatNumber(value.endedSessions)}
                        </Stat>
                        <Stat label={t("monitoring:detail.completed")}>
                          {formatNumber(value.completedSessions)}
                        </Stat>
                        <Stat label={t("monitoring:detail.scheduledHours")}>
                          {formatNumber(value.scheduledMinutes / 60, {
                            maximumFractionDigits: 1,
                          })}
                        </Stat>
                      </div>
                      <p className="text-xs leading-relaxed text-ink-muted">
                        {t("monitoring:detail.mentorHelp")}
                      </p>
                      {mentorId && (
                        <button
                          className="flex items-center gap-2 text-sm font-semibold text-brand-700"
                          onClick={() => {
                            setMentorId(undefined);
                            setSessionPage(1);
                            setPage(1);
                          }}
                        >
                          <ArrowLeft size={14} />
                          {t("monitoring:detail.allMentors")}
                        </button>
                      )}
                      {!mentorId && (
                        <section>
                          <h3 className="mb-3 font-semibold">
                            {t("monitoring:detail.byMentor")}
                          </h3>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[440px] text-left text-sm">
                              <thead>
                                <tr className="border-b border-line text-xs text-ink-muted">
                                  <th className="py-2">
                                    {t("monitoring:detail.mentor")}
                                  </th>
                                  <th>{t("monitoring:detail.completed")}</th>
                                  <th>
                                    {t("monitoring:detail.scheduledHours")}
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {value.mentors?.items.map((m) => (
                                  <tr
                                    key={m.mentorId}
                                    className="border-b border-line"
                                  >
                                    <td className="py-3">
                                      <button
                                        className="font-semibold text-brand-700 hover:underline"
                                        onClick={() => {
                                          setMentorId(m.mentorId);
                                          setSessionPage(1);
                                          setPage(1);
                                        }}
                                      >
                                        {m.name}
                                      </button>
                                    </td>
                                    <td>
                                      {m.completed}/{m.sessions}
                                    </td>
                                    <td>
                                      {formatNumber(m.scheduledMinutes / 60, {
                                        maximumFractionDigits: 1,
                                      })}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {value.mentors && (
                            <Pagination
                              page={value.mentors.pageNumber}
                              pageSize={value.mentors.pageSize}
                              totalPages={value.mentors.totalPages}
                              totalCount={value.mentors.totalCount}
                              onChange={setPage}
                            />
                          )}
                        </section>
                      )}
                      <section>
                        <h3 className="mb-3 font-semibold">
                          {t("monitoring:detail.pendingSessions")}
                        </h3>
                        {!value.sessions?.items.length ? (
                          <WidgetState
                            empty={t("monitoring:detail.noPendingSessions")}
                          />
                        ) : (
                          <ul className="divide-y divide-line rounded-xl border border-line px-3">
                            {value.sessions.items.map((s) => (
                              <li
                                key={s.sessionId}
                                className="flex items-center justify-between gap-3 py-3 text-sm"
                              >
                                <div>
                                  <strong>{s.className}</strong>
                                  <p className="mt-1 text-xs text-ink-muted">
                                    {formatDate(s.date)} ·{" "}
                                    {s.startTime.slice(0, 5)}–
                                    {s.endTime.slice(0, 5)} · {s.mentorName}
                                  </p>
                                </div>
                                <button
                                  className="shrink-0 text-xs font-semibold text-brand-700"
                                  onClick={(e) =>
                                    inspect(
                                      {
                                        classId: s.classId,
                                        className: s.className,
                                        sessionId: s.sessionId,
                                        sessionDate: s.date,
                                        startTime: s.startTime,
                                        endTime: s.endTime,
                                        name: s.className,
                                      },
                                      e.currentTarget,
                                    )
                                  }
                                >
                                  {t("monitoring:inspect")}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        {value.sessions && (
                          <Pagination
                            page={value.sessions.pageNumber}
                            pageSize={value.sessions.pageSize}
                            totalPages={value.sessions.totalPages}
                            totalCount={value.sessions.totalCount}
                            onChange={setSessionPage}
                          />
                        )}
                      </section>
                    </>
                  )}
                </>
              )
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function Stat({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <strong className="block break-words text-lg text-brand-950">
        {children}
      </strong>
      <span className="text-xs text-ink-muted">{label}</span>
    </div>
  );
}
