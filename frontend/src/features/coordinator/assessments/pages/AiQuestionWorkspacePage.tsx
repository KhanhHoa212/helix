import {
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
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
  ArrowLeft,
  FileText,
  Loader2,
  PanelLeftOpen,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Modal } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useTranslation } from "@/shared/i18n";
import { UiNotice } from "@/shared/i18n/message";
import { AiSourcePanel } from "../ai/AiSourcePanel";
import { AiDocumentUpload } from "../ai/AiDocumentUpload";
import { AiProposalCard } from "../ai/AiProposalCard";
import { useApprovalQueue } from "../ai/useApprovalQueue";
import { normalizeApiError } from "@/shared/api/apiError";
import {
  catalogReviewStatus,
  summarizeCatalogApprovalIssues,
} from "../review/catalogApprovalSummary";
import { AiGenerationSettings } from "../ai/AiGenerationSettings";
import { AiProposalEditor } from "../ai/AiProposalEditor";
import { aiWorkspaceStore as store } from "../ai/aiWorkspaceStore";
import {
  filterProposals,
  proposalApproval,
  isSaved,
  proposalIssues,
  proposalReviewIssues,
  proposalTitle,
  type AiRun,
  type AiProposal,
} from "../ai/aiWorkspaceModel";
import { FastApproveConfirmDialog } from "../components/FastApproveConfirmDialog";
import { controlClass } from "../editor/AuthoringFields";
import {
  catalogApi,
  catalogPreviewEnabled,
  catalogBankFromParams,
  catalogErrorKey,
  type CatalogQualityCheck,
} from "../api/catalogApi";
import { CatalogLookupContext } from "../editor/CatalogLookupContext";
import {
  catalogLookupsFromSummary,
  previewCatalogLookups,
} from "../editor/catalogLookups";
import type { CatalogDirectorySnapshot } from "../directory/catalogDirectoryModel";
import { ALL_CEFR_BANDS, type CefrBand } from "../types/catalog";
import {
  readNumericLayoutPreference,
  writeNumericLayoutPreference,
} from "@/shared/ui/layoutPreferences";

const SOURCE_WIDTH_STORAGE_KEY = "helix.aiSourceWidth";
const DEFAULT_SOURCE_WIDTH = 360;
const MIN_SOURCE_WIDTH = 280;
const MAX_SOURCE_WIDTH = 680;

function readStoredSourceWidth(): number {
  return readNumericLayoutPreference(
    SOURCE_WIDTH_STORAGE_KEY,
    DEFAULT_SOURCE_WIDTH,
    MIN_SOURCE_WIDTH,
    MAX_SOURCE_WIDTH,
  );
}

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
  const [approve, setApprove] = useState(false);
  const [checkingQuality, setCheckingQuality] = useState(false);
  const [singleApprovalId, setSingleApprovalId] = useState<string | null>(null);
  const approvalInFlight = useRef(false);
  const [qualityChecks, setQualityChecks] = useState<
    Record<string, CatalogQualityCheck>
  >({});
  const checkedRevisions = useRef<Record<string, number>>({});
  const qualityController = useRef<AbortController | null>(null);
  useEffect(() => () => qualityController.current?.abort(), []);
  const [approvalSnapshot, setApprovalSnapshot] = useState<{
    runId: string;
    revisions: Record<string, number>;
    single?: boolean;
  }>({ runId: "", revisions: {} });
  const [batch, setBatch] = useState(false);
  const [batchCefr, setBatchCefr] = useState("");
  const [batchDetailLabel, setBatchDetailLabel] = useState("");
  const [batchError, setBatchError] = useState(false);
  const [remove, setRemove] = useState<string | null>(null);
  const [approveError, setApproveError] = useState(false);
  const [sourceWidth, setSourceWidth] = useState<number>(readStoredSourceWidth);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window === "undefined" ? 1440 : window.innerWidth,
  );
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const maxSourceWidth = Math.max(
    MIN_SOURCE_WIDTH,
    Math.min(MAX_SOURCE_WIDTH, Math.floor(viewportWidth * 0.55)),
  );
  const clampedSourceWidth = Math.min(
    maxSourceWidth,
    Math.max(MIN_SOURCE_WIDTH, sourceWidth),
  );
  const updateSourceWidth = useCallback(
    (next: number) => {
      const clamped = Math.round(
        Math.min(maxSourceWidth, Math.max(MIN_SOURCE_WIDTH, next)),
      );
      setSourceWidth(clamped);
      writeNumericLayoutPreference(SOURCE_WIDTH_STORAGE_KEY, clamped);
      if (run) {
        store.view(run.id, { sourceWide: clamped >= 440 });
      }
    },
    [maxSourceWidth, run],
  );
  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = clampedSourceWidth;
    const onMove = (ev: PointerEvent) =>
      updateSourceWidth(initial + (ev.clientX - startX));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const handleResizeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      updateSourceWidth(clampedSourceWidth - 24);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      updateSourceWidth(clampedSourceWidth + 24);
    } else if (e.key === "Home") {
      e.preventDefault();
      updateSourceWidth(MIN_SOURCE_WIDTH);
    } else if (e.key === "End") {
      e.preventDefault();
      updateSourceWidth(maxSourceWidth);
    }
  };
  const main = useRef<HTMLElement>(null);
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
  const listVisible =
    !active && Boolean(run && (run.status === "ready" || run.proposals.length));
  const activeId = active?.id;
  const listScroll = run?.view.listScroll ?? 0;
  const busy = Boolean(
    run?.busy ||
      approve ||
      checkingQuality ||
      queue.heldIds.length ||
      run?.status === "processing",
  );
  const sourcePanelOpen = Boolean(
    run?.view.sourceOpen && run.sources.some((source) => !source.removed),
  );
  const writeView = (patch: Partial<AiRun["view"]>) => {
    if (run) store.view(run.id, patch);
  };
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
    onlyClean = false,
    reviewComment = "",
    snapshot = approvalSnapshot,
    reports = qualityChecks,
  ) => {
    const ids =
      mode === "approve"
        ? Object.keys(snapshot.revisions)
        : selected.map((p) => p.id);
    if (mode === "approve") queue.hold(ids);
    try {
      const result = await store.commit(
        run.id,
        ids,
        mode,
        onlyClean,
        reviewComment,
        mode === "approve" ? snapshot.revisions : undefined,
        mode === "approve" ? reports : undefined,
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
          <>
            <UiNotice
              message={{
                key:
                  mode === "draft"
                    ? run.live
                      ? "assessments:live.documentSavedDraftCount"
                      : "assessments:aiWorkspace.savedDraftCount"
                    : snapshot.single && approvedItem
                      ? approvedItem.draft.kind === "questionSet"
                        ? "assessments:reviewQueue.approvedSet"
                        : "assessments:reviewQueue.approvedQuestion"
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
            />
            {result.skipped > 0 && (
              <>
                {" "}
                <UiNotice
                  message={{
                    key: "assessments:documentFlow.keptDraftCount",
                    values: { count: result.skipped },
                  }}
                />
              </>
            )}
          </>,
          mode === "approve" && result.saved > 0
            ? {
                id: `ai-approval-${run.id}`,
                duration: 4500,
                action: {
                  label: (
                    <UiNotice
                      message={{ key: "assessments:reviewQueue.viewInBank" }}
                    />
                  ),
                  onClick: () => openBank(approvedItem),
                },
              }
            : undefined,
        );
      }
      setApprove(false);
      setApproveError(false);
    } catch (error) {
      if (mode === "approve") {
        queue.finish([], []);
        throw error;
      }
    }
  };
  const requestApproval = async (
    items = selected,
    singleId?: string,
    retry = false,
  ) => {
    if (
      (approve && !retry) ||
      approvalInFlight.current ||
      run.busy ||
      queue.heldIds.length ||
      run.status === "processing"
    )
      return;
    const eligible = items.filter((p) => proposalApproval(p) !== "Approved");
    if (!eligible.length) return;
    approvalInFlight.current = true;
    queue.rememberFocus(eligible.map((proposal) => proposal.id));
    store.showIssues(
      run.id,
      eligible.map((p) => p.id),
    );
    setApproveError(false);
    const snapshot = {
      runId: run.id,
      single: Boolean(singleId),
      revisions: Object.fromEntries(eligible.map((p) => [p.id, p.revision])),
    };
    let reports: Record<string, CatalogQualityCheck> = Object.fromEntries(
      eligible.flatMap((p) => {
        const existing = qualityChecks[p.id];
        return existing?.executionStatus === "Succeeded" &&
          checkedRevisions.current[p.id] === p.revision
          ? [[p.id, existing] as const]
          : [];
      }),
    );
    setApprovalSnapshot(snapshot);
    setQualityChecks(reports);
    setSingleApprovalId(singleId ?? null);
    setApprove(!singleId);
    setCheckingQuality(true);
    const controller = new AbortController();
    qualityController.current?.abort();
    qualityController.current = controller;
    try {
      const pendingProposals = eligible.filter(
        (proposal) =>
          run.live &&
          !reports[proposal.id] &&
          !proposalIssues(proposal, "review", lookups).some(
            (issue) => issue.severity === "blocker",
          ),
      );
      // Saving drafts waits on the database and the AI check waits on the model; they hardly compete, so the check of one
      // group runs while the next group is being saved instead of after it. At most two checks are in flight, which
      // keeps the provider's rate limits safe. Groups of eight match the reviewer's own batch size.
      const chunkSize = 8;
      const maxParallelChecks = 2;
      const failedReport = (errorCode: string): CatalogQualityCheck => ({
        id: 0,
        contentFingerprint: "",
        executionStatus: "Failed",
        findings: [],
        errorCode,
      });
      const checkSaved = async (chunk: AiProposal[]) => {
        const latestRun = store.get(run.id);
        if (!latestRun) return;
        const savedMap = new Map<string, AiProposal>();
        for (const p of chunk) {
          const currentProp = latestRun.proposals.find(
            (item) => item.id === p.id,
          );
          if (currentProp?.savedEntry) {
            savedMap.set(currentProp.savedEntry.id, currentProp);
          }
        }
        const entryIds = Array.from(savedMap.keys());
        if (entryIds.length === 0) return;

        if (entryIds.length === 1) {
          const entryId = entryIds[0];
          const prop = savedMap.get(entryId)!;
          let report: CatalogQualityCheck;
          try {
            report = await catalogApi.check(
              run.bank,
              entryId,
              controller.signal,
            );
            if (report.executionStatus === "Succeeded")
              checkedRevisions.current[prop.id] = prop.revision;
          } catch (error) {
            if (controller.signal.aborted) return;
            report = failedReport(normalizeApiError(error).code || "DEFAULT");
          }
          reports = { ...reports, [prop.id]: report };
          setQualityChecks({ ...reports });
          return;
        }
        try {
          const batchResult = await catalogApi.checkBatch(
            run.bank,
            entryIds,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          for (const [entryId, prop] of savedMap.entries()) {
            const report = batchResult[entryId] ?? failedReport("DEFAULT");
            if (report.executionStatus === "Succeeded")
              checkedRevisions.current[prop.id] = prop.revision;
            reports = { ...reports, [prop.id]: report };
          }
          setQualityChecks({ ...reports });
        } catch (error) {
          if (controller.signal.aborted) return;
          const code = normalizeApiError(error).code || "DEFAULT";
          for (const prop of savedMap.values())
            reports = { ...reports, [prop.id]: failedReport(code) };
          setQualityChecks({ ...reports });
        }
      };
      const inFlight = new Set<Promise<void>>();
      for (let i = 0; i < pendingProposals.length; i += chunkSize) {
        if (controller.signal.aborted) return;
        const chunk = pendingProposals.slice(i, i + chunkSize);
        const unsavedIds = chunk.filter((p) => !isSaved(p)).map((p) => p.id);
        if (unsavedIds.length > 0) {
          try {
            await store.commit(run.id, unsavedIds, "draft");
          } catch (error) {
            if (controller.signal.aborted) return;
            const code = normalizeApiError(error).code || "DEFAULT";
            for (const p of chunk)
              reports = { ...reports, [p.id]: failedReport(code) };
            setQualityChecks({ ...reports });
            continue;
          }
        }
        if (controller.signal.aborted) return;
        const check: Promise<void> = checkSaved(chunk).finally(() =>
          inFlight.delete(check),
        );
        inFlight.add(check);
        if (inFlight.size >= maxParallelChecks) await Promise.race(inFlight);
      }
      await Promise.all(inFlight);
      if (controller.signal.aborted || !singleId) return;
      const current = store
        .get(run.id)!
        .proposals.find((p) => p.id === singleId)!;
      const issues = proposalReviewIssues(current, lookups, reports[singleId]);
      if (issues.some((issue) => issue.severity === "blocker")) return;
      if (issues.some((issue) => issue.severity === "warning")) {
        setApprove(true);
        return;
      }
      await save("approve", false, "", snapshot, reports);
    } catch (error) {
      if (singleId && !controller.signal.aborted)
        setQualityChecks({
          [singleId]: {
            id: 0,
            contentFingerprint: "",
            executionStatus: "Failed",
            findings: [],
            errorCode: normalizeApiError(error).code || "DEFAULT",
          },
        });
    } finally {
      approvalInFlight.current = false;
      if (qualityController.current === controller) {
        setCheckingQuality(false);
        setSingleApprovalId(null);
      }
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
  const reviewTargets = run.proposals.filter(
    (p) =>
      Object.hasOwn(approvalSnapshot.revisions, p.id) &&
      proposalApproval(p) !== "Approved",
  );
  const pendingCount = run.proposals.filter(
    (p) => proposalApproval(p) !== "Approved",
  ).length;
  const approvedCount = run.proposals.length - pendingCount;
  const reviewItems = reviewTargets.map((proposal) => {
    const report = qualityChecks[proposal.id];
    const issues = proposalReviewIssues(
      proposal,
      lookups,
      report?.executionStatus === "Succeeded" ? report : undefined,
    );
    return {
      id: proposal.id,
      title: proposalTitle(proposal),
      issues,
      status: catalogReviewStatus(issues, report, Boolean(run.live)),
      errorCode: report?.errorCode,
    };
  });
  const approvalStats = summarizeCatalogApprovalIssues(
    reviewItems
      .filter((item) => item.status === "ready" || item.status === "blocked")
      .map((item) => item.issues),
  );
  const issueText = (issue: ReturnType<typeof proposalIssues>[number]) =>
    t(issue.i18nKey, {
      ...issue.params,
      defaultValue: t("assessments:authoring.validation.checkField"),
    });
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
  return (
    <CatalogLookupContext.Provider value={lookups}>
      <div
        className="flex h-full min-h-0 min-w-0 flex-col bg-white"
        data-ai-workspace
      >
        <header className="shrink-0 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-50"
                disabled={run.busy}
                onClick={back}
              >
                <ArrowLeft size={14} className="text-slate-500" />
                <span>{t("assessments:authoring.backToBank")}</span>
              </button>
              <span
                className="hidden sm:block h-5 w-px bg-slate-200"
                aria-hidden="true"
              />
              <h1 className="flex items-center gap-2 text-base font-extrabold text-slate-900 sm:text-lg min-w-0">
                <Sparkles className="shrink-0 text-indigo-600" size={19} />
                <span className="truncate">
                  {t(
                    run.live
                      ? "assessments:live.addFromDocument"
                      : "assessments:aiWorkspace.title",
                  )}
                </span>
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-sky-200/70 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-900">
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
          {!run.live && (
            <p className="mt-1.5 text-xs leading-5 text-indigo-800">
              <span className="hidden sm:inline">
                {t("assessments:aiWorkspace.previewNotice")}
              </span>
              <span className="sm:hidden">
                {t("assessments:aiWorkspace.previewShort")}
              </span>
            </p>
          )}
        </header>
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {sourcePanelOpen ? (
            <>
              <div
                data-ai-source-pane
                style={
                  {
                    "--ai-source-w": `${clampedSourceWidth}px`,
                  } as CSSProperties
                }
                className="h-full w-full shrink-0 lg:w-[var(--ai-source-w)]"
              >
                <AiSourcePanel
                  run={run}
                  isWide={clampedSourceWidth >= 440}
                  onToggleWide={() =>
                    updateSourceWidth(
                      clampedSourceWidth >= 440 ? DEFAULT_SOURCE_WIDTH : 480,
                    )
                  }
                />
              </div>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={t("assessments:aiWorkspace.resizeSource")}
                aria-valuemin={MIN_SOURCE_WIDTH}
                aria-valuemax={maxSourceWidth}
                aria-valuenow={clampedSourceWidth}
                tabIndex={0}
                onPointerDown={handleResizePointerDown}
                onDoubleClick={() => updateSourceWidth(DEFAULT_SOURCE_WIDTH)}
                onKeyDown={handleResizeKeyDown}
                className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-r border-slate-200 bg-slate-100/80 hover:bg-indigo-100 focus:bg-indigo-200 focus:outline-none transition-colors select-none touch-none group"
              >
                <span className="h-9 w-0.5 rounded-full bg-slate-300 group-hover:bg-indigo-600 transition-colors" />
              </div>
            </>
          ) : run.sources.some((source) => !source.removed) ? (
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
          ) : null}
          <div
            className={`${sourcePanelOpen ? "hidden lg:flex" : "flex"} min-h-0 min-w-0 flex-1 flex-col`}
          >
            {(!sourcePanelOpen || run.proposals.length > 0) && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 sm:px-5">
                {!sourcePanelOpen ? (
                  <Button
                    data-ai-source-trigger
                    size="sm"
                    variant="ghost"
                    onClick={() => writeView({ sourceOpen: true })}
                  >
                    <PanelLeftOpen size={16} />
                    <span>
                      {t("assessments:aiWorkspace.expandSources")} (
                      {run.sources.filter((source) => !source.removed).length})
                    </span>
                  </Button>
                ) : (
                  <span />
                )}
                {run.proposals.length > 0 && (
                  <p
                    aria-live="polite"
                    className="flex flex-wrap justify-end gap-x-3 text-xs leading-5 text-slate-500"
                  >
                    <span>
                      {t("assessments:documentFlow.resultsSummary", {
                        items: run.proposals.length,
                        questions: run.proposals.reduce(
                          (sum, proposal) =>
                            sum + proposal.draft.questions.length,
                          0,
                        ),
                      })}
                    </span>
                    <span>
                      {t("assessments:reviewQueue.progress", {
                        pending: pendingCount,
                        reviewed: approvedCount,
                        total: run.proposals.length,
                      })}
                    </span>
                  </p>
                )}
              </div>
            )}
            <main
              ref={main}
              tabIndex={-1}
              className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-slate-50/50 px-3.5 py-4 sm:px-6 scrollbar-thin scrollbar-thumb-slate-200"
              aria-label={t("assessments:aiWorkspace.results")}
            >
              <div className="mx-auto max-w-6xl space-y-4">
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
                    focusField={run.view.focusField}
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
                    {run.live &&
                    !run.sources.some((source) => !source.removed) ? (
                      <AiDocumentUpload run={run} />
                    ) : pendingCount > 0 ||
                      queue.heldIds.length > 0 ||
                      approvedCount === 0 ? (
                      <AiGenerationSettings
                        run={run}
                        missingLevels={missingLevels}
                        onSplitSources={splitSources}
                      />
                    ) : null}
                    {run.live &&
                      run.sourceProgress &&
                      run.sourceProgress.totalSegments > 0 && (
                        <section
                          aria-label={t("assessments:documentFlow.scopeTitle")}
                          className="rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-sm text-sky-900"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="font-semibold">
                              {t("assessments:documentFlow.coverage", {
                                processed: run.sourceProgress.processedSegments,
                                total: run.sourceProgress.totalSegments,
                              })}
                            </p>
                            {run.sourceProgress.hasMoreSources &&
                              (run.status === "ready" ||
                                run.status === "failed") && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => {
                                    void store
                                      .generate(run.id, 0, true)
                                      .catch(() => {
                                        /* translated run error */
                                      });
                                  }}
                                >
                                  {t("assessments:documentFlow.continue")}
                                </Button>
                              )}
                          </div>
                          <p className="mt-1 text-xs leading-5 text-sky-800">
                            {t("assessments:documentFlow.scopeHelp")}
                          </p>
                          {run.generation &&
                            (run.generation.rejected > 0 ||
                              run.limitedByCount) && (
                              <p
                                data-testid="generation-summary"
                                className="mt-1 text-xs leading-5 text-sky-900"
                              >
                                {t(
                                  "assessments:documentFlow.generationSummary",
                                  {
                                    generated: run.generation.generated,
                                    calls: run.generation.calls,
                                    kept:
                                      run.proposals.length +
                                      (run.discardedProposalCount ?? 0),
                                    rejected: run.generation.rejected,
                                  },
                                )}
                                {Object.values(run.generation.reasons).some(
                                  (count) => count > 0,
                                ) && (
                                  <>
                                    {" "}
                                    {Object.entries(run.generation.reasons)
                                      .filter(([, count]) => count > 0)
                                      .map(
                                        ([code, count]) =>
                                          `${t(`assessments:documentFlow.rejection.${code}`, { defaultValue: code })}: ${count}`,
                                      )
                                      .join(" · ")}
                                  </>
                                )}
                              </p>
                            )}
                        </section>
                      )}
                    {run.live && run.completing && (
                      <div
                        role="status"
                        data-testid="completion-status"
                        className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-sm font-medium text-indigo-900"
                      >
                        <Loader2
                          size={16}
                          className="animate-spin shrink-0 text-indigo-600"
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
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
                        >
                          <div className="flex items-center gap-2">
                            <AlertTriangle
                              size={16}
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
                        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
                      >
                        {t("assessments:live.limitedByCountNotice", {
                          count: run.settings.count,
                        })}
                      </p>
                    )}
                    {run.status === "cancelled" && (
                      <p
                        role="status"
                        className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600"
                      >
                        {t("assessments:aiWorkspace.cancelled")}
                      </p>
                    )}
                    {run.partial &&
                      !run.limitedByCount &&
                      run.status === "ready" &&
                      (pendingCount > 0 || queue.heldIds.length > 0) && (
                        <p
                          role="status"
                          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
                        >
                          {t("assessments:documentFlow.partialHelp")}
                        </p>
                      )}
                    {(run.status === "ready" || run.proposals.length > 0) && (
                      <>
                        {(pendingCount > 0 || queue.heldIds.length > 0) && (
                          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 xl:grid-cols-4">
                            <label className="relative col-span-2 block xl:col-span-1">
                              <Search
                                className="absolute left-3.5 top-3 text-slate-400"
                                size={16}
                              />
                              <input
                                type="search"
                                className={`${controlClass} pl-10 h-10`}
                                aria-label={t("assessments:aiWorkspace.search")}
                                placeholder={t(
                                  "assessments:aiWorkspace.search",
                                )}
                                value={run.view.query}
                                onChange={(e) =>
                                  setFilter({ query: e.target.value })
                                }
                              />
                            </label>
                            <div className="contents">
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
                            <div className="col-span-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs xl:col-span-4">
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
                        )}
                        <ol className="space-y-4">
                          {visible.map((proposal) => (
                            <AiProposalCard
                              key={proposal.id}
                              run={run}
                              proposal={proposal}
                              number={
                                run.proposals.findIndex(
                                  (p) => p.id === proposal.id,
                                ) + 1
                              }
                              busy={busy}
                              approving={
                                singleApprovalId === proposal.id &&
                                checkingQuality
                              }
                              onApprove={() =>
                                void requestApproval([proposal], proposal.id)
                              }
                              qualityCheck={
                                approvalSnapshot.runId === run.id &&
                                approvalSnapshot.revisions[proposal.id] ===
                                  proposal.revision
                                  ? qualityChecks[proposal.id]
                                  : undefined
                              }
                              onSelect={(selected) =>
                                store.select(run.id, [proposal.id], selected)
                              }
                              onEdit={(field) => {
                                store.showIssues(run.id, [proposal.id]);
                                writeView({
                                  proposalId: proposal.id,
                                  focusField: field,
                                  listScroll: main.current?.scrollTop ?? 0,
                                });
                              }}
                              onRemove={() => setRemove(proposal.id)}
                              onCitation={(index) => {
                                const reference = proposal.references[index];
                                writeView({
                                  sourceOpen: true,
                                  sourceId: reference.sourceId,
                                  segmentId: reference.segmentId,
                                  sourceReveal:
                                    (run.view.sourceReveal ?? 0) + 1,
                                  listScroll: main.current?.scrollTop ?? 0,
                                });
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
                            className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center"
                          >
                            <h2 className="font-semibold text-emerald-950">
                              {t("assessments:reviewQueue.complete")}
                            </h2>
                            <p className="mt-2 text-sm text-emerald-900">
                              {t("assessments:reviewQueue.completeHelp")}
                            </p>
                            <Button
                              className="mt-4"
                              variant="outline"
                              onClick={() => openBank()}
                            >
                              {t("assessments:reviewQueue.openBank")}
                            </Button>
                          </div>
                        ) : (
                          !filtered.length && (
                            <div className="rounded-xl border border-dashed p-6 text-center">
                              <p className="text-sm text-slate-600">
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
            {(pendingCount > 0 || queue.heldIds.length > 0) && (
              <footer className="shrink-0 space-y-2 border-t border-slate-200 bg-white px-3 py-3 sm:px-5">
                {approveError && (
                  <p role="alert" className="text-xs leading-5 text-red-700">
                    {t("assessments:aiWorkspace.reviewRequired")}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-xs font-semibold text-slate-600">
                    {active
                      ? t("assessments:documentFlow.editingCurrent")
                      : t("assessments:documentFlow.selectedCount", {
                          count: selected.length,
                        })}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={
                      busy ||
                      Boolean(active) ||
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
                        (proposal) => proposalApproval(proposal) === "Approved",
                      )
                    }
                    aria-label={t("assessments:aiWorkspace.saveDrafts")}
                    onClick={() => {
                      void save("draft");
                    }}
                  >
                    {t("assessments:aiWorkspace.quickSaveDraft")}
                  </Button>
                  {
                    <Button
                      size="sm"
                      disabled={busy || !approveTargets.length}
                      aria-label={t("assessments:documentFlow.checkAndApprove")}
                      onClick={() => void requestApproval()}
                    >
                      {t("assessments:documentFlow.reviewAction")}
                    </Button>
                  }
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
            totalSelectedCount={reviewTargets.length}
            cleanCount={approvalStats.clean}
            warningCount={approvalStats.warnings}
            blockedCount={approvalStats.blocked}
            pendingCount={
              reviewItems.filter((item) => item.status === "pending").length
            }
            failedItems={reviewItems
              .filter((item) => item.status === "failed")
              .map((item) => ({
                id: item.id,
                title: item.title,
                reason: t(
                  `assessments:live.errors.${item.errorCode ?? "CATALOG_CHECK_FAILED"}`,
                  {
                    defaultValue: t(
                      "assessments:live.errors.CATALOG_CHECK_FAILED",
                    ),
                  },
                ),
              }))}
            onRetryChecks={() =>
              void requestApproval(reviewTargets, undefined, true)
            }
            isChecking={checkingQuality}
            preview={!run.live}
            blockedItems={reviewItems
              .filter((item) =>
                item.issues.some((issue) => issue.severity === "blocker"),
              )
              .map((item) => {
                const dupIssue = item.issues.find(
                  (issue) =>
                    issue.code === "CATALOG_DUPLICATE_IN_BANK" ||
                    issue.code === "CATALOG_DUPLICATE_OTHER_BANK",
                );
                const duplicateId = dupIssue?.params?.evidence
                  ? String(dupIssue.params.evidence)
                  : undefined;
                return {
                  id: item.id,
                  title: item.title,
                  canEdit: true,
                  duplicateId,
                  canDiscard: Boolean(duplicateId),
                  reasons: item.issues
                    .filter((issue) => issue.severity === "blocker")
                    .map(issueText),
                };
              })}
            warningItems={reviewItems
              .filter(
                (item) =>
                  item.status === "ready" &&
                  item.issues.some((issue) => issue.severity === "warning"),
              )
              .map((item) => ({
                id: item.id,
                title: item.title,
                reasons: item.issues
                  .filter((issue) => issue.severity === "warning")
                  .map((issue) => ({
                    text: issueText(issue),
                    evidence: String(issue.params?.evidence ?? ""),
                  })),
              }))}
            onEditBlocked={(id) => {
              qualityController.current?.abort();
              setApprove(false);
              writeView({
                proposalId: id,
                focusField: reviewItems
                  .find((item) => item.id === id)
                  ?.issues.find((issue) => issue.severity === "blocker")?.field,
              });
            }}
            onDiscardBlocked={async (id) => {
              try {
                await store.remove(run.id, id);
                setApprovalSnapshot((prev) => {
                  const nextRevisions = { ...prev.revisions };
                  delete nextRevisions[id];
                  if (Object.keys(nextRevisions).length === 0) {
                    setApprove(false);
                  }
                  return { ...prev, revisions: nextRevisions };
                });
              } catch {
                // error already surfaced by store
              }
            }}
            onViewDuplicate={(duplicateId) => {
              const query = new URLSearchParams({
                bank: run.bank,
                status: "Approved",
                q: duplicateId,
              });
              if (previewMode) query.set("preview", "1");
              window.open(
                `/coordinator/question-bank?${query}`,
                "_blank",
                "noopener,noreferrer",
              );
            }}
            isSubmitting={run.busy}
            onClose={() => {
              qualityController.current?.abort();
              setApprove(false);
            }}
            onConfirm={async (options) => {
              qualityController.current?.abort();
              setCheckingQuality(false);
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
            <span className="flex items-center justify-between gap-2">
              <span>{t("assessments:aiWorkspace.detailLabel")}</span>
              <span className="text-xs font-normal text-slate-500">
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
