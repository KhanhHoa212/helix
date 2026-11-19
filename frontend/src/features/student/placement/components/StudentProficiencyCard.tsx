import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookText,
  ExternalLink,
  GraduationCap,
  Headphones,
  History,
  Languages,
  RotateCcw,
  Sparkles,
  SpellCheck,
  type LucideIcon,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import {
  adaptivePlacementApi,
  adaptivePlacementKey,
  type PlacementHistoryRow,
} from "@/features/assessments/api/adaptivePlacementApi";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { StudentAiContextSummary } from "@/features/student/ai-practice/types";
import { statedLevel } from "@/features/student/ai-practice/utils/studentLevel";
import {
  placementAttemptKind,
  shouldExplainSkippedResult,
  type PlacementAttemptKind,
} from "../placementAttemptLabels";
import { useMinutesLeft } from "../useMinutesLeft";

export interface StudentProficiencyCardProps {
  context: StudentAiContextSummary;
  /**
   * Whether `context` is the student's real data. While it loads or failed to load, the card does not claim the
   * level is "not measured".
   */
  contextState?: "ready" | "loading" | "error";
}

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
};

const ATTEMPT_CHIP_TONE: Record<PlacementAttemptKind, string> = {
  level: "border-brand-200 bg-brand-50 text-brand-800",
  belowRange: "border-slate-200 bg-slate-50 text-slate-700",
  endedEarly: "border-slate-200 bg-slate-50 text-slate-700",
  timeExpired: "border-amber-200 bg-amber-50 text-amber-800",
  noLevel: "border-amber-200 bg-amber-50 text-amber-800",
};

/** One word on what came of an attempt: a level, or why there is none. */
function AttemptStatusChip({ row }: { row: PlacementHistoryRow }) {
  const { t } = useTranslation();
  const kind = placementAttemptKind(row);
  const label =
    kind === "level"
      ? t("assessments:adaptive.levelLabel", { level: row.estimatedCefr })
      : kind === "belowRange"
        ? t("assessments:adaptive.notReachedShort", {
            level: row.notReachedLevel,
          })
        : kind === "endedEarly"
          ? t("assessments:adaptive.historyEndedEarly")
          : kind === "timeExpired"
            ? t("assessments:adaptive.historyTimeExpired")
            : t("assessments:adaptive.historyNoLevel");
  return (
    <span
      data-attempt-status={kind}
      className={cn(
        "rounded-full border px-2.5 py-0.5 font-semibold",
        ATTEMPT_CHIP_TONE[kind],
      )}
    >
      {label}
    </span>
  );
}

function SkillBar({
  label,
  percent,
  tone,
  note,
}: {
  label: string;
  percent: number;
  tone: "weak" | "strong";
  note: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-ink">{label}</span>
        <span className="text-ink-muted">
          {percent}% · {note}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={cn(
            "h-full rounded-full transition-all",
            tone === "weak" ? "bg-accent-600" : "bg-brand-600",
          )}
          style={{ width: `${Math.min(100, Math.max(5, percent))}%` }}
        />
      </div>
    </div>
  );
}

export function StudentProficiencyCard({
  context,
  contextState = "ready",
}: StudentProficiencyCardProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [confirmStart, setConfirmStart] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyPage] = useState(1);

  const availabilityQuery = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: user?.role === "Student",
    staleTime: 30000,
  });

  const availability = availabilityQuery.data;
  const minutesToResume = useMinutesLeft(availability?.resumeExpiresAt);

  const historyQuery = useQuery({
    queryKey: ["placement-history", user?.id, historyPage],
    queryFn: () =>
      adaptivePlacementApi.history(user!.id, undefined, historyPage),
    enabled: user?.role === "Student",
    staleTime: 60000,
  });

  const startMutation = useMutation({
    mutationFn: adaptivePlacementApi.start,
    onSuccess: (state) => {
      queryClient.setQueryData(adaptivePlacementKey(state.attemptId), state);
      void queryClient.invalidateQueries({
        queryKey: ["adaptive-placement", "availability"],
      });
      navigate(`/student/placement/adaptive/${state.attemptId}`);
    },
  });

  const evidence = context.placementEvidence ?? null;
  const latestResultId =
    availability?.latestResultAttemptId ?? evidence?.attemptId;
  // Only a measured level is shown. effectiveCefrLevel is the level the AI works at; it starts as an untouched
  // default ("A1" / "Beginner") that nobody measured, so it is never shown as the student's level.
  // The level across all tests, not just the newest: a lower newest result is held until a second one confirms it.
  const newestLevel = evidence?.estimatedCefr ?? null;
  const holding =
    availability?.levelHolding ?? context.placementLevelHolding ?? false;
  const measuredLevel =
    availability?.currentLevel ?? context.placementLevel ?? newestLevel;
  const levelIsNewest = !measuredLevel || measuredLevel === newestLevel;
  const courseLevel = statedLevel(context)
    ? context.effectiveCourseLevel
    : null;
  const hasAttempt = Boolean(measuredLevel || latestResultId);
  // A completed test can find too little evidence to set a level while an older one did; say so instead of silently
  // showing the old one. A test the student ended early or that ran out of time needs no such note.
  const latestRow = historyQuery.data?.items[0];
  const latestNotUsed =
    evidence &&
    measuredLevel &&
    latestRow &&
    latestRow.attemptId !== evidence.attemptId &&
    shouldExplainSkippedResult(latestRow)
      ? {
          latest: formatDateTime(latestRow.testedAt),
          measured: formatDateTime(evidence.completedAt),
        }
      : null;
  const totalAttempts =
    historyQuery.data?.totalCount ?? (latestResultId ? 1 : 0);
  const contextReady = contextState === "ready";
  const availabilityFailed = availabilityQuery.isError && !availability;
  // Whether the student has a test result is unknown until one source answers; "not tested yet" must not be shown
  // before that, whether the answer is still on its way or failed.
  const placementUnknown =
    !hasAttempt &&
    !availability &&
    (availabilityQuery.isLoading || availabilityFailed);

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-white p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <GraduationCap size={18} className="text-brand-700" aria-hidden />
          {t("assessments:adaptive.proficiencyTitle")}
        </h2>
      </header>

      {/* Level Summary Banner - Clean & Non-wrapping */}
      <div className="rounded-xl border border-brand-100 bg-gradient-to-r from-brand-50/70 to-brand-50/30 p-3.5 space-y-1">
        {contextState === "loading" ? (
          <div role="status">
            <span className="sr-only">
              {t("studentHome:hub.contextLoading")}
            </span>
            <div
              aria-hidden
              className="h-7 w-32 animate-pulse rounded bg-brand-100"
            />
          </div>
        ) : contextState === "error" ? (
          <span className="text-sm font-medium text-ink-muted">
            {t("studentHome:hub.levelUnavailable")}
          </span>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="text-xl font-bold tracking-tight text-brand-950 whitespace-nowrap">
                {measuredLevel
                  ? t("assessments:adaptive.levelLabel", {
                      level: measuredLevel,
                    })
                  : t("studentHome:hub.levelNotMeasured")}
              </span>
              {measuredLevel ? (
                <span className="text-[11px] font-semibold text-brand-800 bg-white/70 px-2 py-0.5 rounded-full border border-brand-200 whitespace-nowrap">
                  {t("assessments:adaptive.provisionalShort")}
                </span>
              ) : evidence ? (
                <span className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 whitespace-nowrap">
                  {t("assessments:adaptive.notEnoughEvidenceShort")}
                </span>
              ) : null}
            </div>
            {measuredLevel && evidence && levelIsNewest && (
              <p className="text-[11px] text-ink-muted">
                {t("assessments:adaptive.measuredOn", {
                  date: formatDateTime(evidence.completedAt),
                })}
              </p>
            )}
            {courseLevel && (
              <p className="text-xs text-brand-800 font-medium">
                {t("assessments:adaptive.courseLevelLine", {
                  level: courseLevel,
                })}
              </p>
            )}
          </>
        )}
      </div>
      {latestNotUsed && (
        <p
          role="note"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"
        >
          {t("assessments:adaptive.latestNotUsed", latestNotUsed)}
        </p>
      )}
      {holding && measuredLevel && (
        <p
          role="note"
          data-level-holding
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"
        >
          {t("assessments:adaptive.levelHolding", {
            level: measuredLevel,
            latest: availability?.latestLevel ?? newestLevel ?? "",
          })}
        </p>
      )}

      {/* Skills breakdown or highlights: only with real data, so no "no data" claim while loading or failed. */}
      {!contextReady ? null : context.placementEvidence?.skills &&
        context.placementEvidence.skills.length > 0 ? (
        <div className="space-y-2 pt-1 border-t border-slate-100">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {t("assessments:adaptive.title")}
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {context.placementEvidence.skills.map((skill) => {
              const Icon = SKILL_ICONS[skill.skillCode] ?? BookText;
              return (
                <div
                  key={skill.skillCode}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/80 px-2.5 py-1.5"
                >
                  <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                    <Icon
                      size={13}
                      className="text-brand-600 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">
                      {t(`assessments:adaptive.skills.${skill.skillCode}`)}
                    </span>
                  </span>
                  <span className="font-semibold text-brand-800 text-[11px] whitespace-nowrap ml-1 font-mono">
                    {skill.supportedQuestionLevel ?? "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : context.weakestSkill || context.strongestSkill ? (
        <div className="space-y-3 pt-1 border-t border-slate-100">
          {context.weakestSkill && (
            <SkillBar
              label={context.weakestSkill.name}
              percent={context.weakestSkill.percent}
              tone="weak"
              note={t("assessments:adaptive.focusHere")}
            />
          )}
          {context.strongestSkill && (
            <SkillBar
              label={context.strongestSkill.name}
              percent={context.strongestSkill.percent}
              tone="strong"
              note={t("assessments:adaptive.strongestNote")}
            />
          )}
        </div>
      ) : (
        <p className="text-xs text-ink-muted pt-1">
          {t("assessments:adaptive.noSkillsData")}
        </p>
      )}

      {/* Actions */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        {placementUnknown ? (
          availabilityFailed ? (
            <div role="alert" className="space-y-2">
              <p className="text-xs font-medium text-amber-800">
                {t("studentHome:hub.placementUnavailable")}
              </p>
              <Button
                variant="outline"
                icon={RotateCcw}
                className="w-full justify-center text-xs"
                onClick={() => void availabilityQuery.refetch()}
              >
                {t("common:actions.retry")}
              </Button>
            </div>
          ) : (
            <div role="status">
              <span className="sr-only">
                {t("studentHome:hub.contextLoading")}
              </span>
              <div
                aria-hidden
                className="h-9 w-full animate-pulse rounded-lg bg-slate-200"
              />
            </div>
          )
        ) : /* State 1: Test in progress */ availability?.resumeAttemptId ? (
          <div className="space-y-2">
            <p className="text-xs text-amber-700 font-medium">
              {t("assessments:adaptive.inProgressNotice")}
            </p>
            {minutesToResume !== null && (
              <p className="text-xs text-ink-muted">
                {t("assessments:adaptive.resumeTimeLeft", {
                  count: minutesToResume,
                })}
              </p>
            )}
            <Button
              variant="primary"
              className="w-full justify-center text-xs"
              onClick={() =>
                navigate(
                  `/student/placement/adaptive/${availability.resumeAttemptId}`,
                )
              }
            >
              {t("assessments:adaptive.resumeTestButton")}
            </Button>
          </div>
        ) : hasAttempt ? (
          /* State 2: Already verified with test results */
          <div className="space-y-2">
            {latestResultId && (
              <Button
                variant="outline"
                className="w-full justify-center text-xs font-semibold gap-1.5"
                onClick={() =>
                  navigate(`/student/placement/adaptive/${latestResultId}`)
                }
              >
                <ExternalLink size={14} />
                {t("assessments:adaptive.viewLatestResult")}
              </Button>
            )}
            <div className="flex items-center justify-between text-xs pt-1">
              {totalAttempts > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(true)}
                  className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-800 hover:underline cursor-pointer"
                >
                  <History size={13} />
                  {t("assessments:adaptive.viewHistory", {
                    count: totalAttempts,
                  })}
                </button>
              )}
              {availability?.available && (
                <button
                  type="button"
                  onClick={() => setConfirmStart(true)}
                  className="font-medium text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                >
                  {t("assessments:adaptive.retakeTest")}
                </button>
              )}
            </div>
            {availability?.retakeAvailableAt && (
              <p className="text-xs text-ink-muted">
                {t("assessments:adaptive.retakeFrom", {
                  date: formatDate(availability.retakeAvailableAt),
                })}
              </p>
            )}
          </div>
        ) : (
          /* State 3: Not tested yet */
          <div className="space-y-2">
            <p className="text-xs text-ink-muted leading-relaxed">
              {t("assessments:adaptive.takeTestPrompt")}
            </p>
            <Button
              variant="primary"
              className="w-full justify-center text-xs font-semibold gap-1.5"
              onClick={() => setConfirmStart(true)}
              isLoading={startMutation.isPending}
            >
              <Sparkles size={14} />
              {t("assessments:adaptive.startTestButton")}
            </Button>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      <Modal
        open={confirmStart}
        title={t("assessments:adaptive.startTitle")}
        onClose={() => !startMutation.isPending && setConfirmStart(false)}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              disabled={startMutation.isPending}
              onClick={() => setConfirmStart(false)}
            >
              {t("common:actions.cancel")}
            </Button>
            <Button
              variant="primary"
              isLoading={startMutation.isPending}
              onClick={() => startMutation.mutate()}
            >
              {t("assessments:adaptive.start")}
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-6 text-slate-600">
          {t("assessments:adaptive.startHelp")}
        </p>
      </Modal>

      {/* History Modal */}
      <Modal
        open={showHistoryModal}
        title={t("assessments:adaptive.historyModalTitle")}
        onClose={() => setShowHistoryModal(false)}
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={() => setShowHistoryModal(false)}
            >
              {t("common:actions.close", { defaultValue: "Close" })}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {historyQuery.isLoading ? (
            <div className="py-8 text-center text-sm text-slate-500">
              {t("assessments:adaptive.loading")}
            </div>
          ) : !historyQuery.data?.items.length ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {t("assessments:adaptive.notEnoughEvidence")}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
              {historyQuery.data.items.map((row) => (
                <li
                  key={row.attemptId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      {formatDateTime(row.testedAt)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <AttemptStatusChip row={row} />
                      {row.answeredItems !== null && (
                        <span>
                          {t("assessments:adaptive.historyAnswered", {
                            count: row.answeredItems,
                          })}
                        </span>
                      )}
                      {row.totalScore !== null && row.maxScore !== null && (
                        <span>
                          {t("assessments:adaptive.historyScore", {
                            earned: row.totalScore,
                            max: row.maxScore,
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="text-xs gap-1"
                    onClick={() => {
                      setShowHistoryModal(false);
                      navigate(`/student/placement/adaptive/${row.attemptId}`);
                    }}
                  >
                    <ExternalLink size={13} />
                    {t("assessments:adaptive.viewResult")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
    </section>
  );
}
