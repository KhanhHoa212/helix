import { PlacementResultDetails } from "@/features/assessments/components/PlacementResultDetails";
import { AdaptivePlacementResult } from "@/features/assessments/components/AdaptivePlacementResult";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Layers,
  RotateCcw,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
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
    return "bg-teal-50 text-teal-800 border-teal-200";
  }
  if (level.includes("B")) {
    return "bg-brand-50 text-brand-800 border-brand-200";
  }
  if (level.includes("A2")) {
    return "bg-emerald-50 text-emerald-800 border-emerald-200/90";
  }
  return "bg-amber-50 text-amber-800 border-amber-200/90";
}

function getCefrDotColor(level: string) {
  if (level.includes("C")) return "bg-teal-600";
  if (level.includes("B")) return "bg-brand-600";
  if (level.includes("A2")) return "bg-emerald-500";
  return "bg-amber-500";
}

function getCefrBarColor(level: string) {
  if (level.includes("C")) return "bg-teal-600";
  if (level.includes("B")) return "bg-brand-600";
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
                "inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-bold border",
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
        <p
          data-level-holding
          className="text-[11px] font-medium text-amber-700 flex items-center gap-1 mt-0.5"
        >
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
  const [activeTab, setActiveTab] = useState<"overview" | "detail">("overview");
  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 900px)").matches
      : true,
  );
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
    setActiveTab("detail");
    if (
      typeof window !== "undefined" &&
      !window.matchMedia("(min-width: 900px)").matches
    ) {
      setPanelOpen(false);
    }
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
  const cefrLevels = Object.entries(cefrCounts).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const totalCefrStudents = cefrLevels.reduce(
    (sum, [, count]) => sum + count,
    0,
  );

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

  const completedPercent =
    summary &&
    isResultNumber(summary.totalStudents) &&
    summary.totalStudents > 0 &&
    isResultNumber(summary.resultCount)
      ? Math.round((summary.resultCount / summary.totalStudents) * 100)
      : 0;
  const selectedIndex = selected
    ? items.findIndex((r) => r.studentId === selected.studentId)
    : -1;

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent"
      data-placement-results
    >
      {/* ─── 1. Floating Transparent Top Bar on Canvas (exact TeachingWorkspacePage clone) ─── */}
      <header className="relative z-30 shrink-0 px-4 py-2 sm:px-5 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
              <Link
                to="/coordinator/assessments"
                className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
              >
                <ChevronLeft className="size-4" />
                {t("assessments:catalog.title")}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate">{t("assessments:resultsTitle")}</span>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <h1 className="min-w-0 break-words text-xl font-semibold text-ink">
                {t("assessments:resultsTitle")}
              </h1>
              <span className="hidden items-center gap-1.5 text-xs tabular-nums text-ink-muted sm:inline-flex">
                <Users className="size-3.5" />
                {metric("resultCount")} / {metric("totalStudents")}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 max-w-full items-center gap-1.5">
            <nav
              aria-label={t("assessments:resultsTitle")}
              className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1"
            >
              <button
                type="button"
                aria-current={activeTab === "overview" ? "page" : undefined}
                onClick={() => setActiveTab("overview")}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-colors sm:px-3",
                  activeTab === "overview"
                    ? "bg-brand-50 font-semibold text-brand-800"
                    : "text-ink-muted hover:bg-slate-100 hover:text-ink",
                )}
              >
                <BarChart3 className="size-4 shrink-0" />
                <span>{t("assessments:resultsView.tabs.overview")}</span>
              </button>
              <button
                type="button"
                aria-current={activeTab === "detail" ? "page" : undefined}
                onClick={() => setActiveTab("detail")}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-colors sm:px-3",
                  activeTab === "detail"
                    ? "bg-brand-50 font-semibold text-brand-800"
                    : "text-ink-muted hover:bg-slate-100 hover:text-ink",
                )}
              >
                <UserCheck className="size-4 shrink-0" />
                <span>{t("assessments:resultsView.tabs.studentDetail")}</span>
              </button>
              <Link
                to="/coordinator/assessments"
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink sm:px-3"
              >
                <Layers className="size-4 shrink-0 text-brand-600" />
                <span>
                  {t("assessments:catalog.results.openQuestionBankBtn")}
                </span>
              </Link>
            </nav>

            <button
              type="button"
              disabled={overviewQuery.isFetching}
              onClick={() => void overviewQuery.refetch()}
              aria-label={t("common:actions.refresh")}
              title={t("common:actions.refresh")}
              className="hidden size-10 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-white hover:text-brand-700 sm:inline-flex"
            >
              <RotateCcw
                className={cn(
                  "size-4",
                  overviewQuery.isFetching && "animate-spin",
                )}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Collapsed Student Panel Re-Open Bar */}
      {!panelOpen && (
        <div className="mx-4 mb-3 sm:mx-5 lg:mx-6">
          <Button
            variant="secondary"
            size="sm"
            className="w-full justify-between bg-white min-[900px]:w-auto"
            onClick={() => setPanelOpen(true)}
          >
            <span className="inline-flex items-center gap-2">
              <Users className="size-4 shrink-0 text-brand-600" />
              {selected
                ? selected.fullName
                : t("assessments:resultsView.backToList")}
            </span>
            <span className="inline-flex items-center gap-1.5 font-normal text-ink-muted">
              {t("assessments:resultsView.showStudents")}
              <ChevronDown className="size-4" />
            </span>
          </Button>
        </div>
      )}

      {/* ─── 2. 2-Column Floating Rounded-2xl Cards over Sky-Blue Grid Canvas ─── */}
      <div className="mx-4 mb-5 flex min-w-0 flex-1 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
        {/* Left Floating Card: Student List (exact ClassMasterPanel clone) */}
        {panelOpen && (
          <aside
            aria-label={t("assessments:resultsTitle")}
            className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line/70 bg-white min-[900px]:w-64"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
              <h2 className="text-sm font-semibold text-ink">
                {t("assessments:resultsView.backToList")}
              </h2>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label={t("assessments:resultsView.hideStudents")}
                title={t("assessments:resultsView.hideStudents")}
                className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
              >
                <ChevronLeft className="size-4" />
              </button>
            </div>

            {/* Slim Progress + Search + 2 Compact Dropdowns */}
            <div className="space-y-2 px-3 pb-3">
              <div className="px-1">
                <div className="mb-1 flex justify-between gap-2 text-[10px] tabular-nums text-ink-muted">
                  <span>
                    {metric("resultCount")} / {metric("totalStudents")}
                  </span>
                  <span>{completedPercent}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-500 transition-all duration-300"
                    style={{ width: `${completedPercent}%` }}
                  />
                </div>
              </div>

              <div className="relative">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label={t("assessments:searchStudent")}
                  placeholder={t("assessments:searchStudent")}
                  className="h-8 w-full rounded-lg border border-line bg-slate-50/50 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand-600"
                />
              </div>

              <div className="flex gap-1.5">
                <CoordinatorSelectDropdown<string | number>
                  ariaLabel={t("assessments:programCohort")}
                  disabled={programsQuery.loading}
                  value={programId}
                  onChange={(val) => {
                    setPage(1);
                    setProgramId(val === "All" ? "All" : Number(val));
                  }}
                  options={programOptions}
                  size="sm"
                  className="min-w-0 flex-1"
                />
                <CoordinatorSelectDropdown<ResultView>
                  ariaLabel={t("assessments:resultsView.show")}
                  value={view}
                  onChange={(val) => {
                    setPage(1);
                    setView(val);
                  }}
                  options={viewOptions}
                  size="sm"
                  align="right"
                  className="min-w-0 flex-1"
                />
              </div>

              {hasFilters && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setAppliedSearch("");
                      setPage(1);
                      setProgramId("All");
                      setView("HasResult");
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                  >
                    <X size={12} />
                    {t("assessments:resultsView.reset")}
                  </button>
                </div>
              )}
              {programsQuery.error && (
                <p role="alert" className="text-xs text-rose-700">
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

            {/* Student List */}
            <div className="space-y-0.5 px-2 pb-3">
              {overviewQuery.isLoading ? (
                <div className="space-y-1.5 px-1">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-12 rounded-xl assessments-shimmer"
                    />
                  ))}
                </div>
              ) : overviewQuery.isError ? (
                <div className="p-2">
                  <RetryNotice
                    text={formatUiMessage(
                      normalizeUiError(overviewQuery.error, {
                        key: "assessments:overviewFailed",
                      }),
                    )}
                    retry={() => void overviewQuery.refetch()}
                  />
                </div>
              ) : !items.length ? (
                <p className="px-3 py-6 text-center text-xs text-ink-muted">
                  {t(
                    appliedSearch || programId !== "All" || view !== "HasResult"
                      ? view === "HasResult"
                        ? "assessments:resultsView.filteredResultsEmpty"
                        : "assessments:resultsView.filteredEmpty"
                      : "assessments:resultsView.emptyTitle",
                  )}
                </p>
              ) : (
                items.map((row) => {
                  const isSelected = selected?.studentId === row.studentId;
                  const cefr = row.currentCefr ?? row.estimatedCefr;
                  return (
                    <button
                      key={row.studentId}
                      type="button"
                      data-placement-student={row.studentId}
                      aria-pressed={isSelected}
                      onClick={() => openResult(row)}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-2 rounded-xl border border-transparent px-2 py-1.5 text-left transition-colors",
                        isSelected
                          ? "border-brand-100 bg-brand-50 text-ink"
                          : "text-ink-muted hover:bg-slate-50 hover:text-ink",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-full",
                          row.hasResult
                            ? "bg-emerald-600 text-white"
                            : isSelected
                              ? "border-2 border-brand-500 ring-2 ring-brand-100"
                              : "border border-slate-300 bg-white",
                        )}
                      >
                        {row.hasResult && (
                          <Check className="size-3" aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block truncate text-xs leading-4 text-ink",
                            isSelected && "font-semibold",
                          )}
                        >
                          {row.fullName}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] leading-3 text-ink-muted">
                          {row.hasResult && isResultNumber(row.percent)
                            ? `${formatPercentageValue(row.percent)} · ${row.testedAt ? formatDate(row.testedAt) : "—"}`
                            : statusText(row)}
                        </span>
                      </span>
                      {cefr && row.hasResult && (
                        <span
                          className={cn(
                            "shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold leading-none",
                            getCefrBadgeStyle(cefr),
                          )}
                        >
                          {cefr}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {data && (
              <Pagination
                page={data.pageNumber}
                totalPages={data.totalPages}
                pageSize={data.pageSize}
                totalCount={data.totalCount}
                onChange={setPage}
                disabled={overviewQuery.isLoading}
                hideOnSinglePage
                variant="docked"
              />
            )}
          </aside>
        )}

        {/* Right Floating Main White Card */}
        <div className="flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line/70 bg-white">
          {/* Card Top Bar */}
          <div className="shrink-0 bg-white px-4 pt-4 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
                >
                  <strong className="text-lg font-semibold leading-6 tabular-nums">
                    {activeTab === "detail" && selected
                      ? (selected.currentCefr ?? selected.estimatedCefr ?? "—")
                      : metric("resultCount")}
                  </strong>
                  <span className="text-[10px] font-medium leading-3">
                    {activeTab === "detail" && selected ? "CEFR" : "KQ"}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words text-lg font-semibold text-ink">
                    {activeTab === "detail" && selected
                      ? selected.fullName
                      : t("assessments:resultsTitle")}
                  </h2>
                  <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                    {activeTab === "detail" && selected
                      ? `${selected.email}${selected.testedAt ? ` · ${formatDateTime(selected.testedAt)}` : ""}`
                      : `${metric("resultCount")} ${t("assessments:resultsView.resultsCount")} · ${metric("inProgressCount")} ${t("assessments:resultsView.takingCount")} · ${metric("totalStudents")} ${t("assessments:resultsView.scopeStudents")}`}
                  </p>
                </div>
              </div>

              {activeTab === "detail" && selected && items.length > 1 && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={selectedIndex <= 0}
                    onClick={() => {
                      const prev = items[selectedIndex - 1];
                      if (prev) openResult(prev);
                    }}
                    aria-label={t("assessments:aiWorkspace.prevItem")}
                    className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-slate-50 disabled:opacity-35"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={
                      selectedIndex < 0 || selectedIndex >= items.length - 1
                    }
                    onClick={() => {
                      const next = items[selectedIndex + 1];
                      if (next) openResult(next);
                    }}
                    aria-label={t("assessments:aiWorkspace.nextItem")}
                    className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-slate-50 disabled:opacity-35"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Sub-Tabs Bar INSIDE White Card */}
            <nav
              aria-label={t("assessments:resultsTitle")}
              className="mt-3 flex min-w-0 items-center gap-6 overflow-x-auto border-b border-line/60"
            >
              <button
                type="button"
                aria-current={activeTab === "overview" ? "page" : undefined}
                onClick={() => setActiveTab("overview")}
                className={cn(
                  "min-h-9 shrink-0 whitespace-nowrap border-b-2 text-xs font-medium transition-colors",
                  activeTab === "overview"
                    ? "border-brand-600 text-brand-700"
                    : "border-transparent text-ink-muted hover:text-ink",
                )}
              >
                {t("assessments:resultsView.tabs.overview")}
              </button>
              <button
                type="button"
                aria-current={activeTab === "detail" ? "page" : undefined}
                onClick={() => setActiveTab("detail")}
                className={cn(
                  "min-h-9 shrink-0 whitespace-nowrap border-b-2 text-xs font-medium transition-colors",
                  activeTab === "detail"
                    ? "border-brand-600 text-brand-700"
                    : "border-transparent text-ink-muted hover:text-ink",
                )}
              >
                {t("assessments:resultsView.tabs.studentDetail")}
              </button>
            </nav>
          </div>

          {/* Card Body */}
          <div
            key={activeTab}
            className="assessments-fade-enter min-w-0 p-4 sm:p-5"
          >
            {activeTab === "overview" ? (
              <div className="space-y-4">
                <div
                  className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                  aria-busy={overviewQuery.isLoading}
                >
                  <div
                    data-placement-metric="resultCount"
                    className="rounded-xl border border-line/80 bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                      <span>{t("assessments:resultsView.resultsCount")}</span>
                      <CheckCircle2 size={15} className="text-emerald-600" />
                    </div>
                    <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                      {overviewQuery.isLoading ? (
                        <span className="inline-block h-7 w-12 rounded assessments-shimmer" />
                      ) : (
                        metric("resultCount")
                      )}
                    </p>
                  </div>

                  <div
                    data-placement-metric="inProgressCount"
                    className="rounded-xl border border-line/80 bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                      <span>{t("assessments:resultsView.takingCount")}</span>
                      <Clock size={15} className="text-amber-600" />
                    </div>
                    <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                      {overviewQuery.isLoading ? (
                        <span className="inline-block h-7 w-12 rounded assessments-shimmer" />
                      ) : (
                        metric("inProgressCount")
                      )}
                    </p>
                  </div>

                  <div
                    data-placement-metric="totalStudents"
                    className="rounded-xl border border-line/80 bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                      <span>{t("assessments:resultsView.scopeStudents")}</span>
                      <Users size={15} className="text-brand-600" />
                    </div>
                    <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                      {overviewQuery.isLoading ? (
                        <span className="inline-block h-7 w-12 rounded assessments-shimmer" />
                      ) : (
                        metric("totalStudents")
                      )}
                    </p>
                  </div>
                </div>

                {cefrLevels.length > 0 && (
                  <section className="space-y-3 rounded-xl border border-line/80 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-xs font-semibold text-ink">
                        <BarChart3 size={14} className="text-brand-600" />
                        {t("assessments:resultsView.cefrBreakdown")}
                      </h3>
                      <span className="text-xs tabular-nums text-ink-muted">
                        {t("assessments:resultsView.listCount", {
                          count: totalCefrStudents,
                        })}
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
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
                              "h-full first:rounded-l-full last:rounded-r-full",
                              getCefrBarColor(level),
                            )}
                            title={`${level}: ${count} (${Math.round(percent)}%)`}
                          />
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {cefrLevels.map(([level, count]) => {
                        const percent =
                          totalCefrStudents > 0
                            ? Math.round((count / totalCefrStudents) * 100)
                            : 0;
                        return (
                          <span
                            key={level}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line/80 bg-slate-50/50 px-2.5 py-1 text-xs font-medium text-ink"
                          >
                            <span
                              className={cn(
                                "size-2 shrink-0 rounded-full",
                                getCefrDotColor(level),
                              )}
                            />
                            <span className="font-bold">{level}</span>
                            <span className="tabular-nums">{count}</span>
                            <span className="text-[11px] tabular-nums text-ink-muted">
                              ({percent}%)
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </section>
                )}

                {items.length > 0 && (
                  <section
                    className="overflow-hidden rounded-xl border border-line/80 bg-white"
                    aria-label={t("assessments:resultsTitle")}
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-left text-sm">
                        <thead className="border-b border-line/80 bg-slate-50/60 text-xs text-ink-muted">
                          <tr>
                            <th className="px-4 py-2.5 font-medium">
                              {t("assessments:student")}
                            </th>
                            <th className="px-4 py-2.5 font-medium">
                              {t("assessments:resultsView.score")}
                            </th>
                            <th className="hidden w-60 px-4 py-2.5 font-medium xl:table-cell">
                              {t("assessments:resultsView.skills")}
                            </th>
                            <th className="px-4 py-2.5 font-medium">
                              {t("assessments:resultsView.completedAt")}
                            </th>
                            <th className="px-4 py-2.5">
                              <span className="sr-only">
                                {t("assessments:details")}
                              </span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line/60">
                          {items.map((row) => (
                            <tr
                              key={row.studentId}
                              className="transition-colors hover:bg-slate-50/50"
                            >
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-semibold text-ink">
                                    {row.fullName}
                                  </p>
                                  <span
                                    className={cn(
                                      "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
                                      row.hasResult
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                        : "border-slate-200 bg-slate-50 text-slate-600",
                                    )}
                                  >
                                    {statusText(row)}
                                  </span>
                                </div>
                                <p className="text-xs text-ink-muted">
                                  {row.email}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <Score row={row} />
                              </td>
                              <td className="hidden px-4 py-3 xl:table-cell">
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
                                  <span className="text-xs text-ink-subtle">
                                    {t("assessments:resultsView.notAssessed")}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs tabular-nums text-ink-muted">
                                {row.testedAt ? formatDate(row.testedAt) : "—"}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openResult(row)}
                                  aria-label={t(
                                    "assessments:resultsView.openFor",
                                    { name: row.fullName },
                                  )}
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
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                <div className="flex items-start gap-2 rounded-xl border border-line/80 bg-slate-50/50 px-3.5 py-2.5 text-xs text-ink-muted">
                  <Info size={14} className="mt-0.5 shrink-0 text-brand-600" />
                  <p>{t("assessments:resultsView.summaryHelp")}</p>
                </div>
              </div>
            ) : selected ? (
              <div className="space-y-4">
                {!selected.hasResult ? (
                  <div className="rounded-xl border border-line/80 bg-slate-50/50 p-5">
                    <h3 className="font-semibold text-ink">
                      {statusText(selected)}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-ink-muted">
                      {t(
                        selected.status === "NotStarted"
                          ? "assessments:resultsView.optionalHelp"
                          : "assessments:resultsView.waitingHelp",
                      )}
                    </p>
                    {selected.startedAt && (
                      <p className="mt-2 text-xs text-ink-subtle">
                        {t("assessments:resultsView.startedAt")}:{" "}
                        {formatDateTime(selected.startedAt)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {historyControl && (
                      <div className="rounded-xl border border-line/80 bg-slate-50/40 p-3.5">
                        {historyControl}
                      </div>
                    )}
                    {historyQuery.isError && (
                      <RetryNotice
                        text={t("assessments:resultsView.historyError")}
                        retry={() => void historyQuery.refetch()}
                      />
                    )}
                    {adaptiveDetail.data ? (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-line/80 bg-white p-4">
                          <AdaptivePlacementResult
                            result={adaptiveDetail.data}
                          />
                        </div>
                        <div className="rounded-xl border border-line/80 bg-white p-4">
                          <PlacementResultDetails
                            attemptId={adaptiveDetail.data.attemptId}
                          />
                        </div>
                      </div>
                    ) : adaptiveDetail.isError ? (
                      <RetryNotice
                        text={t("assessments:resultsDetailFailed")}
                        retry={() => void adaptiveDetail.refetch()}
                      />
                    ) : (
                      <p role="status" className="text-sm text-ink-muted">
                        {t("assessments:adaptive.loading")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <UserCheck size={24} />
                </div>
                <p className="max-w-sm text-sm text-ink-muted">
                  {t("assessments:resultsView.selectStudentHint")}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
