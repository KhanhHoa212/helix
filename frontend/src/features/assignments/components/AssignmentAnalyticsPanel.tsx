import { useState } from "react";
import { Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";

export function AssignmentAnalyticsPanel({
  assignmentId,
  revision,
}: {
  assignmentId: number;
  revision: number;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const resource = useApiResource(
    (signal) => assignmentsApi.analytics(assignmentId, { signal }),
    [assignmentId, revision],
    { enabled: open },
  );
  const data = resource.data;
  return (
    <section
      aria-label={t("mentor:assignmentStatistics")}
      className="border-b border-line p-4 sm:p-5"
    >
      <Button
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t("mentor:assignmentStatistics")}
      </Button>
      {open && (
        <div className="mt-4 space-y-4">
          <p className="text-sm leading-6 text-ink-muted">
            {t("mentor:analyticsBasis")}
          </p>
          {resource.loading ? (
            <SkeletonState />
          ) : resource.error ? (
            <ErrorState error={resource.error} onRetry={resource.reload} />
          ) : (
            data && (
              <>
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                  {(
                    [
                      ["analyticsParticipants", data.participants],
                      ["analyticsSubmitted", data.submitted],
                      ["analyticsMissing", data.missing],
                      ["analyticsPending", data.pendingGrading],
                      ["analyticsGraded", data.gradedNotReturned],
                      ["analyticsReturned", data.returned],
                    ] as const
                  ).map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-xl border border-line bg-surface p-3"
                    >
                      <dt className="text-xs text-ink-muted">
                        {t(`mentor:${label}`)}
                      </dt>
                      <dd className="mt-1 text-xl font-semibold tabular-nums text-ink">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm text-ink">
                  {t("mentor:analyticsScores", {
                    count: data.scored,
                    average: data.averageScore ?? "—",
                    min: data.lowestScore ?? "—",
                    max: data.highestScore ?? "—",
                    total: data.maxScore,
                  })}
                </p>
                <h3 className="text-sm font-semibold text-ink">
                  {t("mentor:scoreDistribution")}
                </h3>
                <p className="text-xs text-ink-muted">
                  {t("mentor:scoreBandHint")}
                </p>
                <ol className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                  {data.distribution.map((b) => (
                    <li
                      key={b.fromPercent}
                      className="flex items-center gap-3 text-xs text-ink-muted"
                    >
                      <span className="w-20 shrink-0 tabular-nums">
                        {b.fromPercent}–{b.toPercent}%
                      </span>
                      <progress
                        className="h-2 min-w-0 flex-1 appearance-none overflow-hidden rounded-full bg-surface-muted [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brand-600 [&::-moz-progress-bar]:bg-brand-600"
                        aria-label={`${b.fromPercent}–${b.toPercent}%`}
                        value={b.count}
                        max={Math.max(
                          1,
                          ...data.distribution.map((x) => x.count),
                        )}
                      />
                      <span className="w-6 text-right tabular-nums text-ink">
                        {b.count}
                      </span>
                    </li>
                  ))}
                </ol>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
