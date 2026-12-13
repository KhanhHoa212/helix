import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Info, Layers, RotateCcw, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { formatUiMessage, normalizeUiError } from "@/shared/i18n/message";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";
import {
  CoordinatorSelectDropdown,
  type DropdownOption,
} from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";
import { assessmentAdminApi } from "../api/assessmentAdminApi";
import {
  isResultNumber,
  parsePlacementSkills,
  RESULT_SKILLS,
  type PlacementSkillScore,
} from "../placementResultsModel";
import type { PlacementOverviewRow, PlacementProgressStatus } from "../types";
import { catalogSkillIcon } from "../components/SkillBadge";
import { PlacementResultDrawer } from "../components/PlacementResultDrawer";
import {
  CEFR_ORDER,
  cefrBadgeClass,
  cefrBarClass,
  cefrRank,
} from "../components/placementCefr";

type ResultView = "HasResult" | "All" | PlacementProgressStatus;
const PAGE_SIZE = 20;

/** Four tiny bars, one per skill. The numbers live in the tooltip and the drawer. */
function SkillBars({ scores }: { scores: PlacementSkillScore[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-4">
      {RESULT_SKILLS.map((code) => {
        const score = scores.find((s) => s.code === code);
        const Icon = catalogSkillIcon(code);
        const label = t(`assessments:catalog.shortSkillName.${code}`);
        const title =
          score?.percent != null
            ? `${label} ${formatPercentageValue(score.percent)} (${formatNumber(score.earned!)}/${formatNumber(score.max!)})`
            : `${label}: ${t("assessments:resultsView.notAssessed")}`;
        return (
          <span
            key={code}
            title={title}
            aria-label={title}
            role="img"
            className="flex items-center gap-1"
          >
            <Icon className="size-3 text-ink-subtle" aria-hidden="true" />
            <span className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-100">
              {score?.percent != null && (
                <span
                  className={cn(
                    "block h-full rounded-full",
                    score.percent >= 60
                      ? "bg-emerald-500"
                      : score.percent >= 40
                        ? "bg-brand-500"
                        : "bg-amber-500",
                  )}
                  style={{ width: `${Math.max(score.percent, 4)}%` }}
                />
              )}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function PlacementResultsPage() {
  const { t } = useTranslation();
  const [view, setView] = useState<ResultView>("HasResult");
  const [programId, setProgramId] = useState<number | "All">("All");
  const [cefr, setCefr] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const programsQuery = useProgramOptions();

  useEffect(() => {
    if (search.trim() === appliedSearch) return;
    const timer = setTimeout(() => {
      setPage(1);
      setAppliedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search, appliedSearch]);

  const overviewQuery = useQuery({
    queryKey: [
      "coord-placement-overview",
      view,
      appliedSearch,
      programId,
      cefr,
      page,
    ],
    queryFn: () =>
      assessmentAdminApi.getPlacementOverview({
        hasResult: view === "HasResult" ? true : undefined,
        status: view === "HasResult" || view === "All" ? undefined : view,
        search: appliedSearch || undefined,
        programId: programId === "All" ? undefined : programId,
        cefr: cefr ?? undefined,
        pageNumber: page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: (previous) => previous,
  });
  const areasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: assessmentAdminApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  });

  const data = overviewQuery.data;
  const summary = !overviewQuery.isError ? data?.summary : undefined;
  const items = useMemo(() => data?.items ?? [], [data]);
  const selectedIndex = items.findIndex((r) => r.studentId === selectedId);
  const selected = selectedIndex >= 0 ? items[selectedIndex] : null;
  const hasFilters =
    view !== "HasResult" ||
    programId !== "All" ||
    cefr !== null ||
    Boolean(search);

  useEffect(() => {
    if (!data || page <= Math.max(1, data.totalPages)) return;
    const nextPage = Math.max(1, data.totalPages);
    const frame = requestAnimationFrame(() => setPage(nextPage));
    return () => cancelAnimationFrame(frame);
  }, [data, page]);

  function statusText(row: PlacementOverviewRow) {
    if (row.hasResult && row.status === "InProgress")
      return t("assessments:resultsView.retaking");
    if (row.hasResult && row.status === "Expired")
      return t("assessments:resultsView.timedResult");
    if (row.hasResult) return t("assessments:progress.Completed");
    if (row.status === "Completed")
      return t("assessments:resultsView.resultPending");
    return t(`assessments:progress.${row.status}`);
  }
  const count = (value: number | undefined) =>
    isResultNumber(value) ? formatNumber(value) : "—";

  const cefrCounts = [...(data?.cefrCounts ?? [])].sort(
    (a, b) => cefrRank(a.level) - cefrRank(b.level),
  );
  const cefrTotal = cefrCounts.reduce((sum, entry) => sum + entry.count, 0);
  const completedPercent =
    summary && summary.totalStudents > 0
      ? Math.round((summary.resultCount / summary.totalStudents) * 100)
      : 0;

  const programOptions: DropdownOption<string | number>[] = [
    { value: "All", label: t("assessments:allPrograms") },
    ...(programsQuery.data ?? []).map((p) => ({ value: p.id, label: p.name })),
  ];
  const statusItems = [
    {
      value: "HasResult",
      label: t("assessments:resultsView.withResults"),
      count: summary?.resultCount,
    },
    {
      value: "InProgress",
      label: t("assessments:progress.InProgress"),
      count: summary?.inProgressCount,
    },
    {
      value: "NotStarted",
      label: t("assessments:progress.NotStarted"),
      count: summary?.notStartedCount,
    },
    {
      value: "Expired",
      label: t("assessments:progress.Expired"),
      count: summary?.expiredCount,
    },
    {
      value: "All",
      label: t("assessments:allStatuses"),
      count: summary?.totalStudents,
    },
  ];

  function resetFilters() {
    setSearch("");
    setAppliedSearch("");
    setPage(1);
    setProgramId("All");
    setCefr(null);
    setView("HasResult");
  }
  function pickLevel(level: string) {
    setPage(1);
    setView("HasResult");
    setCefr((current) => (current === level ? null : level));
  }

  const from =
    data && data.totalCount > 0 ? (data.pageNumber - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.totalCount, from + items.length - 1) : 0;

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent px-4 sm:px-6 lg:px-[clamp(22px,3.2vw,52px)]"
      data-placement-results
    >
      <div className="mx-auto w-full max-w-[1280px] space-y-4 pb-8 pt-5">
        <WorkspacePageHeader
          title={t("assessments:resultsTitle")}
          busy={overviewQuery.isFetching}
          actions={
            <>
              <Link
                to="/coordinator/question-bank"
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-line-dark bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-hover"
              >
                <Layers className="size-4 shrink-0 text-brand-600" />
                <span className="max-sm:sr-only">
                  {t("assessments:catalog.results.openQuestionBankBtn")}
                </span>
              </Link>
              <button
                type="button"
                disabled={overviewQuery.isFetching}
                onClick={() => void overviewQuery.refetch()}
                aria-label={t("common:actions.refresh")}
                title={t("common:actions.refresh")}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-line-dark bg-surface text-ink-muted transition-colors hover:border-brand-300 hover:text-brand-700"
              >
                <RotateCcw
                  className={cn(
                    "size-4",
                    overviewQuery.isFetching && "animate-spin",
                  )}
                />
              </button>
            </>
          }
        />

        {/* One summary card: how far along the cohort is, and where it landed. */}
        <section className="grid gap-5 rounded-2xl border border-line bg-surface p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] md:gap-8">
          <div className="min-w-0">
            <p className="flex items-baseline gap-2 tabular-nums">
              <span
                data-placement-metric="resultCount"
                className="text-3xl font-bold text-ink"
              >
                {count(summary?.resultCount)}
              </span>
              <span
                data-placement-metric="totalStudents"
                className="text-lg font-semibold text-ink-muted"
              >
                / {count(summary?.totalStudents)}
              </span>
              <span className="text-sm text-ink-muted">
                {t("assessments:resultsView.withResultOf")}
              </span>
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-600 transition-all duration-300"
                style={{ width: `${completedPercent}%` }}
              />
            </div>
            <p
              data-placement-metric="inProgressCount"
              className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted"
            >
              <span className="size-1.5 rounded-full bg-amber-500" />
              {t("assessments:resultsView.inProgress", {
                count: summary?.inProgressCount ?? 0,
              })}
            </p>
          </div>

          <div className="min-w-0">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                {t("assessments:resultsView.levelsTitle")}
              </h2>
              <span
                className="inline-flex text-ink-subtle"
                title={t("assessments:resultsView.summaryHelp")}
                aria-label={t("assessments:resultsView.summaryHelp")}
                role="img"
              >
                <Info className="size-3.5" />
              </span>
            </div>
            {cefrTotal === 0 ? (
              <p className="text-sm text-ink-muted">
                {overviewQuery.isLoading
                  ? "…"
                  : t("assessments:resultsView.noLevels")}
              </p>
            ) : (
              <>
                <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
                  {cefrCounts.map((entry) => (
                    <div
                      key={entry.level}
                      style={{ width: `${(entry.count / cefrTotal) * 100}%` }}
                      className={cn(
                        "h-full transition-opacity",
                        cefrBarClass(entry.level),
                        cefr && cefr !== entry.level && "opacity-25",
                      )}
                    />
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CEFR_ORDER.map((level) => {
                    const n =
                      cefrCounts.find((entry) => entry.level === level)
                        ?.count ?? 0;
                    const active = cefr === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        disabled={n === 0 && !active}
                        aria-pressed={active}
                        title={t("assessments:resultsView.filterLevel", {
                          level,
                        })}
                        onClick={() => pickLevel(level)}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors disabled:opacity-40",
                          active
                            ? "border-ink bg-ink text-surface"
                            : "border-line bg-surface hover:border-line-dark hover:bg-surface-hover",
                        )}
                      >
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            cefrBarClass(level),
                          )}
                        />
                        <span className="font-bold">{level}</span>
                        <span
                          className={cn(
                            "tabular-nums",
                            active ? "text-surface/80" : "text-ink-muted",
                          )}
                        >
                          {formatNumber(n)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex flex-col gap-3 border-b border-line/80 p-3 sm:p-4 lg:flex-row lg:items-center">
            <StatusFilterTabs
              items={statusItems}
              value={view}
              label={t("assessments:resultsView.show")}
              onChange={(value) => {
                setPage(1);
                setView(value as ResultView);
                if (value !== "HasResult") setCefr(null);
              }}
              className="min-w-0 overflow-x-auto"
            />
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 lg:justify-end">
              <div className="relative min-w-0 flex-1 basis-56 lg:max-w-72">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label={t("assessments:searchStudent")}
                  placeholder={t("assessments:searchStudent")}
                  className="h-9 w-full rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              <CoordinatorSelectDropdown<string | number>
                ariaLabel={t("assessments:programCohort")}
                disabled={programsQuery.loading}
                value={programId}
                onChange={(val) => {
                  setPage(1);
                  setProgramId(val === "All" ? "All" : Number(val));
                }}
                options={programOptions}
                size="md"
                align="right"
                className="w-48 max-w-full"
              />
              {cefr && (
                <button
                  type="button"
                  onClick={() => pickLevel(cefr)}
                  aria-label={t("assessments:resultsView.clearLevel")}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold",
                    cefrBadgeClass(cefr),
                  )}
                >
                  {cefr}
                  <X className="size-3.5" />
                </button>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-9 items-center px-1.5 text-xs font-semibold text-brand-700 hover:underline"
                >
                  {t("assessments:resultsView.reset")}
                </button>
              )}
            </div>
          </div>
          {programsQuery.error && (
            <p role="alert" className="px-4 pt-3 text-xs text-rose-700">
              {t("assessments:resultsView.programError")}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void programsQuery.reload()}
              >
                {t("common:actions.retry")}
              </button>
            </p>
          )}

          {overviewQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-11 rounded-xl assessments-shimmer" />
              ))}
            </div>
          ) : overviewQuery.isError ? (
            <div className="p-4">
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              >
                <p className="min-w-0 flex-1 break-words">
                  {formatUiMessage(
                    normalizeUiError(overviewQuery.error, {
                      key: "assessments:overviewFailed",
                    }),
                  )}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void overviewQuery.refetch()}
                >
                  {t("common:actions.retry")}
                </Button>
              </div>
            </div>
          ) : !items.length ? (
            <p className="px-4 py-14 text-center text-sm text-ink-muted">
              {t(
                hasFilters
                  ? view === "HasResult"
                    ? "assessments:resultsView.filteredResultsEmpty"
                    : "assessments:resultsView.filteredEmpty"
                  : "assessments:resultsView.emptyTitle",
              )}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-left text-sm"
                aria-label={t("assessments:resultsTitle")}
              >
                <thead className="text-xs text-ink-muted">
                  <tr className="border-b border-line/70">
                    <th className="px-4 py-2.5 font-medium">
                      {t("assessments:student")}
                    </th>
                    <th className="w-20 px-3 py-2.5 font-medium sm:w-24">
                      {t("assessments:resultsView.levelCol")}
                    </th>
                    <th className="w-24 px-3 py-2.5 font-medium sm:w-32">
                      {t("assessments:resultsView.scoreCol")}
                    </th>
                    <th className="hidden px-3 py-2.5 font-medium lg:table-cell">
                      {t("assessments:resultsView.skills")}
                    </th>
                    <th className="hidden w-28 px-3 py-2.5 font-medium md:table-cell">
                      {t("assessments:resultsView.testedCol")}
                    </th>
                    <th className="hidden w-10 sm:table-cell" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {items.map((row) => {
                    const level = row.currentCefr ?? row.estimatedCefr;
                    const scores = row.hasResult
                      ? parsePlacementSkills(row.skillScores, areasQuery.data)
                      : [];
                    return (
                      <tr
                        key={row.studentId}
                        data-placement-student={row.studentId}
                        onClick={() => setSelectedId(row.studentId)}
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-surface-hover/70",
                          selectedId === row.studentId && "bg-brand-50/50",
                        )}
                      >
                        <td className="max-w-0 px-4 py-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(row.studentId);
                            }}
                            aria-label={t("assessments:resultsView.openFor", {
                              name: row.fullName,
                            })}
                            className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                          >
                            {row.fullName}
                          </button>
                          <span className="block truncate text-xs text-ink-muted">
                            {row.email}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {row.hasResult && level ? (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className={cn(
                                  "inline-flex min-w-11 justify-center rounded-full border px-2 py-0.5 text-xs font-bold",
                                  cefrBadgeClass(level),
                                )}
                              >
                                {level}
                              </span>
                              {row.levelHolding && row.estimatedCefr && (
                                <span
                                  data-level-holding
                                  className="size-1.5 rounded-full bg-amber-500"
                                  title={t(
                                    "assessments:adaptive.overviewHolding",
                                    { latest: row.estimatedCefr },
                                  )}
                                />
                              )}
                              <span className="sr-only">{statusText(row)}</span>
                            </span>
                          ) : row.hasResult ? (
                            <span
                              className="inline-flex min-w-11 justify-center rounded-full border border-dashed border-line-dark px-2 py-0.5 text-xs text-ink-muted"
                              title={t(
                                "assessments:adaptive.notEnoughEvidence",
                              )}
                            >
                              —
                              <span className="sr-only">{statusText(row)}</span>
                            </span>
                          ) : (
                            <span className="inline-flex whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {statusText(row)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">
                          {row.hasResult && isResultNumber(row.percent) ? (
                            <span className="whitespace-nowrap">
                              <span className="font-semibold text-ink">
                                {formatPercentageValue(row.percent)}
                              </span>
                              {isResultNumber(row.totalScore) &&
                                isResultNumber(row.maxScore) && (
                                  <span className="ml-1.5 text-xs text-ink-muted">
                                    {formatNumber(row.totalScore)}/
                                    {formatNumber(row.maxScore)}
                                  </span>
                                )}
                            </span>
                          ) : (
                            <span className="text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="hidden px-3 py-2.5 lg:table-cell">
                          {row.hasResult ? (
                            <SkillBars scores={scores} />
                          ) : (
                            <span className="text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="hidden whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-ink-muted md:table-cell">
                          {row.testedAt ? formatDate(row.testedAt) : "—"}
                        </td>
                        <td className="hidden pr-3 text-ink-subtle sm:table-cell">
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {data && data.totalCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 px-4 py-3">
              <span className="text-xs tabular-nums text-ink-muted">
                {t("assessments:resultsView.rangeOf", {
                  from,
                  to,
                  total: data.totalCount,
                })}
              </span>
              <Pagination
                page={data.pageNumber}
                totalPages={data.totalPages}
                pageSize={data.pageSize}
                totalCount={data.totalCount}
                onChange={setPage}
                disabled={overviewQuery.isFetching}
                hideOnSinglePage
                variant="docked"
              />
            </div>
          )}
        </section>
      </div>

      <PlacementResultDrawer
        row={selected}
        programId={programId === "All" ? undefined : programId}
        statusText={statusText}
        onClose={() => setSelectedId(null)}
        onPrev={
          selectedIndex > 0
            ? () => setSelectedId(items[selectedIndex - 1].studentId)
            : undefined
        }
        onNext={
          selectedIndex >= 0 && selectedIndex < items.length - 1
            ? () => setSelectedId(items[selectedIndex + 1].studentId)
            : undefined
        }
      />
    </div>
  );
}
