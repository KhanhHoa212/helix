import { PlacementResultDetails } from "@/features/assessments/components/PlacementResultDetails";
import { AdaptivePlacementResult } from "@/features/assessments/components/AdaptivePlacementResult";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Layers,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { Button, Modal, buttonClassName } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { useTranslation } from "@/shared/i18n";
import { formatUiMessage, normalizeUiError } from "@/shared/i18n/message";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { formatDate, formatDateTime } from "@/shared/utils/date";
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

function Score({
  row,
}: {
  row: Pick<
    PlacementOverviewRow,
    | "hasResult"
    | "percent"
    | "totalScore"
    | "maxScore"
    | "cefrLevel"
    | "estimatedCefr"
  >;
}) {
  const { t } = useTranslation();
  if (!row.hasResult || !isResultNumber(row.percent))
    return (
      <span className="text-sm text-slate-500">
        {t("assessments:resultsView.noScore")}
      </span>
    );
  const raw =
    isResultNumber(row.totalScore) &&
    isResultNumber(row.maxScore) &&
    row.maxScore > 0;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
        <strong className="text-base text-slate-900">
          {raw
            ? `${formatNumber(row.totalScore!)} / ${formatNumber(row.maxScore!)}`
            : formatPercentageValue(row.percent)}
        </strong>
        {raw && (
          <span className="text-xs text-slate-500">
            {formatPercentageValue(row.percent)}
          </span>
        )}
      </div>
      {row.estimatedCefr ? (
        <span className="inline-flex rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">
          {t("assessments:adaptive.provisionalBand", {
            level: row.estimatedCefr,
          })}
        </span>
      ) : (
        row.cefrLevel && (
          <span className="inline-flex rounded-md bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">
            {t("assessments:resultsView.cefr", { level: row.cefrLevel })}
          </span>
        )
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
          ? "grid grid-cols-2 gap-x-4 gap-y-3"
          : "grid gap-4 sm:grid-cols-2"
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
          <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
            <span className="text-slate-600">
              {t(`assessments:catalog.shortSkillName.${code}`)}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-800">
              {score?.percent != null
                ? formatPercentageValue(score.percent)
                : "—"}
            </span>
          </div>
          {score?.percent != null ? (
            <>
              <div
                aria-hidden="true"
                className="h-1.5 overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className="h-full rounded-full bg-brand-500"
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
  const chosenHistory = historyItems?.find(
    (item) => item.attemptId === attemptId,
  );
  const selectedAdaptive = chosenHistory
    ? chosenHistory.isAdaptive
    : attemptId === selected?.attemptId && selected?.isAdaptive === true;
  const detailQuery = useQuery({
    queryKey: ["coord-placement-detail", selected?.studentId, attemptId],
    queryFn: () =>
      assessmentAdminApi.getStudentLatestResult(selected!.studentId, attemptId),
    enabled:
      selected?.hasResult === true && attemptId !== null && !selectedAdaptive,
  });
  const adaptiveDetail = useQuery({
    queryKey: ["coord-adaptive-result", attemptId],
    queryFn: () => adaptivePlacementApi.result(attemptId!),
    enabled:
      selected?.hasResult === true && attemptId !== null && selectedAdaptive,
  });
  const historyControl =
    (historyItems?.length ?? 0) > 1 || historyQuery.hasNextPage ? (
      <div className="space-y-2">
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">
            {t("assessments:resultsView.attempt")}
          </span>
          <select
            className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm"
            value={attemptId ?? ""}
            onChange={(e) => setAttemptId(Number(e.target.value))}
          >
            {historyItems?.map((item) => (
              <option key={item.attemptId} value={item.attemptId}>
                {formatDateTime(item.testedAt)} · {item.assessmentTitle} ·{" "}
                {item.isAdaptive
                  ? (item.estimatedCefr ??
                    t("assessments:adaptive.notEnoughEvidence"))
                  : item.percent !== null
                    ? formatPercentageValue(item.percent)
                    : "—"}
              </option>
            ))}
          </select>
        </label>
        {historyQuery.hasNextPage && (
          <Button
            variant="outline"
            isLoading={historyQuery.isFetchingNextPage}
            onClick={() => void historyQuery.fetchNextPage()}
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
  const shownHistory = historyItems?.find((h) => h.attemptId === attemptId);
  const shownTitle =
    shownHistory?.assessmentTitle ??
    (attemptId === selected?.attemptId ? selected?.assessmentTitle : null);
  const shownDate =
    shownHistory?.testedAt ??
    (attemptId === selected?.attemptId ? selected?.testedAt : null);
  const metric = (
    key: "resultCount" | "inProgressCount" | "averagePercent" | "totalStudents",
  ) => {
    const value = summary?.[key];
    return isResultNumber(value)
      ? key === "averagePercent"
        ? formatNumber(value, { maximumFractionDigits: 1 }) + "%"
        : formatNumber(value)
      : "—";
  };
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
          className="mt-4 grid grid-cols-3 gap-2 sm:gap-3"
          aria-busy={overviewQuery.isLoading}
        >
          {(
            [
              ["resultCount", "resultsCount"],
              ["inProgressCount", "takingCount"],
              (summary?.adaptiveResultCount ?? 0) > 0
                ? (["totalStudents", "scopeStudents"] as const)
                : (["averagePercent", "average"] as const),
            ] as const
          ).map(([key, label]) => (
            <div
              key={key}
              data-placement-metric={key}
              className="min-w-0 rounded-xl bg-slate-50 px-3 py-3 sm:px-4"
            >
              <p className="min-h-10 text-xs font-medium leading-5 text-slate-600 sm:min-h-0 sm:text-sm">
                {t(`assessments:resultsView.${label}`)}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {overviewQuery.isLoading ? (
                  <span className="inline-block h-7 w-12 animate-pulse rounded bg-slate-200" />
                ) : (
                  metric(key)
                )}
              </p>
              {key === "averagePercent" &&
                isResultNumber(summary?.averagePercent) && (
                  <p className="mt-1 text-xs text-slate-500">
                    {t("assessments:resultsView.averageCount", {
                      count: summary!.resultCount,
                    })}
                  </p>
                )}
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          {t("assessments:resultsView.summaryHelp")}
        </p>
        {(summary?.adaptiveResultCount ?? 0) > 0 && (
          <p className="mt-2 text-xs leading-5 text-sky-800">
            {t("assessments:adaptive.scoreLimit")}
          </p>
        )}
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
          <label className="min-w-0 md:w-60">
            <span className="sr-only">{t("assessments:programCohort")}</span>
            <select
              value={programId}
              disabled={programsQuery.loading}
              onChange={(e) => {
                setPage(1);
                setProgramId(
                  e.target.value === "All" ? "All" : Number(e.target.value),
                );
              }}
              className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="All">{t("assessments:allPrograms")}</option>
              {programsQuery.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 md:w-48">
            <span className="sr-only">{t("assessments:resultsView.show")}</span>
            <select
              value={view}
              onChange={(e) => {
                setPage(1);
                setView(e.target.value as ResultView);
              }}
              className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm"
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
          </label>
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
                {items.map((row) => (
                  <tr
                    key={row.studentId}
                    data-placement-student={row.studentId}
                    className="hover:bg-slate-50/50"
                  >
                    <td className="px-4 py-4">
                      <p className="max-w-60 break-words font-semibold text-slate-900">
                        {row.fullName}
                      </p>
                      <p className="mt-0.5 max-w-60 break-all text-xs text-slate-500">
                        {row.email}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {statusText(row)}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <Score row={row} />
                    </td>
                    <td className="hidden px-4 py-4 lg:table-cell">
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
                        <span className="text-xs text-slate-400">
                          {t("assessments:resultsView.notAssessed")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs tabular-nums text-slate-600">
                      {row.testedAt ? formatDate(row.testedAt) : "—"}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openResult(row)}
                        aria-label={t("assessments:resultsView.openFor", {
                          name: row.fullName,
                        })}
                      >
                        {t(
                          row.hasResult
                            ? "assessments:resultsView.open"
                            : "assessments:viewDetails",
                        )}
                        <ArrowUpRight size={14} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-slate-100 md:hidden">
            {items.map((row) => (
              <article
                key={row.studentId}
                data-placement-mobile-student={row.studentId}
                className="space-y-3 p-4"
              >
                <div>
                  <h2 className="break-words font-semibold text-slate-900">
                    {row.fullName}
                  </h2>
                  <p className="mt-0.5 break-all text-xs text-slate-500">
                    {row.email}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Score row={row} />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openResult(row)}
                    aria-label={t("assessments:resultsView.openFor", {
                      name: row.fullName,
                    })}
                  >
                    {t(
                      row.hasResult
                        ? "assessments:resultsView.open"
                        : "assessments:viewDetails",
                    )}
                  </Button>
                </div>
                <p className="text-xs text-slate-500">
                  {statusText(row)}
                  {row.testedAt ? ` · ${formatDate(row.testedAt)}` : ""}
                </p>
              </article>
            ))}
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
            ) : selectedAdaptive ? (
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
            ) : (
              <>
                {selected.status === "InProgress" && (
                  <p className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm leading-6 text-sky-900">
                    <Clock3 size={17} className="mt-1 shrink-0" />
                    {t("assessments:resultsView.retryHelp")}
                  </p>
                )}
                {historyQuery.isError && (
                  <RetryNotice
                    text={t("assessments:resultsView.historyError")}
                    retry={() => void historyQuery.refetch()}
                  />
                )}
                {historyControl}
                {detailQuery.isLoading ? (
                  <div className="h-48 animate-pulse rounded-xl bg-slate-100" />
                ) : detailQuery.isError ? (
                  <RetryNotice
                    text={formatUiMessage(
                      normalizeUiError(detailQuery.error, {
                        key: "assessments:resultsDetailFailed",
                      }),
                    )}
                    retry={() => void detailQuery.refetch()}
                  />
                ) : detailQuery.data ? (
                  <>
                    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <p className="break-words text-sm font-medium text-slate-700">
                        {shownTitle}
                      </p>
                      <Score row={{ ...detailQuery.data, hasResult: true }} />
                      <p className="text-xs text-slate-500">
                        {t("assessments:resultsView.completedAt")}:{" "}
                        {shownDate ? formatDateTime(shownDate) : "—"} ·{" "}
                        {t("assessments:vietnamTime")}
                      </p>
                    </div>
                    <section className="space-y-4 rounded-xl border border-slate-200 p-4">
                      <h2 className="font-semibold text-slate-900">
                        {t("assessments:resultsView.skills")}
                      </h2>
                      <Skills
                        lookupState={
                          areasQuery.isLoading
                            ? "loading"
                            : areasQuery.isError
                              ? "error"
                              : "ready"
                        }
                        scores={parsePlacementSkills(
                          detailQuery.data.skillScores,
                          areasQuery.data,
                        )}
                      />
                      <p className="text-xs leading-5 text-slate-500">
                        {t("assessments:resultsView.skillHelp")}
                      </p>
                    </section>
                    <p className="text-xs leading-5 text-slate-500">
                      {t("assessments:resultsView.referenceHelp")}
                    </p>
                  </>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                    {t("assessments:resultsView.resultUnavailable")}
                  </p>
                )}
                {areasQuery.isError && (
                  <RetryNotice
                    text={t("assessments:resultsView.skillsError")}
                    retry={() => void areasQuery.refetch()}
                  />
                )}
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
