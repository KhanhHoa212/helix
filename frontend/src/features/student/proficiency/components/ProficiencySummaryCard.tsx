import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ChevronDown,
  Compass,
  Info,
  RefreshCw,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type {
  ProficiencyFallbackItem,
  ProficiencySummaryView,
} from "../api/proficiencySummaryApi";
import type { ProficiencySummaryState } from "../useProficiencySummary";
import { SKILL_PRACTICE_ROUTE } from "../proficiencyModel";

const HUB_ROUTE = "/student/learning";

const SKILL_PILL_TONE: Record<string, string> = {
  Grammar: "bg-indigo-50 text-indigo-700",
  Vocabulary: "bg-emerald-50 text-emerald-700",
  Reading: "bg-sky-50 text-sky-700",
  Listening: "bg-amber-50 text-amber-700",
  Speaking: "bg-rose-50 text-rose-700",
  Writing: "bg-purple-50 text-purple-700",
  Pronunciation: "bg-teal-50 text-teal-700",
};

/**
 * Tier 2 — Unified AI Coach Review (Crisp Light Modern / De-boxed Editorial):
 * Clean full-width narrative summary + editorial left-accent quote & quiet 3-column Next Steps strip.
 */
export function ProficiencySummaryCard({
  state,
}: {
  state: ProficiencySummaryState;
}) {
  const { t } = useTranslation();
  const { query, view, writing, retry } = state;
  const [expanded, setExpanded] = useState(false);

  if (query.isLoading)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.loading")}
        className="h-16 animate-pulse rounded-2xl border border-slate-200/60 bg-slate-100/90"
      />
    );
  if (query.isError && !view)
    return (
      <section
        role="alert"
        className="space-y-2 rounded-2xl border border-red-200/80 bg-red-50/70 p-5"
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
  const showFooter = view.status !== "Unavailable" && (!hasWritten || expanded);

  return (
    <section
      aria-labelledby="proficiency-summary"
      data-proficiency-summary={writing ? "Generating" : view.status}
      className={cn(
        "relative overflow-hidden rounded-2xl border border-slate-900/[0.07] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.03)]",
        hasWritten && !expanded
          ? "px-5 py-3.5 sm:px-6"
          : "p-5 sm:p-6 space-y-4",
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
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-brand-800"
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
        <p className="text-sm text-slate-500">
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

      {showFooter && (
        <p className="flex items-start sm:items-center gap-1.5 border-t border-slate-100 pt-3.5 text-xs leading-5 text-slate-400">
          <Info
            size={13}
            strokeWidth={1.75}
            className="mt-0.5 sm:mt-0 shrink-0 text-slate-400"
            aria-hidden
          />
          <span>
            {t("assessments:adaptive.profile.summary.basis", {
              count: view.basis.tests,
              tests: view.basis.tests,
              practice:
                view.basis.speakingSessions +
                view.basis.listeningQuizzes +
                view.basis.dictationGames,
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
      )}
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
  const skillName = (skill: string) =>
    t(`assessments:adaptive.profile.skillNames.${skill}`, {
      defaultValue: skill,
    });
  const priorities = (view.skillBasis ?? []).filter(
    (s) => s.verdict === "NeedsWork",
  );
  const strongest = (view.skillBasis ?? []).filter(
    (s) => s.verdict === "Strong",
  );

  return (
    <div className={cn(expanded ? "space-y-4" : "space-y-0")}>
      {/* Compact 1-line summary bar (always visible): headline + key verdict chips + expand toggle */}
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span
            id="proficiency-summary"
            className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-200/80 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-brand-700"
          >
            <Compass size={11} strokeWidth={2} aria-hidden />
            <span>{t("assessments:adaptive.profile.summary.title")}</span>
          </span>
          <p
            data-review-headline
            className="min-w-0 flex-1 text-sm sm:text-[15px] font-semibold leading-snug text-slate-900"
          >
            {content.headline}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {writing && (
            <span
              role="status"
              className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-800"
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
          {strongest.map((s) => (
            <Chip
              key={`s-${s.skill}`}
              tone="emerald"
              icon={<ThumbsUp size={11} strokeWidth={1.75} aria-hidden />}
            >
              {t("assessments:adaptive.profile.review.strongest", {
                skill: skillName(s.skill),
              })}
            </Chip>
          ))}
          {priorities.map((s) => (
            <Chip
              key={`p-${s.skill}`}
              tone="amber"
              icon={<Wrench size={11} strokeWidth={1.75} aria-hidden />}
            >
              {t("assessments:adaptive.profile.review.priority", {
                skill: skillName(s.skill),
              })}
            </Chip>
          ))}
          <button
            type="button"
            data-summary-toggle
            aria-expanded={expanded}
            onClick={onToggle}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200/90 bg-slate-50/80 px-2.5 py-1 text-xs font-semibold text-brand-700 transition-colors hover:border-brand-300 hover:bg-brand-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35"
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
      </div>

      {/* Detailed Layer (expanded on demand): full AI paragraph, encouragement, and 3 study-method tips */}
      {expanded && (
        <div className="space-y-4 border-t border-slate-100 pt-4">
          <div className="space-y-2.5">
            <p className="text-sm leading-6 text-slate-600">
              {content.overview}
            </p>
            {content.encouragement && (
              <blockquote className="rounded-xl border-l-[3px] border-l-brand-600 bg-slate-50/75 px-4 py-2.5 text-[13px] leading-6 text-slate-600">
                {content.encouragement}
              </blockquote>
            )}
          </div>

          {content.nextSteps.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                <Compass
                  size={13}
                  strokeWidth={1.75}
                  className="text-slate-400"
                  aria-hidden
                />
                {t("assessments:adaptive.profile.summary.nextSteps")}
              </h3>
              <ol
                className={cn(
                  "grid gap-3",
                  content.nextSteps.length === 1
                    ? "grid-cols-1"
                    : content.nextSteps.length === 2
                      ? "md:grid-cols-2"
                      : "md:grid-cols-3",
                )}
              >
                {content.nextSteps.map((step, index) => (
                  <li
                    key={index}
                    className="flex flex-col justify-between rounded-xl border-l-[3px] border-l-slate-200 hover:border-l-brand-600 bg-slate-50/75 p-3.5 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold text-slate-700 shadow-[0_1px_2px_rgb(8,46,79,0.06)] tabular-nums">
                          {index + 1}
                        </span>
                        {step.skill && (
                          <span
                            className={cn(
                              "rounded-md px-2 py-0.5 text-[11px] font-medium",
                              SKILL_PILL_TONE[step.skill] ??
                                "bg-slate-100 text-slate-600",
                            )}
                          >
                            {skillName(step.skill)}
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] leading-6 text-slate-600">
                        {step.text}
                      </p>
                    </div>

                    <div className="mt-auto pt-2.5">
                      <Link
                        to={
                          (step.skill && SKILL_PRACTICE_ROUTE[step.skill]) ||
                          HUB_ROUTE
                        }
                        className="group inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-900 transition-colors"
                      >
                        <span>
                          {t("assessments:adaptive.profile.review.practice")}
                        </span>
                        <ArrowRight
                          size={13}
                          strokeWidth={1.75}
                          className="transition-transform duration-150 group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      </Link>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Chip({
  tone,
  icon,
  children,
}: {
  tone: "emerald" | "amber";
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium",
        tone === "emerald"
          ? "bg-emerald-50 text-emerald-800"
          : "bg-amber-50 text-amber-800",
      )}
    >
      {icon}
      {children}
    </span>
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
    tone: string,
  ) => (
    <div className={cn("space-y-2 rounded-xl border-l-[3px] p-4", tone)}>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
        {icon}
        {title}
      </h3>
      {items.length ? (
        <ul className="space-y-1.5">
          {items.map((item, index) => (
            <li key={index} className="text-sm leading-6 text-slate-600">
              {word(item)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{empty}</p>
      )}
    </div>
  );
  return (
    <div className="space-y-4" data-summary-picks>
      <p className="text-xs leading-5 text-slate-500">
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
            "border-l-emerald-500/80 bg-slate-50/75",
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
            "border-l-amber-400/90 bg-slate-50/75",
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-500">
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
