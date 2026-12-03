import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock3,
  Flame,
  History,
  Layers,
  Lightbulb,
  ListChecks,
  SlidersHorizontal,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UnavailableState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { PagedResponse } from "@/shared/types/api";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { selfStudyApi } from "../api/selfStudyApi";
import type { ComboStep } from "../pages/SelfStudyPage";
import {
  SESSION_SIZES,
  useSessionSize,
  type SessionSize,
} from "../sessionSize";
import type {
  SelfStudyHistoryItem,
  SelfStudyOverview,
  SelfStudyRecommendation,
  SelfStudySkill,
  SelfStudySkillState,
  StartSelfStudyInput,
} from "../types";
import { CompanionRail, type CompanionHomeSummary } from "./CompanionRail";
import { PRACTICE_CARD, SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

const COLLAPSED_HISTORY_COUNT = 4;

function getHistoryScoreTone(
  correctCount: number,
  answeredCount: number,
): "success" | "warning" | "danger" | "neutral" {
  if (answeredCount <= 0) return "neutral";
  const ratio = correctCount / answeredCount;
  if (ratio >= 0.8) return "success";
  if (ratio >= 0.5) return "warning";
  return "danger";
}

function buildHomeSummary(
  skills: SelfStudySkillState[],
  history: PagedResponse<SelfStudyHistoryItem> | undefined,
  historyLoading: boolean,
): CompanionHomeSummary {
  if (!history) {
    return {
      skills,
      completedSessions: null,
      recentAccuracy: null,
      historyLoading,
    };
  }
  const answered = history.items.reduce(
    (sum, item) => sum + item.answeredCount,
    0,
  );
  const correct = history.items.reduce(
    (sum, item) => sum + item.correctCount,
    0,
  );
  return {
    skills,
    completedSessions: history.totalCount,
    recentAccuracy:
      answered > 0 ? Math.round((correct / answered) * 100) : null,
    historyLoading: false,
  };
}

/** Placement is taken from the Learning Hub, which starts or resumes the test. */
const PLACEMENT_ROUTE = "/student/learning";

interface SelfStudyHomeProps {
  preselectedSkill: string | null;
  onOpenSession: (sessionId: number) => void;
  onStart: (input: StartSelfStudyInput, step?: ComboStep) => void;
  isStarting: boolean;
  onReviewMistakes: () => void;
}

export function SelfStudyHome({
  preselectedSkill,
  onOpenSession,
  onStart,
  isStarting,
  onReviewMistakes,
}: SelfStudyHomeProps) {
  const { t } = useTranslation();
  const [size, setSize] = useSessionSize();
  const queryClient = useQueryClient();
  // Coming back here means leaving any session left open: it is ended (counted when it has answers). Sent once when the
  // home opens, never with a refetch of the overview: starting a session refetches it while this screen is still shown,
  // and that must not end the session just started. In the rare case one was closed, the overview is read again so the
  // cards and the history show it as done. A failure never hides the home.
  const leftOpen = useRef(false);
  useEffect(() => {
    if (leftOpen.current) return;
    leftOpen.current = true;
    void selfStudyApi
      .leaveOpen()
      .then((closed) => {
        if (closed > 0)
          void queryClient.invalidateQueries({
            queryKey: ["self-study"],
          });
      })
      .catch(() => undefined);
  }, [queryClient]);
  const overview = useQuery({
    queryKey: ["self-study", "overview"],
    queryFn: () => selfStudyApi.getOverview(),
    // What is suggested changes with every answer, call and placement made elsewhere in the app.
    staleTime: 0,
    refetchOnMount: "always",
  });
  const sessionsReady = Boolean(overview.data?.sessionsReady);
  // Shares the first-page query key with HistorySection so both read from one request.
  const latestHistory = useQuery({
    queryKey: ["self-study", "history", 1, DEFAULT_PAGE_SIZE],
    queryFn: () => selfStudyApi.getHistory(1, DEFAULT_PAGE_SIZE),
    enabled: sessionsReady,
    placeholderData: keepPreviousData,
  });
  const homeSummary = overview.data?.sessionsReady
    ? buildHomeSummary(
        overview.data.skills,
        latestHistory.data,
        latestHistory.isPending,
      )
    : undefined;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-[clamp(1.5rem,2.2vw,2rem)] font-extrabold leading-tight tracking-tight text-[var(--blue-950)]">
          {t("selfStudy:title")}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
          {t("selfStudy:subtitle")}
        </p>
      </header>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {overview.isPending ? (
            <LoadingState />
          ) : !overview.data ? (
            <ErrorState
              error={overview.error}
              onRetry={() => void overview.refetch()}
            />
          ) : (
            <>
              {overview.data.sessionsReady ? (
                <>
                  <TodayCard
                    overview={overview.data}
                    size={size}
                    isStarting={isStarting}
                    onStart={onStart}
                  />
                  <TopicPicker
                    skills={overview.data.skills}
                    size={size}
                    onSizeChange={setSize}
                    preselectedSkill={preselectedSkill}
                    isStarting={isStarting}
                    onStart={onStart}
                  />
                </>
              ) : (
                <div className={PRACTICE_CARD}>
                  <UnavailableState
                    title={t("selfStudy:notReadyTitle")}
                    description={t("selfStudy:notReadyBody")}
                  />
                </div>
              )}

              {overview.data.openMistakeCount > 0 && (
                <section
                  aria-labelledby="self-study-mistakes"
                  className={cn(
                    PRACTICE_CARD,
                    "flex flex-wrap items-center justify-between gap-4 border-amber-200 p-5",
                  )}
                >
                  <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-700">
                      <Flame size={22} aria-hidden />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <h2
                        id="self-study-mistakes"
                        className="text-base font-extrabold text-[var(--blue-950)]"
                      >
                        {t("selfStudy:mistakesTitle", {
                          count: overview.data.openMistakeCount,
                        })}
                      </h2>
                      <p className="max-w-xl text-sm text-ink-muted">
                        {t("selfStudy:mistakesBody")}
                      </p>
                    </div>
                  </div>
                  <Button variant="outline" onClick={onReviewMistakes}>
                    {t("selfStudy:reviewMistakes")}
                  </Button>
                </section>
              )}

              {overview.data.sessionsReady && (
                <HistorySection onOpenSession={onOpenSession} />
              )}
            </>
          )}
        </div>

        <CompanionRail
          className="space-y-4 lg:sticky lg:top-4 lg:col-span-4"
          mood="happy"
          message={t(
            overview.data && !overview.data.sessionsReady
              ? "selfStudy:companion.homeNotReady"
              : "selfStudy:companion.home",
          )}
          homeSummary={homeSummary}
          tip={t("selfStudy:tips.home")}
        />
      </div>
    </div>
  );
}

function TodayCard({
  overview,
  size,
  isStarting,
  onStart,
}: {
  overview: SelfStudyOverview;
  size: SessionSize;
  isStarting: boolean;
  onStart: (input: StartSelfStudyInput, step?: ComboStep) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const practice = overview.items.find(
    (item): item is SelfStudyRecommendation & { skill: SelfStudySkill } =>
      item.target === "self-study" && Boolean(item.skill),
  );
  const placement = overview.items.find((item) => item.target === "placement");
  const ceilingPlacement =
    overview.items[0]?.reason === "PracticeCeilingReached"
      ? overview.items[0]
      : undefined;
  const reasonText = (item: SelfStudyRecommendation) => {
    const skillName = item.skill
      ? t(`selfStudy:skills.${item.skill}`)
      : item.reason === "PracticeCeilingReached" && item.detailTag
        ? t(`selfStudy:skills.${item.detailTag as SelfStudySkill}`, {
            defaultValue: item.detailTag,
          })
        : "";
    return t(`selfStudy:reasons.${item.reason}`, {
      skill: skillName,
    });
  };
  const placementTitle = (item: SelfStudyRecommendation) =>
    item.reason === "PlacementInProgress"
      ? t("selfStudy:placement.inProgressTitle")
      : item.reason === "PracticeCeilingReached"
        ? t("selfStudy:placement.ceilingTitle")
        : t("selfStudy:placement.title");

  if (!practice && !placement) {
    return (
      <div className={PRACTICE_CARD}>
        <EmptyState
          title={t("selfStudy:nothingTitle")}
          description={t("selfStudy:nothingBody")}
        />
      </div>
    );
  }

  const main = ceilingPlacement ?? practice ?? placement!;
  const mainIsPractice = main.target === "self-study" && Boolean(main.skill);
  const sizeBadgeText =
    mainIsPractice && main.skill
      ? main.skill === "Reading"
        ? t("selfStudy:size.readingMeta")
        : t("selfStudy:size.optionLabel", { count: size })
      : null;

  return (
    <section
      aria-labelledby="self-study-today"
      className={cn(
        PRACTICE_CARD,
        "space-y-4 bg-gradient-to-br from-white via-sky-50/30 to-amber-50/20 p-5 sm:p-6",
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-sky-900">
            <Lightbulb size={12} aria-hidden />
            {t("selfStudy:today")}
          </p>
          <h2
            id="self-study-today"
            className="text-lg font-extrabold tracking-tight text-[var(--blue-950)] sm:text-xl"
          >
            {!mainIsPractice
              ? placementTitle(main)
              : main.detailTag
                ? t("selfStudy:suggestTitleDetail", {
                    skill: t(`selfStudy:skills.${main.skill!}`),
                    label: main.detailTag,
                  })
                : t("selfStudy:suggestTitle", {
                    skill: t(`selfStudy:skills.${main.skill!}`),
                  })}
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
            {reasonText(main)}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={13} aria-hidden />
              {t("selfStudy:minutes", { count: main.minutes })}
            </span>
            {sizeBadgeText && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200/80 bg-white/85 px-2.5 py-0.5 font-bold tabular-nums text-brand-800">
                <ListChecks size={12} aria-hidden />
                {sizeBadgeText}
              </span>
            )}
          </div>
        </div>

        <Button
          icon={ArrowRight}
          isLoading={mainIsPractice && isStarting}
          onClick={() => {
            if (!mainIsPractice) {
              navigate(
                main.reason === "PracticeCeilingReached"
                  ? "/student/proficiency"
                  : PLACEMENT_ROUTE,
              );
            } else {
              onStart({
                skill: main.skill!,
                detailLabel: main.detailTag,
                reason: main.reason,
              });
            }
          }}
          className="shrink-0 self-start sm:self-center"
        >
          {!mainIsPractice
            ? t("selfStudy:placement.action")
            : t("selfStudy:start")}
        </Button>
      </div>

      {mainIsPractice && placement && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--blue-100)] pt-3 text-sm">
          <span className="min-w-0 text-ink-muted">
            {reasonText(placement)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate(
                placement.reason === "PracticeCeilingReached"
                  ? "/student/proficiency"
                  : PLACEMENT_ROUTE,
              )
            }
          >
            {t("selfStudy:placement.link")}
          </Button>
        </div>
      )}
    </section>
  );
}

function TopicPicker({
  skills,
  size,
  onSizeChange,
  preselectedSkill,
  isStarting,
  onStart,
}: {
  skills: SelfStudySkillState[];
  size: SessionSize;
  onSizeChange: (next: SessionSize) => void;
  preselectedSkill: string | null;
  isStarting: boolean;
  onStart: (input: StartSelfStudyInput, step?: ComboStep) => void;
}) {
  const { t } = useTranslation();
  const canStartCombo =
    skills.some((s) => s.skill === "Grammar" && s.available) &&
    skills.some((s) => s.skill === "Vocabulary" && s.available);

  return (
    <section aria-labelledby="self-study-topics" className="space-y-3">
      <h2
        id="self-study-topics"
        className="text-xs font-extrabold uppercase tracking-wider text-ink-muted"
      >
        {t("selfStudy:chooseTitle")}
      </h2>

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--blue-100)] bg-white/95 px-4 py-3 shadow-[0_1px_2px_rgb(8,46,79,0.03)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-brand-700">
            <SlidersHorizontal size={16} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--blue-950)]">
              {t("selfStudy:size.label")}
            </p>
            <p className="text-xs text-ink-muted">{t("selfStudy:size.hint")}</p>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label={t("selfStudy:size.label")}
          className="grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-slate-50/90 p-1 sm:inline-flex"
        >
          {SESSION_SIZES.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={size === option}
              aria-label={t("selfStudy:size.optionLabel", { count: option })}
              data-session-size={option}
              onClick={() => onSizeChange(option)}
              className={cn(
                "min-h-9 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                size === option
                  ? "bg-brand-600 text-white shadow-sm"
                  : "text-ink-muted hover:bg-white hover:text-brand-700",
              )}
            >
              {t("selfStudy:size.option", { count: option })}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        {skills.map((state) => {
          const Icon = SELF_STUDY_SKILL_ICONS[state.skill];
          const preselected = preselectedSkill === state.skill;
          const cardMeta = !state.available
            ? null
            : state.skill === "Reading"
              ? t("selfStudy:size.readingMeta")
              : t("selfStudy:size.optionLabel", { count: size });
          return (
            <button
              key={state.skill}
              type="button"
              data-skill={state.skill}
              data-preselected={preselected || undefined}
              disabled={!state.available || isStarting}
              onClick={() => onStart({ skill: state.skill })}
              className={cn(
                PRACTICE_CARD,
                "flex cursor-pointer flex-col gap-3 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:border-[var(--blue-100)]",
                preselected && "border-brand-500 ring-2 ring-brand-500/30",
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                  <Icon size={22} aria-hidden />
                </span>
                <span className="flex flex-wrap items-center justify-end gap-1.5">
                  {state.available && (
                    <Badge tone="info">
                      {state.measuredLevel &&
                      state.measuredLevel !== state.practiceLevel
                        ? t("selfStudy:assessedAndPractising", {
                            measured: state.measuredLevel,
                            practice: state.practiceLevel,
                          })
                        : t("selfStudy:practisingLevel", {
                            level: state.practiceLevel,
                          })}
                    </Badge>
                  )}
                </span>
              </span>
              <span className="flex-1 space-y-1">
                <span className="block text-base font-extrabold text-[var(--blue-950)]">
                  {t(`selfStudy:skills.${state.skill}`)}
                </span>
                <span className="block text-xs leading-relaxed text-ink-muted">
                  {state.available
                    ? t(`selfStudy:skillHints.${state.skill}`)
                    : t("selfStudy:notEnough")}
                </span>
              </span>
              {state.available && (
                <span className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="flex items-center gap-1 text-sm font-bold text-brand-700">
                    {t("selfStudy:start")}
                    <ArrowRight size={15} aria-hidden />
                  </span>
                  {cardMeta && (
                    <span className="rounded-md bg-slate-100/90 px-2 py-0.5 text-[11px] font-bold tabular-nums text-ink-muted">
                      {cardMeta}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {canStartCombo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/80 bg-gradient-to-r from-sky-50/70 via-white to-indigo-50/40 px-4 py-3.5 shadow-[0_1px_2px_rgb(8,46,79,0.03)]">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-brand-700 shadow-2xs ring-1 ring-sky-200/70">
              <Layers size={17} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--blue-950)]">
                {t("selfStudy:combo.title")}
              </p>
              <p className="text-xs text-ink-muted">
                {t("selfStudy:combo.description", { count: size })}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={ArrowRight}
            disabled={isStarting}
            onClick={() =>
              onStart({ skill: "Grammar" }, { then: "Vocabulary" })
            }
          >
            {t("selfStudy:combo.action")}
          </Button>
        </div>
      )}
    </section>
  );
}

function HistorySection({
  onOpenSession,
}: {
  onOpenSession: (sessionId: number) => void;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const history = useQuery({
    queryKey: ["self-study", "history", page, DEFAULT_PAGE_SIZE],
    queryFn: () => selfStudyApi.getHistory(page, DEFAULT_PAGE_SIZE),
    placeholderData: keepPreviousData,
  });

  const canCollapse =
    Boolean(history.data) && history.data!.totalCount > COLLAPSED_HISTORY_COUNT;
  const showFullPage = expanded || page > 1 || !canCollapse;
  const visibleItems = history.data
    ? showFullPage
      ? history.data.items
      : history.data.items.slice(0, COLLAPSED_HISTORY_COUNT)
    : [];

  return (
    <section
      aria-labelledby="self-study-history"
      className={cn(PRACTICE_CARD, "space-y-3 p-5 sm:p-6")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History size={16} className="text-brand-600" aria-hidden />
          <h2 id="self-study-history" className="text-sm font-bold text-ink">
            {t("selfStudy:historyTitle")}
          </h2>
          {history.data && history.data.totalCount > 0 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-ink-muted">
              {history.data.totalCount}
            </span>
          )}
        </div>
        {history.data && canCollapse && showFullPage && (
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              setPage(1);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{t("selfStudy:historyShowFewer")}</span>
            <ChevronUp size={14} aria-hidden />
          </button>
        )}
      </div>

      {history.isPending ? (
        <p role="status" className="text-sm text-ink-muted">
          {t("common:states.loadingContent")}
        </p>
      ) : !history.data ? (
        <ErrorState
          error={history.error}
          onRetry={() => void history.refetch()}
        />
      ) : history.data.items.length === 0 ? (
        <p className="text-sm text-ink-muted">{t("selfStudy:historyEmpty")}</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {visibleItems.map((entry) => {
              const SkillIcon = SELF_STUDY_SKILL_ICONS[entry.skill];
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => onOpenSession(entry.id)}
                    className="group flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-slate-100 text-brand-700">
                        <SkillIcon size={15} aria-hidden />
                      </span>
                      <span className="text-sm font-bold text-ink">
                        {t(`selfStudy:skills.${entry.skill}`)}
                      </span>
                      <Badge tone="info">
                        {t("selfStudy:level", { level: entry.practiceLevel })}
                      </Badge>
                    </span>
                    <span className="flex flex-wrap items-center gap-2.5 text-xs text-ink-muted sm:gap-3">
                      <Badge
                        tone={getHistoryScoreTone(
                          entry.correctCount,
                          entry.answeredCount,
                        )}
                      >
                        {t("selfStudy:historyScore", {
                          correct: entry.correctCount,
                          answered: entry.answeredCount,
                        })}
                      </Badge>
                      <span className="tabular-nums">
                        {formatDateTime(entry.endedAt)}
                      </span>
                      <ArrowRight
                        size={15}
                        className="text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
                        aria-hidden
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {canCollapse && !showFullPage && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs font-bold text-brand-700 transition-colors hover:border-brand-200 hover:bg-brand-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>
                {t("selfStudy:historyShowAll", {
                  count: history.data.totalCount,
                })}
              </span>
              <ChevronDown size={14} aria-hidden />
            </button>
          )}

          {showFullPage && (
            <Pagination
              page={page}
              totalPages={history.data.totalPages}
              totalCount={history.data.totalCount}
              pageSize={DEFAULT_PAGE_SIZE}
              onChange={setPage}
              disabled={history.isPlaceholderData}
            />
          )}
        </>
      )}
    </section>
  );
}
