import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Award,
  BookOpen,
  BookText,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Headphones,
  Languages,
  SpellCheck,
  Target,
  type LucideIcon,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import type {
  ClassStudentProficiency,
  ClassStudentSkillLevel,
} from "@/features/coordinator/types";
import type {
  ClassResultAssignment,
  ClassResultStudent,
} from "@/features/grades/types";
import { mentorText, type MentorCopyKey } from "@/features/mentor/i18n";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
};

const FLAG_COPY: Record<string, MentorCopyKey> = {
  HighAbsence: "resultsFlagHighAbsence",
  NearAbsenceLimit: "resultsFlagNearAbsenceLimit",
  LowScore: "resultsFlagLowScore",
  MissingWork: "resultsFlagMissingWork",
};
const URGENT = new Set(["HighAbsence", "LowScore"]);

/** Computes a student's absence percentage against total class sessions and maps it to the 4 severity color tiers. */
export function getAbsenceDisplay(absent: number, totalSessions: number) {
  const ratio = totalSessions > 0 ? (absent * 100) / totalSessions : 0;
  const percent = Math.round(ratio);
  const badgeClass =
    absent === 0
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : ratio < 10
        ? "border-yellow-200 bg-yellow-50 text-yellow-800"
        : ratio <= 20
          ? "border-orange-200 bg-orange-50 text-orange-800"
          : "border-rose-200 bg-rose-50 text-rose-800";
  const textClass =
    absent === 0
      ? "text-emerald-700"
      : ratio < 10
        ? "text-yellow-700"
        : ratio <= 20
          ? "text-orange-700"
          : "text-rose-700";
  return { percent, badgeClass, textClass };
}

function SkillBadge({ skill }: { skill: ClassStudentSkillLevel }) {
  const { t } = useTranslation(["mentor", "assessments"]);
  const Icon = SKILL_ICONS[skill.skill] ?? BookText;
  const label = t(`assessments:adaptive.profile.skillNames.${skill.skill}`, {
    defaultValue: skill.skill,
  });
  const hasLevel = Boolean(skill.level);
  const isHolding = hasLevel && Boolean(skill.heldLevel);
  const isGathering =
    !hasLevel && (skill.status === "Emerging" || skill.status === "Developing");

  const statusText = isHolding
    ? mentorText("proficiencySkillStatusHolding", {
        held: skill.heldLevel ?? "",
      })
    : hasLevel
      ? mentorText("proficiencySkillStatusMeasured")
      : isGathering
        ? mentorText("proficiencySkillStatusGathering")
        : mentorText("proficiencySkillStatusNoData");

  const tone = isHolding
    ? "border-amber-200 bg-amber-50 text-amber-800"
    : hasLevel
      ? "border-brand-200 bg-brand-50 text-brand-800"
      : isGathering
        ? "border-sky-200 bg-sky-50 text-sky-700"
        : "border-slate-200 bg-slate-50 text-slate-500";

  return (
    <div className="space-y-2 rounded-xl border border-line bg-surface p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-brand-700">
            <Icon size={15} aria-hidden />
          </span>
          <span className="truncate">{label}</span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums",
            tone,
          )}
        >
          {skill.level ?? statusText}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>{statusText}</span>
        {skill.confidence > 0 && (
          <span className="tabular-nums">
            {mentorText("proficiencyConfidence", {
              percent: Math.round(skill.confidence * 100),
            })}
          </span>
        )}
      </div>
    </div>
  );
}

function ClassPerformanceSection({
  student,
  assignments,
  totalSessions,
  lowScorePercent,
}: {
  student: ClassResultStudent;
  assignments: ClassResultAssignment[];
  totalSessions?: number;
  lowScorePercent: number;
}) {
  const a = student.attendance;
  const recordedCount = Math.max(0, a.held - a.notRecorded);
  const attendanceRate =
    recordedCount > 0 ? Math.round((a.present / recordedCount) * 100) : null;
  const totalClassSessions =
    totalSessions && totalSessions > 0 ? totalSessions : a.held;
  const absenceDisplay = getAbsenceDisplay(a.absent, totalClassSessions);
  const missingAssignments = student.cells
    .filter((cell) => cell.status === "Missing")
    .map((cell) => assignments.find((item) => item.id === cell.assignmentId))
    .filter((item): item is ClassResultAssignment => Boolean(item));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <ClipboardCheck size={16} className="text-brand-700" aria-hidden />
          <span>{mentorText("proficiencyClassPerformance")}</span>
        </h3>
        {student.flags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {student.flags.map((flag) => (
              <span
                key={flag}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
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
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1 rounded-xl border border-line bg-surface-2/50 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <CalendarDays size={13} aria-hidden />
            <span>{mentorText("proficiencySessionsProgress")}</span>
          </p>
          <p className="text-lg font-bold tabular-nums text-ink">
            {mentorText("proficiencySessionsProgressValue", {
              held: a.held,
              total: totalClassSessions,
            })}
          </p>
          <p className="text-xs text-ink-muted tabular-nums">
            {attendanceRate !== null
              ? mentorText("proficiencyAttendanceRate", {
                  percent: attendanceRate,
                })
              : mentorText("resultsNotRecorded", { count: a.notRecorded })}
          </p>
        </div>
        <div className="space-y-1 rounded-xl border border-line bg-surface-2/50 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <ClipboardCheck size={13} aria-hidden />
            <span>{mentorText("resultsAttendance")}</span>
          </p>
          <p
            className={cn(
              "text-lg font-bold tabular-nums",
              absenceDisplay.textClass,
            )}
          >
            {mentorText("resultsAbsenceSummary", {
              absent: a.absent,
              percent: absenceDisplay.percent,
            })}
          </p>
          <p className="text-xs text-ink-muted tabular-nums">
            {mentorText("resultsPresentOfHeld", {
              present: a.present,
              held: a.held,
            })}
            {` · ${mentorText("proficiencyAttendanceMax", { count: a.allowedAbsences })}`}
            {a.notRecorded > 0 &&
              ` · ${mentorText("resultsNotRecorded", { count: a.notRecorded })}`}
          </p>
        </div>
        <div className="space-y-1 rounded-xl border border-line bg-surface-2/50 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Award size={13} aria-hidden />
            <span>{mentorText("resultsAverage")}</span>
          </p>
          <p
            className={cn(
              "text-lg font-bold tabular-nums",
              student.averagePercent != null &&
                student.averagePercent < lowScorePercent
                ? "text-rose-700"
                : "text-ink",
            )}
          >
            {student.averagePercent == null
              ? "—"
              : `${student.averagePercent}%`}
          </p>
          <p className="text-xs text-ink-muted tabular-nums">
            {mentorText("proficiencyMissingWorkCount")}:{" "}
            <strong className="text-ink">{student.missingCount}</strong>
            {" · "}
            {mentorText("proficiencyAwaitingGradeCount")}:{" "}
            <strong className="text-ink">{student.awaitingGradeCount}</strong>
          </p>
        </div>
      </div>
      {missingAssignments.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-900">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle
              size={14}
              className="shrink-0 text-rose-700"
              aria-hidden
            />
            <span>
              {mentorText("proficiencyMissingNoteTitle", {
                count: missingAssignments.length,
              })}
            </span>
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {missingAssignments.map((item) => (
              <li key={item.id} className="break-words">
                <span className="font-medium">{item.title}</span>{" "}
                <span className="tabular-nums text-rose-700/80">
                  ({formatDateTime(item.deadline)})
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {assignments.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
            <BookOpen size={13} aria-hidden />
            <span>{mentorText("proficiencyAssignmentsBreakdown")}</span>
          </p>
          <div className="divide-y divide-line rounded-xl border border-line bg-surface">
            {student.cells.map((cell) => {
              const assignment = assignments.find(
                (item) => item.id === cell.assignmentId,
              );
              if (!assignment) return null;
              const pillTone =
                cell.status === "Missing"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : cell.status === "Submitted"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : cell.status === "Graded"
                      ? "border-brand-200 bg-brand-50 text-brand-800"
                      : cell.status === "Returned"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-slate-50 text-ink-muted";
              const statusText =
                cell.status === "Missing"
                  ? mentorText("resultsMissing")
                  : cell.status === "Submitted"
                    ? mentorText("proficiencyAssignmentSubmitted")
                    : cell.status === "Open"
                      ? mentorText("proficiencyAssignmentOpen")
                      : `${cell.score} / ${assignment.maxScore}${
                          cell.status === "Graded"
                            ? ` · ${mentorText("proficiencyAssignmentGradedNotReturned")}`
                            : ""
                        }`;
              return (
                <div
                  key={cell.assignmentId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {assignment.title}
                    </p>
                    <p className="text-ink-muted tabular-nums">
                      {formatDateTime(assignment.deadline)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-lg border px-2.5 py-1 font-semibold tabular-nums",
                      pillTone,
                    )}
                  >
                    {statusText}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function ProficiencyBody({ data }: { data: ClassStudentProficiency }) {
  const { t } = useTranslation(["mentor", "assessments"]);
  const hasGoals =
    data.learningGoals.length > 0 || data.targetSkills.length > 0;

  return (
    <div className="space-y-5">
      <section className="space-y-2 rounded-xl border border-brand-200/80 bg-brand-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
              {mentorText("proficiencyOverallLabel")}
            </p>
            <p className="text-2xl font-bold text-ink">
              {data.currentLevel ?? mentorText("proficiencyNotMeasured")}
            </p>
          </div>
          {data.measuredAt && (
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
              <Calendar size={13} aria-hidden />
              {mentorText("proficiencyMeasuredOn", {
                date: formatDateTime(data.measuredAt),
              })}
            </span>
          )}
        </div>
        {data.levelHolding && data.currentLevel && data.latestLevel && (
          <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
            <Clock
              size={14}
              className="mt-0.5 shrink-0 text-amber-700"
              aria-hidden
            />
            <span>
              {mentorText("proficiencyHoldingNote", {
                current: data.currentLevel,
                latest: data.latestLevel,
              })}
            </span>
          </p>
        )}
      </section>

      <section className="space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <GraduationCap size={16} className="text-brand-700" aria-hidden />
          <span>{mentorText("proficiencySkillsTitle")}</span>
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.skillLevels.map((skill) => (
            <SkillBadge key={skill.skill} skill={skill} />
          ))}
        </div>
      </section>

      <section className="space-y-2.5 border-t border-line pt-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Target size={16} className="text-brand-700" aria-hidden />
          <span>{mentorText("proficiencyGoalsTitle")}</span>
        </h3>
        {!hasGoals ? (
          <p className="rounded-xl border border-line bg-surface-2/60 px-3.5 py-3 text-xs text-ink-muted">
            {mentorText("proficiencyNoGoals")}
          </p>
        ) : (
          <div className="space-y-3">
            {data.targetSkills.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-muted">
                  {mentorText("proficiencyTargetSkills")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.targetSkills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800"
                    >
                      {t(`assessments:adaptive.profile.skillNames.${skill}`, {
                        defaultValue: skill,
                      })}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {data.learningGoals.length > 0 && (
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
                {data.learningGoals.map((goal, idx) => (
                  <li key={`${idx}-${goal}`} className="break-words">
                    {goal}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** Read-only modal showing a student's class performance (attendance, average score), CEFR level, 4-skill breakdown, and learning goals. */
export function StudentProficiencyModal({
  classId,
  student,
  assignments,
  totalSessions,
  lowScorePercent,
  onClose,
}: {
  classId: number;
  student: ClassResultStudent;
  assignments: ClassResultAssignment[];
  totalSessions?: number;
  lowScorePercent: number;
  onClose: () => void;
}) {
  useTranslation("mentor");
  const query = useQuery({
    queryKey: ["class-student-proficiency", classId, student.studentId],
    queryFn: ({ signal }) =>
      classesApi.studentProficiency(classId, student.studentId, { signal }),
  });

  return (
    <Modal
      open
      size="lg"
      title={`${student.fullName} · ${mentorText("proficiencyModalTitle")}`}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {mentorText("close")}
        </Button>
      }
    >
      <div className="space-y-5">
        <ClassPerformanceSection
          student={student}
          assignments={assignments}
          totalSessions={totalSessions}
          lowScorePercent={lowScorePercent}
        />
        <div className="border-t border-line pt-4">
          {query.isPending ? (
            <SkeletonState rows={4} />
          ) : query.isError ? (
            <ErrorState
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : query.data ? (
            <ProficiencyBody data={query.data} />
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
