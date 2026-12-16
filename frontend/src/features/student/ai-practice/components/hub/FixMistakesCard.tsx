import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, RotateCcw } from "lucide-react";
import type { ReviewTopic } from "@/features/student/learning-snapshot/types";
import { SKILL_VISUALS } from "@/features/student/proficiency/components/skillVisuals";
import { reviewCountsText } from "@/features/student/self-study/reviewTopic";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

const DEFAULT_VISIBLE_TOPICS = 3;

export interface FixMistakesCardProps {
  /** The snapshot's topics that need review, highest priority first. */
  topics: ReviewTopic[];
  /**
   * Recorded speaking mistakes still open. When some are open but no row opens the mistake review, the header links to it,
   * without the number: it counts every open mistake (one made once, an old one), not the rows, and a review does not lower it
   * the same day.
   */
  openMistakeCount?: number;
  /** A set is being started: the rows wait. */
  busy?: boolean;
  onOpen: (topic: ReviewTopic) => void;
}

/**
 * Quiet, editorial "Fix your mistakes" list:
 * Uses clean numbered ranks and inline skill context (zero repeated pastel icon boxes or badges),
 * capped to 3 topics by default with an expand toggle.
 */
export function FixMistakesCard({
  topics,
  openMistakeCount = 0,
  busy,
  onOpen,
}: FixMistakesCardProps) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const [expanded, setExpanded] = useState(false);

  if (topics.length === 0) return null;

  const hasMore = topics.length > DEFAULT_VISIBLE_TOPICS;
  const visibleTopics =
    expanded || !hasMore ? topics : topics.slice(0, DEFAULT_VISIBLE_TOPICS);
  const hiddenCount = topics.length - visibleTopics.length;
  // A row of speaking mistakes opens the same review with its topic first, so the header link would only repeat it.
  const showReviewAll =
    openMistakeCount > 0 &&
    !topics.some((topic) => topic.opens === "mistake-review");

  return (
    <section
      data-hub-review-topics
      aria-labelledby="hub-fix-mistakes-title"
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-line px-5 py-3.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <h2
              id="hub-fix-mistakes-title"
              className="text-sm font-bold tracking-tight text-ink"
            >
              {t("studentHome:hub.fixMistakesTitle")}
            </h2>
            <span className="inline-flex items-center rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-muted">
              {topics.length}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t("studentHome:hub.fixMistakesSubtitle")}
          </p>
        </div>

        {showReviewAll && (
          <Link
            to="/student/self-study?review=1"
            data-hub-mistakes
            className="group inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw size={11} strokeWidth={2.25} aria-hidden />
            <span>{t("selfStudy:reviewMistakes")}</span>
            <ArrowRight
              size={11}
              className="transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        )}
      </div>

      <ul className="divide-y divide-line">
        {visibleTopics.map((topic, index) => {
          const counts = reviewCountsText(topic, t);
          const skillColor = SKILL_VISUALS[topic.skill]?.iconColor ?? "text-ink-muted";
          const skillName = t(
            `assessments:adaptive.profile.skillNames.${topic.skill}`,
            { defaultValue: topic.skill },
          );
          return (
            <li key={topic.code}>
              <button
                type="button"
                data-hub-review-topic={topic.code}
                data-opens={topic.opens}
                disabled={busy}
                onClick={() => onOpen(topic)}
                className="group flex w-full cursor-pointer items-center gap-3.5 px-5 py-3 text-left transition-colors hover:bg-surface-muted/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-wait disabled:opacity-70"
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums",
                    index === 0
                      ? "bg-amber-50 text-amber-800"
                      : "bg-surface-muted/70 text-ink-subtle",
                  )}
                >
                  {index + 1}
                </span>

                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block text-sm font-semibold leading-snug text-ink transition-colors group-hover:text-brand-700">
                    {isVi ? topic.nameVi : topic.nameEn}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-1.5 text-xs leading-relaxed text-ink-muted">
                    <span className={cn("font-medium", skillColor)}>
                      {skillName}
                    </span>
                    {counts && (
                      <>
                        <span aria-hidden className="text-ink-subtle">
                          ·
                        </span>
                        <span>{counts}</span>
                      </>
                    )}
                  </span>
                </span>

                <ArrowRight
                  size={15}
                  strokeWidth={2}
                  aria-hidden
                  className="shrink-0 text-ink-subtle transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-brand-700"
                />
              </button>
            </li>
          );
        })}
      </ul>

      {hasMore && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-line bg-surface-muted/30 px-5 py-2.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span>
            {expanded
              ? t("studentHome:hub.fixMistakesLess")
              : t("studentHome:hub.fixMistakesMore", { count: hiddenCount })}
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
      )}
    </section>
  );
}
