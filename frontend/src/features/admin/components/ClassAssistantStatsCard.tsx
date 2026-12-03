import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { Section } from "@/components/ui";
import { classAssistantApi } from "@/features/class-assistant/api/classAssistantApi";
import { classAssistantKeys } from "@/features/class-assistant/api/classAssistantKeys";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";

const DAYS = 30;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="rounded-md border border-line bg-white px-4 py-3"
      role="listitem"
    >
      <div className="text-xs font-semibold text-ink-muted">{label}</div>
      <div className="mt-1.5 text-2xl font-extrabold leading-none text-brand-900">
        {value}
      </div>
    </div>
  );
}

/** Admin-only totals of the class assistant. Counts only: never any conversation content. */
export default function ClassAssistantStatsCard() {
  const { t } = useTranslation("classAssistant");
  const stats = useQuery({
    queryKey: classAssistantKeys.stats(DAYS),
    queryFn: ({ signal }) => classAssistantApi.getStats(DAYS, { signal }),
  });
  const empty = t("stats.noValue");

  return (
    <Section
      title={t("stats.title", { days: DAYS })}
      actions={
        <Link
          to="/admin/ai-assistant"
          className="text-sm font-semibold text-brand-700 underline-offset-2 hover:text-brand-900 hover:underline"
        >
          {t("stats.viewReport")}
        </Link>
      }
    >
      {stats.isPending ? (
        <SkeletonState rows={2} />
      ) : stats.isError ? (
        <ErrorState
          error={normalizeApiError(stats.error)}
          onRetry={() => void stats.refetch()}
        />
      ) : (
        <div
          className="grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1"
          role="list"
        >
          <Tile
            label={t("stats.conversations")}
            value={formatNumber(stats.data.conversations)}
          />
          <Tile
            label={t("stats.programsCreated")}
            value={formatNumber(stats.data.programsCreated)}
          />
          <Tile
            label={t("stats.coursesCreated")}
            value={formatNumber(stats.data.coursesCreated)}
          />
          <Tile
            label={t("stats.classesCreated")}
            value={formatNumber(stats.data.classesCreated)}
          />
          <Tile
            label={t("stats.completionRate")}
            value={formatPercent(stats.data.completionRate)}
          />
          <Tile
            label={t("stats.averageResponse")}
            value={
              stats.data.averageResponseSeconds === null
                ? empty
                : t("stats.seconds", {
                    value: formatNumber(stats.data.averageResponseSeconds, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }),
                  })
            }
          />
          <Tile
            label={t("stats.aiErrors")}
            value={formatNumber(stats.data.aiErrors)}
          />
          <Tile
            label={t("stats.tokens")}
            value={`${formatNumber(stats.data.inputTokens)} / ${formatNumber(stats.data.outputTokens)}`}
          />
          <Tile
            label={t("stats.positiveRate")}
            value={
              stats.data.positiveRate === null
                ? empty
                : formatPercent(stats.data.positiveRate)
            }
          />
        </div>
      )}
    </Section>
  );
}
