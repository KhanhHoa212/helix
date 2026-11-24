import { PlacementResultDetails } from "@/features/assessments/components/PlacementResultDetails";
import { AdaptivePlacementResult } from "@/features/assessments/components/AdaptivePlacementResult";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CheckCircle2,
  Layers,
  RotateCcw,
  Search,
  X,
  Users,
  Clock,
  Info,
  BarChart3,
} from "lucide-react";
import { Button, Modal, buttonClassName } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { formatUiMessage, normalizeUiError } from "@/shared/i18n/message";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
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

type ResultView = "HasResult" | "All" | PlacementProgressStatus;

function getCefrBadgeStyle(level: string) {
  if (level.includes("C")) {
    return "bg-purple-50 text-purple-800 border-purple-200/90";
  }
  if (level.includes("B")) {
    return "bg-sky-50 text-sky-800 border-sky-200/90";
  }
  if (level.includes("A2")) {
    return "bg-emerald-50 text-emerald-800 border-emerald-200/90";
  }
  return "bg-amber-50 text-amber-800 border-amber-200/90";
}

function getCefrDotColor(level: string) {
  if (level.includes("C")) return "bg-purple-500";
  if (level.includes("B")) return "bg-sky-500";
  if (level.includes("A2")) return "bg-emerald-500";
  return "bg-amber-500";
}

function getCefrBarColor(level: string) {
  if (level.includes("C")) return "bg-purple-500";
  if (level.includes("B")) return "bg-sky-500";
  if (level.includes("A2")) return "bg-emerald-500";
  return "bg-amber-400";
}

function Score({
  row,
}: {
  row: Pick<
    PlacementOverviewRow,
    | "hasResult"
    | "percent"
    | "totalScore"
    | "maxScore"
    | "estimatedCefr"
    | "currentCefr"
    | "levelHolding"
  >;
}) {
  const { t } = useTranslation();
  if (!row.hasResult || !isResultNumber(row.percent))
    return (
      <span className="text-xs font-medium text-slate-400">
        {t("assessments:resultsView.noScore")}
      </span>
    );
  const raw =
    isResultNumber(row.totalScore) &&
    isResultNumber(row.maxScore) &&
    row.maxScore > 0;
  const cefr = row.currentCefr ?? row.estimatedCefr;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline gap-1.5 tabular-nums">
        <strong className="text-sm sm:text-base font-bold text-slate-900">
          {raw
            ? `${formatNumber(row.totalScore!)} / ${formatNumber(row.maxScore!)}`
            : formatPercentageValue(row.percent)}
        </strong>
        {raw && (
          <span className="text-xs font-semibold text-slate-500">
            ({formatPercentageValue(row.percent)})
          </span>
        )}
      </div>
      {cefr && (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={cn(
                "inline-flex items-center justify-center rounded-md px-2 py-0.5 text-xs font-bold border shadow-2xs",
                getCefrBadgeStyle(cefr),
              )}
            >
              {cefr}
            </span>
            <span className="text-[11.5px] font-medium text-slate-500">
              {t("assessments:adaptive.provisionalBand", {
                level: cefr,
              })}
            </span>
          </div>
        </div>
      )}
      {row.levelHolding && row.estimatedCefr && (
        <p data-level-holding className="text-[11px] font-medium text-amber-700 flex items-center gap-1 mt-0.5">
          <span className="size-1.5 rounded-full bg-amber-500 shrink-0" />
          <span>
            {t("assessments:adaptive.overviewHolding", {
              latest: row.estimatedCefr,
            })}
          </span>
        </p>
      )}
    </div>
  );
}

function Skills({
  scores,
  compact = false,
  lookupState = "ready",
}: {
  scores: PlacementSkillScore[];
  compact?: boolean;
  lookupState?: "loading" | "error" | "ready";
}) {
  const { t } = useTranslation();
  if (lookupState !== "ready")
    return (
      <p className="text-xs text-slate-500">
        {t(
          lookupState === "loading"
            ? "assessments:resultsView.skillsLoading"
            : "assessments:resultsView.skillsUnavailable",
        )}
      </p>
    );
  const common = RESULT_SKILLS.map((code) => ({
    code,
    score: scores.find((s) => s.code === code),
  }));
  return (
    <div
      className={
        compact
          ? "grid grid-cols-2 gap-x-4 gap-y-2.5"
          : "grid gap-3.5 sm:grid-cols-2"
      }
    >
      {common.map(({ code, score }) => (
        <div
          key={code}
          className="min-w-0"
          title={
            score?.percent != null
              ? `${formatNumber(score.earned!)} / ${formatNumber(score.max!)}`
              : undefined
          }
        >
          <div className="mb-1 flex items-baseline justify-between gap-1.5 text-xs">
            <span className="text-slate-600 font-medium truncate">
              {t(`assessments:catalog.shortSkillName.${code}`)}
            </span>
            <span className="shrink-0 font-bold tabular-nums text-slate-800">
              {score?.percent != null
                ? formatPercentageValue(score.percent)
                : "—"}
            </span>
          </div>
          {score?.percent != null ? (
            <>
              <div
                aria-hidden="true"
                className="h-2 overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    score.percent >= 60
                      ? "bg-emerald-500"
                      : score.percent >= 40
                        ? "bg-brand-500"
                        : "bg-amber-500",
                  )}
                  style={{ width: `${score.percent}%` }}
                />
              </div>
              {!compact && (
                <p className="mt-1 text-xs tabular-nums text-slate-500">
                  {formatNumber(score.earned!)} / {formatNumber(score.max!)}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-400">
              {t("assessments:resultsView.notAssessed")}
            </p>
          )}
        </div>
      ))}
      {!compact &&
        scores
          .filter((s) => !s.code)
          .map((s) => (
            <div key={s.id} className="text-sm text-slate-700">
              <span>{s.name ?? t("assessments:resultsView.unknownSkill")}</span>
              <p className="mt-1 tabular-nums">
                {s.percent != null
                  ? `${formatNumber(s.earned!)} / ${formatNumber(s.max!)} · ${formatPercentageValue(s.percent)}`
                  : t("assessments:resultsView.notAssessed")}
              </p>
            </div>
          ))}
    </div>
  );
}

function RetryNotice({ text, retry }: { text: string; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
    >
      <p className="min-w-0 flex-1 break-words">{text}</p>
      <Button variant="outline" size="sm" onClick={retry}>
        {t("common:actions.retry")}
      </Button>
    </div>
  );
}

export function PlacementResultsPage() {
  const { t } = useTranslation();
  const [view, setView] = useState<ResultView>("HasResult");
  const [programId, setProgramId] = useState<number | "All">("All");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PlacementOverviewRow | null>(null);
  const [attemptId, setAttemptId] = useState<number | null>(null);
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
      page,
    ],
    queryFn: () =>
      assessmentAdminApi.getPlacementOverview({
        hasResult: view === "HasResult" ? true : undefined,
        status: view === "HasResult" || view === "All" ? undefined : view,
        search: appliedSearch || undefined,
        programId: programId === "All" ? undefined : programId,
        pageNumber: page,
        pageSize: 10,
      }),
  });
  const areasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: assessmentAdminApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  });
  const historyQuery = useInfiniteQuery({
    queryKey: ["coord-placement-history", selected?.studentId, programId],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      adaptivePlacementApi.history(
        selected!.studentId,
        programId === "All" ? undefined : programId,
        pageParam,
      ),
    getNextPageParam: (last) =>
      last.hasNextPage ? last.pageNumber + 1 : undefined,
    enabled: selected?.hasResult === true,
  });
  const historyItems = historyQuery.data?.pages.flatMap((page) => page.items);
  const adaptiveDetail = useQuery({
    queryKey: ["coord-adaptive-result", attemptId],
    queryFn: () => adaptivePlacementApi.result(attemptId!),
    enabled: selected?.hasResult === true && attemptId !== null,
  });
  const historyOptions: DropdownOption<number>[] = (historyItems ?? []).map(
    (item) => ({
      value: item.attemptId,
      label: `${formatDateTime(item.testedAt)} · ${item.assessmentTitle} · ${
        item.estimatedCefr ?? t("assessments:adaptive.notEnoughEvidence")
      }`,
    }),
  );

  const historyControl =
    (historyItems?.length ?? 0) > 1 || historyQuery.hasNextPage ? (
      <div className="space-y-2">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">
            {t("assessments:resultsView.attempt")}
          </span>
          <div className="relative">
            <CoordinatorSelectDropdown<number>
              ariaLabel={t("assessments:resultsView.attempt")}
              value={attemptId ?? 0}
              onChange={(val) => setAttemptId(val)}
              options={historyOptions}
              buttonClassName="!h-10 rounded-xl border-slate-200 text-sm font-medium"
              matchTriggerWidth
            />
            <select
              aria-label={t("assessments:resultsView.attempt")}
              value={attemptId ?? ""}
              onChange={(e) => setAttemptId(Number(e.target.value))}
              className="sr-only"
              tabIndex={-1}
            >
              {historyItems?.map((item) => (
                <option key={item.attemptId} value={item.attemptId}>
                  {formatDateTime(item.testedAt)} · {item.assessmentTitle} ·{" "}
                  {item.estimatedCefr ??
                    t("assessments:adaptive.notEnoughEvidence")}
                </option>
              ))}
            </select>
          </div>
        </div>
        {historyQuery.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            isLoading={historyQuery.isFetchingNextPage}
            onClick={() => void historyQuery.fetchNextPage()}
            className="rounded-xl text-xs font-semibold"
          >
            {t("assessments:adaptive.moreHistory")}
          </Button>
        )}
      </div>
    ) : null;
  const data = overviewQuery.data;
  const summary = !overviewQuery.isError ? data?.summary : undefined;
  const items = data?.items ?? [];
  const hasFilters =
    view !== "HasResult" || programId !== "All" || Boolean(search);
  useEffect(() => {
    if (!data || page <= Math.max(1, data.totalPages)) return;
    const nextPage = Math.max(1, data.totalPages);
    const frame = requestAnimationFrame(() => setPage(nextPage));
    return () => cancelAnimationFrame(frame);
  }, [data, page]);
  function openResult(row: PlacementOverviewRow) {
    setSelected(row);
    setAttemptId(row.hasResult ? row.attemptId : null);
  }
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
  const metric = (key: "resultCount" | "inProgressCount" | "totalStudents") => {
    const value = summary?.[key];
    return isResultNumber(value) ? formatNumber(value) : "—";
  };
  const cefrCounts = items.reduce<Record<string, number>>((acc, row) => {
    const level = row.currentCefr ?? row.estimatedCefr;
    if (level && row.hasResult) {
      acc[level] = (acc[level] ?? 0) + 1;
    }
    return acc;
  }, {});
  const cefrLevels = Object.entries(cefrCounts).sort(([a], [b]) => a.localeCompare(b));
  const totalCefrStudents = cefrLevels.reduce((sum, [, count]) => sum + count, 0);

  const programOptions: DropdownOption<string | number>[] = [
    { value: "All", label: t("assessments:allPrograms") },
    ...(programsQuery.data ?? []).map((p) => ({
      value: p.id,
      label: p.name,
    })),
  ];

  const viewOptions: DropdownOption<ResultView>[] = [
    { value: "HasResult", label: t("assessments:resultsView.withResults") },
    { value: "InProgress", label: t("assessments:progress.InProgress") },
    { value: "NotStarted", label: t("assessments:progress.NotStarted") },
    { value: "Expired", label: t("assessments:progress.Expired") },
    { value: "All", label: t("assessments:allStatuses") },
  ];

  return (
    <div className="space-y-4" data-placement-results>
      <header className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {t("assessments:resultsTitle")}
            </h1>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              {t("assessments:resultsView.intro")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/coordinator/assessments"
              className={buttonClassName({ variant: "outline", size: "sm" })}
            >
              <Layers size={15} />
              {t("assessments:catalog.results.openQuestionBankBtn")}
            </Link>
            <Button
              size="sm"
              variant="outline"
              disabled={overviewQuery.isFetching}
              onClick={() => void overviewQuery.refetch()}
            >
              <RotateCcw
                size={15}
                className={
                  overviewQuery.isFetching ? "animate-spin" : undefined
                }
              />
              {t("common:actions.refresh")}
            </Button>
          </div>
        </div>

        <div
          className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3.5"
          aria-busy={overviewQuery.isLoading}
        >
          <div
            data-placement-metric="resultCount"
            className="min-w-0 rounded-2xl border border-emerald-100/90 bg-emerald-50/40 p-3.5 sm:p-4 shadow-2xs transition-all hover:shadow-xs"
          >
            <div className="flex items-center justify-between gap-1 text-emerald-800 text-xs sm:text-sm font-semibold">
              <span className="truncate">{t("assessments:resultsView.resultsCount")}</span>
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold tabular-nums text-emerald-950">
              {overviewQuery.isLoading ? (
                <span className="inline-block h-8 w-12 animate-pulse rounded bg-emerald-200/60" />
              ) : (
                metric("resultCount")
              )}
            </p>
            {summary && isResultNumber(summary.totalStudents) && summary.totalStudents > 0 && isResultNumber(summary.resultCount) && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                <span className="font-bold">
                  {Math.round((summary.resultCount / summary.totalStudents) * 100)}%
                </span>
                <span>{t("assessments:resultsView.completedRate")}</span>
              </div>
            )}
          </div>

          <div
            data-placement-metric="inProgressCount"
            className="min-w-0 rounded-2xl border border-amber-100/90 bg-amber-50/40 p-3.5 sm:p-4 shadow-2xs transition-all hover:shadow-xs"
          >
            <div className="flex items-center justify-between gap-1 text-amber-800 text-xs sm:text-sm font-semibold">
              <span className="truncate">{t("assessments:resultsView.takingCount")}</span>
              <Clock size={16} className="text-amber-600 shrink-0" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold tabular-nums text-amber-950">
              {overviewQuery.isLoading ? (
                <span className="inline-block h-8 w-12 animate-pulse rounded bg-amber-200/60" />
              ) : (
                metric("inProgressCount")
              )}
            </p>
            {summary && isResultNumber(summary.totalStudents) && summary.totalStudents > 0 && isResultNumber(summary.inProgressCount) ? (
              <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                <span className="font-bold">
                  {Math.round((summary.inProgressCount / summary.totalStudents) * 100)}%
                </span>
                <span>{t("assessments:resultsView.inProgressHint")}</span>
              </div>
            ) : (
              <p className="mt-2 text-[11px] font-medium text-amber-700 truncate">
                {t("assessments:resultsView.inProgressHint")}
              </p>
            )}
          </div>

          <div
            data-placement-metric="totalStudents"
            className="min-w-0 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 sm:p-4 shadow-2xs transition-all hover:shadow-xs"
          >
            <div className="flex items-center justify-between gap-1 text-slate-700 text-xs sm:text-sm font-semibold">
              <span className="truncate">{t("assessments:resultsView.scopeStudents")}</span>
              <Users size={16} className="text-brand-600 shrink-0" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900">
              {overviewQuery.isLoading ? (
                <span className="inline-block h-8 w-12 animate-pulse rounded bg-slate-200" />
              ) : (
                metric("totalStudents")
              )}
            </p>
            <p className="mt-2 text-[11px] font-medium text-slate-500 truncate">
              {t("assessments:resultsView.cohortScope")}
            </p>
          </div>
        </div>

        {cefrLevels.length > 0 && (
          <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 size={15} className="text-brand-600 shrink-0" />
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                  {t("assessments:resultsView.cefrBreakdown")}
                </span>
              </div>
              <span className="text-xs font-medium text-slate-500">
                {t("assessments:resultsView.listCount", { count: totalCefrStudents })}
              </span>
            </div>

            {/* Visual stacked multi-color bar */}
            <div className="h-2.5 w-full flex overflow-hidden rounded-full bg-slate-200/70 shadow-inner">
              {cefrLevels.map(([level, count]) => {
                const percent =
                  totalCefrStudents > 0
                    ? (count / totalCefrStudents) * 100
                    : 0;
                return (
                  <div
                    key={level}
                    style={{ width: `${percent}%` }}
                    className={cn(
                      "h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full",
                      getCefrBarColor(level),
                    )}
                    title={`${level}: ${count} (${Math.round(percent)}%)`}
                  />
                );
              })}
            </div>

            {/* Legend pills below the bar */}
            <div className="flex items-center gap-2 flex-wrap pt-0.5">
              {cefrLevels.map(([level, count]) => {
                const percent =
                  totalCefrStudents > 0
                    ? Math.round((count / totalCefrStudents) * 100)
                    : 0;
                return (
                  <span
                    key={level}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200/90 text-slate-800 shadow-2xs"
                  >
                    <span
                      className={cn(
                        "size-2 rounded-full shrink-0",
                        getCefrDotColor(level),
                      )}
                    />
                    <span className="font-bold">{level}</span>
                    <span className="text-slate-400 font-normal">·</span>
                    <span className="font-extrabold text-slate-900">{count}</span>
                    <span className="text-[11px] text-slate-400">({percent}%)</span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-3.5 rounded-xl border border-sky-100 bg-sky-50/60 p-3 sm:p-3.5 text-xs leading-relaxed text-sky-900 flex items-start gap-2.5">
          <Info size={16} className="text-sky-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>{t("assessments:resultsView.summaryHelp")}</p>
            {(summary?.resultCount ?? 0) > 0 && (
              <p className="font-semibold text-sky-950">
                {t("assessments:adaptive.scoreLimit")}
              </p>
            )}
          </div>
        </div>
      </header>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("assessments:searchStudent")}</span>
            <div className="relative">
              <Search
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("assessments:searchStudent")}
                className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </label>
          <div className="relative min-w-0 md:w-60">
            <CoordinatorSelectDropdown<string | number>
              ariaLabel={t("assessments:programCohort")}
              disabled={programsQuery.loading}
              value={programId}
              onChange={(val) => {
                setPage(1);
                setProgramId(val === "All" ? "All" : Number(val));
              }}
              options={programOptions}
              buttonClassName="!h-10 rounded-xl border-slate-200 text-sm font-medium"
              matchTriggerWidth
            />
            <select
              aria-label={t("assessments:programCohort")}
              value={programId}
              disabled={programsQuery.loading}
              onChange={(e) => {
                setPage(1);
                setProgramId(
                  e.target.value === "All" ? "All" : Number(e.target.value),
                );
              }}
              className="sr-only"
              tabIndex={-1}
            >
              <option value="All">{t("assessments:allPrograms")}</option>
              {programsQuery.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="relative min-w-0 md:w-52">
            <CoordinatorSelectDropdown<ResultView>
              ariaLabel={t("assessments:resultsView.show")}
              value={view}
              onChange={(val) => {
                setPage(1);
                setView(val);
              }}
              options={viewOptions}
              buttonClassName="!h-10 rounded-xl border-slate-200 text-sm font-medium"
              matchTriggerWidth
            />
            <select
              aria-label={t("assessments:resultsView.show")}
              value={view}
              onChange={(e) => {
                setPage(1);
                setView(e.target.value as ResultView);
              }}
              className="sr-only"
              tabIndex={-1}
            >
              <option value="HasResult">
                {t("assessments:resultsView.withResults")}
              </option>
              <option value="InProgress">
                {t("assessments:progress.InProgress")}
              </option>
              <option value="NotStarted">
                {t("assessments:progress.NotStarted")}
              </option>
              <option value="Expired">
                {t("assessments:progress.Expired")}
              </option>
              <option value="All">{t("assessments:allStatuses")}</option>
            </select>
          </div>
          {hasFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearch("");
                setAppliedSearch("");
                setPage(1);
                setProgramId("All");
                setView("HasResult");
              }}
            >
              <X size={14} />
              {t("assessments:resultsView.reset")}
            </Button>
          )}
        </div>
        {programsQuery.error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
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
      </div>

      {overviewQuery.isLoading ? (
        <div
          aria-label={t("common:states.loading")}
          className="h-64 animate-pulse rounded-2xl bg-slate-100"
        />
      ) : overviewQuery.isError ? (
        <RetryNotice
          text={formatUiMessage(
            normalizeUiError(overviewQuery.error, {
              key: "assessments:overviewFailed",
            }),
          )}
          retry={() => void overviewQuery.refetch()}
        />
      ) : !items.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-14 text-center">
          <CheckCircle2 size={30} className="mx-auto mb-3 text-slate-400" />
          <h2 className="font-semibold text-slate-900">
            {t(
              appliedSearch || programId !== "All" || view !== "HasResult"
                ? view === "HasResult"
                  ? "assessments:resultsView.filteredResultsEmpty"
                  : "assessments:resultsView.filteredEmpty"
                : "assessments:resultsView.emptyTitle",
            )}
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">
            {t(
              appliedSearch || programId !== "All" || view !== "HasResult"
                ? "assessments:resultsView.filteredHelp"
                : "assessments:resultsView.emptyHelp",
            )}
          </p>
        </div>
      ) : (
        <section
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
          aria-label={t("assessments:resultsTitle")}
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold text-slate-800">
              {t("assessments:resultsView.listCount", {
                count: data!.totalCount,
              })}
            </p>
            <span className="text-xs text-slate-500">
              {t("assessments:vietnamTime")}
            </span>
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[620px] text-left text-sm lg:min-w-[900px]">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">
                    {t("assessments:student")}
                  </th>
                  <th className="px-4 py-3 font-medium">
                    {t("assessments:resultsView.score")}
                  </th>
                  <th className="hidden w-72 px-4 py-3 font-medium lg:table-cell">
                    {t("assessments:resultsView.skills")}
                  </th>
                  <th className="px-4 py-3 font-medium">
                    {t("assessments:resultsView.completedAt")}
                  </th>
                  <th className="px-4 py-3">
                    <span className="sr-only">{t("assessments:details")}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((row) => {
                  const initials =
                    row.fullName
                      .split(" ")
                      .filter(Boolean)
                      .slice(-2)
                      .map((n) => n[0])
                      .join("")
                      .toUpperCase() || "ST";
                  return (
                    <tr
                      key={row.studentId}
                      data-placement-student={row.studentId}
                      className="hover:bg-slate-50/60 transition-colors"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-start gap-3">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 font-bold text-xs border border-brand-200/60 shadow-2xs mt-0.5">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-60 break-words font-bold text-slate-900 leading-snug">
                              {row.fullName}
                            </p>
                            <p className="mt-0.5 max-w-60 break-all text-xs text-slate-500">
                              {row.email}
                            </p>
                            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border shadow-2xs",
                                  row.hasResult && row.status === "InProgress"
                                    ? "bg-amber-50 text-amber-700 border-amber-200/70"
                                    : row.hasResult
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                                      : "bg-slate-50 text-slate-600 border-slate-200/70",
                                )}
                              >
                                <span
                                  className={cn(
                                    "size-1.5 rounded-full shrink-0",
                                    row.hasResult && row.status === "InProgress"
                                      ? "bg-amber-500"
                                      : row.hasResult
                                        ? "bg-emerald-500"
                                        : "bg-slate-400",
                                  )}
                                />
                                {statusText(row)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Score row={row} />
                      </td>
                      <td className="hidden px-4 py-3.5 lg:table-cell">
                        {row.hasResult ? (
                          <Skills
                            lookupState={
                              areasQuery.isLoading
                                ? "loading"
                                : areasQuery.isError
                                  ? "error"
                                  : "ready"
                            }
                            compact
                            scores={parsePlacementSkills(
                              row.skillScores,
                              areasQuery.data,
                            )}
                          />
                        ) : (
                          <span className="text-xs text-slate-400 font-medium">
                            {t("assessments:resultsView.notAssessed")}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs tabular-nums text-slate-600 font-medium">
                        {row.testedAt ? formatDate(row.testedAt) : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openResult(row)}
                          aria-label={t("assessments:resultsView.openFor", {
                            name: row.fullName,
                          })}
                          className="h-8.5 px-3 rounded-xl border-slate-200 bg-white hover:bg-brand-50 hover:border-brand-200 hover:text-brand-700 text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-colors"
                        >
                          <span>
                            {t(
                              row.hasResult
                                ? "assessments:resultsView.open"
                                : "assessments:viewDetails",
                            )}
                          </span>
                          <ArrowUpRight size={13} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-slate-100 md:hidden">
            {items.map((row) => {
              const initials =
                row.fullName
                  .split(" ")
                  .filter(Boolean)
                  .slice(-2)
                  .map((n) => n[0])
                  .join("")
                  .toUpperCase() || "ST";
              return (
                <article
                  key={row.studentId}
                  data-placement-mobile-student={row.studentId}
                  className="space-y-3 p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 font-bold text-xs border border-brand-200/60 shadow-2xs">
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="break-words font-bold text-slate-900 leading-snug">
                        {row.fullName}
                      </h2>
                      <p className="mt-0.5 break-all text-xs text-slate-500">
                        {row.email}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {statusText(row)}
                        </span>
                        {row.testedAt && (
                          <span className="text-[11px] text-slate-400">
                            · {formatDate(row.testedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
                    <Score row={row} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openResult(row)}
                      aria-label={t("assessments:resultsView.openFor", {
                        name: row.fullName,
                      })}
                      className="h-8.5 px-3 rounded-xl border-slate-200 bg-white hover:bg-brand-50 hover:text-brand-700 text-xs font-semibold"
                    >
                      {t(
                        row.hasResult
                          ? "assessments:resultsView.open"
                          : "assessments:viewDetails",
                      )}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="border-t border-slate-100 p-3">
            <Pagination
              page={data!.pageNumber}
              totalPages={data!.totalPages}
              pageSize={data!.pageSize}
              totalCount={data!.totalCount}
              onChange={setPage}
            />
          </div>
        </section>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.fullName ?? t("assessments:resultsTitle")}
        description={selected?.email}
        size="lg"
      >
        {selected && (
          <div className="space-y-5">
            {!selected.hasResult ? (
              <div className="rounded-xl bg-slate-50 p-5">
                <h2 className="font-semibold text-slate-900">
                  {statusText(selected)}
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {t(
                    selected.status === "NotStarted"
                      ? "assessments:resultsView.optionalHelp"
                      : "assessments:resultsView.waitingHelp",
                  )}
                </p>
                {selected.startedAt && (
                  <p className="mt-3 text-xs text-slate-500">
                    {t("assessments:resultsView.startedAt")}:{" "}
                    {formatDateTime(selected.startedAt)}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {historyControl}
                {historyQuery.isError && (
                  <RetryNotice
                    text={t("assessments:resultsView.historyError")}
                    retry={() => void historyQuery.refetch()}
                  />
                )}
                {adaptiveDetail.data ? (
                  <>
                    <AdaptivePlacementResult result={adaptiveDetail.data} />
                    <PlacementResultDetails
                      attemptId={adaptiveDetail.data.attemptId}
                    />
                  </>
                ) : adaptiveDetail.isError ? (
                  <RetryNotice
                    text={t("assessments:resultsDetailFailed")}
                    retry={() => void adaptiveDetail.refetch()}
                  />
                ) : (
                  <p role="status">{t("assessments:adaptive.loading")}</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
