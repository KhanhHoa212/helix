import { useSearchParams } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { Button } from "@/components/ui";
export function MonitoringViewFilters({
  view,
  counts,
  resultCount,
}: {
  view: string;
  counts?: Record<string, number>;
  resultCount?: number;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const problems =
    view === "operations"
      ? [
          "MissingSetup",
          "InProgressMissingSetup",
          "UpcomingMissingSetup",
          "MissingMentor",
          "MissingPeriod",
          "NoSessions",
          "Full",
          "StatusReview",
          "PastEnd",
          "InProgress",
          "Upcoming",
        ]
      : view === "students"
        ? ["Attention", "Absent", "Unrecorded", "MissingWork", "NoEvidence"]
        : ["Absent", "Unrecorded", "MissingWork"];
  const change = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("page");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  return (
    <section
      className="flex flex-wrap items-center gap-2 border-t border-line pt-3"
      aria-label={t("monitoring:resultFilters")}
    >
      <span
        className="text-xs font-semibold text-brand-950"
        title={t("monitoring:facetScope")}
      >
        {t(
          view === "students"
            ? "monitoring:enrollmentFilters"
            : "monitoring:classFilters",
        )}
      </span>
      <button
        type="button"
        onClick={() => change("problem", "")}
        aria-pressed={!params.get("problem") || params.get("problem") === "All"}
        className={`${view === "operations" ? "hidden" : "hidden sm:block"} rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-brand-800`}
      >
        {t("monitoring:allProblems")}
        {counts?.All !== undefined && ` (${formatNumber(counts.All)})`}
      </button>
      <select
        aria-label={t("monitoring:problemFilter")}
        value={params.get("problem") ?? "All"}
        onChange={(e) =>
          change("problem", e.target.value === "All" ? "" : e.target.value)
        }
        className={`h-9 min-w-0 max-w-full rounded-lg border border-line bg-white px-2 text-xs ${view === "operations" ? "" : "flex-1 sm:hidden"}`}
      >
        <option value="All">
          {t("monitoring:allProblems")}
          {counts?.All !== undefined && ` (${formatNumber(counts.All)})`}
        </option>
        {problems.map((problem) => (
          <option key={problem} value={problem}>
            {t(
              `monitoring:problems.${problem as "Absent" | "Unrecorded" | "MissingWork" | "NoEvidence" | "MissingMentor" | "MissingPeriod" | "NoSessions" | "Full" | "InProgressMissingSetup" | "UpcomingMissingSetup" | "StatusReview" | "PastEnd" | "MissingSetup" | "InProgress" | "Upcoming" | "InProgress" | "Upcoming"}`,
            )}
            {counts?.[problem] !== undefined &&
              ` (${formatNumber(counts[problem])})`}
          </option>
        ))}
      </select>
      <div
        className="hidden max-w-full flex-wrap gap-1 sm:flex"
        aria-label={t("monitoring:problemFilter")}
      >
        {problems
          .filter(
            (problem) =>
              view !== "operations" ||
              (["MissingSetup", "StatusReview"].includes(problem) &&
                ((counts?.[problem] ?? 0) > 0 ||
                  params.get("problem") === problem)),
          )
          .map((problem) => (
            <button
              key={problem}
              type="button"
              aria-pressed={params.get("problem") === problem}
              className={`rounded-full border px-3 py-1.5 text-xs ${params.get("problem") === problem ? "border-brand-500 bg-brand-50 text-brand-900" : "border-line text-ink-muted"}`}
              onClick={() =>
                change(
                  "problem",
                  params.get("problem") === problem ? "" : problem,
                )
              }
            >
              {t(
                `monitoring:problems.${problem as "Absent" | "Unrecorded" | "MissingWork" | "NoEvidence" | "MissingMentor" | "MissingPeriod" | "NoSessions" | "Full" | "InProgressMissingSetup" | "UpcomingMissingSetup" | "StatusReview" | "PastEnd" | "MissingSetup" | "InProgress" | "Upcoming" | "InProgress" | "Upcoming"}`,
              )}
              {counts?.[problem] !== undefined &&
                ` (${formatNumber(counts[problem])})`}
            </button>
          ))}
      </div>
      {counts?.All !== undefined && resultCount !== undefined && (
        <p className="w-full text-xs text-ink-muted">
          {t(
            view === "students"
              ? "monitoring:matchingEnrollmentsCount"
              : "monitoring:matchingClassesCount",
            { count: resultCount, total: counts.All },
          )}
        </p>
      )}
      {view === "learning" && (counts?.UnrecordedOpportunities ?? 0) > 0 && (
        <p className="w-full text-xs text-amber-800">
          {t("monitoring:unrecordedFinding", {
            count: counts!.UnrecordedOpportunities,
            classes: counts!.Unrecorded,
          })}
        </p>
      )}
      {view === "operations" && (
        <label className="ml-auto flex max-w-full items-center gap-2 text-xs">
          {t("monitoring:sortResults")}
          <select
            className="h-9 min-w-0 max-w-full rounded-lg border border-line bg-white px-2"
            value={params.get("sort") ?? "priority"}
            onChange={(e) => change("sort", e.target.value)}
          >
            <option value="priority">{t("monitoring:sort.priority")}</option>
            <option value="name">{t("monitoring:sort.className")}</option>
          </select>
        </label>
      )}
      {view === "students" && (
        <>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              change("search", String(data.get("search") ?? "").trim());
            }}
          >
            <input
              key={params.get("search") ?? ""}
              name="search"
              aria-label={t("monitoring:searchStudent")}
              defaultValue={params.get("search") ?? ""}
              maxLength={200}
              placeholder={t("monitoring:searchStudent")}
              className="h-9 min-w-0 rounded-lg border border-line px-3 text-xs"
            />
            <Button type="submit" variant="outline" size="sm">
              {t("common:actions.search")}
            </Button>
          </form>
          <label className="text-xs">
            {t("monitoring:sortResults")}
            <select
              className="ml-2 h-9 rounded-lg border border-line bg-white px-2 text-xs"
              value={params.get("sort") ?? "absence"}
              onChange={(e) => change("sort", e.target.value)}
            >
              {(["absence", "missing", "unrecorded", "name"] as const).map(
                (sort) => (
                  <option key={sort} value={sort}>
                    {t(`monitoring:sort.${sort}`)}
                  </option>
                ),
              )}
            </select>
          </label>
        </>
      )}
      {(params.has("search") || params.has("problem")) && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            setParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.delete("search");
                next.delete("problem");
                next.delete("page");
                return next;
              },
              { replace: true },
            )
          }
        >
          {t("monitoring:clearResultFilters")}
        </Button>
      )}
    </section>
  );
}
