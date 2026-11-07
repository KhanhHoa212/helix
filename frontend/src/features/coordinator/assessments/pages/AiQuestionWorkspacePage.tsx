import {
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  FileText,
  PanelLeftOpen,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Modal } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useTranslation } from "@/shared/i18n";
import { UiNotice } from "@/shared/i18n/message";
import { AiSourcePanel } from "../ai/AiSourcePanel";
import { AiGenerationSettings } from "../ai/AiGenerationSettings";
import { AiProposalEditor } from "../ai/AiProposalEditor";
import { aiWorkspaceStore as store } from "../ai/aiWorkspaceStore";
import {
  filterProposals,
  proposalApproval,
  isSaved,
  proposalIssues,
  proposalLevel,
  proposalTitle,
  type AiRun,
} from "../ai/aiWorkspaceModel";
import { FastApproveConfirmDialog } from "../components/FastApproveConfirmDialog";
import { controlClass } from "../editor/AuthoringFields";
import {
  catalogApi,
  catalogPreviewEnabled,
  catalogBankFromParams,
  catalogErrorKey,
} from "../api/catalogApi";
import { CatalogLookupContext } from "../editor/CatalogLookupContext";
import {
  catalogLookupsFromSummary,
  previewCatalogLookups,
  flattenCatalogObjectives,
} from "../editor/catalogLookups";
import type { CatalogDirectorySnapshot } from "../directory/catalogDirectoryModel";
import { ALL_CEFR_BANDS, type CefrBand } from "../types/catalog";

export default function AiQuestionWorkspacePage() {
  const { runId = "" } = useParams();
  const run = useSyncExternalStore(
    store.subscribe,
    () => store.get(runId),
    () => store.get(runId),
  );
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const previewMode = catalogPreviewEnabled(params);
  const bank = catalogBankFromParams(params);
  const [loadError, setLoadError] = useState<unknown>(null);
  const summary = useQuery({
    queryKey: ["question-catalog", "live", "taxonomy", bank],
    queryFn: () => catalogApi.getSummary(bank),
    enabled: !previewMode,
  });
  const lookups = useMemo(
    () =>
      previewMode
        ? previewCatalogLookups
        : summary.data
          ? catalogLookupsFromSummary(
              summary.data,
              i18n.resolvedLanguage ?? i18n.language,
              true,
            )
          : null,
    [previewMode, summary.data, i18n.resolvedLanguage, i18n.language],
  );
  useEffect(() => {
    if (previewMode || !lookups || run || !runId.startsWith("job-")) return;
    void store
      .loadLive(runId, bank, lookups)
      .then(() => setLoadError(null))
      .catch(setLoadError);
  }, [previewMode, lookups, run, runId, bank]);
  const currentRunId = run?.id;
  useEffect(() => {
    if (currentRunId && lookups) store.setLookups(currentRunId, lookups);
  }, [currentRunId, lookups]);
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const state = location.state as {
    returnTo?: string;
    catalogView?: CatalogDirectorySnapshot;
  } | null;
  const returnTo = [
    "/coordinator/question-bank",
    "/coordinator/assessments",
  ].includes(state?.returnTo?.split("?")[0] ?? "")
    ? state!.returnTo!
    : `/coordinator/question-bank?bank=${run?.bank ?? "Placement"}${previewMode ? "&preview=1" : ""}`;
  const back = () =>
    navigate(returnTo, { state: { catalogView: state?.catalogView } });
  const allowConfirmedNavigation = useRef(false);
  const [newRunRequested, setNewRunRequested] = useState(false);
  const hasPendingWork = Boolean(
    run?.dirty || (!run?.live && run?.status === "processing") || run?.busy,
  );
  const blocked = useBlocker(
    () => hasPendingWork && !allowConfirmedNavigation.current,
  );
  useLayoutEffect(() => {
    allowConfirmedNavigation.current = false;
  }, [location.key]);
  const [approve, setApprove] = useState(false);
  const approvalRevisions = useRef<Record<string, number>>({});
  const [batch, setBatch] = useState(false);
  const [batchCefr, setBatchCefr] = useState("");
  const [batchObjective, setBatchObjective] = useState("");
  const [batchError, setBatchError] = useState(false);
  const [remove, setRemove] = useState<string | null>(null);
  const [approveError, setApproveError] = useState(false);
  const main = useRef<HTMLElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const active = run?.proposals.find((p) => p.id === run.view.proposalId);
  const filtered = run ? filterProposals(run) : [];
  const selected = run?.proposals.filter((p) => p.selected) ?? [];
  const visible = filtered.slice(0, run?.view.limit ?? 20);
  const listVisible = !active && run?.status === "ready";
  const activeId = active?.id;
  const listScroll = run?.view.listScroll ?? 0;
  const busy = Boolean(run?.busy || approve);
  const writeView = (patch: Partial<AiRun["view"]>) => {
    if (run) store.view(run.id, patch);
  };
  const resetFilters = () =>
    writeView({
      query: "",
      filter: "all",
      skill: "all",
      level: "all",
      sourceFilter: "all",
      limit: 20,
    });
  const setFilter = (patch: Partial<AiRun["view"]>) => {
    writeView({ ...patch, limit: 20, listScroll: 0 });
    if (main.current) main.current.scrollTop = 0;
  };
  useEffect(() => {
    if (!run?.dirty && run?.status !== "processing") return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [run?.dirty, run?.status]);
  useLayoutEffect(() => {
    if (listVisible && main.current) main.current.scrollTop = listScroll;
    else if (activeId && main.current) main.current.scrollTop = 0;
  }, [listVisible, activeId, listScroll]);
  useEffect(() => {
    if (
      typeof IntersectionObserver === "undefined" ||
      !listVisible ||
      !sentinel.current ||
      !main.current ||
      visible.length >= filtered.length
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting))
          store.view(runId, { limit: visible.length + 20 });
      },
      { root: main.current, rootMargin: "200px" },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [runId, listVisible, visible.length, filtered.length]);
  useEffect(() => {
    if (run?.id && run.id !== runId)
      void navigate(
        `/coordinator/question-bank/ai/${run.id}?bank=${run.bank}${previewMode ? "&preview=1" : ""}`,
        { replace: true, state: location.state },
      );
  }, [run?.id, runId, run?.bank, navigate, previewMode, location.state]);
  useEffect(() => {
    if (!run?.live || run.status !== "processing" || !lookups) return;
    const timer = window.setInterval(() => {
      void store.loadLive(run.id, run.bank, lookups).catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [run?.live, run?.id, run?.bank, run?.status, lookups]);
  if (
    (!previewMode && summary.isPending) ||
    (!run && !loadError && !summary.isError && runId.startsWith("job-"))
  )
    return (
      <p role="status" className="p-6 text-sm text-slate-600">
        {t("assessments:live.loading")}
      </p>
    );
  if ((!previewMode && summary.isError) || loadError)
    return (
      <div role="alert" className="p-6 space-y-3">
        <p>
          {t(catalogErrorKey(loadError ?? summary.error), {
            defaultValue: t("assessments:live.errors.DEFAULT"),
          })}
        </p>
        <Button onClick={back}>{t("assessments:authoring.backToBank")}</Button>
      </div>
    );
  if (!run || !lookups || (!previewMode && !run.live))
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-6">
        <h1 className="text-xl font-bold">
          {t("assessments:aiWorkspace.runUnavailable")}
        </h1>
        <p className="text-sm leading-6 text-slate-600">
          {t("assessments:aiWorkspace.runUnavailableHelp")}
        </p>
        <Button onClick={back}>{t("assessments:authoring.backToBank")}</Button>
      </div>
    );
  const startNewRun = () => {
    // Creating a run changes the bank's Resume target. Do it only after the
    // user confirms leaving, then allow that one navigation past the blocker.
    allowConfirmedNavigation.current = true;
    const next = store.create(run.bank, run);
    void navigate(
      `/coordinator/question-bank/ai/${next.id}?bank=${run.bank}${previewMode ? "&preview=1" : ""}`,
      { state },
    );
  };
  const save = async (
    mode: "draft" | "approve",
    onlyClean = false,
    reviewComment = "",
  ) => {
    try {
      const result = await store.commit(
        run.id,
        selected.map((p) => p.id),
        mode,
        onlyClean,
        reviewComment,
        mode === "approve" ? approvalRevisions.current : undefined,
      );
      await client.invalidateQueries({ queryKey: ["question-catalog"] });
      if (result.saved === 0 && result.skipped === 0) {
        toast.info(
          <UiNotice
            message={{
              key: run.live
                ? "assessments:live.documentNoChanges"
                : "assessments:aiWorkspace.noChanges",
            }}
          />,
        );
      } else {
        toast.success(
          <>
            <UiNotice
              message={{
                key:
                  mode === "draft"
                    ? run.live
                      ? "assessments:live.documentSavedDraftCount"
                      : "assessments:aiWorkspace.savedDraftCount"
                    : "assessments:aiWorkspace.approvedCount",
                values: { count: result.saved },
              }}
            />
            {result.skipped > 0 && (
              <>
                {" "}
                <UiNotice
                  message={{
                    key: "assessments:aiWorkspace.skippedWarningCount",
                    values: { count: result.skipped },
                  }}
                />
              </>
            )}
          </>,
        );
      }
      setApprove(false);
      setApproveError(false);
    } catch (error) {
      if (mode === "approve") throw error;
    }
  };
  const requestApproval = () => {
    const eligible = selected.filter(
      (p) =>
        !isSaved(p) ||
        (p.savedEntry?.entryKind === "question"
          ? p.savedEntry.item
          : p.savedEntry?.set
        )?.reviewStatus !== "Approved",
    );
    if (
      !eligible.length ||
      eligible.some((p) =>
        proposalIssues(p, "review", lookups).some(
          (i) => i.severity === "blocker",
        ),
      )
    ) {
      store.showIssues(
        run.id,
        eligible.map((p) => p.id),
      );
      setApproveError(true);
      return;
    }
    setApproveError(false);
    approvalRevisions.current = Object.fromEntries(
      eligible.map((p) => [p.id, p.revision]),
    );
    setApprove(true);
  };
  const approveTargets = selected.filter(
    (p) =>
      !isSaved(p) ||
      (p.savedEntry?.entryKind === "question"
        ? p.savedEntry.item
        : p.savedEntry?.set
      )?.reviewStatus !== "Approved",
  );
  const warningCount = approveTargets.filter((p) =>
    proposalIssues(p, "review", lookups).some((i) => i.severity === "warning"),
  ).length;
  const batchObjectives = flattenCatalogObjectives(lookups.objectives).filter(
    (o) =>
      o.isActive &&
      selected.every(
        (p) => p.draft.kind === "question" && p.draft.skillCode === o.skillCode,
      ),
  );
  const errorKey =
    run.error &&
    [
      "generationFailed",
      "settingsInvalid",
      "nothingSelected",
      "reviewRequired",
      "approvalChanged",
      "draftInvalid",
      "sourceRequired",
      "saveFailed",
      "batchIncompatible",
    ].includes(run.error)
      ? run.error
      : "saveFailed";
  return (
    <CatalogLookupContext.Provider value={lookups}>
      <div
        className="flex h-full min-h-0 min-w-0 flex-col bg-white"
        data-ai-workspace
      >
        <header className="shrink-0 border-b border-slate-200 bg-white px-3 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <button
                type="button"
                className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:underline"
                disabled={run.busy}
                onClick={back}
              >
                <ArrowLeft size={14} />
                {t("assessments:authoring.backToBank")}
              </button>
              <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 sm:text-xl">
                <Sparkles className="shrink-0 text-indigo-600" size={21} />
                {t(
                  run.live
                    ? "assessments:live.addFromDocument"
                    : "assessments:aiWorkspace.title",
                )}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
                {t(
                  run.bank === "Placement"
                    ? "assessments:aiWorkspace.placementBank"
                    : "assessments:aiWorkspace.practiceBank",
                )}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={run.busy || run.status === "processing"}
                onClick={() => {
                  if (hasPendingWork) setNewRunRequested(true);
                  else startNewRun();
                }}
              >
                <Plus size={15} />
                {t("assessments:aiWorkspace.newRun")}
              </Button>
            </div>
          </div>
          <p className="mt-2 text-xs leading-5 text-indigo-800">
            <span className="hidden sm:inline">
              {t(
                run.live
                  ? "assessments:live.documentNotice"
                  : "assessments:aiWorkspace.previewNotice",
              )}
            </span>
            <span className="sm:hidden">
              {t(
                run.live
                  ? "assessments:live.documentNotice"
                  : "assessments:aiWorkspace.previewShort",
              )}
            </span>
          </p>
        </header>
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {run.view.sourceOpen ? (
            <div
              className={`h-full w-full shrink-0 lg:w-[320px] ${run.view.sourceWide ? "xl:w-[480px]" : "xl:w-[360px]"}`}
            >
              <AiSourcePanel run={run} />
            </div>
          ) : (
            <aside
              aria-label={t("assessments:aiWorkspace.sources")}
              className="hidden shrink-0 flex-col items-center border-r border-slate-200 bg-slate-50/80 py-3 lg:flex w-14 space-y-2.5 z-10"
            >
              <Button
                size="sm"
                variant="ghost"
                className="h-9 w-9 p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl"
                aria-label={t("assessments:aiWorkspace.showSources")}
                onClick={() => writeView({ sourceOpen: true })}
                title={t("assessments:aiWorkspace.showSources")}
              >
                <PanelLeftOpen size={18} />
              </Button>
              <div className="h-px w-8 bg-slate-200/80" />
              <div className="flex-1 w-full flex flex-col items-center space-y-2 overflow-y-auto px-1 py-1 scrollbar-none">
                {run.sources
                  .filter((s) => !s.removed)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      title={`${s.name} (${Math.ceil(s.size / 1024)} KB)`}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                        s.selected
                          ? "border-sky-300 bg-sky-50 text-sky-700 shadow-2xs ring-1 ring-sky-200"
                          : "border-slate-200/90 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800"
                      }`}
                      onClick={() =>
                        writeView({
                          sourceOpen: true,
                          sourceId: s.id,
                          segmentId: null,
                        })
                      }
                    >
                      <FileText size={16} />
                    </button>
                  ))}
              </div>
            </aside>
          )}
          <div
            className={`${run.view.sourceOpen ? "hidden lg:flex" : "flex"} min-h-0 min-w-0 flex-1 flex-col`}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 sm:px-5">
              <Button
                data-ai-source-trigger
                size="sm"
                variant="ghost"
                onClick={() => writeView({ sourceOpen: !run.view.sourceOpen })}
              >
                {run.view.sourceOpen ? (
                  <FileText size={16} />
                ) : (
                  <PanelLeftOpen size={16} />
                )}{" "}
                {t("assessments:aiWorkspace.sources")} (
                {run.sources.filter((s) => !s.removed).length})
              </Button>
              <p aria-live="polite" className="text-xs text-slate-500">
                {t("assessments:reviewFlow.approvalProgress", {
                  reviewed: run.proposals.filter(
                    (p) => proposalApproval(p) === "Approved",
                  ).length,
                  total: run.proposals.length,
                })}
              </p>
            </div>
            <main
              ref={main}
              className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-slate-50/50 px-3.5 py-4 sm:px-6 scrollbar-thin scrollbar-thumb-slate-200"
              aria-label={t("assessments:aiWorkspace.results")}
            >
              <div className="mx-auto max-w-5xl space-y-4">
                {run.error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-800"
                  >
                    {t(
                      run.live && run.error === "settingsInvalid"
                        ? "assessments:live.documentSettingsInvalid"
                        : run.live && run.error?.startsWith("CATALOG_")
                          ? `assessments:live.errors.${run.error}`
                          : `assessments:aiWorkspace.${errorKey}`,
                      {
                        defaultValue: t("assessments:aiWorkspace.saveFailed"),
                      },
                    )}
                  </div>
                )}
                {active ? (
                  <AiProposalEditor
                    key={active.id}
                    run={run}
                    proposal={active}
                    onCitation={(i) => {
                      const ref = active.references[i];
                      writeView({
                        sourceOpen: true,
                        sourceId: ref.sourceId,
                        segmentId: ref.segmentId,
                        sourceReveal: (run.view.sourceReveal ?? 0) + 1,
                      });
                    }}
                  />
                ) : (
                  <>
                    <AiGenerationSettings run={run} />
                    {run.status === "setup" && (
                      <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center">
                        <Sparkles className="mx-auto mb-3 text-indigo-500" />
                        <h2 className="font-semibold text-slate-900">
                          {t("assessments:aiWorkspace.startTitle")}
                        </h2>
                        <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">
                          {t(
                            run.live
                              ? "assessments:live.documentStartHelp"
                              : "assessments:aiWorkspace.startHelp",
                          )}
                        </p>
                      </div>
                    )}
                    {run.status === "cancelled" && (
                      <p
                        role="status"
                        className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600"
                      >
                        {t("assessments:aiWorkspace.cancelled")}
                      </p>
                    )}
                    {run.partial && run.status === "ready" && (
                      <p
                        role="status"
                        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
                      >
                        {t(
                          run.live
                            ? "assessments:live.documentPartialResult"
                            : "assessments:aiWorkspace.partialResult",
                          {
                            actual: run.proposals.length,
                            requested: run.settings.count,
                          },
                        )}
                      </p>
                    )}
                    {run.status === "ready" && (
                      <>
                        <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                          <label className="relative block">
                            <Search
                              className="absolute left-3.5 top-3 text-slate-400"
                              size={16}
                            />
                            <input
                              type="search"
                              className={`${controlClass} pl-10 h-10`}
                              aria-label={t("assessments:aiWorkspace.search")}
                              placeholder={t("assessments:aiWorkspace.search")}
                              value={run.view.query}
                              onChange={(e) =>
                                setFilter({ query: e.target.value })
                              }
                            />
                          </label>
                          <div className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
                            <select
                              className={controlClass}
                              aria-label={t(
                                "assessments:aiWorkspace.reviewFilter",
                              )}
                              value={run.view.filter}
                              onChange={(e) =>
                                setFilter({
                                  filter: e.target
                                    .value as AiRun["view"]["filter"],
                                })
                              }
                            >
                              {(["all", "Draft", "Approved"] as const).map(
                                (v) => (
                                  <option key={v} value={v}>
                                    {t(
                                      v === "all"
                                        ? "assessments:catalog.filters.allReviewStatus"
                                        : v === "Approved"
                                          ? "assessments:catalog.reviewStatus.Approved"
                                          : "assessments:catalog.reviewStatus.Draft",
                                    )}
                                  </option>
                                ),
                              )}
                            </select>
                            <select
                              className={controlClass}
                              aria-label={t("assessments:aiWorkspace.skills")}
                              value={run.view.skill}
                              onChange={(e) =>
                                setFilter({ skill: e.target.value })
                              }
                            >
                              <option value="all">
                                {t("assessments:aiWorkspace.allSkills")}
                              </option>
                              {(
                                [
                                  "Grammar",
                                  "Vocabulary",
                                  "Reading",
                                  "Listening",
                                ] as const
                              ).map((s) => (
                                <option key={s} value={s}>
                                  {t(`assessments:aiWorkspace.skill${s}`)}
                                </option>
                              ))}
                            </select>
                            <select
                              className={controlClass}
                              aria-label={t("assessments:aiWorkspace.levels")}
                              value={run.view.level}
                              onChange={(e) =>
                                setFilter({ level: e.target.value })
                              }
                            >
                              <option value="all">
                                {t("assessments:aiWorkspace.allLevels")}
                              </option>
                              {ALL_CEFR_BANDS.map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                            <select
                              className={controlClass}
                              aria-label={t(
                                "assessments:aiWorkspace.sourceFilter",
                              )}
                              value={run.view.sourceFilter}
                              onChange={(e) =>
                                setFilter({ sourceFilter: e.target.value })
                              }
                            >
                              <option value="all">
                                {t("assessments:aiWorkspace.allSources")}
                              </option>
                              {run.sourceSnapshot.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 text-xs">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs font-semibold text-slate-700 hover:text-sky-700"
                              disabled={busy}
                              onClick={() =>
                                store.select(
                                  run.id,
                                  visible.map((p) => p.id),
                                  true,
                                )
                              }
                            >
                              {t("assessments:aiWorkspace.selectDisplayed", {
                                count: visible.length,
                              })}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs font-semibold text-slate-700 hover:text-sky-700"
                              disabled={busy}
                              onClick={() =>
                                store.select(
                                  run.id,
                                  run.proposals.map((p) => p.id),
                                  false,
                                )
                              }
                            >
                              {t("assessments:aiWorkspace.clearSelection")}
                            </Button>
                            <span className="ml-auto font-medium text-slate-500 tabular-nums">
                              {t("assessments:aiWorkspace.resultCount", {
                                shown: visible.length,
                                total: filtered.length,
                              })}
                            </span>
                          </div>
                        </div>
                        <ol className="space-y-3.5">
                          {visible.map((p, i) => {
                            const blockers = proposalIssues(
                              p,
                              "review",
                              lookups,
                            ).filter(
                              (issue) => issue.severity === "blocker",
                            ).length;
                            const firstQuestion = p.draft.questions[0];
                            return (
                              <li
                                key={p.id}
                                data-ai-proposal={p.id}
                                className={`group relative flex min-w-0 items-start gap-3.5 rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs ${
                                  p.selected
                                    ? "border-sky-300 bg-sky-50/20 shadow-xs ring-1 ring-sky-200"
                                    : "border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  className="mt-1.5 h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                                  checked={p.selected}
                                  disabled={busy}
                                  aria-label={t(
                                    "assessments:aiWorkspace.selectProposal",
                                    { number: i + 1 },
                                  )}
                                  onChange={(e) =>
                                    store.select(
                                      run.id,
                                      [p.id],
                                      e.target.checked,
                                    )
                                  }
                                />

                                {/* FIRST BUTTON IN DOM: Main interactive proposal card to open editor */}
                                <button
                                  type="button"
                                  className="min-w-0 flex-1 text-left cursor-pointer group/card focus:outline-none"
                                  disabled={busy}
                                  onClick={() => {
                                    writeView({
                                      proposalId: p.id,
                                      listScroll: main.current?.scrollTop ?? 0,
                                    });
                                  }}
                                >
                                  {/* Header badges */}
                                  <div className="mb-2 flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700">
                                      #{i + 1}
                                    </span>
                                    <span className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-700 border border-sky-100">
                                      {t(
                                        `assessments:aiWorkspace.skill${p.draft.skillCode}`,
                                      )}
                                    </span>
                                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                      {proposalLevel(p) === "mixed"
                                        ? t(
                                            "assessments:aiWorkspace.mixedLevels",
                                          )
                                        : (proposalLevel(p) ??
                                          t(
                                            "assessments:aiWorkspace.incompleteLevel",
                                          ))}
                                    </span>
                                    {p.draft.kind === "questionSet" && (
                                      <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-100">
                                        {t("assessments:aiWorkspace.setCount", {
                                          count: p.draft.questions.length,
                                        })}
                                      </span>
                                    )}

                                    <span
                                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${proposalApproval(p) === "Approved" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                                    >
                                      {t(
                                        proposalApproval(p) === "Approved"
                                          ? "assessments:catalog.reviewStatus.Approved"
                                          : "assessments:catalog.reviewStatus.Draft",
                                      )}
                                    </span>
                                    {blockers > 0 && (
                                      <span className="text-xs text-amber-800">
                                        {t(
                                          "assessments:aiWorkspace.blockerCount",
                                          { count: blockers },
                                        )}
                                      </span>
                                    )}
                                    {isSaved(p) &&
                                      proposalApproval(p) === "Draft" && (
                                        <span className="text-xs text-slate-500">
                                          {t(
                                            run.live
                                              ? "assessments:live.documentSaved"
                                              : "assessments:aiWorkspace.saved",
                                          )}
                                        </span>
                                      )}
                                  </div>

                                  {/* Reading passage excerpt if questionSet */}
                                  {p.draft.kind === "questionSet" &&
                                    p.draft.text && (
                                      <div className="mb-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1">
                                          <FileText
                                            size={13}
                                            className="text-sky-600"
                                          />
                                          <span>
                                            {p.draft.title ||
                                              t(
                                                "assessments:authoring.passage",
                                              )}
                                          </span>
                                        </div>
                                        <p className="text-xs leading-5 text-slate-600 line-clamp-2 italic">
                                          "{p.draft.text}"
                                        </p>
                                      </div>
                                    )}

                                  {p.warnings && p.warnings.length > 0 && (
                                    <ul className="mb-2 space-y-1 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                                      {p.warnings.map((warning, index) => (
                                        <li key={`${warning}-${index}`}>
                                          {t(
                                            `assessments:live.proposalWarnings.${warning}`,
                                            {
                                              defaultValue: t(
                                                "assessments:live.proposalWarnings.checkContent",
                                              ),
                                            },
                                          )}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {/* Prompt */}
                                  <div className="text-sm font-bold leading-6 text-slate-900 group-hover/card:text-sky-800 transition-colors">
                                    {firstQuestion?.prompt ||
                                      proposalTitle(p) ||
                                      t("assessments:aiWorkspace.untitled")}
                                  </div>

                                  {/* Answer options preview grid */}
                                  {firstQuestion?.options &&
                                    firstQuestion.options.length > 0 && (
                                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        {firstQuestion.options.map(
                                          (opt, optIndex) => {
                                            const letter = String.fromCharCode(
                                              65 + optIndex,
                                            );
                                            return (
                                              <div
                                                key={opt.optionKey}
                                                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-5 transition-all ${
                                                  opt.isCorrect
                                                    ? "border-emerald-300 bg-emerald-50/80 text-emerald-950 font-medium ring-1 ring-emerald-200/80"
                                                    : "border-slate-200/80 bg-slate-50/50 text-slate-700"
                                                }`}
                                              >
                                                <span
                                                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
                                                    opt.isCorrect
                                                      ? "bg-emerald-600 text-white"
                                                      : "bg-slate-200/80 text-slate-600"
                                                  }`}
                                                >
                                                  {letter}
                                                </span>
                                                <span className="flex-1 break-words">
                                                  {opt.content || "—"}
                                                </span>
                                                {opt.isCorrect && (
                                                  <Check
                                                    size={13}
                                                    className="shrink-0 text-emerald-600 mt-0.5"
                                                  />
                                                )}
                                              </div>
                                            );
                                          },
                                        )}
                                      </div>
                                    )}

                                  {/* Explanation Rationale Box */}
                                  {firstQuestion?.explanation?.rationale && (
                                    <div className="mt-2.5 rounded-lg border border-emerald-100/90 bg-emerald-50/40 px-3 py-2 text-xs text-emerald-950">
                                      <span className="font-bold mr-1">
                                        💡{" "}
                                        {t("assessments:authoring.explanation")}
                                        :
                                      </span>
                                      <span className="line-clamp-2 text-slate-700 font-normal">
                                        {firstQuestion.explanation.rationale}
                                      </span>
                                    </div>
                                  )}

                                  {/* Citation snippet footer */}
                                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                                    <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                                      <FileText
                                        size={12}
                                        className="text-sky-600"
                                      />
                                      {p.references
                                        .map(
                                          (r) =>
                                            `${run.sourceSnapshot.find((s) => s.id === r.sourceId)?.name ?? ""} (${r.location})`,
                                        )
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-semibold text-sky-700 group-hover/card:underline">
                                      {t("assessments:authoring.editQuestion")}
                                      <ChevronRight size={14} />
                                    </span>
                                  </div>
                                </button>

                                {/* Secondary actions column on right */}
                                <div className="flex shrink-0 flex-col items-end gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                                    aria-label={t(
                                      "assessments:aiWorkspace.deleteProposal",
                                      { number: i + 1 },
                                    )}
                                    onClick={() => setRemove(p.id)}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                        {!filtered.length && (
                          <div className="rounded-xl border border-dashed p-6 text-center">
                            <p className="text-sm text-slate-600">
                              {t(
                                run.live && !run.proposals.length
                                  ? "assessments:live.noDocumentQuestions"
                                  : "assessments:aiWorkspace.noResults",
                              )}
                            </p>
                            {run.proposals.length > 0 && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={resetFilters}
                              >
                                {t("assessments:aiWorkspace.resetFilters")}
                              </Button>
                            )}
                          </div>
                        )}
                        <div ref={sentinel} className="text-center">
                          {visible.length < filtered.length && (
                            <Button
                              variant="outline"
                              onClick={() =>
                                writeView({ limit: run.view.limit + 20 })
                              }
                            >
                              {t("assessments:aiWorkspace.loadMore")}
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </main>
            {run.proposals.length > 0 && (
              <footer className="shrink-0 space-y-2 border-t border-slate-200 bg-white px-3 py-3 sm:px-5">
                {approveError && (
                  <p role="alert" className="text-xs leading-5 text-red-700">
                    {t("assessments:aiWorkspace.reviewRequired")}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-xs font-semibold text-slate-600">
                    {t("assessments:aiWorkspace.selectedCount", {
                      count: selected.length,
                    })}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={
                      busy ||
                      !selected.length ||
                      selected.some((p) => p.draft.kind !== "question")
                    }
                    onClick={() => {
                      setBatchCefr("");
                      setBatchObjective("");
                      setBatchError(false);
                      setBatch(true);
                    }}
                  >
                    {t("assessments:aiWorkspace.batchEdit")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !selected.length}
                    onClick={() => {
                      void save("draft");
                    }}
                  >
                    {t("assessments:aiWorkspace.saveDrafts")}
                  </Button>
                  {!run.live && (
                    <Button
                      size="sm"
                      disabled={busy || !approveTargets.length}
                      onClick={requestApproval}
                    >
                      {t("assessments:aiWorkspace.approveSelected")}
                    </Button>
                  )}
                </div>
                <details className="text-xs leading-5 text-slate-500">
                  <summary className="cursor-pointer">
                    {t("assessments:aiWorkspace.savingHelp")}
                  </summary>
                  <p className="mt-1">
                    {t(
                      run.live
                        ? "assessments:live.documentSaveHelp"
                        : "assessments:aiWorkspace.saveHelp",
                    )}
                  </p>
                </details>
              </footer>
            )}
          </div>
        </div>
        {approve && (
          <FastApproveConfirmDialog
            open
            bankType={run.bank}
            totalSelectedCount={approveTargets.length}
            cleanCount={approveTargets.length - warningCount}
            warningCount={warningCount}
            isSubmitting={run.busy}
            onClose={() => setApprove(false)}
            onConfirm={async (options) => {
              await save(
                "approve",
                options.onlyZeroWarningItems,
                options.reviewComment,
              );
            }}
          />
        )}
        <Modal
          open={batch}
          title={t("assessments:aiWorkspace.batchEdit")}
          onClose={() => setBatch(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setBatch(false)}>
                {t("common:actions.cancel")}
              </Button>
              <Button
                disabled={!batchCefr && !batchObjective}
                onClick={() => {
                  try {
                    store.batch(
                      run.id,
                      selected.map((p) => p.id),
                      {
                        cefr: batchCefr ? (batchCefr as CefrBand) : undefined,
                        objectiveId: batchObjective
                          ? Number(batchObjective)
                          : undefined,
                      },
                    );
                    setBatch(false);
                  } catch {
                    setBatchError(true);
                  }
                }}
              >
                {t("assessments:aiWorkspace.applyChanges")}
              </Button>
            </>
          }
        >
          <p className="mb-4 text-sm leading-6 text-slate-600">
            {t("assessments:aiWorkspace.batchHelp")}
          </p>
          <label className="block space-y-2 text-sm font-medium">
            {t("assessments:aiWorkspace.levels")}
            <select
              className={controlClass}
              value={batchCefr}
              onChange={(e) => setBatchCefr(e.target.value)}
            >
              <option value="">
                {t("assessments:aiWorkspace.keepCurrent")}
              </option>
              {ALL_CEFR_BANDS.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="mt-4 block space-y-2 text-sm font-medium">
            {t("assessments:aiWorkspace.objective")}
            <select
              className={controlClass}
              value={batchObjective}
              onChange={(e) => setBatchObjective(e.target.value)}
            >
              <option value="">
                {t("assessments:aiWorkspace.keepCurrent")}
              </option>
              {batchObjectives.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          {batchError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {t("assessments:aiWorkspace.batchIncompatible")}
            </p>
          )}
        </Modal>
        <ConfirmDialog
          open={Boolean(remove)}
          title={t("assessments:aiWorkspace.deleteProposalTitle")}
          description={t("assessments:aiWorkspace.deleteProposalHelp")}
          helpText=""
          onCancel={() => setRemove(null)}
          onConfirm={() => {
            if (remove) store.remove(run.id, remove);
            setRemove(null);
          }}
        />
        <ConfirmDialog
          open={newRunRequested || blocked.state === "blocked"}
          busy={run.busy}
          tone="primary"
          title={t("assessments:aiWorkspace.leaveTitle")}
          description={t(
            run.live
              ? "assessments:live.documentLeaveHelp"
              : "assessments:aiWorkspace.leaveHelp",
          )}
          helpText=""
          confirmLabel={t("assessments:aiWorkspace.leaveConfirm")}
          onCancel={() => {
            setNewRunRequested(false);
            if (blocked.state === "blocked") blocked.reset();
          }}
          onConfirm={() => {
            if (!run.live && run.status === "processing")
              void store.cancel(run.id);
            setNewRunRequested(false);
            if (blocked.state === "blocked") blocked.proceed();
            else if (newRunRequested) startNewRun();
          }}
        />
      </div>
    </CatalogLookupContext.Provider>
  );
}
