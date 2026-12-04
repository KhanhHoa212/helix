import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Bot, ChevronRight, Target, ThumbsUp } from "lucide-react";
import { LoadFailed } from "@/features/admin/components/monitoring/LoadFailed";
import { MetricBlock, type Metric } from "@/features/admin/components/monitoring/MetricBlock";
import { classAssistantApi } from "@/features/class-assistant/api/classAssistantApi";
import { classAssistantKeys } from "@/features/class-assistant/api/classAssistantKeys";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";

const DAYS = 30;
const REPORT_PATH = "/admin/ai-reports/academic-assistant";

/**
 * Admin overview strip for the class assistant over the last 30 days; every tile opens the full report in the
 * AI reports area. Counts only: never any conversation content.
 */
export default function ClassAssistantStatsCard() {
  const { t } = useTranslation("classAssistant");
  const navigate = useNavigate();
  const stats = useQuery({
    queryKey: classAssistantKeys.stats(DAYS),
    queryFn: ({ signal }) => classAssistantApi.getStats(DAYS, { signal }),
  });
  const data = stats.data;
  const open = () => navigate(REPORT_PATH);
  const empty = t("stats.noValue");

  const items: Metric[] = [
    {
      label: t("stats.conversations"),
      icon: Bot,
      value: data ? formatNumber(data.conversations) : null,
      note: data
        ? t("stats.createdBreakdown", {
            programs: formatNumber(data.programsCreated),
            courses: formatNumber(data.coursesCreated),
            classes: formatNumber(data.classesCreated),
          })
        : undefined,
      onClick: open,
    },
    {
      label: t("report.quality.completion"),
      icon: Target,
      value: data ? formatPercent(data.completionRate) : null,
      note: data
        ? t("stats.averageResponseNote", {
            value:
              data.averageResponseSeconds === null
                ? empty
                : t("stats.seconds", {
                    value: formatNumber(data.averageResponseSeconds, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }),
                  }),
          })
        : undefined,
      onClick: open,
    },
    {
      label: t("report.quality.errors"),
      icon: AlertTriangle,
      iconTone: data && data.aiErrors > 0 ? "warning" : "success",
      value: data ? formatNumber(data.aiErrors) : null,
      note: data
        ? data.aiErrors > 0
          ? t("stats.errorsAction")
          : t("stats.errorsNone")
        : undefined,
      noteTone: data && data.aiErrors > 0 ? "brand" : "success",
      onClick: open,
    },
    {
      label: t("report.quality.satisfaction"),
      icon: ThumbsUp,
      value: data
        ? data.positiveRate === null
          ? empty
          : formatPercent(data.positiveRate)
        : null,
      note: data
        ? t("stats.tokensNote", {
            input: formatNumber(data.inputTokens),
            output: formatNumber(data.outputTokens),
          })
        : undefined,
      onClick: open,
    },
  ];

  return (
    <section aria-labelledby="assistant-stats-title" className="grid min-w-0 gap-2.5">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <h2 id="assistant-stats-title" className="text-base font-semibold text-ink">
          {t("stats.title", { days: DAYS })}
        </h2>
        <Link
          to={REPORT_PATH}
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 underline-offset-2 hover:text-brand-900 hover:underline"
        >
          {t("stats.viewReport")}
          <ChevronRight size={15} aria-hidden="true" />
        </Link>
      </div>
      {stats.isError ? (
        <LoadFailed
          title={t("stats.loadError")}
          retrying={stats.isFetching}
          onRetry={() => void stats.refetch()}
          className="rounded-[22px] border border-[var(--blue-100)] bg-white/95 px-4 py-3.5 sm:px-5"
        />
      ) : (
        <MetricBlock items={items} />
      )}
    </section>
  );
}
