import { CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Section } from "@/components/ui";
import type { AiFeatureSummary } from "@/features/admin/types/aiReports";
import {
  featureReportPath,
  isListedFeature,
} from "@/features/admin/utils/aiFeatures";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { errorCodeLabel } from "./errorCodes";
import type { LooseT } from "./reportShared";

/** Features that failed in the last 24 hours, latest failure first (the server supplies every number). */
export default function AiRecentFailures({
  features,
}: {
  features: AiFeatureSummary[];
}) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  const failing = features
    .filter((row) => row.recent.failed > 0 && isListedFeature(row.feature))
    .map((row, index) => ({
      row,
      index,
      at: row.recent.lastFailedAt ? Date.parse(row.recent.lastFailedAt) : 0,
    }))
    .sort((a, b) => b.at - a.at || a.index - b.index);

  if (failing.length === 0)
    return (
      <p className="mb-6 mt-0 flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-5 py-3 text-sm text-ink">
        <CheckCircle2
          className="size-4 shrink-0 text-emerald-700"
          aria-hidden="true"
        />
        {t("aiReports.recent.none")}
      </p>
    );

  return (
    <Section title={t("aiReports.recent.title")}>
      <ul className="m-0 list-none divide-y divide-line p-0">
        {failing.map(({ row }) => (
          <li
            key={row.feature}
            className="grid grid-cols-[minmax(0,14rem)_8rem_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3 text-xs max-md:flex max-md:flex-wrap max-md:gap-y-1.5"
          >
            <Link
              to={featureReportPath(row.feature)}
              className="font-bold text-ink hover:text-brand-800"
            >
              {tr(`aiReports.features.${row.feature}.name`)}
            </Link>
            <span className="font-semibold text-ink">
              {t("aiReports.recent.failedOf", {
                failed: row.recent.failed,
                operations: row.recent.operations,
              })}
            </span>
            {row.recent.topErrorCode ? (
              <span>
                <Badge tone="warning">
                  {errorCodeLabel(row.recent.topErrorCode, tr)}
                </Badge>
              </span>
            ) : (
              <span />
            )}
            {row.recent.lastFailedAt ? (
              <span className="whitespace-nowrap text-right text-ink-muted">
                {t("aiReports.recent.lastFailure", {
                  date: formatDateTime(
                    row.recent.lastFailedAt,
                    "HH:mm - DD/MM/YYYY",
                  ),
                })}
              </span>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
