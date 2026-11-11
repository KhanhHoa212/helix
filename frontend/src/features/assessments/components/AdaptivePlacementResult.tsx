import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { formatDateTime } from "@/shared/utils/date";
import type { AdaptiveResult } from "../api/adaptivePlacementApi";

export function AdaptivePlacementResult({
  result,
}: {
  result: AdaptiveResult;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5" data-adaptive-result={result.attemptId}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {t("assessments:adaptive.resultTitle")}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {formatDateTime(result.completedAt)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium text-slate-500">
            {t("assessments:adaptive.rawScore")}
          </p>
          <strong className="text-2xl text-sky-900">
            {result.earned !== null && result.maximum !== null
              ? `${formatNumber(result.earned)} / ${formatNumber(result.maximum)}`
              : "—"}
          </strong>
        </div>
      </div>
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950">
        <p className="font-semibold">
          {result.estimatedCefr
            ? t("assessments:adaptive.provisionalBand", {
                level: result.estimatedCefr,
              })
            : t("assessments:adaptive.notEnoughEvidence")}
        </p>
        <p>{t("assessments:adaptive.resultLimit")}</p>
        {!!result.repeatedItems && (
          <p className="mt-2">
            {t("assessments:adaptive.repeatedHelp", {
              count: result.repeatedItems,
            })}
          </p>
        )}
        <p className="mt-2 text-sky-800">
          {t(`assessments:adaptive.reasons.${result.completionReason}`, {
            defaultValue: t("assessments:adaptive.finished"),
          })}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {result.skills.map((skill) => (
          <section
            key={skill.skillCode}
            className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <h3 className="font-semibold text-slate-900">
                {t(`assessments:adaptive.skills.${skill.skillCode}`)}
              </h3>
              <span className="text-sm tabular-nums text-slate-600">
                {skill.maximum > 0
                  ? `${formatNumber(skill.earned)} / ${formatNumber(skill.maximum)}`
                  : t("assessments:adaptive.noEvidence")}
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {t("assessments:adaptive.evidenceCount", { count: skill.count })}
            </p>
            {skill.supportedQuestionLevel && (
              <p className="mt-2 text-sm text-sky-800">
                {t("assessments:adaptive.supportedBand", {
                  level: skill.supportedQuestionLevel,
                })}
              </p>
            )}
            <div className="mt-3 space-y-1">
              {skill.bands.map((band) => (
                <div
                  key={band.level}
                  className="flex justify-between gap-3 text-xs leading-5 text-slate-600"
                >
                  <span>
                    {band.level} ·{" "}
                    {t("assessments:adaptive.evidenceCount", {
                      count: band.count,
                    })}
                  </span>
                  <span className="tabular-nums">
                    {formatPercentageValue((100 * band.earned) / band.maximum)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="text-xs leading-5 text-slate-500">
        {t("assessments:adaptive.scoreLimit")}
      </p>
    </div>
  );
}
