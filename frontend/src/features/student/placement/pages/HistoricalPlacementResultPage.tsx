import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";

export function HistoricalPlacementResultPage() {
  const { attemptId } = useParams();
  const id = Number(attemptId);
  const { t } = useTranslation();
  const validId = Number.isSafeInteger(id) && id > 0;
  const result = useQuery({
    queryKey: ["placement-history-result", id],
    queryFn: () => adaptivePlacementApi.historicalResult(id),
    enabled: validId,
    retry: 1,
  });
  const skills = useQuery({
    queryKey: ["skill-areas"],
    queryFn: () => lookupsApi.skillAreas(),
    staleTime: 600000,
  });
  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <Link
        className="text-sm font-semibold text-sky-700 hover:underline"
        to="/student/learning-profile#placement"
      >
        {t("assessments:adaptive.back")}
      </Link>
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold text-slate-900">
          {t("assessments:adaptive.historicalLabel")}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {t("assessments:adaptive.historicalHelp")}
        </p>
        {validId && result.isPending && (
          <p className="mt-4" role="status">
            {t("assessments:adaptive.loading")}
          </p>
        )}
        {(result.isError || !Number.isSafeInteger(id) || id <= 0) && (
          <div className="mt-4" role="alert">
            <p>{t("assessments:adaptive.reviewError")}</p>
            <Button
              variant="outline"
              disabled={!validId}
              onClick={() => void result.refetch()}
            >
              {t("assessments:adaptive.retry")}
            </Button>
          </div>
        )}
        {result.data && (
          <div className="mt-5 space-y-4">
            <p className="text-2xl font-bold text-sky-900">
              {formatNumber(result.data.totalScore)} /{" "}
              {formatNumber(result.data.maxScore)}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(result.data.skillScores).map(([key, value]) => {
                const name = skills.data?.find(
                  (skill) => skill.id === Number(key),
                )?.name;
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <h2 className="font-semibold">
                      {name
                        ? t(`assessments:adaptive.skills.${name}`, {
                            defaultValue: name,
                          })
                        : t("assessments:adaptive.noEvidence")}
                    </h2>
                    <p className="mt-2 text-sm text-slate-600">
                      {formatNumber(value.earned)} / {formatNumber(value.max)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
