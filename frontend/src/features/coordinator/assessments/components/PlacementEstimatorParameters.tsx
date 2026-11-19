import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";

// The settings of the probability measurement, in the order a Coordinator reads them: how a right answer is modelled, then what ends the
// test, then how a question seen before is treated. The names match PlacementEstimatorSettings on the backend.
const PARAMETERS = [
  "guess",
  "slope",
  "offset",
  "slip",
  "priorSd",
  "stopSd",
  "finalSd",
  "seenSetWeight",
  "repeatAnswerWeight",
] as const;

/**
 * The parameters the published probability measurement runs with, for reference only. The system sets them so that results stay comparable
 * between tests; nothing on this screen edits them.
 */
export function PlacementEstimatorParameters({
  estimator,
}: {
  estimator: Record<string, number>;
}) {
  const { t } = useTranslation();
  const shown = PARAMETERS.filter((key) => Number.isFinite(estimator[key]));
  if (shown.length === 0) return null;
  return (
    <details
      data-estimator-parameters
      className="rounded-xl border border-slate-200 bg-white p-4 text-sm"
    >
      <summary className="cursor-pointer font-medium text-slate-800">
        {t("assessments:adaptive.estimatorTitle")}
      </summary>
      <p className="mt-2 text-xs leading-5 text-slate-500">
        {t("assessments:adaptive.estimatorHelp")}
      </p>
      <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {shown.map((key) => (
          <div key={key} className="min-w-0" data-estimator-parameter={key}>
            <dt className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-slate-700">
                {t(`assessments:adaptive.estimatorFields.${key}.label`)}
              </span>
              <span className="tabular-nums font-semibold text-slate-900">
                {formatNumber(estimator[key], { maximumFractionDigits: 3 })}
              </span>
            </dt>
            <dd className="mt-0.5 text-xs leading-5 text-slate-500">
              {t(`assessments:adaptive.estimatorFields.${key}.help`)}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
