import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BookText,
  Clock,
  Compass,
  ExternalLink,
  GraduationCap,
  Headphones,
  History,
  Languages,
  RotateCcw,
  SpellCheck,
  type LucideIcon,
} from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import {
  adaptivePlacementApi,
  adaptivePlacementKey,
} from "@/features/assessments/api/adaptivePlacementApi";
import { formatDateTime } from "@/shared/utils/date";
import { ProgressRing } from "@/features/student/self-study/components/ProgressRing";
import { PlacementRetakePanel } from "./PlacementRetakePanel";
import { placementRoutes } from "../paths";
import {
  CEFR_LEVELS,
  isLevelConfirmed,
} from "@/features/student/proficiency/proficiencyModel";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { StudentAiContextSummary } from "@/features/student/ai-practice/types";
import { statedLevel } from "@/features/student/ai-practice/utils/studentLevel";
import { shouldExplainSkippedResult } from "../placementAttemptLabels";
import { AttemptStatusChip } from "./AttemptStatusChip";
import { useMinutesLeft } from "../useMinutesLeft";

export interface StudentProficiencyCardProps {
  context: StudentAiContextSummary;
  /**
   * Whether `context` is the student's real data. While it loads or failed to load, the card does not claim the
   * level is "not measured".
   */
  contextState?: "ready" | "loading" | "error";
  /** True only when the server explicitly recommends retaking placement (e.g. practice ceiling mastered). */
  promoteRetake?: boolean;
}

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
};

const SKILL_ICON_COLORS: Record<
  string,
  { icon: string; bar: string; badge: string }
> = {
  Grammar: {
    icon: "text-indigo-600",
    bar: "bg-indigo-500",
    badge: "bg-indigo-50 text-indigo-800 border-indigo-200/70",
  },
  Vocabulary: {
    icon: "text-emerald-600",
    bar: "bg-emerald-500",
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200/70",
  },
  Reading: {
    icon: "text-sky-600",
    bar: "bg-sky-500",
    badge: "bg-sky-50 text-sky-800 border-sky-200/70",
  },
  Listening: {
    icon: "text-amber-600",
    bar: "bg-amber-500",
    badge: "bg-amber-50 text-amber-800 border-amber-200/70",
  },
};

const CEFR_RANK = new Map<string, number>(
  CEFR_LEVELS.map((level, index) => [level, index + 1]),
);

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
  promoteRetake = false,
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
  // A level is only called provisional while some skill the test measured has no level from Final evidence.
  const levelConfirmed = isLevelConfirmed(
    context.skillLevels,
    context.placementEvidence?.skills.map((skill) => skill.skillCode),
  );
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
    <section className="space-y-4 rounded-[22px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
      <header className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <GraduationCap size={18} className="text-brand-700" aria-hidden />
          {t("assessments:adaptive.proficiencyTitle")}
        </h2>
      </header>

      {/* Level Summary Crest: Compact radial CEFR ring + level title (no empty box whitespace) */}
      <div
        className={cn(
          "rounded-2xl border p-3.5",
          measuredLevel
            ? "border-sky-200/75 bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/40"
            : "border-slate-200/80 bg-slate-50/70",
        )}
      >
        {contextState === "loading" ? (
          <div role="status" className="flex items-center gap-3">
            <span className="sr-only">
              {t("studentHome:hub.contextLoading")}
            </span>
            <div
              aria-hidden
              className="size-12 shrink-0 animate-pulse rounded-full bg-brand-100"
            />
            <div aria-hidden className="space-y-1.5 flex-1">
              <div className="h-5 w-28 animate-pulse rounded bg-brand-100" />
              <div className="h-3 w-36 animate-pulse rounded bg-slate-200/80" />
            </div>
          </div>
        ) : contextState === "error" ? (
          <span className="text-sm font-medium text-ink-muted">
            {t("studentHome:hub.levelUnavailable")}
          </span>
        ) : measuredLevel ? (
          (() => {
            const overallStep = CEFR_RANK.get(measuredLevel) ?? 1;
            const overallPct = Math.round(
              (overallStep / CEFR_LEVELS.length) * 100,
            );
            return (
              <div className="flex items-center gap-3.5">
                <ProgressRing
                  percent={overallPct}
                  size={56}
                  strokeWidth={5}
                  trackClassName="stroke-sky-200/80"
                  fillClassName="stroke-brand-600"
                >
                  <span className="text-[11px] font-extrabold tracking-tight text-brand-950 leading-none tabular-nums">
                    {measuredLevel}
                  </span>
                  <span className="mt-0.5 text-[9px] font-bold text-ink-muted tabular-nums">
                    {overallStep}/{CEFR_LEVELS.length}
                  </span>
                </ProgressRing>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-lg font-extrabold tracking-tight text-brand-950 leading-tight whitespace-nowrap">
                      {t("assessments:adaptive.levelLabel", {
                        level: measuredLevel,
                      })}
                    </span>
                    <span className="text-xs font-medium text-ink-muted truncate">
                      ·{" "}
                      {t(
                        `assessments:adaptive.profile.levelTitle.${measuredLevel}`,
                        { defaultValue: "" },
                      )}
                    </span>
                    {!levelConfirmed && (
                      <span
                        title={t("assessments:adaptive.provisionalHelp")}
                        className="text-[10px] font-semibold text-brand-800 bg-white/90 px-2 py-0.5 rounded-full border border-brand-200 whitespace-nowrap cursor-help"
                      >
                        {t("assessments:adaptive.provisionalShort")}
                      </span>
                    )}
                  </div>
                  {evidence && levelIsNewest && (
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      {t("assessments:adaptive.measuredOn", {
                        date: formatDateTime(evidence.completedAt),
                      })}
                    </p>
                  )}
                  {courseLevel && (
                    <p className="text-[11px] text-brand-800 font-medium">
                      {t("assessments:adaptive.courseLevelLine", {
                        level: courseLevel,
                      })}
                    </p>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-bold tracking-tight text-brand-950">
                {t("studentHome:hub.levelNotMeasured")}
              </span>
              {evidence && (
                <span className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 whitespace-nowrap">
                  {t("assessments:adaptive.notEnoughEvidenceShort")}
                </span>
              )}
            </div>
            {courseLevel && (
              <p className="text-xs text-brand-800 font-medium">
                {t("assessments:adaptive.courseLevelLine", {
                  level: courseLevel,
                })}
              </p>
            )}
          </div>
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
        <div
          role="note"
          data-level-holding
          className="flex items-start gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 p-2.5 text-xs text-amber-900 shadow-2xs"
        >
          <Clock
            size={14}
            className="shrink-0 text-amber-600 mt-0.5"
            aria-hidden
          />
          <span className="leading-relaxed">
            {t("assessments:adaptive.levelHolding", {
              level: measuredLevel,
              latest: availability?.latestLevel ?? newestLevel ?? "",
            })}
          </span>
        </div>
      )}

      {/* Skills breakdown: lightweight 7-segment CEFR step tracks (no heavy stacked boxes) */}
      {!contextReady ? null : context.placementEvidence?.skills &&
        context.placementEvidence.skills.length > 0 ? (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <span>{t("assessments:adaptive.title")}</span>
            <span className="font-medium normal-case tracking-normal text-slate-400">
              PreA1 → C2
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {context.placementEvidence.skills.map((skill) => {
              const Icon = SKILL_ICONS[skill.skillCode] ?? BookText;
              const style = SKILL_ICON_COLORS[skill.skillCode] ?? {
                icon: "text-brand-600",
                bar: "bg-brand-500",
                badge: "bg-brand-50 text-brand-800 border-brand-200/70",
              };
              const step = skill.supportedQuestionLevel
                ? (CEFR_RANK.get(skill.supportedQuestionLevel) ?? 0)
                : 0;
              return (
                <div
                  key={skill.skillCode}
                  className="py-2 first:pt-0.5 last:pb-0.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-semibold text-slate-800 truncate">
                      <Icon
                        size={14}
                        className={cn(style.icon, "shrink-0")}
                        aria-hidden
                      />
                      <span className="truncate">
                        {t(`assessments:adaptive.skills.${skill.skillCode}`)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums leading-none",
                        style.badge,
                      )}
                    >
                      {skill.supportedQuestionLevel ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1" aria-hidden>
                    {CEFR_LEVELS.map((cefr, idx) => (
                      <span
                        key={cefr}
                        className={cn(
                          "h-1.5 flex-1 rounded-full transition-colors",
                          idx < step ? style.bar : "bg-slate-200/70",
                        )}
                      />
                    ))}
                  </div>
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
          <div className="space-y-3">
            <button
              type="button"
              data-view-proficiency
              onClick={() => navigate(placementRoutes.proficiency)}
              className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-brand-200/90 bg-brand-50/85 px-3.5 py-2.5 text-xs font-bold text-brand-900 shadow-2xs transition-all hover:bg-brand-100/80 hover:border-brand-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="inline-flex items-center gap-2">
                <GraduationCap
                  size={15}
                  className="text-brand-700"
                  aria-hidden
                />
                <span>{t("assessments:adaptive.viewProficiency")}</span>
              </span>
              <ArrowRight
                size={14}
                className="text-brand-700 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 text-xs">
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
              {latestResultId && (
                <button
                  type="button"
                  data-view-latest-report
                  onClick={() =>
                    navigate(`/student/placement/adaptive/${latestResultId}`)
                  }
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                >
                  <ExternalLink size={13} />
                  {t("assessments:adaptive.viewLatestResult")}
                </button>
              )}
            </div>

            {availability && (
              <div className="rounded-xl border border-slate-200/75 bg-slate-50/85 p-3">
                <PlacementRetakePanel
                  availability={availability}
                  buttonVariant={promoteRetake ? "primary" : "outline"}
                />
              </div>
            )}
          </div>
        ) : (
          /* State 3: Not tested yet */
          <div className="space-y-2">
            <p className="text-xs text-ink-muted leading-relaxed">
              {availability?.policy?.minutes
                ? t("assessments:adaptive.takeTestPromptMinutes", {
                    minutes: availability.policy.minutes,
                  })
                : t("assessments:adaptive.takeTestPrompt")}
            </p>
            <Button
              variant="primary"
              className="w-full justify-center text-xs font-semibold gap-1.5"
              onClick={() => setConfirmStart(true)}
              isLoading={startMutation.isPending}
            >
              <Compass size={14} aria-hidden />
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
