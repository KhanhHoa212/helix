import { Link } from "react-router-dom";
import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X, ArrowRight } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { useAuth } from "@/features/auth/AuthContext";
import { useApiResource } from "@/shared/hooks/useApiResource";
import Pagination from "@/components/common/Pagination";
import { MonitoringEntityLink as AcademicEntityLink } from "../context";
import { monitoringRoutes as coordinatorRoutes } from "../context";
import { useMonitoring } from "../context";
import type { MonitoringParams, MonitoringSelection } from "../types";
import { Percent, WidgetState } from "./MonitoringStates";

export type InspectMonitoring = (
  selection: MonitoringSelection,
  trigger: HTMLElement,
) => void;
export function MonitoringEvidenceDrawer({
  selection,
  scope,
  trigger,
  onClose,
  onInspect,
}: {
  selection: MonitoringSelection;
  scope: MonitoringParams;
  trigger: HTMLElement | null;
  onClose: () => void;
  onInspect?: InspectMonitoring;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { api, audience, hope } = useMonitoring();
  const [kind, setKind] = useState<"attendance" | "assignments">(
    !selection.sessionId && scope.problem === "MissingWork"
      ? "assignments"
      : "attendance",
  );
  const [page, setPage] = useState(1);
  const [focusedOnly, setFocusedOnly] = useState(
    Boolean(
      scope.problem &&
        ["Absent", "Unrecorded", "MissingWork"].includes(scope.problem),
    ),
  );
  const issueApplies =
    kind === "attendance"
      ? ["Absent", "Unrecorded"].includes(scope.problem ?? "")
      : scope.problem === "MissingWork";
  const studentInput = {
    ...scope,
    search: undefined,
    problem: undefined,
    sort: "name",
    classId: selection.classId,
    pageNumber: 1,
    pageSize: 20,
  };
  const classStudents = useApiResource(
    (signal) => api.students(studentInput, { signal }),
    [studentInput],
    {
      queryKey: [audience, user?.id, "monitoring-class-students", studentInput],
      enabled: !selection.studentId && !selection.sessionId,
    },
  );
  const input = {
    ...scope,
    search: undefined,
    problem: focusedOnly && issueApplies ? scope.problem : undefined,
    classId: selection.classId,
    studentId: selection.studentId,
    sessionId: selection.sessionId,
    kind,
    pageNumber: page,
    pageSize: 20,
  };
  const resource = useApiResource(
    (signal) => api.evidence(input, { signal }),
    [input],
    { queryKey: [audience, user?.id, "monitoring-evidence", input] },
  );
  const value = resource.data;
  const rows =
    kind === "attendance" ? value?.attendanceRows : value?.assignmentRows;
  const stateLabel = (status: string | null) =>
    t(
      `monitoring:evidenceStatus.${(status ?? "Unrecorded") as "Present" | "Late" | "Absent" | "Excused" | "Unrecorded" | "Missing" | "AwaitingGrade" | "Unreleased" | "Returned"}`,
    );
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
          finalFocus={() => trigger}
          className="fixed inset-y-0 right-0 z-[9999] flex w-[660px] max-w-full flex-col border-l border-line bg-white shadow-xl"
        >
          <header className="flex items-start justify-between gap-3 border-b border-line p-5">
            <div className="min-w-0">
              <Dialog.Title className="break-words text-xl font-bold text-brand-950">
                {selection.name}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-ink-muted">
                {selection.className} · {t("monitoring:evidenceReadOnly")}
                {selection.sessionId && (
                  <span className="mt-1 block">
                    {t("monitoring:detail.sessionEvidence")} ·{" "}
                    {formatDate(selection.sessionDate)} ·{" "}
                    {selection.startTime?.slice(0, 5)}–
                    {selection.endTime?.slice(0, 5)}
                  </span>
                )}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label={t("monitoring:closeEvidence")}
              className="rounded-lg p-2 hover:bg-slate-100"
            >
              <X size={20} />
            </Dialog.Close>
          </header>
          {issueApplies && (
            <label className="flex items-center gap-2 px-5 py-2 text-sm">
              <input
                type="checkbox"
                checked={focusedOnly}
                onChange={(e) => {
                  setFocusedOnly(e.target.checked);
                  setPage(1);
                }}
              />
              {t("monitoring:focusedEvidence")}
            </label>
          )}
          <div
            className="flex gap-2 border-b border-line px-5 py-3"
            role="group"
            aria-label={t("monitoring:evidenceKind")}
          >
            {(selection.sessionId
              ? (["attendance"] as const)
              : (["attendance", "assignments"] as const)
            ).map((item) => (
              <button
                key={item}
                aria-pressed={kind === item}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${kind === item ? "bg-brand-50 text-brand-800" : "text-ink-muted"}`}
                onClick={() => {
                  setKind(item);
                  setPage(1);
                }}
              >
                {t(
                  item === "attendance"
                    ? "monitoring:attendanceEvidence"
                    : "monitoring:assignmentEvidence",
                )}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            {resource.loading || resource.error ? (
              <WidgetState
                loading={resource.loading}
                error={Boolean(resource.error)}
                retry={resource.reload}
              />
            ) : (
              value && (
                <>
                  <p className="rounded-lg bg-brand-50 p-3 text-xs leading-relaxed text-ink-muted">
                    {formatDate(value.context.fromDate)} –{" "}
                    {formatDate(value.context.toDate)} ·{" "}
                    {t("monitoring:evidenceUpdated", {
                      time: formatDateTime(value.context.evaluatedAtUtc),
                    })}
                  </p>
                  {!selection.sessionId && (
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-line p-3 text-sm">
                      <div>
                        <strong className="block text-brand-950">
                          <Percent value={value.publishedMeanPercent ?? null} />
                        </strong>
                        <span className="text-xs text-ink-muted">
                          {t("monitoring:dashboard.samples", {
                            count: value.publishedResults ?? 0,
                          })}
                        </span>
                      </div>
                      <div>
                        <strong className="block text-brand-950">
                          {value.assignments.missing}
                        </strong>
                        <span className="text-xs text-ink-muted">
                          {t("monitoring:detail.status.MissingWork")}
                        </span>
                      </div>
                      <div>
                        <strong className="block text-brand-950">
                          {value.cumulativeAbsences ?? 0}
                          {selection.studentId && value.absenceLimit != null
                            ? ` / ${value.absenceLimit}`
                            : ""}
                        </strong>
                        <span className="text-xs text-ink-muted">
                          {t(
                            selection.studentId
                              ? "monitoring:detail.cumulativeAbsences"
                              : "monitoring:detail.classCumulativeAbsences",
                          )}
                        </span>
                      </div>
                    </div>
                  )}
                  {selection.studentId && (value.lowResults ?? 0) >= 2 && (
                    <p className="rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                      {t("monitoring:dashboard.lowReason", {
                        count: value.lowResults,
                      })}
                    </p>
                  )}
                  {selection.studentId && (
                    <p className="text-xs leading-relaxed text-ink-muted">
                      {t("monitoring:detail.studentHelp")}
                    </p>
                  )}
                  {!selection.studentId && !selection.sessionId && (
                    <details className="rounded-xl border border-line p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-brand-700">
                        {t("monitoring:detail.classStudents")}
                      </summary>
                      <div className="mt-3 divide-y divide-line">
                        {classStudents.loading || classStudents.error ? (
                          <WidgetState
                            loading={classStudents.loading}
                            error={Boolean(classStudents.error)}
                            retry={classStudents.reload}
                          />
                        ) : (
                          classStudents.data?.students.items.map((item) => (
                            <button
                              key={item.studentId}
                              className="flex w-full items-center justify-between gap-2 py-3 text-left text-sm"
                              onClick={(e) => {
                                onInspect?.(
                                  {
                                    classId: item.classId,
                                    className: item.className,
                                    studentId: item.studentId,
                                    name: item.name,
                                  },
                                  trigger ?? e.currentTarget,
                                );
                              }}
                            >
                              <strong>{item.name}</strong>
                              <span className="text-xs text-ink-muted">
                                {t("monitoring:missingCount", {
                                  count: item.assignments.missing,
                                })}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                      <p className="mt-2 text-xs text-ink-muted">
                        {t("monitoring:detail.rosterPreview", {
                          count: classStudents.data?.students.items.length ?? 0,
                          total: classStudents.data?.students.totalCount ?? 0,
                        })}
                      </p>
                    </details>
                  )}
                  {!rows?.items.length ? (
                    <WidgetState
                      empty={t(
                        kind === "attendance"
                          ? "monitoring:noAttendance"
                          : "monitoring:noDueWork",
                      )}
                    />
                  ) : (
                    <ul className="divide-y divide-line rounded-xl border border-line px-4">
                      {kind === "attendance"
                        ? value.attendanceRows?.items.map((row) => (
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
                                <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold">
                                  {row.recordingSource === "NeedsReview"
                                    ? t("monitoring:attendanceNeedsReview")
                                    : stateLabel(row.status)}
                                </span>
                              </div>
                              <p className="text-xs text-ink-muted">
                                {t("monitoring:sessionNumber", {
                                  id: row.sessionId,
                                })}
                              </p>
                              <p>{row.studentName}</p>
                              <p className="text-xs text-ink-muted">
                                {formatDate(row.date)} ·{" "}
                                {row.startTime.slice(0, 5)}–
                                {row.endTime.slice(0, 5)}
                              </p>
                              {row.recordedAt && (
                                <p className="text-xs text-ink-muted">
                                  {t("monitoring:recordedAt", {
                                    time: formatDateTime(row.recordedAt),
                                  })}
                                </p>
                              )}
                              {row.recordedById && (
                                <p className="text-xs text-ink-muted">
                                  {t("monitoring:recordedBy", {
                                    name:
                                      row.recorderName ??
                                      `#${row.recordedById}`,
                                  })}
                                </p>
                              )}
                              {row.recordingSource === "NeedsReview" && (
                                <p className="text-xs text-amber-800">
                                  {t(
                                    "academic:attendanceConfirmation.unverifiedHelp",
                                  )}
                                </p>
                              )}
                              {row.recordingSource === "Unattributed" && (
                                <p className="text-xs text-amber-800">
                                  {t("monitoring:unattributedRecord")}
                                </p>
                              )}
                              {row.legacyRecord && (
                                <p className="text-xs text-amber-800">
                                  {t("monitoring:legacyRecord")}
                                </p>
                              )}
                            </li>
                          ))
                        : value.assignmentRows?.items.map((row) => (
                            <li
                              key={`${row.assignmentId}:${row.studentId}`}
                              className="space-y-2 py-4 text-sm"
                            >
                              <div className="flex flex-wrap justify-between gap-2">
                                <strong className="break-words">
                                  {row.title}
                                </strong>
                                <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold">
                                  {stateLabel(row.status)}
                                </span>
                              </div>
                              <p className="text-xs text-ink-muted">
                                {t("monitoring:assignmentNumber", {
                                  id: row.assignmentId,
                                })}
                              </p>
                              <p>{row.studentName}</p>
                              <p className="text-xs text-ink-muted">
                                {t("monitoring:deadlineAt", {
                                  time: formatDateTime(row.deadline),
                                })}
                              </p>
                              {row.submittedAt && (
                                <p className="text-xs text-ink-muted">
                                  {t("monitoring:submittedAt", {
                                    time: formatDateTime(row.submittedAt),
                                  })}
                                </p>
                              )}
                              {row.returnedScorePercent !== null && (
                                <p className="text-xs">
                                  {t("monitoring:returnedScore", {
                                    score: formatNumber(
                                      row.returnedScorePercent,
                                      { maximumFractionDigits: 2 },
                                    ),
                                  })}
                                </p>
                              )}
                              {row.returnedFeedback && (
                                <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm">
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
              )
            )}
          </div>
          <footer className="space-y-3 border-t border-line p-5">
            <p className="text-xs leading-relaxed text-ink-muted">
              {t("monitoring:historyLimit")}
            </p>
            <Link
              className="block text-sm font-semibold text-brand-700"
              to={`${hope ? "/hope-school-rep" : "/coordinator"}/monitoring/students?${new URLSearchParams({ classId: String(selection.classId), weeks: String(scope.weeks), ...(scope.fromDate ? { fromDate: scope.fromDate, toDate: scope.toDate! } : {}) })}`}
            >
              {t("monitoring:dashboard.allStudents")}
            </Link>
            {!hope && (
              <AcademicEntityLink
                to={coordinatorRoutes.classStudents(selection.classId)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700"
              >
                {t("monitoring:openRosterLifetime")}
                <ArrowRight size={14} />
              </AcademicEntityLink>
            )}
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
