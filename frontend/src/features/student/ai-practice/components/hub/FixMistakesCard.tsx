import { ArrowRight, Target } from "lucide-react";
import type { ReviewTopic } from "@/features/student/learning-snapshot/types";
import { reviewCountsText } from "@/features/student/self-study/reviewTopic";
import { useTranslation } from "@/shared/i18n";

export interface FixMistakesCardProps {
  /** The snapshot's topics that need review, highest priority first. */
  topics: ReviewTopic[];
  /** A set is being started: the rows wait. */
  busy?: boolean;
  onOpen: (topic: ReviewTopic) => void;
}

/**
 * "Fix your mistakes": the topics the student keeps getting wrong, by name and with the numbers behind them. It shows the topics
 * that came up during the day too, since today's plan stays as it was made. Each row opens the mistake review with that topic
 * first or a self-study set of it. The rows are quiet: the Hub keeps a single filled button, on today's step.
 */
export function FixMistakesCard({
  topics,
  busy,
  onOpen,
}: FixMistakesCardProps) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  if (topics.length === 0) return null;

  return (
    <section
      data-hub-review-topics
      aria-labelledby="hub-fix-mistakes-title"
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <div className="flex items-start gap-3 px-4 pb-3 pt-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--hub-amber-soft)] text-[var(--hub-amber)]">
          <Target size={14} aria-hidden />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h2
            id="hub-fix-mistakes-title"
            className="text-sm font-bold tracking-tight text-ink"
          >
            {t("studentHome:hub.fixMistakesTitle")}
          </h2>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t("studentHome:hub.fixMistakesSubtitle")}
          </p>
        </div>
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {topics.map((topic) => {
          const counts = reviewCountsText(topic, t);
          return (
            <li key={topic.code}>
              <button
                type="button"
                data-hub-review-topic={topic.code}
                data-opens={topic.opens}
                disabled={busy}
                onClick={() => onOpen(topic)}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-wait disabled:opacity-70"
              >
                <span className="min-w-0 space-y-0.5">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {isVi ? topic.nameVi : topic.nameEn}
                  </span>
                  {counts && (
                    <span className="block text-xs leading-relaxed text-ink-muted">
                      {counts}
                    </span>
                  )}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--hub-brand-ink)]">
                  <span>{t("studentHome:hub.start")}</span>
                  <ArrowRight
                    size={12}
                    className="transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
