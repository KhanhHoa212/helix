import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Compass,
  RefreshCw,
  Sparkles,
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

/** Where to practise a skill from a next step. */
const PRACTICE_ROUTE: Record<string, string> = {
  Listening: "/student/dictation-practice",
  Speaking: "/student/ai-practice",
  Pronunciation: "/student/ai-practice",
};
const HUB_ROUTE = "/student/learning";

/**
 * The overall review on the proficiency profile: one headline, a tutor's summary, the skill to prioritise and the next steps. The
 * assessment of each skill sits in that skill's card below. While a review is written, when writing failed or when there is none, the
 * system's own picks from the same evidence are shown instead.
 */
export function ProficiencySummaryCard({
  state,
}: {
  state: ProficiencySummaryState;
}) {
  const { t } = useTranslation();
  const { query, view, writing, retry } = state;

  if (query.isLoading)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.loading")}
        className="h-40 animate-pulse rounded-[24px] border border-slate-200/60 bg-slate-100"
      />
    );
  if (query.isError && !view)
    return (
      <section
        role="alert"
        className="space-y-2 rounded-[24px] border border-red-200 bg-red-50/70 p-5"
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

  return (
    <section
      aria-labelledby="proficiency-summary"
      data-proficiency-summary={writing ? "Generating" : view.status}
      className="relative overflow-hidden rounded-[24px] border border-[var(--blue-100)] bg-gradient-to-br from-white via-white to-brand-50/40 p-5 sm:p-7 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="proficiency-summary"
          className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-800"
        >
          <Sparkles size={15} className="text-brand-600" aria-hidden />
          <span>{t("assessments:adaptive.profile.summary.title")}</span>
        </h2>
        {writing && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800"
          >
            <RefreshCw size={12} className="animate-spin" aria-hidden />
            {t("assessments:adaptive.profile.summary.writing")}
          </span>
        )}
      </div>

      {view.status === "Unavailable" ? (
        <p className="text-sm text-slate-500">
          {t("assessments:adaptive.profile.summary.unavailable")}
        </p>
      ) : view.content ? (
        <Written view={view} />
      ) : (
        <Picks
          view={view}
          failed={view.status === "Failed" && !writing}
          writing={writing}
          onRetry={retry}
        />
      )}

      {view.status !== "Unavailable" && (
        <p className="border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-500">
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
        </p>
      )}
    </section>
  );
}

function Written({ view }: { view: ProficiencySummaryView }) {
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
    <div className="space-y-5">
      <div className="space-y-2.5">
        <p
          data-review-headline
          className="text-lg sm:text-xl font-bold leading-snug text-slate-900"
        >
          {content.headline}
        </p>
        <p className="max-w-4xl text-sm leading-6 text-slate-600">
          {content.overview}
        </p>
        {(strongest.length > 0 || priorities.length > 0) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {strongest.map((s) => (
              <Chip
                key={`s-${s.skill}`}
                tone="emerald"
                icon={<ThumbsUp size={12} aria-hidden />}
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
                icon={<Wrench size={12} aria-hidden />}
              >
                {t("assessments:adaptive.profile.review.priority", {
                  skill: skillName(s.skill),
                })}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {content.nextSteps.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-slate-100 bg-white/80 p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Compass size={14} className="text-brand-600" aria-hidden />
            {t("assessments:adaptive.profile.summary.nextSteps")}
          </h3>
          <ol className="space-y-2">
            {content.nextSteps.map((step, index) => (
              <li
                key={index}
                className="flex flex-wrap items-start gap-x-3 gap-y-1.5 sm:flex-nowrap"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm leading-6 text-slate-700">
                    {step.text}
                  </p>
                  {step.skill && (
                    <span className="text-[11px] font-semibold text-slate-500">
                      {skillName(step.skill)}
                    </span>
                  )}
                </div>
                <Link
                  to={(step.skill && PRACTICE_ROUTE[step.skill]) || HUB_ROUTE}
                  className="ml-9 inline-flex shrink-0 items-center gap-1 rounded-lg border border-brand-200 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 sm:ml-0"
                >
                  {t("assessments:adaptive.profile.review.practice")}
                  <ArrowRight size={12} aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}

      {content.encouragement && (
        <p className="text-sm italic leading-6 text-slate-600">
          {content.encouragement}
        </p>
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
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        tone === "emerald"
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-amber-200 bg-amber-50 text-amber-800",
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
    <div className={cn("space-y-2 rounded-2xl border p-4", tone)}>
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        {icon}
        {title}
      </h3>
      {items.length ? (
        <ul className="space-y-1.5">
          {items.map((item, index) => (
            <li key={index} className="text-sm leading-6 text-slate-700">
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
        <div className="grid gap-4 md:grid-cols-2">
          {list(
            t("assessments:adaptive.profile.summary.strengths"),
            <ThumbsUp size={15} className="text-emerald-600" aria-hidden />,
            strengths,
            t("assessments:adaptive.profile.summary.noStrengths"),
            "border-emerald-100 bg-emerald-50/40",
          )}
          {list(
            t("assessments:adaptive.profile.summary.improvements"),
            <Wrench size={15} className="text-amber-600" aria-hidden />,
            improvements,
            t("assessments:adaptive.profile.summary.noImprovements"),
            "border-amber-100 bg-amber-50/40",
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {t("assessments:adaptive.profile.summary.noPicks")}
        </p>
      )}
      {failed && (
        <Button variant="outline" className="gap-1.5" onClick={onRetry}>
          <RefreshCw size={13} aria-hidden />
          {t("assessments:adaptive.profile.summary.retry")}
        </Button>
      )}
    </div>
  );
}
