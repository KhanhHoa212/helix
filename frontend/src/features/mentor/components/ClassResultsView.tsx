import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { gradesApi } from "@/features/grades/api/gradesApi";
import type { ClassResultStudent, ClassResults } from "@/features/grades/types";
import type { ClassRecord } from "@/features/coordinator/types";
import { mentorText, type MentorCopyKey } from "@/features/mentor/i18n";
import {
  getAbsenceDisplay,
  StudentProficiencyModal,
} from "@/features/mentor/components/StudentProficiencyModal";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

const FLAG_COPY: Record<string, MentorCopyKey> = {
  HighAbsence: "resultsFlagHighAbsence",
  NearAbsenceLimit: "resultsFlagNearAbsenceLimit",
  LowScore: "resultsFlagLowScore",
  MissingWork: "resultsFlagMissingWork",
};
const URGENT = new Set(["HighAbsence", "LowScore"]);

/** One place for a mentor to follow every student: proficiency, attendance, average score and alerts. */
export function ClassResultsView({
  currentClass,
}: {
  currentClass: ClassRecord;
  /** Admin reads the summary only: keep the prop contract without exposing mentor grading links. */
  readOnly?: boolean;
}) {
  useTranslation("mentor");
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [selectedStudent, setSelectedStudent] =
    useState<ClassResultStudent | null>(null);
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
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-surface-muted text-xs text-ink-muted">
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-10 min-w-56 bg-surface-muted px-4 py-3 font-medium"
                    >
                      {mentorText("student")}
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      {mentorText("resultsLevel")}
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      {mentorText("resultsAttendance")}
                    </th>
                    <th scope="col" className="px-3 py-3 font-medium">
                      {mentorText("resultsAverage")}
                    </th>
                    <th
                      scope="col"
                      className="sticky right-0 z-10 border-l border-line/60 bg-surface-muted px-3 py-3 text-center font-medium"
                    >
                      {mentorText("resultsDetailsColumn")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((student) => (
                    <StudentRow
                      key={student.studentId}
                      student={student}
                      totalSessions={data.totalSessions}
                      lowScorePercent={data.lowScorePercent}
                      onInspectProficiency={() => setSelectedStudent(student)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
      {selectedStudent && data && (
        <StudentProficiencyModal
          classId={currentClass.id}
          student={selectedStudent}
          assignments={data.assignments}
          totalSessions={data.totalSessions}
          lowScorePercent={data.lowScorePercent}
          onClose={() => setSelectedStudent(null)}
        />
      )}
    </div>
  );
}

function StudentRow({
  student,
  totalSessions,
  lowScorePercent,
  onInspectProficiency,
}: {
  student: ClassResultStudent;
  totalSessions?: number;
  lowScorePercent: number;
  onInspectProficiency: () => void;
}) {
  const a = student.attendance;
  const totalClassSessions =
    totalSessions && totalSessions > 0 ? totalSessions : a.held;
  const absenceDisplay = getAbsenceDisplay(a.absent, totalClassSessions);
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
      <td className="whitespace-nowrap px-3 py-3">
        <span
          title={
            student.levelHolding && student.currentLevel && student.latestLevel
              ? mentorText("resultsLevelHolding", {
                  current: student.currentLevel,
                  latest: student.latestLevel,
                })
              : undefined
          }
          className={cn(
            "inline-flex min-h-8 w-28 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums",
            student.currentLevel
              ? student.levelHolding
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-brand-200 bg-brand-50 text-brand-800"
              : "border-slate-200 bg-slate-50 text-ink-muted",
          )}
        >
          {student.currentLevel ?? mentorText("resultsLevelUnmeasured")}
        </span>
      </td>
      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
        <span
          className={cn(
            "inline-flex min-h-8 w-36 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums",
            absenceDisplay.badgeClass,
          )}
        >
          {mentorText("resultsAbsenceSummary", {
            absent: a.absent,
            percent: absenceDisplay.percent,
          })}
        </span>
      </td>
      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
        {student.averagePercent == null ? (
          <span className="text-ink-muted">—</span>
        ) : (
          <span
            className={cn(
              "font-semibold",
              student.averagePercent < lowScorePercent
                ? "text-rose-700"
                : "text-ink",
            )}
          >
            {student.averagePercent}%
          </span>
        )}
      </td>
      <td className="sticky right-0 z-10 border-l border-line/60 bg-surface px-3 py-3 text-center">
        <button
          type="button"
          onClick={onInspectProficiency}
          aria-label={mentorText("resultsLevelViewDetail", {
            name: student.fullName,
          })}
          title={mentorText("resultsLevelViewDetail", {
            name: student.fullName,
          })}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-line bg-white text-ink-muted transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <Eye className="size-4" aria-hidden />
        </button>
      </td>
    </tr>
  );
}
