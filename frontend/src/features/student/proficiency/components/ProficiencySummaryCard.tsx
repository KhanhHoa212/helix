import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ChevronDown,
  Compass,
  FileCheck2,
  Flame,
  Info,
  RefreshCw,
  Target,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type {
  ProficiencyFallbackItem,
  ProficiencySummaryView,
} from "../api/proficiencySummaryApi";
import type { ProficiencySummaryState } from "../useProficiencySummary";
import { SKILL_PRACTICE_ROUTE } from "../proficiencyModel";
import { SKILL_VISUALS } from "./skillVisuals";

const HUB_ROUTE = "/student/learning";

/**
 * Calm, Scannable AI Proficiency Summary:
 * - Collapsed: 1-line headline + single priority pill + grouped strength text + expand link.
 * - Expanded: plain concise overview + clean horizontal 1–2 line action rows (no cheesy AI quote box,
 *   no tall cramped 3-column vertical cards).
 */
export function ProficiencySummaryCard({
  state,
  embedded = false,
}: {
  state: ProficiencySummaryState;
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const { query, view, writing, retry } = state;
  const [expanded, setExpanded] = useState(false);

  if (query.isLoading)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.loading")}
        className={cn(
          "h-14 animate-pulse",
          embedded
            ? "border-t border-line bg-surface-muted/50"
            : "rounded-2xl border border-line bg-surface-muted/60",
        )}
      />
    );
  if (query.isError && !view)
    return (
      <section
        role="alert"
        className={cn(
          "space-y-2 p-4 sm:px-6",
          embedded
            ? "border-t border-line bg-red-50/70"
            : "rounded-2xl border border-red-200 bg-red-50/70 p-5",
        )}
      >
        <p className="text-sm text-red-800">
          {t("assessments:adaptive.profile.summary.loadError")}
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t("assessments:adaptive.retry")}
        </Button>
      </section>
    );
  if (!view || view.status === "NotEnoughEvidence") return null;

  const hasWritten = Boolean(view.content) && view.status !== "Unavailable";
  const basisInOverviewCard = Boolean(
    hasWritten && expanded && view.content?.overview,
  );
  const showFooter =
    view.status !== "Unavailable" &&
    (!hasWritten || (expanded && !basisInOverviewCard));

  const basisFooterNode = (
    <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-subtle">
      <Info
        size={12}
        strokeWidth={1.75}
        className="mt-0.5 shrink-0 text-ink-subtle"
        aria-hidden
      />
      <span>
        {t("assessments:adaptive.profile.summary.basis", {
          // The tests whose answers the review reads, not every test taken.
          count: view.basis.testsRead,
          tests: view.basis.testsRead,
          practice:
            view.basis.speakingSessions +
            view.basis.listeningQuizzes +
            view.basis.dictationGames +
            view.basis.selfStudySets,
        })}
        {view.content && view.generatedAt && (
          <>
            {" "}
            {t("assessments:adaptive.profile.summary.writtenOn", {
              date: formatDate(view.generatedAt),
            })}
          </>
        )}
      </span>
    </p>
  );

  return (
    <section
      aria-labelledby="proficiency-summary"
      data-proficiency-summary={writing ? "Generating" : view.status}
      className={cn(
        "relative overflow-hidden",
        embedded
          ? "border-t border-line bg-surface-muted/35 px-5 py-3.5 sm:px-6"
          : "rounded-2xl border border-line bg-surface px-5 py-4 sm:px-6",
        (!hasWritten || expanded) && "space-y-3.5",
      )}
    >
      {!hasWritten && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="proficiency-summary"
            className="flex items-center gap-1.5 text-xs font-semibold text-brand-700"
          >
            <Compass
              size={14}
              strokeWidth={1.75}
              className="text-brand-600"
              aria-hidden
            />
            <span>{t("assessments:adaptive.profile.summary.title")}</span>
          </h2>
          {writing && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700"
            >
              <RefreshCw
                size={12}
                strokeWidth={1.75}
                className="animate-spin"
                aria-hidden
              />
              {t("assessments:adaptive.profile.summary.writing")}
            </span>
          )}
        </div>
      )}

      {view.status === "Unavailable" ? (
        <p className="text-sm text-ink-muted">
          {t("assessments:adaptive.profile.summary.unavailable")}
        </p>
      ) : view.content ? (
        <Written
          view={view}
          writing={writing}
          expanded={expanded}
          onToggle={() => setExpanded((prev) => !prev)}
        />
      ) : (
        <Picks
          view={view}
          failed={view.status === "Failed" && !writing}
          writing={writing}
          onRetry={retry}
        />
      )}

      {showFooter && basisFooterNode}
    </section>
  );
}

function Written({
  view,
  writing,
  expanded,
  onToggle,
}: {
  view: ProficiencySummaryView;
  writing: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const content = view.content!;
  const practiceCount =
    view.basis.speakingSessions +
    view.basis.listeningQuizzes +
    view.basis.dictationGames +
    view.basis.selfStudySets;
  const skillName = (skill: string) =>
    t(`assessments:adaptive.profile.skillNames.${skill}`, {
      defaultValue: skill,
    });
  const priorities = (view.skillBasis ?? []).filter(
    (s) => s.verdict === "NeedsWork",
  );
  const prioritySkills = new Set(priorities.map((s) => s.skill));
  const strongest = (view.skillBasis ?? []).filter(
    (s) => s.verdict === "Strong",
  );
  const strongestJoined = strongest.map((s) => skillName(s.skill)).join(", ");

  return (
    <div className={cn(expanded ? "space-y-3.5" : "space-y-0")}>
      {/* Compact single-line summary bar (no redundant AI headline) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span
            id="proficiency-summary"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink"
          >
            <Compass
              size={14}
              strokeWidth={1.75}
              className="shrink-0 text-brand-600"
              aria-hidden
            />
            <span>{t("assessments:adaptive.profile.summary.title")}</span>
          </span>

          {writing && (
            <span
              role="status"
              className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700"
            >
              <RefreshCw
                size={11}
                strokeWidth={1.75}
                className="animate-spin"
                aria-hidden
              />
              {t("assessments:adaptive.profile.summary.writing")}
            </span>
          )}
          {priorities.map((s) => (
            <span
              key={`p-${s.skill}`}
              className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800"
            >
              <Wrench size={11} strokeWidth={1.75} aria-hidden />
              <span>
                {t("assessments:adaptive.profile.review.priority", {
                  skill: skillName(s.skill),
                })}
              </span>
            </span>
          ))}
          {strongestJoined && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <ThumbsUp size={11} strokeWidth={1.75} aria-hidden />
              <span>
                {t("assessments:adaptive.profile.review.strongest", {
                  skill: strongestJoined,
                })}
              </span>
            </span>
          )}
        </div>

        <button
          type="button"
          data-summary-toggle
          aria-expanded={expanded}
          onClick={onToggle}
          className="-mr-2 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>
            {expanded
              ? t("assessments:adaptive.profile.summary.collapse")
              : t("assessments:adaptive.profile.summary.expand")}
          </span>
          <ChevronDown
            size={13}
            strokeWidth={2}
            className={cn(
              "transition-transform duration-150",
              expanded && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </div>

      {/* Expanded layer: visual 5/7 split with accent prose + KPI stat tiles (left) and skill-icon action cards (right) */}
      {expanded && (content.overview || content.nextSteps.length > 0) && (
        <div
          className={cn(
            "border-t border-line pt-4",
            content.overview && content.nextSteps.length > 0
              ? "grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-0"
              : "space-y-3.5",
          )}
        >
          {content.overview && (
            <div
              className={cn(
                "space-y-3",
                content.nextSteps.length > 0 && "lg:col-span-5 lg:pr-6",
              )}
            >
              <p className="border-l-2 border-brand-600 pl-3 text-[13px] leading-relaxed text-ink">
                {content.overview}
              </p>

              {/* Compact fitted stat pills (no half-empty padded boxes) */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs">
                  <FileCheck2
                    size={13}
                    strokeWidth={1.75}
                    className="shrink-0 text-brand-600"
                    aria-hidden
                  />
                  <strong className="font-bold text-ink tabular-nums">
                    {formatNumber(view.basis.testsRead)}
                  </strong>
                  <span className="text-ink-muted">
                    {t("assessments:adaptive.profile.summary.statsTests")}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs">
                  <Flame
                    size={13}
                    strokeWidth={1.75}
                    className="shrink-0 text-emerald-600"
                    aria-hidden
                  />
                  <strong className="font-bold text-ink tabular-nums">
                    {formatNumber(practiceCount)}
                  </strong>
                  <span className="text-ink-muted">
                    {t("assessments:adaptive.profile.summary.statsPractice")}
                  </span>
                </span>
              </div>

              <p className="flex items-center gap-1.5 text-[11px] leading-snug text-ink-subtle">
                <Info
                  size={12}
                  strokeWidth={1.75}
                  className="shrink-0"
                  aria-hidden
                />
                <span>
                  {view.generatedAt
                    ? `${t("assessments:adaptive.profile.summary.writtenOn", {
                        date: formatDate(view.generatedAt),
                      })} `
                    : ""}
                  {t("assessments:adaptive.profile.summary.autoRefreshHint")}
                </span>
              </p>
            </div>
          )}

          {content.nextSteps.length > 0 && (
            <div
              className={cn(
                "space-y-2.5",
                content.overview &&
                  "border-t border-line pt-4 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0",
              )}
            >
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                {t("assessments:adaptive.profile.summary.nextSteps")}
              </h3>

              <ol className="space-y-2">
                {content.nextSteps.map((step, index) => {
                  const visual = step.skill
                    ? SKILL_VISUALS[step.skill]
                    : undefined;
                  const Icon = visual?.icon ?? Target;
                  const iconBg = visual?.iconBg ?? "bg-brand-50";
                  const iconColor = visual?.iconColor ?? "text-brand-600";
                  const isPriority = Boolean(
                    step.skill && prioritySkills.has(step.skill),
                  );
                  return (
                    <li key={index}>
                      <Link
                        to={
                          (step.skill && SKILL_PRACTICE_ROUTE[step.skill]) ||
                          HUB_ROUTE
                        }
                        title={t("assessments:adaptive.profile.review.practice")}
                        aria-label={`${step.skill ? `${skillName(step.skill)}: ` : ""}${step.text} — ${t("assessments:adaptive.profile.review.practice")}`}
                        className={cn(
                          "group flex items-center gap-3 rounded-xl border bg-surface px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isPriority
                            ? "border-brand-300 hover:border-brand-500"
                            : "border-line hover:border-brand-300",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-lg",
                            iconBg,
                            iconColor,
                          )}
                        >
                          <Icon size={16} strokeWidth={1.75} aria-hidden />
                        </span>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          {step.skill && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-xs font-bold text-ink">
                                {skillName(step.skill)}
                              </p>
                              {isPriority && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  <span
                                    className="size-1.5 rounded-full bg-amber-500"
                                    aria-hidden
                                  />
                                  {t(
                                    "assessments:adaptive.profile.review.verdict.NeedsWork",
                                  )}
                                </span>
                              )}
                            </div>
                          )}
                          <p className="text-[13px] leading-snug text-ink-muted">
                            {step.text}
                          </p>
                        </div>

                        <span
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-full transition-colors",
                            isPriority
                              ? "bg-brand-600 text-white group-hover:bg-brand-700"
                              : "border border-line bg-surface-muted/60 text-ink-muted group-hover:border-brand-300 group-hover:bg-brand-50 group-hover:text-brand-700",
                          )}
                          aria-hidden
                        >
                          <ArrowRight
                            size={13}
                            strokeWidth={2}
                            className="transition-transform duration-150 group-hover:translate-x-0.5"
                          />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The system's own picks, worded here: shown while there is no AI review to show. */
function Picks({
  view,
  failed,
  writing,
  onRetry,
}: {
  view: ProficiencySummaryView;
  failed: boolean;
  writing: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const skill = (name: string | null) =>
    name
      ? t(`assessments:adaptive.profile.skillNames.${name}`, {
          defaultValue: name,
        })
      : "";
  const word = (item: ProficiencyFallbackItem) =>
    item.kind === "Speaking"
      ? t("assessments:adaptive.profile.summary.pick.speaking", {
          pattern: item.label,
        })
      : t(
          item.kind === "Topic"
            ? "assessments:adaptive.profile.summary.pick.topic"
            : "assessments:adaptive.profile.summary.pick.band",
          {
            skill: skill(item.skill),
            topic: item.label,
            level: item.label,
            correct: item.correct ?? 0,
            total: item.total ?? 0,
          },
        );
  const { strengths, improvements } = view.fallback;
  const list = (
    title: string,
    icon: ReactNode,
    items: ProficiencyFallbackItem[],
    empty: string,
    borderTone: string,
  ) => (
    <div
      className={cn(
        "space-y-1.5 rounded-xl border border-line border-l-[3px] bg-surface p-3.5",
        borderTone,
      )}
    >
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
        {icon}
        {title}
      </h3>
      {items.length ? (
        <ul className="space-y-1">
          {items.map((item, index) => (
            <li key={index} className="text-[13px] leading-5 text-ink-muted">
              {word(item)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink-subtle">{empty}</p>
      )}
    </div>
  );
  return (
    <div className="space-y-3" data-summary-picks>
      <p className="text-xs leading-5 text-ink-muted">
        {failed
          ? t("assessments:adaptive.profile.summary.failed")
          : t(
              writing
                ? "assessments:adaptive.profile.summary.picksNote"
                : "assessments:adaptive.profile.summary.picksIdle",
            )}
      </p>
      {strengths.length || improvements.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {list(
            t("assessments:adaptive.profile.summary.strengths"),
            <ThumbsUp
              size={14}
              strokeWidth={1.75}
              className="text-emerald-600"
              aria-hidden
            />,
            strengths,
            t("assessments:adaptive.profile.summary.noStrengths"),
            "border-l-emerald-500",
          )}
          {list(
            t("assessments:adaptive.profile.summary.improvements"),
            <Wrench
              size={14}
              strokeWidth={1.75}
              className="text-amber-600"
              aria-hidden
            />,
            improvements,
            t("assessments:adaptive.profile.summary.noImprovements"),
            "border-l-amber-500",
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">
          {t("assessments:adaptive.profile.summary.noPicks")}
        </p>
      )}
      {failed && (
        <Button variant="outline" className="gap-1.5" onClick={onRetry}>
          <RefreshCw size={13} strokeWidth={1.75} aria-hidden />
          {t("assessments:adaptive.profile.summary.retry")}
        </Button>
      )}
    </div>
  );
}
