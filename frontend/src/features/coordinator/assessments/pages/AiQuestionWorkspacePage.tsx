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
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  List,
  Loader2,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, Modal } from "@/components/ui";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { SkillBadge } from "../components/SkillBadge";
import { cn } from "@/shared/utils/cn";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useTranslation } from "@/shared/i18n";
import { UiNotice } from "@/shared/i18n/message";
import { AiSourcePanel } from "../ai/AiSourcePanel";
import { AiDocumentUpload } from "../ai/AiDocumentUpload";
import { AiProposalCard } from "../ai/AiProposalCard";
import { useApprovalQueue } from "../ai/useApprovalQueue";

import { AiGenerationSettings } from "../ai/AiGenerationSettings";
import { AiProposalEditor } from "../ai/AiProposalEditor";
import { aiWorkspaceStore as store } from "../ai/aiWorkspaceStore";
import {
  filterProposals,
  proposalApproval,
  isSaved,
  proposalIssues,
  proposalTitle,
  unconfirmedAiAnswerQuestions,
  type AiRun,
  type AiProposal,
} from "../ai/aiWorkspaceModel";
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
  const missingLevels = useMemo(
    () =>
      summary.data?.approvedCefrCounts
        ? ALL_CEFR_BANDS.filter(
            (band) => (summary.data?.approvedCefrCounts?.[band] ?? 0) === 0,
          )
        : [],
    [summary.data],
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
  const [approvingDirect, setApprovingDirect] = useState(false);
  const [singleApprovalId, setSingleApprovalId] = useState<string | null>(null);
  const approvalInFlight = useRef(false);
  const [batch, setBatch] = useState(false);
  const [batchCefr, setBatchCefr] = useState("");
  const [batchDetailLabel, setBatchDetailLabel] = useState("");
  const [batchError, setBatchError] = useState(false);
  const [remove, setRemove] = useState<string | null>(null);
  const [approveError, setApproveError] = useState(false);
  const [viewMode, setViewMode] = useState<
    "proposals" | "sources" | "setup" | null
  >(null);
  const prevRunMetaRef = useRef<{
    id: string;
    status?: string;
    count: number;
  }>({ id: "", status: undefined, count: 0 });
  useEffect(() => {
    const prev = prevRunMetaRef.current;
    const currentId = run?.id ?? runId;
    const currentStatus = run?.status;
    const currentCount = run?.proposals.length ?? 0;

    if (prev.id !== currentId) {
      setViewMode(null);
    } else if (
      (prev.status === "processing" &&
        currentStatus !== "processing" &&
        currentCount > 0) ||
      (prev.count === 0 && currentCount > 0 && currentStatus !== "processing")
    ) {
      setViewMode("proposals");
    }

    prevRunMetaRef.current = {
      id: currentId,
      status: currentStatus,
      count: currentCount,
    };
  }, [run?.id, runId, run?.status, run?.proposals.length]);
  const [railStatusFilter, setRailStatusFilter] = useState<
    "all" | "pending" | "approved"
  >("all");
  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 900px)").matches
      : true,
  );
  const main = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const queue = useApprovalQueue(main, run?.id ?? runId);
  const active = run?.proposals.find(
    (p) => p.id === run.view.proposalId && proposalApproval(p) !== "Approved",
  );
  const filtered = run ? filterProposals(run, queue.heldIds) : [];
  const selected = active
    ? [active]
    : (run?.proposals.filter(
        (p) => p.selected && proposalApproval(p) !== "Approved",
      ) ?? []);
  const visible = filtered.slice(0, run?.view.limit ?? 20);
  const listVisible = Boolean(
    run && (run.status === "ready" || run.proposals.length),
  );
  const activeId = active?.id;
  const busy = Boolean(
    run?.busy ||
      approvingDirect ||
      queue.heldIds.length ||
      run?.status === "processing",
  );
  const writeView = (patch: Partial<AiRun["view"]>) => {
    if (run) store.view(run.id, patch);
  };
  useEffect(() => {
    if (!activeId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !approvingDirect && !batch && !remove) {
        if (run) store.view(run.id, { proposalId: null });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, approvingDirect, batch, remove, run]);
  const resetFilters = () =>
    writeView({
      query: "",
      skill: "all",
      level: "all",
      sourceFilter: "all",
      limit: 20,
    });
  const setFilter = (patch: Partial<AiRun["view"]>) => {
    writeView({ ...patch, limit: 20, listScroll: 0 });
    main.current?.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (!run?.dirty && run?.status !== "processing") return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [run?.dirty, run?.status]);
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
  const splitSources = (
    sourceIds: string[],
    targetMode?: "ExtractQuestions" | "GenerateQuestions",
  ) => {
    const next = store.splitSourcesToNewRun(run.id, sourceIds, targetMode);
    if (!next) return;
    allowConfirmedNavigation.current = true;
    void navigate(
      `/coordinator/question-bank/ai/${next.id}?bank=${run.bank}${previewMode ? "&preview=1" : ""}`,
      { state },
    );
  };
  const openBank = (proposal?: AiProposal) => {
    const query = new URLSearchParams({ bank: run.bank, status: "Approved" });
    if (previewMode) query.set("preview", "1");
    if (proposal) query.set("q", proposalTitle(proposal).slice(0, 120));
    void navigate(`/coordinator/question-bank?${query}`);
  };
  const save = async (
    mode: "draft" | "approve",
    targetIds?: string[],
    single = false,
  ) => {
    const ids = targetIds ?? selected.map((p) => p.id);
    if (!ids.length) return;
    const latestRun = store.get(run.id) ?? run;
    const revisions = Object.fromEntries(
      latestRun.proposals
        .filter((p) => ids.includes(p.id))
        .map((p) => [p.id, p.revision]),
    );
    if (mode === "approve") queue.hold(ids);
    try {
      const result = await store.commit(
        run.id,
        ids,
        mode,
        false,
        "",
        mode === "approve" ? revisions : undefined,
        undefined,
        mode === "approve",
      );
      const current = store.get(run.id)!;
      const approved = current.proposals.filter(
        (p) => ids.includes(p.id) && proposalApproval(p) === "Approved",
      );
      if (mode === "approve") {
        queue.finish(
          approved.map((p) => p.id),
          filterProposals(current, ids).map((p) => p.id),
        );
        if (approved.some((p) => p.id === current.view.proposalId))
          store.view(run.id, { proposalId: null });
      }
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
        const notify = result.saved > 0 ? toast.success : toast.warning;
        const approvedItem = approved.length === 1 ? approved[0] : undefined;
        notify(
          <UiNotice
            message={{
              key:
                mode === "draft"
                  ? run.live
                    ? "assessments:live.documentSavedDraftCount"
                    : "assessments:aiWorkspace.savedDraftCount"
                  : single && approvedItem
                    ? approvedItem.draft.kind === "questionSet"
                      ? "assessments:reviewQueue.approvedSet"
                      : "assessments:reviewQueue.approvedQuestion"
                    : run.live
                      ? "assessments:live.documentApprovedCount"
                      : "assessments:aiWorkspace.approvedCount",
              values: {
                count: result.saved,
                number: approvedItem
                  ? current.proposals.findIndex(
                      (p) => p.id === approvedItem.id,
                    ) + 1
                  : 0,
              },
            }}
          />,
          {
            id: `ai-approval-${run.id}`,
            duration: 4500,
            description:
              result.skipped > 0 ? (
                <UiNotice
                  message={{
                    key: "assessments:documentFlow.keptDraftCount",
                    values: { count: result.skipped },
                  }}
                />
              ) : undefined,
            action:
              mode === "approve" && result.saved > 0
                ? {
                    label: (
                      <UiNotice
                        message={{ key: "assessments:reviewQueue.viewInBank" }}
                      />
                    ),
                    onClick: () => openBank(approvedItem),
                  }
                : undefined,
          },
        );
      }
      setApproveError(false);
    } catch (error) {
      if (mode === "approve") {
        queue.finish([], []);
        throw error;
      }
    }
  };

  const approveDirectly = async (items = selected, singleId?: string) => {
    if (
      approvalInFlight.current ||
      run.busy ||
      queue.heldIds.length ||
      run.status === "processing"
    )
      return;
    const eligible = items.filter((p) => proposalApproval(p) !== "Approved");
    if (!eligible.length) return;

    const structuralIssuesById = new Map(
      eligible.map((p) => [
        p.id,
        proposalIssues(p, "review", lookups).filter(
          (issue) =>
            issue.severity === "blocker" &&
            issue.code !== "AI_ANSWER_UNCONFIRMED",
        ),
      ]),
    );
    const blockedItems = eligible.filter(
      (p) => (structuralIssuesById.get(p.id)?.length ?? 0) > 0,
    );
    const readyItems = eligible.filter(
      (p) => (structuralIssuesById.get(p.id)?.length ?? 0) === 0,
    );

    if (blockedItems.length > 0) {
      store.showIssues(
        run.id,
        blockedItems.map((p) => p.id),
      );
    }
    if (!readyItems.length) {
      toast.warning(
        <UiNotice
          message={{
            key: "assessments:aiWorkspace.approveBlockedToast",
            values: { count: blockedItems.length },
          }}
        />,
      );
      if (singleId) {
        const firstField = structuralIssuesById.get(singleId)?.[0]?.field;
        const target = eligible.find((p) => p.id === singleId);
        if (target) openProposalEditor(target, firstField);
      }
      return;
    }

    approvalInFlight.current = true;
    setApprovingDirect(true);
    setSingleApprovalId(singleId ?? null);
    setApproveError(false);
    queue.rememberFocus(readyItems.map((proposal) => proposal.id));

    try {
      const needsConfirmIds = readyItems
        .filter((p) => unconfirmedAiAnswerQuestions(p).length > 0)
        .map((p) => p.id);
      if (needsConfirmIds.length > 0) {
        store.confirmAiAnswersBatch(run.id, needsConfirmIds);
      }
      await save(
        "approve",
        readyItems.map((p) => p.id),
        Boolean(singleId),
      );
    } catch {
      toast.error(
        <UiNotice message={{ key: "assessments:live.errors.DEFAULT" }} />,
      );
    } finally {
      approvalInFlight.current = false;
      setApprovingDirect(false);
      setSingleApprovalId(null);
      void client.invalidateQueries({ queryKey: ["question-catalog"] });
    }
  };

  const approveTargets = selected.filter(
    (p) =>
      !isSaved(p) ||
      (p.savedEntry?.entryKind === "question"
        ? p.savedEntry.item
        : p.savedEntry?.set
      )?.reviewStatus !== "Approved",
  );
  const pendingCount = run.proposals.filter(
    (p) => proposalApproval(p) !== "Approved",
  ).length;
  const approvedCount = run.proposals.length - pendingCount;
  const selectableVisible = visible.filter(
    (p) => proposalApproval(p) !== "Approved",
  );
  const selectedVisibleCount = selectableVisible.filter(
    (p) => p.selected,
  ).length;
  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectedVisibleCount === selectableVisible.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;
  const batchSkills = [...new Set(selected.map((p) => p.draft.skillCode))];
  const batchLabelSuggestions =
    batchSkills.length === 1
      ? (lookups.detailLabelsBySkill?.[batchSkills[0]] ?? [])
      : [];
  const errorKey =
    run.error &&
    [
      "fileInvalid",
      "fileDuplicate",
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
  const activeSources = run.sources.filter((s) => !s.removed);
  const hasProposals = run.proposals.length > 0;
  const effectiveView: "proposals" | "sources" | "setup" =
    run.status === "processing"
      ? "setup"
      : viewMode === "sources" && activeSources.length > 0
        ? "sources"
        : viewMode === "setup"
          ? "setup"
          : hasProposals
            ? "proposals"
            : "setup";
  const pendingProposals = run.proposals.filter(
    (p) => proposalApproval(p) !== "Approved",
  );
  const activeProposalNumber = active
    ? run.proposals.findIndex((p) => p.id === active.id) + 1
    : null;
  const activePendingIndex = active
    ? pendingProposals.findIndex((p) => p.id === active.id)
    : -1;
  const totalQuestionsCount = run.proposals.reduce(
    (sum, proposal) => sum + proposal.draft.questions.length,
    0,
  );
  const approvalPercent = hasProposals
    ? Math.round((approvedCount / run.proposals.length) * 100)
    : 0;
  const bankLabel = t(
    run.bank === "Placement"
      ? "assessments:aiWorkspace.placementBank"
      : "assessments:aiWorkspace.practiceBank",
  );
  const railProposals = run.proposals.filter((p) => {
    const isApproved = proposalApproval(p) === "Approved";
    if (railStatusFilter === "pending") return !isApproved;
    if (railStatusFilter === "approved") return isApproved;
    return true;
  });

  const openProposalEditor = (proposal: AiProposal, field?: string) => {
    store.showIssues(run.id, [proposal.id]);
    writeView({
      proposalId: proposal.id,
      focusField: field,
    });
  };
  const jumpToProposalInList = (proposal: AiProposal) => {
    if (active) {
      if (proposalApproval(proposal) !== "Approved") {
        openProposalEditor(proposal);
      }
      return;
    }
    setViewMode("proposals");
    const filteredIdx = filtered.findIndex((p) => p.id === proposal.id);
    if (filteredIdx >= (run.view.limit ?? 20)) {
      writeView({ limit: filteredIdx + 10 });
    }
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-ai-proposal="${proposal.id}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };
  const openSourceCitation = (sourceId: string, segmentId: string) => {
    writeView({
      proposalId: null,
      sourceOpen: true,
      sourceId,
      segmentId,
      sourceReveal: (run.view.sourceReveal ?? 0) + 1,
    });
    setViewMode("sources");
  };

  return (
    <CatalogLookupContext.Provider value={lookups}>
      {/* Cloned floating-card shell matching Mentor TeachingWorkspacePage */}
      <div
        ref={main}
        className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent"
        data-ai-workspace
      >
        {/* ─── 1. Floating Transparent Top Bar on Canvas ─── */}
        <header className="relative z-30 shrink-0 px-4 py-2 sm:px-5 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-1 flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
                <button
                  type="button"
                  disabled={run.busy}
                  onClick={back}
                  className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
                >
                  <ChevronLeft className="size-4" />
                  {t("assessments:authoring.backToBank")}
                </button>
                <span aria-hidden="true">/</span>
                <span className="truncate">{bankLabel}</span>
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <h1 className="min-w-0 break-words text-xl font-semibold text-ink">
                  {t(
                    run.live
                      ? "assessments:live.addFromDocument"
                      : "assessments:aiWorkspace.title",
                  )}
                </h1>
                {hasProposals && (
                  <span className="hidden items-center gap-1.5 text-xs tabular-nums text-ink-muted sm:inline-flex">
                    <CheckCircle2 className="size-3.5 text-emerald-600" />
                    {t("assessments:reviewQueue.progress", {
                      pending: pendingCount,
                      reviewed: approvedCount,
                      total: run.proposals.length,
                    })}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Floating White Pill Nav + New Run */}
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              <nav
                aria-label={t("assessments:live.addFromDocument")}
                className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1"
              >
                {hasProposals && (
                  <button
                    type="button"
                    aria-current={
                      effectiveView === "proposals" ? "page" : undefined
                    }
                    onClick={() => setViewMode("proposals")}
                    className={cn(
                      "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-colors sm:px-3",
                      effectiveView === "proposals"
                        ? "bg-brand-50 font-semibold text-brand-800"
                        : "text-ink-muted hover:bg-slate-100 hover:text-ink",
                    )}
                  >
                    <List className="size-4 shrink-0" />
                    <span>{t("assessments:aiWorkspace.railProposals")}</span>
                    <span className="text-xs tabular-nums">{pendingCount}</span>
                  </button>
                )}

                {activeSources.length > 0 && (
                  <button
                    type="button"
                    data-ai-source-trigger
                    aria-current={
                      effectiveView === "sources" ? "page" : undefined
                    }
                    onClick={() => setViewMode("sources")}
                    className={cn(
                      "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-colors sm:px-3",
                      effectiveView === "sources"
                        ? "bg-brand-50 font-semibold text-brand-800"
                        : "text-ink-muted hover:bg-slate-100 hover:text-ink",
                    )}
                  >
                    <FileText className="size-4 shrink-0" />
                    <span>{t("assessments:aiWorkspace.railSources")}</span>
                    <span className="text-xs tabular-nums">
                      {activeSources.length}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  aria-current={effectiveView === "setup" ? "page" : undefined}
                  onClick={() => setViewMode("setup")}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs transition-colors sm:px-3",
                    effectiveView === "setup"
                      ? "bg-brand-50 font-semibold text-brand-800"
                      : "text-ink-muted hover:bg-slate-100 hover:text-ink",
                  )}
                >
                  <SlidersHorizontal className="size-4 shrink-0" />
                  <span>{t("assessments:aiWorkspace.tabs.setup")}</span>
                </button>
              </nav>

              <Button
                size="sm"
                variant="outline"
                className="bg-white"
                disabled={run.busy || run.status === "processing"}
                onClick={() => {
                  if (hasPendingWork) setNewRunRequested(true);
                  else startNewRun();
                }}
              >
                <Plus size={14} />
                {t("assessments:aiWorkspace.newRun")}
              </Button>
            </div>
          </div>
        </header>

        {/* Collapsed Left Card Re-open Bar */}
        {effectiveView === "proposals" && hasProposals && !panelOpen && (
          <div className="mx-4 mb-3 sm:mx-5 lg:mx-6">
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-between bg-white min-[900px]:w-auto"
              onClick={() => setPanelOpen(true)}
            >
              <span className="inline-flex items-center gap-2">
                <List className="size-4 shrink-0 text-brand-600" />
                {t("assessments:aiWorkspace.railProposals")} (
                {run.proposals.length})
              </span>
              <span className="inline-flex items-center gap-1.5 font-normal text-ink-muted">
                {t("assessments:aiWorkspace.showPanel")}
                <ChevronDown className="size-4" />
              </span>
            </Button>
          </div>
        )}

        {/* ─── 2. 2-Column Floating Rounded-2xl Cards over Sky-Blue Grid Canvas ─── */}
        <div className="mx-4 mb-5 flex min-w-0 flex-1 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
          {/* Left Floating Card: Compact Proposal Index (exact ClassMasterPanel clone) */}
          {effectiveView === "proposals" && hasProposals && panelOpen && (
            <aside className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line/70 bg-white min-[900px]:sticky min-[900px]:top-2 min-[900px]:max-h-[calc(100vh-140px)] min-[900px]:w-56">
              <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
                <h2 className="text-sm font-semibold text-ink">
                  {t("assessments:aiWorkspace.railProposals")}
                </h2>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  aria-label={t("assessments:aiWorkspace.hidePanel")}
                  title={t("assessments:aiWorkspace.hidePanel")}
                  className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  <ChevronLeft className="size-4" />
                </button>
              </div>

              {/* Slim Progress + 3-Pill Status Filter */}
              <div className="shrink-0 px-4 pb-3">
                <div className="mb-1 flex justify-between gap-2 text-[10px] tabular-nums text-ink-muted">
                  <span>
                    {approvedCount} / {run.proposals.length}
                  </span>
                  <span>{approvalPercent}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-500 transition-all duration-300"
                    style={{ width: `${approvalPercent}%` }}
                  />
                </div>
                <div className="mt-2 flex rounded-lg bg-slate-50 p-0.5">
                  {(
                    [
                      ["all", "assessments:catalog.filterAll"],
                      ["pending", "assessments:aiWorkspace.filterPending"],
                      ["approved", "assessments:aiWorkspace.filterApproved"],
                    ] as const
                  ).map(([val, key]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={railStatusFilter === val}
                      onClick={() => setRailStatusFilter(val)}
                      className={cn(
                        "min-h-7 flex-1 rounded-md px-1 text-[10.5px] font-medium transition-colors",
                        railStatusFilter === val
                          ? "bg-white text-brand-800 shadow-sm"
                          : "text-ink-muted hover:text-ink",
                      )}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Quick-Jump Proposal List */}
              <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
                {railProposals.map((proposal) => {
                  const num =
                    run.proposals.findIndex((p) => p.id === proposal.id) + 1;
                  const isApproved = proposalApproval(proposal) === "Approved";
                  const isCurrent = active?.id === proposal.id;
                  const pIssues = proposalIssues(proposal, "review", lookups);
                  const hasBlocker = pIssues.some(
                    (issue) => issue.severity === "blocker",
                  );
                  const promptText =
                    proposal.draft.kind === "questionSet"
                      ? proposal.draft.title ||
                        proposal.draft.questions[0]?.prompt ||
                        t("assessments:aiWorkspace.untitled")
                      : proposal.draft.questions[0]?.prompt ||
                        t("assessments:aiWorkspace.untitled");
                  const cefrText =
                    proposal.draft.questions[0]?.targetCefr ??
                    proposal.originalSuggestion.cefr;
                  return (
                    <button
                      key={proposal.id}
                      type="button"
                      onClick={() => jumpToProposalInList(proposal)}
                      className={cn(
                        "flex min-h-10 w-full items-center gap-2 rounded-xl border border-transparent px-2 py-1.5 text-left transition-colors",
                        isCurrent
                          ? "border-brand-100 bg-brand-50 text-ink"
                          : "text-ink-muted hover:bg-slate-50 hover:text-ink",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-full",
                          isApproved
                            ? "bg-emerald-600 text-white"
                            : isCurrent
                              ? "border-2 border-brand-500 ring-2 ring-brand-100"
                              : hasBlocker
                                ? "border border-amber-400 bg-amber-50"
                                : "border border-slate-300 bg-white",
                        )}
                      >
                        {isApproved && <Check className="size-3" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block truncate text-xs leading-4",
                            isCurrent ? "font-semibold text-ink" : "text-ink",
                          )}
                        >
                          #{num} · {cefrText}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] leading-3 text-ink-muted">
                          {promptText}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>
          )}

          {/* Right Floating Main White Card */}
          <main
            tabIndex={-1}
            aria-label={t("assessments:aiWorkspace.results")}
            className="flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line/70 bg-white"
          >
            {run.error && (
              <div
                role="alert"
                className="mx-4 mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-800 sm:mx-5"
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

            {effectiveView === "sources" ? (
              <div className="min-h-[520px] flex-1">
                <AiSourcePanel run={run} embedded />
              </div>
            ) : effectiveView === "setup" ? (
              <div className="assessments-fade-enter space-y-4 p-4 sm:p-5">
                {run.live && activeSources.length === 0 ? (
                  <AiDocumentUpload run={run} variant="landing" />
                ) : (
                  <AiGenerationSettings
                    run={run}
                    missingLevels={missingLevels}
                    onSplitSources={splitSources}
                    onContinueInBackground={back}
                  />
                )}

                {run.status === "processing" && run.proposals.length === 0 && (
                  <div
                    aria-hidden="true"
                    className="assessments-fade-enter space-y-3"
                  >
                    {[1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="space-y-3 rounded-xl border border-line/80 bg-white p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div className="h-4 w-4 rounded assessments-shimmer" />
                            <div className="h-5 w-20 rounded-full assessments-shimmer" />
                            <div className="h-5 w-10 rounded-full assessments-shimmer" />
                          </div>
                          <div className="h-5 w-16 rounded-full assessments-shimmer" />
                        </div>
                        <div className="space-y-2 pl-6">
                          <div className="h-4 w-5/6 rounded assessments-shimmer" />
                          <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                            <div className="h-9 rounded-xl assessments-shimmer" />
                            <div className="h-9 rounded-xl assessments-shimmer" />
                            <div className="h-9 rounded-xl assessments-shimmer" />
                            <div className="h-9 rounded-xl assessments-shimmer" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {run.status === "cancelled" && (
                  <p
                    role="status"
                    className="rounded-xl border border-line/80 bg-slate-50/50 p-4 text-xs text-ink-muted"
                  >
                    {t("assessments:aiWorkspace.cancelled")}
                  </p>
                )}
              </div>
            ) : (
              <div className="assessments-fade-enter flex min-w-0 flex-1 flex-col">
                {/* Main White Card Top Bar (exact Communication B2 header clone) */}
                <div className="shrink-0 border-b border-line/60 px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div
                        aria-hidden="true"
                        className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
                      >
                        <strong className="text-lg font-semibold leading-6 tabular-nums">
                          {pendingCount}
                        </strong>
                        <span className="text-[10px] font-medium leading-3">
                          {t("assessments:catalog.unitQuestion")}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-lg font-semibold text-ink">
                          {activeSources.length > 0
                            ? activeSources.map((s) => s.name).join(", ")
                            : t("assessments:aiWorkspace.railProposals")}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-ink-muted">
                          <span aria-live="polite">
                            {t("assessments:documentFlow.resultsSummary", {
                              items: run.proposals.length,
                              questions: totalQuestionsCount,
                            })}
                          </span>
                          <span>·</span>
                          <span>
                            {t("assessments:documentFlow.selectedCount", {
                              count: selected.length,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {approveError && (
                    <p role="alert" className="mt-2 text-xs text-rose-700">
                      {t("assessments:aiWorkspace.reviewRequired")}
                    </p>
                  )}
                </div>

                {/* Card Body */}
                <div className="min-w-0 space-y-3.5 p-4 sm:p-5">
                  {run.live &&
                    run.sourceProgress &&
                    run.sourceProgress.hasMoreSources &&
                    (run.status === "ready" || run.status === "failed") && (
                      <section
                        aria-label={t("assessments:documentFlow.scopeTitle")}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200/80 bg-brand-50/50 px-3.5 py-2.5 text-xs text-brand-950"
                      >
                        <span className="font-semibold tabular-nums">
                          {t("assessments:documentFlow.coverage", {
                            processed: run.sourceProgress.processedSegments,
                            total: run.sourceProgress.totalSegments,
                          })}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            void store
                              .generate(run.id, 0, true)
                              .catch(() => {});
                          }}
                        >
                          {t("assessments:documentFlow.continue")}
                        </Button>
                      </section>
                    )}

                  {run.live && run.completing && (
                    <div
                      role="status"
                      data-testid="completion-status"
                      className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-2 text-xs font-medium text-brand-900"
                    >
                      <Loader2
                        size={14}
                        className="shrink-0 animate-spin text-brand-600"
                      />
                      <span>
                        {t("assessments:live.completingMissingDetails")}
                      </span>
                    </div>
                  )}

                  {run.live &&
                    !run.completing &&
                    run.completionStatus === "Failed" && (
                      <div
                        role="alert"
                        data-testid="completion-failed"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950"
                      >
                        <div className="flex items-center gap-2">
                          <AlertTriangle
                            size={14}
                            className="shrink-0 text-amber-600"
                          />
                          <span>
                            {t("assessments:live.completionFailedHelp")}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            void store.complete(run.id);
                          }}
                        >
                          {t("assessments:live.retryCompletion")}
                        </Button>
                      </div>
                    )}

                  {run.live && run.limitedByCount && (
                    <p
                      role="status"
                      data-testid="limited-by-count-notice"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900"
                    >
                      {t("assessments:live.limitedByCountNotice", {
                        count: run.settings.count ?? 40,
                      })}
                    </p>
                  )}

                  {/* Clean Compact Search & Filter Bar */}
                  {(pendingCount > 0 || queue.heldIds.length > 0) && (
                    <div className="space-y-2 rounded-xl border border-line/80 bg-slate-50/40 p-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                        <div className="relative col-span-2 min-w-0 sm:flex-1">
                          <Search
                            size={13}
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                          />
                          <input
                            type="search"
                            aria-label={t("assessments:aiWorkspace.search")}
                            placeholder={t("assessments:aiWorkspace.search")}
                            value={run.view.query}
                            onChange={(e) =>
                              setFilter({ query: e.target.value })
                            }
                            className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                          />
                        </div>
                        <CoordinatorSelectDropdown
                          size="sm"
                          ariaLabel={t("assessments:aiWorkspace.skills")}
                          value={run.view.skill}
                          onChange={(val) => setFilter({ skill: val })}
                          className="w-full min-w-0 sm:w-auto sm:min-w-[120px]"
                          options={[
                            {
                              value: "all",
                              label: t("assessments:aiWorkspace.allSkills"),
                            },
                            ...(
                              [
                                "Grammar",
                                "Vocabulary",
                                "Reading",
                                "Listening",
                              ] as const
                            ).map((s) => ({
                              value: s,
                              label: t(`assessments:aiWorkspace.skill${s}`),
                            })),
                          ]}
                        />
                        <CoordinatorSelectDropdown
                          size="sm"
                          ariaLabel={t("assessments:aiWorkspace.levels")}
                          value={run.view.level}
                          onChange={(val) => setFilter({ level: val })}
                          className="w-full min-w-0 sm:w-auto sm:min-w-[110px]"
                          options={[
                            {
                              value: "all",
                              label: t("assessments:aiWorkspace.allLevels"),
                            },
                            ...ALL_CEFR_BANDS.map((v) => ({
                              value: v,
                              label: v,
                            })),
                          ]}
                        />
                        {run.sourceSnapshot.length > 1 && (
                          <CoordinatorSelectDropdown
                            size="sm"
                            align="right"
                            ariaLabel={t(
                              "assessments:aiWorkspace.sourceFilter",
                            )}
                            value={run.view.sourceFilter}
                            onChange={(val) => setFilter({ sourceFilter: val })}
                            className="col-span-2 w-full min-w-0 sm:col-span-1 sm:w-auto sm:min-w-[130px]"
                            options={[
                              {
                                value: "all",
                                label: t("assessments:aiWorkspace.allSources"),
                              },
                              ...run.sourceSnapshot.map((s) => ({
                                value: s.id,
                                label: s.name,
                              })),
                            ]}
                          />
                        )}
                      </div>

                      <div className="flex items-center justify-end pt-0.5">
                        <span className="font-medium tabular-nums text-ink-subtle">
                          {t("assessments:aiWorkspace.resultCount", {
                            shown: visible.length,
                            total: filtered.length,
                          })}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Proposal Cards List */}
                  <ol className="space-y-3">
                    {visible.map((proposal) => (
                      <AiProposalCard
                        key={proposal.id}
                        run={run}
                        proposal={proposal}
                        number={
                          run.proposals.findIndex((p) => p.id === proposal.id) +
                          1
                        }
                        busy={busy}
                        approving={
                          singleApprovalId === proposal.id && approvingDirect
                        }
                        onApprove={() =>
                          void approveDirectly([proposal], proposal.id)
                        }
                        onSelect={(sel) =>
                          store.select(run.id, [proposal.id], sel)
                        }
                        onEdit={(field) => openProposalEditor(proposal, field)}
                        onRemove={() => setRemove(proposal.id)}
                        onCitation={(index) => {
                          const reference = proposal.references[index];
                          openSourceCitation(
                            reference.sourceId,
                            reference.segmentId,
                          );
                        }}
                      />
                    ))}
                  </ol>

                  {!filtered.length &&
                  pendingCount === 0 &&
                  approvedCount > 0 ? (
                    <div
                      data-ai-review-complete
                      tabIndex={-1}
                      className="assessments-stage-enter rounded-xl border border-emerald-200 bg-emerald-50/90 p-6 text-center"
                    >
                      <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="size-6" />
                      </div>
                      <h3 className="text-base font-bold text-emerald-950">
                        {run.live
                          ? t("assessments:reviewQueue.completeLive", {
                              count: approvedCount,
                            })
                          : t("assessments:reviewQueue.complete")}
                      </h3>
                      <p className="mx-auto mt-1.5 max-w-xl text-xs leading-5 text-emerald-900">
                        {run.live
                          ? t(
                              run.bank === "Placement"
                                ? "assessments:reviewQueue.completeHelpPlacement"
                                : "assessments:reviewQueue.completeHelpPractice",
                            )
                          : t("assessments:reviewQueue.completeHelp")}
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <Button size="sm" onClick={() => openBank()}>
                          {t("assessments:reviewQueue.openBank")}
                        </Button>
                        {run.live && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={run.busy}
                            onClick={() => startNewRun()}
                          >
                            {t("assessments:reviewQueue.addAnotherDocument")}
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    !filtered.length && (
                      <div className="rounded-xl border border-dashed border-line-dark bg-slate-50/30 p-6 text-center">
                        <p className="text-sm text-ink-muted">
                          {t(
                            run.live && !run.proposals.length
                              ? run.discardedProposalCount
                                ? "assessments:documentFlow.allDiscarded"
                                : "assessments:live.noDocumentQuestions"
                              : "assessments:aiWorkspace.noResults",
                          )}
                        </p>
                        {run.proposals.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={resetFilters}
                            className="mt-2"
                          >
                            {t("assessments:aiWorkspace.resetFilters")}
                          </Button>
                        )}
                      </div>
                    )
                  )}

                  <div ref={sentinel} className="text-center">
                    {visible.length < filtered.length && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          writeView({ limit: run.view.limit + 20 })
                        }
                      >
                        {t("assessments:aiWorkspace.loadMore")}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Sticky Bottom Selection & Direct Approval Bar */}
                {(pendingCount > 0 || queue.heldIds.length > 0) && (
                  <div
                    data-testid="ai-bottom-action-bar"
                    className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-line bg-white/95 px-4 py-3 backdrop-blur-sm sm:px-5"
                    style={{
                      boxShadow: "0 -6px 20px -10px rgba(15, 23, 42, 0.12)",
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || selectableVisible.length === 0}
                        onClick={() =>
                          store.select(
                            run.id,
                            selectableVisible.map((p) => p.id),
                            !allVisibleSelected,
                          )
                        }
                        aria-pressed={allVisibleSelected}
                        className={cn(
                          "inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40",
                          allVisibleSelected || someVisibleSelected
                            ? "border-brand-300 bg-brand-50 text-brand-900 hover:bg-brand-100/70"
                            : "border-line bg-slate-50 text-ink hover:border-brand-300 hover:bg-brand-50/40",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors",
                            allVisibleSelected
                              ? "border-brand-600 bg-brand-600 text-white"
                              : someVisibleSelected
                                ? "border-brand-500 bg-brand-100 text-brand-700"
                                : "border-slate-300 bg-white",
                          )}
                        >
                          {allVisibleSelected ? (
                            <Check className="size-3" />
                          ) : someVisibleSelected ? (
                            <Minus className="size-3" />
                          ) : null}
                        </span>
                        <span>
                          {t("assessments:aiWorkspace.selectAll", {
                            count: selectableVisible.length,
                          })}
                        </span>
                      </button>

                      {selected.length > 0 && (
                        <>
                          <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-800">
                            {t("assessments:aiWorkspace.selectedCountPill", {
                              count: selected.length,
                            })}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              store.select(
                                run.id,
                                run.proposals.map((p) => p.id),
                                false,
                              )
                            }
                            className="rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:opacity-40"
                          >
                            {t("assessments:aiWorkspace.clearSelection")}
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          busy ||
                          !selected.length ||
                          selected.some((p) => p.draft.kind !== "question")
                        }
                        onClick={() => {
                          setBatchCefr("");
                          setBatchDetailLabel("");
                          setBatchError(false);
                          setBatch(true);
                        }}
                      >
                        {t("assessments:aiWorkspace.batchEdit")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          busy ||
                          !selected.length ||
                          selected.every(
                            (proposal) =>
                              proposalApproval(proposal) === "Approved",
                          )
                        }
                        aria-label={t("assessments:aiWorkspace.saveDrafts")}
                        onClick={() => {
                          void save("draft");
                        }}
                      >
                        {t("assessments:aiWorkspace.quickSaveDraft")}
                      </Button>
                      <Button
                        size="sm"
                        isLoading={approvingDirect && !singleApprovalId}
                        disabled={busy || !approveTargets.length}
                        onClick={() => void approveDirectly()}
                        leadingIcon={
                          !(approvingDirect && !singleApprovalId) ? (
                            <CheckCircle2 className="size-3.5" />
                          ) : undefined
                        }
                      >
                        {approvingDirect && !singleApprovalId
                          ? t("assessments:aiWorkspace.approvingNow")
                          : approveTargets.length > 0
                            ? t("assessments:aiWorkspace.approveDirectCount", {
                                count: approveTargets.length,
                              })
                            : t("assessments:aiWorkspace.approveDirect")}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>
        </div>

        {/* ─── 3. Right Slide-Over Edit Drawer (replaces awkward full-page 1-question tab!) ─── */}
        {active && activeProposalNumber !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("assessments:aiWorkspace.itemPosition", {
              number: activeProposalNumber,
              total: run.proposals.length,
            })}
            className="fixed inset-0 z-[75] flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy) {
                writeView({ proposalId: null });
              }
            }}
          >
            <div className="assessments-drawer-in flex h-full w-full max-w-3xl flex-col border-l border-line bg-white shadow-xl">
              {/* Drawer Header with Prev / Next Stepping */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold tabular-nums text-brand-800">
                    #{activeProposalNumber}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="text-sm font-semibold text-ink">
                        {t("assessments:aiWorkspace.itemPosition", {
                          number: activeProposalNumber,
                          total: run.proposals.length,
                        })}
                      </h2>
                      <SkillBadge skill={active.draft.skillCode} />
                      <span className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-800">
                        {active.draft.questions[0]?.targetCefr ??
                          active.originalSuggestion.cefr}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={t("assessments:aiWorkspace.prevItem")}
                    title={t("assessments:aiWorkspace.prevItem")}
                    disabled={activePendingIndex <= 0 || busy}
                    onClick={() => {
                      const prev = pendingProposals[activePendingIndex - 1];
                      if (prev) openProposalEditor(prev);
                    }}
                    className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted transition-colors hover:bg-slate-50 hover:text-ink disabled:opacity-35"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("assessments:aiWorkspace.nextItem")}
                    title={t("assessments:aiWorkspace.nextItem")}
                    disabled={
                      activePendingIndex < 0 ||
                      activePendingIndex >= pendingProposals.length - 1 ||
                      busy
                    }
                    onClick={() => {
                      const next = pendingProposals[activePendingIndex + 1];
                      if (next) openProposalEditor(next);
                    }}
                    className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted transition-colors hover:bg-slate-50 hover:text-ink disabled:opacity-35"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("common:actions.close")}
                    disabled={busy}
                    onClick={() => writeView({ proposalId: null })}
                    className="ml-1 grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              {/* Drawer Scrollable Editor Body */}
              <div className="min-h-0 flex-1 overflow-y-auto bg-canvas/30 p-4 sm:p-5">
                <AiProposalEditor
                  key={active.id}
                  run={run}
                  proposal={active}
                  focusField={run.view.focusField}
                  onCitation={(i) => {
                    const ref = active.references[i];
                    openSourceCitation(ref.sourceId, ref.segmentId);
                  }}
                />
              </div>

              {/* Drawer Action Footer */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-white px-4 py-3 sm:px-5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => writeView({ proposalId: null })}
                >
                  {t("common:actions.close")}
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      void save("draft");
                    }}
                  >
                    {t("assessments:aiWorkspace.quickSaveDraft")}
                  </Button>
                  <Button
                    size="sm"
                    isLoading={
                      singleApprovalId === active.id && approvingDirect
                    }
                    disabled={busy}
                    onClick={() => void approveDirectly([active], active.id)}
                    leadingIcon={
                      !(singleApprovalId === active.id && approvingDirect) ? (
                        <CheckCircle2 className="size-3.5" />
                      ) : undefined
                    }
                  >
                    {singleApprovalId === active.id && approvingDirect
                      ? t("assessments:aiWorkspace.approvingNow")
                      : t("assessments:aiWorkspace.approveDirect")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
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
                disabled={
                  (!batchCefr && !batchDetailLabel.trim()) ||
                  batchDetailLabel.trim().length > 60
                }
                onClick={() => {
                  const trimmedLabel = batchDetailLabel.trim();
                  try {
                    store.batch(
                      run.id,
                      selected.map((p) => p.id),
                      {
                        cefr: batchCefr ? (batchCefr as CefrBand) : undefined,
                        detailLabel: trimmedLabel || undefined,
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
          <p className="mb-4 text-sm leading-6 text-ink-muted">
            {t("assessments:aiWorkspace.batchHelp")}
          </p>
          <div className="space-y-2 text-sm font-medium">
            <span className="block text-xs font-semibold text-ink-muted">
              {t("assessments:aiWorkspace.levels")}
            </span>
            <CoordinatorSelectDropdown
              size="lg"
              matchTriggerWidth
              value={batchCefr}
              onChange={(val) => setBatchCefr(val)}
              ariaLabel={t("assessments:aiWorkspace.levels")}
              options={[
                {
                  value: "",
                  label: t("assessments:aiWorkspace.keepCurrent"),
                },
                ...ALL_CEFR_BANDS.map((v) => ({ value: v, label: v })),
              ]}
            />
          </div>
          <label className="mt-4 block space-y-2 text-sm font-medium">
            <span className="flex items-center justify-between gap-2 text-xs font-semibold text-ink-muted">
              <span>{t("assessments:aiWorkspace.detailLabel")}</span>
              <span className="font-normal tabular-nums text-ink-subtle">
                {batchDetailLabel.trim().length}/60
              </span>
            </span>
            <input
              type="text"
              maxLength={60}
              list={
                batchLabelSuggestions.length > 0
                  ? "batch-detail-label-suggestions"
                  : undefined
              }
              className={controlClass}
              placeholder={t("assessments:authoring.detailLabelPlaceholder")}
              value={batchDetailLabel}
              onChange={(e) => setBatchDetailLabel(e.target.value)}
            />
            {batchLabelSuggestions.length > 0 && (
              <datalist id="batch-detail-label-suggestions">
                {batchLabelSuggestions.map((item) => (
                  <option key={item.label} value={item.label} />
                ))}
              </datalist>
            )}
          </label>
          {batchError && (
            <p role="alert" className="mt-3 text-sm text-rose-700">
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
          busy={run.busy}
          onConfirm={async () => {
            if (remove) {
              try {
                await store.remove(run.id, remove);
              } catch {
                return;
              }
            }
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
