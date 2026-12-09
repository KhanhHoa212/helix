import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  FileText,
  MessageSquare,
  Paperclip,
  Search,
} from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { Button, StatusBadge } from "@/components/ui";
import type { Assignment } from "@/features/assignments/types";
import type { Session } from "@/features/sessions/types";
import { filterClassCoursework } from "@/features/student/courseworkModel";
import {
  compactDate,
  compactDateTime,
  isSubmitted,
  useNow,
  vnDateKey,
} from "@/features/student/home/homeTime";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

type FilterStatus = "all" | "pending" | "submitted" | "graded";

function assignmentActionPath(a: Assignment) {
  const returned = a.currentSubmission?.status === "Returned";
  if (a.hasInteractiveExercise) {
    return returned
      ? `/student/assignments/${a.id}/exercise/review`
      : `/student/assignments/${a.id}/exercise`;
  }
  return `/student/assignments/${a.id}`;
}

/**
 * Unified student coursework & results view:
 * combines assignments, submission history, scores, mentor feedback, and AI feedback in one place.
 */
export function ClassCoursework({
  tasks,
  sessionId,
  grades = false,
  initialStatus,
  onSelect,
  focusAssignmentId,
  sessions = [],
  compact = false,
}: {
  tasks: Assignment[];
  sessionId?: number;
  grades?: boolean;
  initialStatus?: FilterStatus;
  onSelect?: (assignment: Assignment) => void;
  focusAssignmentId?: number;
  sessions?: Session[];
  compact?: boolean;
}) {
  const { t } = useTranslation("studentAssignments");
  const { t: tc } = useTranslation("classSpace");
  const navigate = useNavigate();
  const now = useNow();

  const [page, setPage] = useState(1);
  const [scope, setScope] = useState(
    compact || focusAssignmentId ? "session" : "all",
  );
  const [status, setStatus] = useState<FilterStatus>(
    initialStatus ?? (grades ? "graded" : "all"),
  );
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(
    focusAssignmentId ?? null,
  );

  const dayLabels = useMemo(
    () => ({
      today: tc("today"),
      tomorrow: tc("tomorrow"),
      yesterday: tc("yesterday"),
    }),
    [tc],
  );

  const publishedTasks = useMemo(
    () => tasks.filter((item) => item.status !== "Draft"),
    [tasks],
  );

  const summary = useMemo(() => {
    const base =
      compact && sessionId
        ? publishedTasks.filter((item) => item.sessionId === sessionId)
        : publishedTasks;
    const todoCount = base.filter((item) => !isSubmitted(item)).length;
    const returnedItems = base.filter(
      (item) =>
        item.currentSubmission?.status === "Returned" &&
        item.currentSubmission.currentGrade,
    );
    const avgPercent = returnedItems.length
      ? Math.round(
          returnedItems.reduce((sum, item) => {
            const score = item.currentSubmission?.currentGrade?.score ?? 0;
            const max = item.maxScore || 10;
            return sum + (score / max) * 100;
          }, 0) / returnedItems.length,
        )
      : null;
    return {
      total: base.length,
      todoCount,
      gradedCount: returnedItems.length,
      avgPercent,
    };
  }, [publishedTasks, compact, sessionId]);

  const rows = useMemo(() => {
    const source = focusAssignmentId
      ? publishedTasks.filter((task) => task.id === focusAssignmentId)
      : publishedTasks;
    const filtered = filterClassCoursework(source, {
      scope: compact && sessionId ? "session" : scope,
      sessionId,
      status: compact ? "all" : status,
      kind: "all",
      skill: "all",
      search: compact ? "" : search,
    });
    const slotOrder = new Map(sessions.map((slot, index) => [slot.id, index]));
    if (sessions.length) {
      filtered.sort(
        (a, b) =>
          (slotOrder.get(a.sessionId ?? 0) ?? Number.MAX_SAFE_INTEGER) -
            (slotOrder.get(b.sessionId ?? 0) ?? Number.MAX_SAFE_INTEGER) ||
          Date.parse(a.deadline) - Date.parse(b.deadline) ||
          a.id - b.id,
      );
    }
    return filtered;
  }, [
    publishedTasks,
    focusAssignmentId,
    compact,
    sessionId,
    scope,
    status,
    search,
    sessions,
  ]);

  const pageSize = 15;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleRows = compact
    ? rows
    : rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const filterChips: Array<{ key: FilterStatus; label: string }> = [
    { key: "all", label: t("filterAll") },
    { key: "pending", label: t("filterTodo") },
    { key: "submitted", label: t("filterWaiting") },
    { key: "graded", label: t("filterGraded") },
  ];

  const openAssignment = (assignment: Assignment) => {
    if (onSelect) {
      onSelect(assignment);
      return;
    }
    navigate(assignmentActionPath(assignment));
  };

  return (
    <div
      className={cn(
        "min-w-0",
        compact ? "space-y-2.5" : "space-y-4 p-4 sm:p-5",
      )}
    >
      {!compact && (
        <>
          {/* Compact 3-metric summary strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-line bg-surface-muted/60 px-3 py-2.5">
              <p className="text-xs text-ink-muted">{t("summaryTodo")}</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                {summary.todoCount}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface-muted/60 px-3 py-2.5">
              <p className="text-xs text-ink-muted">{t("summaryGraded")}</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                {summary.gradedCount}
                <span className="text-xs font-normal text-ink-muted">
                  /{summary.total}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface-muted/60 px-3 py-2.5">
              <p className="text-xs text-ink-muted">{t("summaryAverage")}</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-brand-700">
                {summary.avgPercent !== null ? `${summary.avgPercent}%` : "—"}
              </p>
            </div>
          </div>

          {/* Simple student filter chips + search */}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label={t("workspaceStatus")}
              className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-muted/60 p-1"
            >
              {filterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  role="tab"
                  aria-selected={status === chip.key}
                  onClick={() => {
                    setStatus(chip.key);
                    setPage(1);
                  }}
                  className={cn(
                    "min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors",
                    status === chip.key
                      ? "bg-surface text-brand-700 shadow-sm"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {sessionId && !focusAssignmentId && (
              <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-muted/60 p-1">
                {(["all", "session"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={scope === key}
                    onClick={() => {
                      setScope(key);
                      setPage(1);
                    }}
                    className={cn(
                      "min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors",
                      scope === key
                        ? "bg-surface text-brand-700 shadow-sm"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    {key === "all" ? t("classAllWork") : t("classSessionWork")}
                  </button>
                ))}
              </div>
            )}

            <label className="relative min-w-0 flex-1 basis-full sm:ml-auto sm:basis-48 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 size-4 text-ink-muted"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                aria-label={t("workspaceSearchAssignments")}
                placeholder={t("workspaceSearchAssignments")}
                className="h-9 w-full min-w-0 rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
          </div>
        </>
      )}

      {visibleRows.length ? (
        <ul className="space-y-2.5">
          {visibleRows.map((assignment) => {
            const submission = assignment.currentSubmission;
            const submitted = isSubmitted(assignment);
            const returned =
              submission?.status === "Returned" &&
              Boolean(submission.currentGrade);
            const grade = returned ? submission?.currentGrade : null;
            const expanded = expandedId === assignment.id;
            const slot = sessions.find((s) => s.id === assignment.sessionId);
            const slotNum = slot
              ? (slot.classSessionNumber ?? sessions.indexOf(slot) + 1)
              : null;
            const dueMs = Date.parse(assignment.deadline);
            const isOverdue =
              !submitted && !Number.isNaN(dueMs) && dueMs <= now;
            const dueText = Number.isNaN(dueMs)
              ? ""
              : compactDate(vnDateKey(dueMs), now, dayLabels, true);

            return (
              <li
                key={assignment.id}
                className="overflow-hidden rounded-xl border border-line bg-surface transition-colors hover:border-brand-200"
              >
                <div className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:gap-4 lg:px-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={cn(
                        "grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-xs",
                        returned || submitted
                          ? "bg-emerald-600 text-white"
                          : isOverdue
                            ? "bg-red-500 text-white"
                            : "bg-amber-500 text-white",
                      )}
                      aria-hidden="true"
                    >
                      {returned || submitted ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        <ClipboardList className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate text-sm font-semibold text-ink">
                        {assignment.title}
                      </h4>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-muted">
                        {!compact && slotNum && (
                          <span>
                            {t("workspaceSession", { number: slotNum })}
                          </span>
                        )}
                        {dueText && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5" aria-hidden />
                            {t("dueShort", { date: dueText })}
                          </span>
                        )}
                        {!expanded && grade?.feedback && (
                          <span className="inline-flex min-w-0 max-w-md items-center gap-1 truncate text-ink-subtle">
                            <MessageSquare
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate">{grade.feedback}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Aligned fixed-width Status & Score column (zero zig-zag across rows) */}
                  <div
                    className={cn(
                      "flex shrink-0 items-center gap-2",
                      compact
                        ? "lg:w-[104px] lg:flex-col lg:items-end lg:justify-center lg:gap-1"
                        : "lg:w-[172px] lg:justify-end",
                    )}
                  >
                    {grade && (
                      <span className="inline-flex min-w-[60px] items-center justify-center rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold tabular-nums text-brand-700">
                        {grade.score}/{assignment.maxScore}
                      </span>
                    )}
                    {submitted && submission ? (
                      <span className="inline-flex min-w-[92px] justify-center [&_span]:w-full [&_span]:justify-center">
                        <StatusBadge status={submission.status} />
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "inline-flex min-w-[92px] items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          isOverdue
                            ? "bg-red-50 text-red-700"
                            : "bg-slate-100 text-ink-muted",
                        )}
                      >
                        {isOverdue ? t("overdue") : t("notSubmitted")}
                      </span>
                    )}
                  </div>

                  <div className="flex w-full shrink-0 items-center justify-end gap-2 lg:w-[304px]">
                    {submitted ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-expanded={expanded}
                          className="h-9 flex-1 justify-center whitespace-nowrap sm:w-[152px] sm:flex-none"
                          onClick={() =>
                            setExpandedId(expanded ? null : assignment.id)
                          }
                        >
                          {expanded ? t("hideDetails") : t("showDetails")}
                          {expanded ? (
                            <ChevronUp
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden
                            />
                          ) : (
                            <ChevronDown
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden
                            />
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-9 flex-1 justify-center whitespace-nowrap sm:w-[144px] sm:flex-none"
                          onClick={() => openAssignment(assignment)}
                        >
                          {returned ? t("reviewAnswers") : t("openWork")}
                          <ArrowUpRight
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden
                          />
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        className="h-9 w-full justify-center whitespace-nowrap sm:w-[144px]"
                        onClick={() => openAssignment(assignment)}
                      >
                        {t("doNow")}
                        <ArrowUpRight
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden
                        />
                      </Button>
                    )}
                  </div>
                </div>

                {expanded && submission && (
                  <UnifiedResultDrawer
                    assignment={assignment}
                    now={now}
                    dayLabels={dayLabels}
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-6 text-center text-sm text-ink-muted">
          {publishedTasks.length
            ? t("workspaceNoAssignments")
            : t("classNoAssignedWork")}
          {!compact && (search || status !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatus("all");
                setPage(1);
              }}
              className="ml-2 font-semibold text-brand-700 underline underline-offset-4"
            >
              {t("classClearFilters")}
            </button>
          )}
        </div>
      )}

      {!compact && (
        <Pagination
          page={currentPage}
          totalPages={totalPages}
          totalCount={rows.length}
          pageSize={pageSize}
          onChange={setPage}
          hideOnSinglePage
        />
      )}
    </div>
  );
}

/** Inline unified panel: score + submission history + mentor feedback + AI feedback. */
function UnifiedResultDrawer({
  assignment,
  now,
  dayLabels,
}: {
  assignment: Assignment;
  now: number;
  dayLabels: { today: string; tomorrow: string; yesterday: string };
}) {
  const { t } = useTranslation("studentAssignments");
  const submission = assignment.currentSubmission;
  const returned = submission?.status === "Returned";
  const grade = returned ? submission?.currentGrade : null;

  const aiFeedbackQuery = useQuery({
    queryKey: ["student-grade-ai-feedback", String(assignment.id)],
    queryFn: ({ signal }) => {
      if (!submission?.id) throw new Error("No submission");
      return submissionAiFeedbackApi.getAiFeedback(submission.id, signal);
    },
    enabled: Boolean(
      returned && assignment.hasInteractiveExercise && submission?.id,
    ),
    retry: false,
  });

  if (!submission) return null;

  return (
    <div className="border-t border-line bg-surface-muted/50 px-4 py-3.5">
      <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
        {/* Left: Score + Submission history */}
        <div className="space-y-2.5">
          {grade ? (
            <div>
              <p className="text-xs text-ink-muted">{t("workspaceGrade")}</p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-brand-700">
                {grade.score}
                <span className="text-sm font-normal text-ink-muted">
                  /{assignment.maxScore}
                </span>
              </p>
            </div>
          ) : (
            <p className="text-xs text-ink-muted">{t("workspaceGradesHint")}</p>
          )}

          <dl className="space-y-1.5 text-xs text-ink-muted">
            <div className="flex items-center justify-between gap-2">
              <dt>{t("attemptNumber", { count: submission.attemptNumber })}</dt>
              {submission.submittedAt && (
                <dd className="tabular-nums text-ink">
                  {compactDateTime(submission.submittedAt, now, dayLabels)}
                </dd>
              )}
            </div>
            {grade?.gradedAt && (
              <div className="flex items-center justify-between gap-2">
                <dt>{t("gradeDate")}</dt>
                <dd className="tabular-nums text-ink">
                  {compactDateTime(grade.gradedAt, now, dayLabels)}
                </dd>
              </div>
            )}
          </dl>

          {submission.files.length > 0 && (
            <div className="space-y-1 pt-1">
              <p className="text-xs font-medium text-ink-muted">
                {t("submittedFiles")}
              </p>
              <ul className="space-y-1">
                {submission.files.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center gap-1.5 truncate text-xs text-ink"
                  >
                    <Paperclip className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                    <span className="truncate">{file.fileName}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Right: Mentor feedback + AI feedback + direct review action */}
        <div className="min-w-0 space-y-3 md:border-l md:border-line md:pl-4">
          <div>
            <p className="text-xs font-semibold text-ink">
              {t("workspaceFeedback")}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">
              {grade?.feedback || t("noMentorFeedback")}
            </p>
            {grade?.changeReason && (
              <p className="mt-1.5 text-xs text-ink-subtle">
                {t("gradeChangeReason")}: {grade.changeReason}
              </p>
            )}
          </div>

          {aiFeedbackQuery.data?.overallFeedback && (
            <div className="rounded-lg border border-line bg-surface p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <FileText className="h-3.5 w-3.5 text-brand-700" aria-hidden />
                {t("practiceFeedback")}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-ink-muted">
                {aiFeedbackQuery.data.overallFeedback}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
