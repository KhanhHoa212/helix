import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { gradesApi } from "@/features/grades/api/gradesApi";
import type {
  ClassResultCell,
  ClassResultStudent,
  ClassResults,
} from "@/features/grades/types";
import type { ClassRecord } from "@/features/coordinator/types";
import {
  mentorStatus,
  mentorText,
  type MentorCopyKey,
} from "@/features/mentor/i18n";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

const FLAG_COPY: Record<string, MentorCopyKey> = {
  HighAbsence: "resultsFlagHighAbsence",
  NearAbsenceLimit: "resultsFlagNearAbsenceLimit",
  LowScore: "resultsFlagLowScore",
  MissingWork: "resultsFlagMissingWork",
};
const URGENT = new Set(["HighAbsence", "LowScore"]);

/** One place for a mentor to follow every student: work, scores, attendance and who needs attention. */
export function ClassResultsView({
  currentClass,
  readOnly = false,
}: {
  currentClass: ClassRecord;
  /** Admin reads the matrix only: no link into the mentor's grading screen. */
  readOnly?: boolean;
}) {
  useTranslation("mentor");
  const navigate = useNavigate();
  const location = useLocation();
  const [onlyAttention, setOnlyAttention] = useState(false);
  const results = useQuery<ClassResults>({
    queryKey: ["class-results", currentClass.id],
    queryFn: ({ signal }) =>
      gradesApi.classResults(currentClass.id, { signal }),
  });
  const data = results.data;
  const attention = useMemo(
    () => (data?.students ?? []).filter((s) => s.flags.length > 0),
    [data],
  );
  const awaiting = (data?.students ?? []).reduce(
    (n, s) => n + s.awaitingGradeCount,
    0,
  );
  const rows = onlyAttention ? attention : (data?.students ?? []);
  const here = `${location.pathname}${location.search}`;

  // Open the work straight from the class; Grading brings the mentor back here.
  const openWork = (assignmentId: number, cell?: ClassResultCell) => {
    const params = new URLSearchParams({
      classId: String(currentClass.id),
      assignmentId: String(assignmentId),
      returnTo: here,
    });
    if (cell?.submissionId)
      params.set("submissionId", String(cell.submissionId));
    navigate(`/mentor/grading?${params.toString()}`);
  };

  return (
    <div className="flex min-w-0 flex-col bg-transparent p-4 sm:p-6">
      <div className="flex min-w-0 flex-col gap-4 border-b border-line pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <span className="break-words rounded-lg bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 [overflow-wrap:anywhere]">
            {currentClass.name}
          </span>
          <h2 className="mt-2 text-xl font-semibold text-ink">
            {mentorText("resultsTitle")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-5 text-ink-muted text-pretty">
            {mentorText("resultsHint")}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={RotateCcw}
          disabled={results.isFetching}
          onClick={() => void results.refetch()}
        >
          {mentorText("refresh")}
        </Button>
      </div>

      {results.isPending ? (
        <div className="pt-4">
          <SkeletonState />
        </div>
      ) : results.isError ? (
        <div className="pt-4">
          <ErrorState
            error={results.error}
            onRetry={() => void results.refetch()}
          />
        </div>
      ) : data && data.students.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">
          {mentorText("resultsNoStudents")}
        </p>
      ) : data ? (
        <>
          <div className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold",
                  attention.length
                    ? "bg-rose-50 text-rose-800"
                    : "bg-emerald-50 text-emerald-800",
                )}
              >
                {attention.length ? (
                  <AlertTriangle className="size-3.5" aria-hidden />
                ) : (
                  <CheckCircle2 className="size-3.5" aria-hidden />
                )}
                {mentorText("resultsNeedAttention", {
                  count: attention.length,
                  total: data.students.length,
                })}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-800">
                <Clock className="size-3.5" aria-hidden />
                {mentorText("resultsAwaitingGrade", { count: awaiting })}
              </span>
              <span className="inline-flex items-center rounded-lg bg-surface-2 px-2.5 py-1.5 text-ink-muted">
                {mentorText(
                  data.absenceRule === "Course"
                    ? "resultsRuleCourse"
                    : "resultsRuleTwentyPercent",
                  {
                    count: data.allowedAbsences,
                  },
                )}
                {" · "}
                {mentorText("resultsRuleLowScore", {
                  percent: data.lowScorePercent,
                })}
              </span>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-2/60 p-1">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={onlyAttention === value}
                  onClick={() => setOnlyAttention(value)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                    onlyAttention === value
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {mentorText(
                    value ? "resultsShowAttention" : "resultsShowAll",
                  )}
                </button>
              ))}
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              {mentorText("resultsNobodyNeedsAttention")}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full min-w-max border-collapse text-left text-sm">
                <thead className="bg-surface-muted text-xs text-ink-muted">
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-10 min-w-56 bg-surface-muted px-4 py-3 font-medium"
                    >
                      {mentorText("student")}
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      {mentorText("resultsAttendance")}
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      {mentorText("resultsAverage")}
                    </th>
                    {data.assignments.map((a) => (
                      <th
                        key={a.id}
                        scope="col"
                        className="max-w-40 px-3 py-3 align-bottom font-medium"
                      >
                        {readOnly ? (
                          <span
                            className="line-clamp-2 text-left font-semibold text-ink"
                            title={a.title}
                          >
                            {a.title}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openWork(a.id)}
                            className="line-clamp-2 text-left font-semibold text-ink hover:text-brand-700 hover:underline"
                            title={a.title}
                          >
                            {a.title}
                          </button>
                        )}
                        <span className="mt-0.5 block whitespace-nowrap tabular-nums">
                          {formatDateTime(a.deadline)}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((student) => (
                    <StudentRow
                      key={student.studentId}
                      student={student}
                      data={data}
                      readOnly={readOnly}
                      onOpen={openWork}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.assignmentsTruncated && (
            <p className="pt-2 text-xs text-ink-muted">
              {mentorText("resultsTruncated")}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

function StudentRow({
  student,
  data,
  readOnly,
  onOpen,
}: {
  student: ClassResultStudent;
  data: ClassResults;
  readOnly: boolean;
  onOpen: (assignmentId: number, cell?: ClassResultCell) => void;
}) {
  const a = student.attendance;
  const absenceTone = student.flags.includes("HighAbsence")
    ? "text-rose-700"
    : student.flags.includes("NearAbsenceLimit")
      ? "text-amber-700"
      : "text-ink";
  return (
    <tr className="align-top">
      <th
        scope="row"
        className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-normal"
      >
        <span className="block font-semibold text-ink">{student.fullName}</span>
        {student.flags.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {student.flags.map((flag) => (
              <span
                key={flag}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  URGENT.has(flag)
                    ? "bg-rose-50 text-rose-800"
                    : "bg-amber-50 text-amber-800",
                )}
              >
                {mentorText(FLAG_COPY[flag] ?? "resultsFlagMissingWork", {
                  count: student.missingCount,
                })}
              </span>
            ))}
          </span>
        )}
      </th>
      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
        <span className={cn("font-semibold", absenceTone)}>
          {mentorText("resultsAbsences", {
            absent: a.absent,
            allowed: a.allowedAbsences,
          })}
        </span>
        <span className="block text-xs text-ink-muted">
          {mentorText("resultsPresentOfHeld", {
            present: a.present,
            held: a.held,
          })}
          {a.notRecorded > 0 &&
            ` · ${mentorText("resultsNotRecorded", { count: a.notRecorded })}`}
        </span>
      </td>
      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
        {student.averagePercent == null ? (
          <span className="text-ink-muted">—</span>
        ) : (
          <span
            className={cn(
              "font-semibold",
              student.averagePercent < data.lowScorePercent
                ? "text-rose-700"
                : "text-ink",
            )}
          >
            {student.averagePercent}%
          </span>
        )}
      </td>
      {student.cells.map((cell) => {
        const assignment = data.assignments.find(
          (x) => x.id === cell.assignmentId,
        )!;
        return (
          <td key={cell.assignmentId} className="px-3 py-3">
            <ResultCell
              cell={cell}
              maxScore={assignment.maxScore}
              readOnly={readOnly}
              onOpen={() => onOpen(cell.assignmentId, cell)}
            />
          </td>
        );
      })}
    </tr>
  );
}

function ResultCell({
  cell,
  maxScore,
  readOnly,
  onOpen,
}: {
  cell: ClassResultCell;
  maxScore: number;
  readOnly: boolean;
  onOpen: () => void;
}) {
  if (cell.status === "Open") return <span className="text-ink-muted">—</span>;
  const tone =
    cell.status === "Missing"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : cell.status === "Submitted"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : cell.status === "Graded"
          ? "border-brand-200 bg-brand-50 text-brand-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800";
  const label =
    cell.status === "Missing"
      ? mentorText("resultsMissing")
      : cell.status === "Submitted"
        ? readOnly
          ? mentorStatus("Submitted")
          : mentorText("resultsGradeNow")
        : `${cell.score} / ${maxScore}`;
  const content = (
    <>
      {label}
      {cell.status === "Graded" && (
        <span className="text-[10px] font-medium opacity-80">
          {mentorText("resultsNotReturned")}
        </span>
      )}
    </>
  );
  if (readOnly)
    return (
      <span
        className={cn(
          "inline-flex min-h-9 flex-col justify-center rounded-lg border px-2.5 py-1 text-left text-xs font-semibold tabular-nums",
          tone,
        )}
      >
        {content}
      </span>
    );
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "inline-flex min-h-9 flex-col justify-center rounded-lg border px-2.5 py-1 text-left text-xs font-semibold tabular-nums hover:brightness-95",
        tone,
      )}
    >
      {content}
    </button>
  );
}
