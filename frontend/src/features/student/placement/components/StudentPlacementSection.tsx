import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { formatNumber } from "@/shared/i18n/formatting";
import { AdaptivePlacementEntry } from "./AdaptivePlacementEntry";
import { useState } from "react";

export function StudentPlacementSection() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const availability = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: user?.role === "Student",
    staleTime: 30000,
    retry: 1,
  });
  const history = useQuery({
    queryKey: ["placement-history", user?.id, page],
    queryFn: () => adaptivePlacementApi.history(user!.id, undefined, page),
    enabled:
      user?.role === "Student" &&
      !!availability.data &&
      availability.data.reason !== "ADAPTIVE_NOT_DEPLOYED" &&
      availability.data.reason !== "CATALOG_SCHEMA_REQUIRED",
    retry: 1,
  });
  return (
    <section id="placement-test-section" className="space-y-4 scroll-mt-6">
      {availability.data && (
        <AdaptivePlacementEntry availability={availability.data} />
      )}
      {!availability.data?.available &&
        !availability.data?.resumeAttemptId &&
        !availability.data?.latestResultAttemptId && (
          <div className="rounded-2xl border border-sky-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-900">
              {t("assessments:adaptive.title")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {t("assessments:adaptive.optionalIntro")}
            </p>
            <p className="mt-3 text-sm text-slate-500" role="status">
              {availability.isPending
                ? t("assessments:adaptive.loading")
                : availability.isError
                  ? t("assessments:adaptive.availabilityError")
                  : t("assessments:adaptive.notOpen")}
            </p>
            {availability.isError && (
              <Button
                variant="outline"
                onClick={() => void availability.refetch()}
              >
                {t("assessments:adaptive.retry")}
              </Button>
            )}
          </div>
        )}
      {history.isError && (
        <div
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm"
          role="alert"
        >
          <p>{t("assessments:adaptive.historyError")}</p>
          <Button variant="outline" onClick={() => void history.refetch()}>
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      )}
      {!!history.data?.totalCount && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="font-semibold text-slate-900">
            {t("assessments:adaptive.historyTitle")}
          </h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {history.data.items.map((row) => (
              <li
                key={row.attemptId}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-800">
                    {formatDateTime(row.testedAt)}
                  </p>
                  <p className="mt-1 text-slate-500">
                    {row.isAdaptive
                      ? row.estimatedCefr
                        ? t("assessments:adaptive.provisionalBand", {
                            level: row.estimatedCefr,
                          })
                        : t("assessments:adaptive.notEnoughEvidence")
                      : t("assessments:adaptive.historicalLabel")}
                    {row.totalScore !== null && row.maxScore !== null && (
                      <>
                        {" "}
                        · {formatNumber(row.totalScore)} /{" "}
                        {formatNumber(row.maxScore)}
                      </>
                    )}
                  </p>
                </div>
                <Link
                  className="font-semibold text-sky-700 hover:underline"
                  to={
                    row.isAdaptive
                      ? `/student/placement/adaptive/${row.attemptId}`
                      : `/student/placement/attempt/${row.attemptId}/result`
                  }
                >
                  {t("assessments:adaptive.viewResult")}
                </Link>
              </li>
            ))}
          </ul>
          {history.data.totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={page === 1 || history.isFetching}
                onClick={() => setPage((value) => value - 1)}
              >
                {t("assessments:adaptive.previousPage")}
              </Button>
              <span className="text-sm text-slate-500">
                {formatNumber(page)} / {formatNumber(history.data.totalPages)}
              </span>
              <Button
                variant="outline"
                disabled={!history.data.hasNextPage || history.isFetching}
                onClick={() => setPage((value) => value + 1)}
              >
                {t("assessments:adaptive.nextPage")}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
