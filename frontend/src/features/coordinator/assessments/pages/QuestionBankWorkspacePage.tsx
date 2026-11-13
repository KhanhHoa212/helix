import { PlacementDeliverySettings } from "../components/PlacementDeliverySettings";
import { catalogDocumentApi } from "../api/catalogDocumentApi";
import {
  catalogRecord,
  isCatalogDraft,
  isMutableCatalogDraft,
} from "../review/catalogReviewModel";
import {
  catalogReviewStatus,
  summarizeCatalogApprovalIssues,
} from "../review/catalogApprovalSummary";
import { currentCatalogReviewIssues } from "../preview/catalogPreviewStore";
import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FolderTree,
  Layers,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { CatalogEntryRow } from "../components/CatalogEntryRow";
import { CatalogEntryPreview } from "../components/CatalogEntryPreview";
import {
  CATALOG_REVIEW_STATES,
  catalogFormatFilterPatch,
  type CatalogFormat,
  catalogScopeKey,
  readDirectoryFilters,
  reconcileCatalogDirectoryParams,
  searchCatalogEntry,
  uniqueCatalogEntries,
  catalogQuestionMatchesScope,
  type CatalogDirectorySnapshot,
} from "../directory/catalogDirectoryModel";
import {
  useCatalogBatch,
  useCatalogAutoLoad,
} from "../directory/useCatalogBatch";
import {
  captureCatalogPosition,
  restoreCatalogPosition,
  useCatalogSnapshot,
  useCatalogReturnPosition,
} from "../directory/useCatalogReturnPosition";
import { useTranslation } from "@/shared/i18n";
import { UiNotice } from "@/shared/i18n/message";
import { cn } from "@/shared/utils";
import { catalogPreviewStore } from "../preview/catalogPreviewStore";
import {
  ALL_CEFR_BANDS,
  type CatalogBankType,
  type CatalogEntryDto,
  type QuestionLinterIssueDto,
  type CatalogOriginKind,
  type CatalogReviewStatus,
  type CatalogSkillCode,
  type CefrBand,
} from "../types/catalog";
import {
  CatalogTaxonomySidebar,
  type CatalogViewSelection,
} from "../components/CatalogTaxonomySidebar";
import { GroupCoverageBanner } from "../components/GroupCoverageBanner";
import { ItemAndSetEditorDrawer } from "../components/ItemAndSetEditorDrawer";
import { FastApproveConfirmDialog } from "../components/FastApproveConfirmDialog";
import { aiWorkspaceStore } from "../ai/aiWorkspaceStore";
import { assessmentRoutes } from "../paths";
import {
  catalogApi,
  catalogBankFromParams,
  catalogPreviewEnabled,
  catalogErrorKey,
  type CatalogQualityCheck,
} from "../api/catalogApi";
import { createCatalogLiveAdapter } from "../api/catalogLiveAdapter";
import { useCatalogData } from "../directory/useCatalogData";
import { CatalogLookupContext } from "../editor/CatalogLookupContext";
import { normalizeApiError } from "@/shared/api/apiError";

const VALID_SKILLS: readonly CatalogSkillCode[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
];

function parseViewSelection(params: URLSearchParams): CatalogViewSelection {
  const mode = params.get("view");
  const skillParam = params.get("skill") as CatalogSkillCode | null;

  if (mode === "archived" || params.get("status") === "Retired")
    return {
      mode: catalogPreviewEnabled(params) ? "archived" : "all",
      skillCode: null,
    };
  if (mode === "needsReview") {
    return { mode: "needsReview", skillCode: null };
  }
  if (skillParam && VALID_SKILLS.includes(skillParam)) {
    return { mode: "skill", skillCode: skillParam };
  }
  return { mode: "all", skillCode: null };
}

export function QuestionBankWorkspacePage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const preview = catalogPreviewEnabled(searchParams);
  const [qualityChecks, setQualityChecks] = useState<
    Record<string, CatalogQualityCheck>
  >({});
  const checkedUpdatedAt = useRef<Record<string, string>>({});
  const [checkingQuality, setCheckingQuality] = useState(false);
  const qualityController = useRef<AbortController | null>(null);
  const [reviewFailures, setReviewFailures] = useState<
    Array<{ entryId: string; code: string }>
  >([]);
  const location = useLocation();
  const navigationType = useNavigationType();
  const latestParams = useRef(searchParams);
  const pendingParams = useRef<string[]>([]);
  const committedParams = useRef(searchParams.toString());
  const committedLocationKey = useRef(location.key);
  useLayoutEffect(() => {
    const next = reconcileCatalogDirectoryParams(
      latestParams.current,
      pendingParams.current,
      searchParams,
      committedParams.current,
      navigationType === "POP" && committedLocationKey.current !== location.key,
    );
    latestParams.current = next.latest;
    pendingParams.current = next.pending;
    committedParams.current = searchParams.toString();
    committedLocationKey.current = location.key;
  }, [searchParams, location.key, navigationType]);
  const navigate = useNavigate();
  function commitDirectoryParams(next: URLSearchParams) {
    pendingParams.current.push(next.toString());
    latestParams.current = next;
    setSearchParams(next, { replace: true, state: null, flushSync: true });
  }
  function latestDirectoryScopeKey() {
    const params = latestParams.current;
    const currentSelection = parseViewSelection(params);
    return catalogScopeKey({
      bankType: catalogBankFromParams(params),
      viewMode: currentSelection.mode,
      skillCode: currentSelection.skillCode,
      ...readDirectoryFilters(params),
    });
  }
  const [previewState, setPreviewState] = useState<{
    entry: CatalogEntryDto;
    questionId?: number;
  } | null>(null);
  const [archiving, setArchiving] = useState<CatalogEntryDto | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const panelView = useRef<CatalogDirectorySnapshot | null>(null);
  function openEditor(next: typeof editorState, questionId?: number) {
    if (!next.open) {
      setEditorState(next);
      const savedView = panelView.current;
      if (savedView)
        requestAnimationFrame(() => restoreCatalogPosition(savedView));
      return;
    }
    if (
      next.editingEntry &&
      !isMutableCatalogDraft(catalogRecord(next.editingEntry))
    ) {
      const successor = catalog.getDraftSuccessor(
        catalogBankFromParams(latestParams.current),
        next.editingEntry.id,
      );
      if (successor) next = { ...next, editingEntry: successor };
    }
    const highlight = next.editingEntry?.id ?? null;
    const view = captureCatalogPosition(
      latestDirectoryScopeKey(),
      batch.visibleCount,
      selectedEntryIds,
      highlight,
    );
    batch.setHighlightId(highlight);
    if (next.mode === "questionSet") {
      const returnTo =
        location.pathname +
        (latestParams.current.size ? `?${latestParams.current}` : "");
      const query = new URLSearchParams(latestParams.current);
      query.set("bank", catalogBankFromParams(latestParams.current));
      if (questionId != null) query.set("question", String(questionId));
      else query.delete("question");
      // Save the list in its own history entry so browser Back also restores it.
      void navigate(returnTo, {
        replace: true,
        flushSync: true,
        state: { ...location.state, catalogView: view },
      });
      void navigate(
        `/coordinator/question-bank/sets/${next.editingEntry ? encodeURIComponent(next.editingEntry.id) : "new"}?${query}`,
        {
          state: {
            returnTo,
            catalogView: view,
          },
        },
      );
      return;
    }
    panelView.current = view;
    setEditorState(next);
  }
  const previewEpoch = useRef(0);
  async function previewEntry(entry: CatalogEntryDto, questionId?: number) {
    const epoch = ++previewEpoch.current;
    if (!preview) {
      try {
        entry = await catalogApi.getEntry(bankType, entry.id);
      } catch (error) {
        toast.error(
          t(catalogErrorKey(error), {
            defaultValue: t("assessments:live.errors.DEFAULT"),
          }),
        );
        return;
      }
      if (
        epoch !== previewEpoch.current ||
        catalogBankFromParams(latestParams.current) !== bankType
      )
        return;
    }
    batch.setHighlightId(entry.id);
    setPreviewState({
      entry,
      questionId:
        questionId ??
        (entry.entryKind === "questionSet"
          ? entry.set.questions.find((q) =>
              catalogQuestionMatchesScope(q, filterParams),
            )?.id
          : undefined),
    });
  }
  const editEpoch = useRef(0);
  async function editEntry(entry: CatalogEntryDto, questionId?: number) {
    const epoch = ++editEpoch.current;
    if (!preview) {
      try {
        entry = await catalogApi.getEntry(bankType, entry.id);
        const existing = !isMutableCatalogDraft(catalogRecord(entry))
          ? await catalogApi.getDraftSuccessor(bankType, entry.id)
          : null;
        if (
          epoch !== editEpoch.current ||
          catalogBankFromParams(latestParams.current) !== bankType
        )
          return;
        if (existing) entry = existing;
      } catch (error) {
        toast.error(
          t(catalogErrorKey(error), {
            defaultValue: t("assessments:live.errors.DEFAULT"),
          }),
        );
        return;
      }
    }
    setPreviewState(null);
    openEditor(
      {
        open: true,
        mode: entry.entryKind === "questionSet" ? "questionSet" : "question",
        editingEntry: entry,
      },
      questionId ??
        (entry.entryKind === "questionSet"
          ? entry.set.questions.find((q) =>
              catalogQuestionMatchesScope(q, filterParams),
            )?.id
          : undefined),
    );
  }
  function updateDirectoryParams(values: Record<string, string | null>) {
    const next = new URLSearchParams(latestParams.current);
    for (const [key, value] of Object.entries(values)) {
      if (value == null || value === "All" || value === "all" || value === "")
        next.delete(key);
      else next.set(key, value);
    }
    commitDirectoryParams(next);
  }
  function resetDirectoryFilters() {
    updateDirectoryParams({
      q: null,
      cefr: null,
      status: null,
      origin: null,
      format: null,
      sort: null,
      skill: null,
      group: null,
      view: null,
    });
  }

  const bankType = catalogBankFromParams(searchParams);
  const selection = useMemo(
    () => parseViewSelection(searchParams),
    [searchParams],
  );

  const {
    search: searchQuery,
    cefr: cefrFilter,
    reviewStatus: statusFilter,
    originKind: originFilter,
    format: formatFilter,
    sort: sortFilter,
  } = readDirectoryFilters(searchParams);
  const deferredSearch = useDeferredValue(searchQuery);
  const setSearchQuery = (value: string) => updateDirectoryParams({ q: value });
  const setCefrFilter = (value: CefrBand | "All") =>
    updateDirectoryParams({ cefr: value });
  const setStatusFilter = (value: CatalogReviewStatus | "All") =>
    updateDirectoryParams({ status: value });
  const setOriginFilter = (value: CatalogOriginKind | "All") =>
    updateDirectoryParams({ origin: value });

  // Deletion modal state for single draft and batch drafts
  const [deletingDraftEntry, setDeletingDraftEntry] =
    useState<CatalogEntryDto | null>(null);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);
  const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false);
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);

  // Modals & Drawers
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: "question" | "questionSet";
    editingEntry: CatalogEntryDto | null;
  }>({ open: false, mode: "question", editingEntry: null });

  const [fastApproveModalState, setFastApproveModalState] = useState<{
    open: boolean;
    entryIds: string[];
  }>({ open: false, entryIds: [] });

  const filterParams = {
    bankType,
    viewMode: selection.mode,
    skillCode: selection.skillCode,
    cefr: cefrFilter,
    reviewStatus: statusFilter,
    originKind: originFilter,
    search: deferredSearch,
    format: formatFilter,
    sort: sortFilter,
  };

  const { taxonomyQuery, otherTaxonomyQuery, entriesQuery, taxonomy, lookups } =
    useCatalogData(bankType, filterParams, preview);

  const recentJobs = useQuery({
    queryKey: ["question-catalog", "live", "document-jobs", bankType],
    queryFn: () => catalogDocumentApi.recent(bankType),
    enabled: !preview && Boolean(taxonomyQuery.data),
  });
  const latestAiRun = preview
    ? aiWorkspaceStore.latest(bankType, false)
    : (recentJobs.data?.items[0] ?? aiWorkspaceStore.latest(bankType, true));
  function openAiWorkspace(resume = false) {
    const activeBank = catalogBankFromParams(latestParams.current);
    const resumableRun = aiWorkspaceStore.latest(activeBank, !preview);
    const remoteId = !preview && resume ? recentJobs.data?.items[0]?.id : null;
    const run =
      resume && resumableRun
        ? resumableRun
        : aiWorkspaceStore.create(activeBank, undefined, !preview);
    const view = captureCatalogPosition(
      latestDirectoryScopeKey(),
      batch.visibleCount,
      selectedEntryIds,
      null,
    );
    const returnTo =
      location.pathname +
      (latestParams.current.size ? `?${latestParams.current}` : "");
    void navigate(returnTo, {
      replace: true,
      flushSync: true,
      state: { ...location.state, catalogView: view },
    });
    void navigate(
      `${assessmentRoutes.aiRun(remoteId ? `job-${remoteId}` : run.id)}?bank=${activeBank}${preview ? "&preview=1" : ""}`,
      {
        state: { returnTo, catalogView: view },
      },
    );
  }

  const [mobileTaxonomyOpen, setMobileTaxonomyOpen] = useState(false);

  const practiceApproved =
    bankType === "Practice"
      ? taxonomy.approvedCount
      : (otherTaxonomyQuery.data?.approvedCount ?? 0);
  const placementApproved =
    bankType === "Placement"
      ? taxonomy.approvedCount
      : (otherTaxonomyQuery.data?.approvedCount ?? 0);

  const activeScopeLabel = (() => {
    if (selection.mode === "archived")
      return t("assessments:reviewFlow.archiveTitle");
    if (selection.mode === "all")
      return t("assessments:catalog.viewAllContent");
    if (selection.mode === "needsReview")
      return t("assessments:catalog.viewNeedsReview");
    if (selection.mode === "skill" && selection.skillCode) {
      const skillName = t(
        `assessments:catalog.skillName.${selection.skillCode}`,
      );
      return cefrFilter !== "All" ? `${skillName} · ${cefrFilter}` : skillName;
    }
    return t("assessments:catalog.viewAllContent");
  })();

  const allEntries = useMemo(
    () =>
      uniqueCatalogEntries(
        entriesQuery.data?.pages.flatMap((page) => page.items) ?? [],
      ),
    [entriesQuery.data],
  );

  const liveAdapter = useMemo(
    () =>
      createCatalogLiveAdapter(
        () => allEntries,
        () => qualityChecks,
      ),
    [allEntries, qualityChecks],
  );
  const catalog = preview ? catalogPreviewStore : liveAdapter;
  const scopeKey = catalogScopeKey(filterParams);
  const snapshot = useCatalogSnapshot(location.state, scopeKey);
  const { fetchNextPage, hasNextPage, isFetchingNextPage, isFetching } =
    entriesQuery;
  const remote = useMemo(
    () =>
      preview
        ? undefined
        : {
            hasMore: Boolean(hasNextPage),
            loading: isFetchingNextPage,
            loadMore: () => fetchNextPage(),
          },
    [preview, hasNextPage, isFetchingNextPage, fetchNextPage],
  );
  const batch = useCatalogBatch(allEntries, scopeKey, snapshot, remote);
  const restoringPages = Boolean(
    !preview &&
      snapshot &&
      allEntries.length < snapshot.visibleCount &&
      entriesQuery.hasNextPage &&
      !entriesQuery.isFetchNextPageError,
  );
  useEffect(() => {
    if (restoringPages && !isFetching) void fetchNextPage();
  }, [restoringPages, isFetching, fetchNextPage]);
  useEffect(() => () => qualityController.current?.abort(), []);
  const selectedEntryIds = batch.selectedIds;
  const setSelectedEntryIds = batch.setSelectedIds;
  const totalCount = entriesQuery.data?.pages[0]?.totalCount ?? 0;
  const restoring = useCatalogReturnPosition(
    snapshot,
    !entriesQuery.isFetching && !restoringPages,
  );
  const overlayOpen = Boolean(
    editorState.open ||
      previewState ||
      fastApproveModalState.open ||
      deletingDraftEntry ||
      archiving ||
      batchDeleteConfirmOpen,
  );
  const sentinel = useCatalogAutoLoad({
    enabled:
      !overlayOpen &&
      !restoring &&
      !entriesQuery.isFetching &&
      !entriesQuery.isFetchNextPageError &&
      deferredSearch === searchQuery,
    hasMore: batch.hasMore,
    loading: batch.loading,
    loadMore: batch.loadMore,
  });
  const hasFilters = Boolean(
    searchQuery ||
      cefrFilter !== "All" ||
      statusFilter !== "All" ||
      originFilter !== "All" ||
      formatFilter !== "all" ||
      selection.mode !== "all",
  );
  const highlightOutside = Boolean(
    batch.highlightId && !allEntries.some((e) => e.id === batch.highlightId),
  );

  const refreshCatalogQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["question-catalog"] }),
      taxonomyQuery.refetch(),
      entriesQuery.refetch(),
    ]);
  };

  const handleSwitchBank = (nextBank: CatalogBankType) =>
    updateDirectoryParams({ bank: nextBank });
  const handleSelectTaxonomyView = (
    nextSelection: CatalogViewSelection,
    nextCefr?: CefrBand | "All",
  ) => {
    const next = new URLSearchParams(latestParams.current);
    if (
      nextSelection.mode === "needsReview" ||
      nextSelection.mode === "archived" ||
      selection.mode === "archived"
    )
      next.delete("status");
    next.delete("view");
    next.delete("skill");
    next.delete("group");
    if (
      nextSelection.mode === "needsReview" ||
      nextSelection.mode === "archived"
    )
      next.set("view", nextSelection.mode);
    else if (nextSelection.skillCode)
      next.set("skill", nextSelection.skillCode);
    if (nextCefr !== undefined) {
      if (nextCefr === "All") next.delete("cefr");
      else next.set("cefr", nextCefr);
    }
    if (
      nextSelection.skillCode &&
      ((formatFilter === "question" &&
        ["Reading", "Listening"].includes(nextSelection.skillCode)) ||
        (formatFilter === "reading" && nextSelection.skillCode !== "Reading") ||
        (formatFilter === "listening" &&
          nextSelection.skillCode !== "Listening"))
    )
      next.delete("format");
    commitDirectoryParams(next);
  };

  const handleUpdateQuestionDetailLabel = async (
    questionId: number,
    detailLabel: string | null,
  ) => {
    const result = await catalog.updateQuestionDetailLabel(
      bankType,
      questionId,
      detailLabel,
    );
    setPreviewState((current) => {
      if (!current) return null;
      if (
        current.entry.entryKind === "question" &&
        current.entry.item.id === questionId
      ) {
        return {
          ...current,
          entry: {
            ...current.entry,
            item: {
              ...current.entry.item,
              detailLabel: result.detailLabel,
              updatedAt: result.updatedAt,
            },
          },
        };
      }
      if (current.entry.entryKind === "questionSet") {
        const hasQuestion = current.entry.set.questions.some(
          (q) => q.id === questionId,
        );
        if (!hasQuestion) return current;
        return {
          ...current,
          entry: {
            ...current.entry,
            set: {
              ...current.entry.set,
              questions: current.entry.set.questions.map((q) =>
                q.id === questionId
                  ? {
                      ...q,
                      detailLabel: result.detailLabel,
                      updatedAt: result.updatedAt,
                    }
                  : q,
              ),
            },
          },
        };
      }
      return current;
    });
    await refreshCatalogQueries();
    toast.success(
      <UiNotice
        message={{
          key: result.detailLabel
            ? "assessments:catalog.actions.detailLabelUpdated"
            : "assessments:catalog.actions.detailLabelCleared",
        }}
      />,
    );
  };
  const changeFormat = (format: CatalogFormat) => {
    updateDirectoryParams(
      catalogFormatFilterPatch(
        parseViewSelection(latestParams.current),
        format,
      ),
    );
  };

  const toggleSelectEntry = (entryId: string) => {
    setSelectedEntryIds((prev) =>
      prev.includes(entryId)
        ? prev.filter((id) => id !== entryId)
        : [...prev, entryId],
    );
  };

  const unapprovedEntriesInView = batch.visibleEntries.filter((e) => {
    const st =
      e.entryKind === "question" ? e.item.reviewStatus : e.set.reviewStatus;
    return isCatalogDraft(st);
  });

  const selectedApprovalIds = selectedEntryIds.filter((id) =>
    allEntries.some(
      (e) => e.id === id && isCatalogDraft(catalogRecord(e).reviewStatus),
    ),
  );
  const selectedDraftIds = selectedEntryIds.filter((id) => {
    const entry = allEntries.find((e) => e.id === id);
    if (!entry) return false;
    return !preview || isMutableCatalogDraft(catalogRecord(entry));
  });

  const handleConfirmDeleteSingleDraft = async () => {
    if (!deletingDraftEntry) return;
    setIsDeletingSingle(true);
    try {
      await catalog.deleteEntry(bankType, deletingDraftEntry.id);
      toast.success(
        <UiNotice
          message={{
            key: preview
              ? "assessments:catalog.actions.draftDeletedToast"
              : "assessments:live.deleted",
          }}
        />,
      );
      setSelectedEntryIds((prev) =>
        prev.filter((id) => id !== deletingDraftEntry.id),
      );
      setDeletingDraftEntry(null);
      await refreshCatalogQueries();
    } catch {
      toast.error(<UiNotice message={{ key: "assessments:deleteFailed" }} />);
    } finally {
      setIsDeletingSingle(false);
    }
  };

  const handleConfirmBatchDeleteDrafts = async () => {
    if (selectedDraftIds.length === 0) return;
    setIsDeletingBatch(true);
    try {
      const res = await catalog.deleteEntriesBatch(bankType, selectedDraftIds);
      toast.success(
        <UiNotice
          message={{
            key: preview
              ? "assessments:catalog.actions.batchDeletedToast"
              : "assessments:live.removedCount",
            values: {
              count: res.deletedCount,
            },
          }}
        />,
      );
      setSelectedEntryIds((prev) =>
        prev.filter((id) => !selectedDraftIds.includes(id)),
      );
      setBatchDeleteConfirmOpen(false);
      await refreshCatalogQueries();
    } catch {
      toast.error(<UiNotice message={{ key: "assessments:deleteFailed" }} />);
    } finally {
      await refreshCatalogQueries();
      setIsDeletingBatch(false);
    }
  };

  async function openApproval(entryIds: string[], _retry = false) {
    if (checkingQuality) return;
    qualityController.current?.abort();
    const controller = new AbortController();
    qualityController.current = controller;
    const retained = Object.fromEntries(
      entryIds.flatMap((id) => {
        const report = qualityChecks[id];
        const entry = allEntries.find((item) => item.id === id);
        const updatedAt = entry ? catalogRecord(entry).updatedAt : undefined;
        return report?.executionStatus === "Succeeded" &&
          updatedAt &&
          checkedUpdatedAt.current[id] === updatedAt
          ? [[id, report] as const]
          : [];
      }),
    );
    setQualityChecks(retained);
    setReviewFailures([]);
    setFastApproveModalState({ open: true, entryIds });
    if (preview) return;
    const uncheckedIds = entryIds.filter((id) => !retained[id]);
    if (uncheckedIds.length === 0) return;
    setCheckingQuality(true);
    try {
      const chunkSize = 6;
      for (let i = 0; i < uncheckedIds.length; i += chunkSize) {
        if (controller.signal.aborted) return;
        const chunk = uncheckedIds.slice(i, i + chunkSize);
        if (chunk.length === 1) {
          const id = chunk[0];
          let report: CatalogQualityCheck;
          try {
            report = await catalogApi.check(bankType, id, controller.signal);
            const entry = allEntries.find((item) => item.id === id);
            if (report.executionStatus === "Succeeded" && entry) {
              checkedUpdatedAt.current[id] = catalogRecord(entry).updatedAt;
            }
          } catch (error) {
            if (controller.signal.aborted) return;
            report = {
              id: 0,
              contentFingerprint: "",
              executionStatus: "Failed",
              findings: [],
              errorCode: normalizeApiError(error).code || "DEFAULT",
            };
          }
          if (!controller.signal.aborted)
            setQualityChecks((previous) => ({ ...previous, [id]: report }));
        } else {
          try {
            const batchResult = await catalogApi.checkBatch(
              bankType,
              chunk,
              controller.signal,
            );
            if (controller.signal.aborted) return;
            const patch: Record<string, CatalogQualityCheck> = {};
            for (const id of chunk) {
              const report = batchResult[id] ?? {
                id: 0,
                contentFingerprint: "",
                executionStatus: "Failed",
                findings: [],
                errorCode: "DEFAULT",
              };
              const entry = allEntries.find((item) => item.id === id);
              if (report.executionStatus === "Succeeded" && entry) {
                checkedUpdatedAt.current[id] = catalogRecord(entry).updatedAt;
              }
              patch[id] = report;
            }
            setQualityChecks((previous) => ({ ...previous, ...patch }));
          } catch (error) {
            if (controller.signal.aborted) return;
            const code = normalizeApiError(error).code || "DEFAULT";
            const patch: Record<string, CatalogQualityCheck> = {};
            for (const id of chunk) {
              patch[id] = {
                id: 0,
                contentFingerprint: "",
                executionStatus: "Failed",
                findings: [],
                errorCode: code,
              };
            }
            setQualityChecks((previous) => ({ ...previous, ...patch }));
          }
        }
      }
    } finally {
      if (qualityController.current === controller) setCheckingQuality(false);
    }
  }

  // Revalidate now; cached linter results may not match current authoring rules.
  const fastApproveStats = useMemo(() => {
    const serverIssues = (id: string): QuestionLinterIssueDto[] => {
      const report = qualityChecks[id];
      if (!report) return [];
      if (report.executionStatus !== "Succeeded") return [];
      return report.findings.map((issue) => ({
        code: issue.code,
        severity: issue.severity,
        field: issue.field ?? "",
        i18nKey: `assessments:live.findings.${issue.code}`,
        params: { detail: issue.message, evidence: issue.evidence ?? "" },
      }));
    };
    const evaluations = allEntries
      .filter((entry) => fastApproveModalState.entryIds.includes(entry.id))
      .map((entry) => {
        const report = qualityChecks[entry.id];
        const issues = [
          ...currentCatalogReviewIssues(entry, lookups),
          ...serverIssues(entry.id),
        ];
        return {
          id: entry.id,
          title:
            entry.entryKind === "question"
              ? entry.item.prompt
              : entry.set.title,
          issues,
          canEdit: true,
          status: catalogReviewStatus(issues, report, !preview),
          errorCode: report?.errorCode,
        };
      });
    return {
      ...summarizeCatalogApprovalIssues(
        evaluations
          .filter(
            (entry) => entry.status === "ready" || entry.status === "blocked",
          )
          .map((entry) => entry.issues),
      ),
      total: evaluations.length,
      pending: evaluations.filter((entry) => entry.status === "pending").length,
      failedItems: evaluations.filter((entry) => entry.status === "failed"),
      readyItems: evaluations.filter((entry) => entry.status === "ready"),
      warningItems: evaluations.filter(
        (entry) =>
          entry.status === "ready" &&
          entry.issues.some((issue) => issue.severity === "warning"),
      ),
      blockedItems: evaluations.filter((entry) =>
        entry.issues.some((issue) => issue.severity === "blocker"),
      ),
    };
  }, [fastApproveModalState, allEntries, lookups, qualityChecks, preview]);

  const singleItemSummary = useMemo(() => {
    if (fastApproveModalState.entryIds.length === 1) {
      const targetId = fastApproveModalState.entryIds[0];
      const target = allEntries.find((e) => e.id === targetId);
      if (target) {
        if (target.entryKind === "question") {
          return {
            title: target.item.prompt,
            targetCefr: target.item.targetCefr,
            skillCode: target.item.skillCode,
          };
        } else {
          return {
            title: target.set.title || "",
            targetCefr: target.set.targetCefr,
            skillCode: target.set.skillCode,
          };
        }
      }
    }
    return null;
  }, [fastApproveModalState, allEntries]);

  const handleConfirmFastApprove = async (options: {
    onlyZeroWarningItems: boolean;
    placementTargetEligibility: "Eligible";
    reviewComment: string;
  }) => {
    qualityController.current?.abort();
    setCheckingQuality(false);
    const res = await catalog.fastApproveBatch({
      bankType,
      entryIds: fastApproveStats.readyItems
        .filter(
          (entry) =>
            !options.onlyZeroWarningItems ||
            !entry.issues.some((issue) => issue.severity === "warning"),
        )
        .map((entry) => entry.id),
      onlyZeroWarningItems: options.onlyZeroWarningItems,
      placementTargetEligibility: "Eligible",
      reviewComment: options.reviewComment,
    });
    setReviewFailures(res.failures ?? []);
    if (res.approvedCount > 0)
      toast.success(
        <UiNotice
          message={{
            key: "assessments:catalog.fastApprove.approvedCount",
            values: { count: res.approvedCount },
          }}
        />,
      );
    if (res.skippedCount > 0)
      toast.warning(
        <UiNotice
          message={{
            key: "assessments:catalog.fastApprove.skippedCount",
            values: { count: res.skippedCount },
          }}
        />,
      );
    setSelectedEntryIds([]);
    setFastApproveModalState({ open: false, entryIds: [] });
    await refreshCatalogQueries();
  };

  const isStimulusSkillSelected =
    selection.skillCode === "Reading" || selection.skillCode === "Listening";

  if (!preview && !taxonomyQuery.data) {
    const error = taxonomyQuery.error;
    if (error) {
      return (
        <div className="mx-auto max-w-4xl p-6">
          <h1 className="text-2xl font-bold">{t("assessments:live.title")}</h1>
          <div
            role="alert"
            className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6"
          >
            {t(catalogErrorKey(error), {
              defaultValue: t("assessments:live.errors.DEFAULT"),
            })}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => void refreshCatalogQueries()}
              >
                {t("common:actions.retry")}
              </Button>
              {normalizeApiError(error).code ===
                "CATALOG_INITIALIZATION_REQUIRED" && (
                <Button
                  onClick={() => {
                    void catalogApi
                      .initialize()
                      .then(refreshCatalogQueries)
                      .catch(() =>
                        toast.error(t("assessments:live.errors.DEFAULT")),
                      );
                  }}
                >
                  {t("assessments:live.initialize")}
                </Button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="-mt-4 space-y-3.5" aria-busy="true">
        {/* Workspace Header App-Shell */}
        <header className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-4">
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                  {t("assessments:catalog.eyebrow")}
                </div>
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                  {t("assessments:catalog.title")}
                </h1>
              </div>

              <div
                role="tablist"
                aria-label={t("assessments:catalog.bankSwitchLabel")}
                className="inline-flex max-w-full flex-col items-stretch rounded-xl border border-slate-200 bg-slate-100/90 p-1 sm:flex-row sm:items-center"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={bankType === "Practice"}
                  onClick={() => handleSwitchBank("Practice")}
                  className={cn(
                    "flex min-w-0 flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-bold transition-all",
                    bankType === "Practice"
                      ? "bg-white text-emerald-800 shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{t("assessments:catalog.bankPracticeShort")}</span>
                  <span className="h-4 w-14 rounded-full bg-slate-200/80 animate-pulse" />
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={bankType === "Placement"}
                  onClick={() => handleSwitchBank("Placement")}
                  className={cn(
                    "flex min-w-0 flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-bold transition-all",
                    bankType === "Placement"
                      ? "bg-white text-indigo-900 shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <Lock className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{t("assessments:catalog.bankPlacementShort")}</span>
                  <span className="h-4 w-14 rounded-full bg-slate-200/80 animate-pulse" />
                </button>
              </div>
            </div>

            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700"
            >
              <span className="h-2 w-2 rounded-full bg-indigo-500 animate-ping" />
              <span>{t("assessments:live.loading")}</span>
            </div>
          </div>

          <div className="mt-2 text-xs text-slate-500">
            {bankType === "Practice"
              ? t("assessments:catalog.bankPracticeSubtitle")
              : t("assessments:catalog.bankPlacementSubtitle")}
          </div>
        </header>

        {/* 2-Column Master-Detail Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Taxonomy Sidebar Skeleton */}
          <div className="hidden lg:block lg:col-span-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-4">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 rounded bg-slate-200 animate-pulse mx-2 mb-2" />
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="flex items-center justify-between rounded-xl px-2.5 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-7 w-7 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="h-3.5 w-28 rounded bg-slate-200/90 animate-pulse" />
                    </div>
                    <div className="h-4 w-8 rounded-full bg-slate-100 animate-pulse" />
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="h-2.5 w-28 rounded bg-slate-200 animate-pulse mx-2 mb-2" />
                {[1, 2, 3, 4, 5, 6].map((skill) => (
                  <div
                    key={skill}
                    className="flex items-center justify-between rounded-xl px-2.5 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-7 w-7 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="space-y-1.5">
                        <div className="h-3.5 w-24 rounded bg-slate-200/90 animate-pulse" />
                        <div className="h-2 w-16 rounded bg-slate-100 animate-pulse" />
                      </div>
                    </div>
                    <div className="h-4 w-7 rounded-full bg-slate-100 animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Content Area Skeleton */}
          <div className="lg:col-span-9 space-y-4">
            {/* CEFR Coverage Banner Skeleton */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="h-4 w-44 rounded bg-slate-200 animate-pulse" />
                  <div className="h-3 w-64 rounded bg-slate-100 animate-pulse" />
                </div>
                <div className="h-6 w-24 rounded-full bg-slate-100 animate-pulse" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {ALL_CEFR_BANDS.map((band) => (
                  <div
                    key={band}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-400">
                        {band}
                      </span>
                      <div className="h-3.5 w-8 rounded bg-slate-200/80 animate-pulse" />
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200/70 animate-pulse" />
                  </div>
                ))}
              </div>
            </div>

            {/* Filter & Action Toolbar Skeleton */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="h-8 w-32 rounded-xl bg-indigo-100/80 animate-pulse" />
                  <div className="h-8 w-36 rounded-xl bg-slate-100 animate-pulse" />
                  <div className="h-8 w-36 rounded-xl bg-slate-100 animate-pulse" />
                </div>
                <div className="h-8 w-28 rounded-xl bg-slate-100 animate-pulse" />
              </div>
              <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                <div className="h-9 w-full rounded-xl bg-slate-100/90 animate-pulse" />
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((filter) => (
                    <div
                      key={filter}
                      className="h-8 rounded-xl bg-slate-100 animate-pulse"
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Question Card List Skeletons */}
            <div className="space-y-3">
              {[1, 2, 3].map((card) => (
                <div
                  key={card}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-4 rounded bg-slate-200 animate-pulse" />
                      <div className="h-5 w-20 rounded-full bg-slate-100 animate-pulse" />
                      <div className="h-5 w-10 rounded-full bg-indigo-50 animate-pulse" />
                      <div className="h-5 w-24 rounded-full bg-slate-100 animate-pulse" />
                    </div>
                    <div className="h-5 w-20 rounded-full bg-emerald-50 animate-pulse" />
                  </div>
                  <div className="space-y-2 pl-6">
                    <div className="h-4 w-4/5 rounded bg-slate-200/90 animate-pulse" />
                    <div className="h-3.5 w-3/5 rounded bg-slate-100 animate-pulse" />
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 pl-6">
                    <div className="h-3 w-36 rounded bg-slate-100 animate-pulse" />
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-16 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="h-7 w-16 rounded-lg bg-slate-100 animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <CatalogLookupContext.Provider value={lookups}>
      <div className="-mt-4 space-y-3.5">
        {/* =========================================================
          1. COMPACT WORKSPACE HEADER & INLINE SEGMENTED BANK SWITCHER
      ========================================================= */}
        {preview && (
          <p className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm leading-6 text-indigo-900">
            {t("assessments:authoring.previewNotice")}
          </p>
        )}
        {reviewFailures.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
          >
            <p className="font-semibold">
              {t("assessments:live.reviewIncomplete")}
            </p>
            <ul className="mt-2 list-disc pl-5">
              {reviewFailures.map((failure) => (
                <li key={failure.entryId}>
                  {failure.entryId}:{" "}
                  {t(`assessments:live.errors.${failure.code}`, {
                    defaultValue: t("assessments:live.errors.DEFAULT"),
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
        <header className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3.5">
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 leading-tight">
                  {t("assessments:catalog.eyebrow")}
                </div>
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 leading-snug">
                  {t("assessments:catalog.title")}
                </h1>
              </div>

              {/* Sleek inline segmented switcher replacing the 2 large hero cards */}
              <div
                role="tablist"
                aria-label={t("assessments:catalog.bankSwitchLabel")}
                className="inline-flex max-w-full flex-col items-stretch rounded-xl border border-slate-200 bg-slate-100/90 p-1 sm:flex-row sm:items-center"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={bankType === "Practice"}
                  onClick={() => handleSwitchBank("Practice")}
                  className={cn(
                    "flex min-w-0 flex-wrap items-center gap-2 rounded-lg px-3 py-1 text-left text-xs font-bold transition-all",
                    bankType === "Practice"
                      ? "bg-white text-emerald-800 shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{t("assessments:catalog.bankPracticeShort")}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.2 text-[10px] font-extrabold",
                      bankType === "Practice"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600",
                    )}
                  >
                    {t("assessments:catalog.tabApprovedBadge", {
                      count: practiceApproved,
                      defaultValue: "{{count, number}} approved",
                    })}
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={bankType === "Placement"}
                  onClick={() => handleSwitchBank("Placement")}
                  className={cn(
                    "flex min-w-0 flex-wrap items-center gap-2 rounded-lg px-3 py-1 text-left text-xs font-bold transition-all",
                    bankType === "Placement"
                      ? "bg-white text-indigo-900 shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <Lock className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{t("assessments:catalog.bankPlacementShort")}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.2 text-[10px] font-extrabold",
                      bankType === "Placement"
                        ? "bg-indigo-100 text-indigo-800"
                        : "bg-slate-200 text-slate-600",
                    )}
                  >
                    {t("assessments:catalog.tabApprovedBadge", {
                      count: placementApproved,
                      defaultValue: "{{count, number}} approved",
                    })}
                  </span>
                </button>
              </div>
            </div>

            {bankType === "Placement" && (
              <div className="flex flex-wrap items-center gap-2">
                {!preview && <PlacementDeliverySettings />}
                <Link
                  to="/coordinator/assessments/results"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-50 transition-colors"
                >
                  <ClipboardCheck className="h-4 w-4 text-emerald-600" />
                  <span>{t("assessments:catalog.viewCompetencyResults")}</span>
                </Link>
              </div>
            )}
          </div>

          <p className="mt-1.5 text-xs text-slate-500 leading-4">
            {bankType === "Practice"
              ? t("assessments:catalog.bankPracticeSubtitle")
              : t("assessments:catalog.bankPlacementSubtitle")}
          </p>
        </header>

        {/* Mobile Scope Bar & Collapsible Taxonomy Tree */}
        <div className="lg:hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t("assessments:catalog.activeScopeLabel", {
                  defaultValue: "Active scope:",
                })}
              </span>
              <p className="truncate text-xs font-extrabold text-slate-900">
                {activeScopeLabel}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMobileTaxonomyOpen((prev) => !prev)}
              className="shrink-0 gap-1.5"
            >
              <FolderTree className="h-4 w-4 text-indigo-600" />
              <span>
                {mobileTaxonomyOpen
                  ? t("common:actions.close")
                  : t("assessments:catalog.selectTaxonomyBtn", {
                      defaultValue: "Select Skill/Topic",
                    })}
              </span>
              {mobileTaxonomyOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>

          {mobileTaxonomyOpen && (
            <div className="pt-2 border-t border-slate-100">
              <CatalogTaxonomySidebar
                taxonomy={taxonomy}
                selection={selection}
                activeCefr={cefrFilter}
                onSelect={(nextSel, nextCefr) => {
                  handleSelectTaxonomyView(nextSel, nextCefr);
                  setMobileTaxonomyOpen(false);
                }}
              />
            </div>
          )}
        </div>

        {/* =========================================================
            2. MASTER–DETAIL WORKSPACE (LEFT TAXONOMY + RIGHT CONTENT)
        ========================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Taxonomy Tree (3 Cols) - Desktop */}
          <div className="hidden lg:block lg:col-span-3 lg:sticky lg:top-[68px]">
            <CatalogTaxonomySidebar
              taxonomy={taxonomy}
              selection={selection}
              activeCefr={cefrFilter}
              onSelect={(nextSel, nextCefr) =>
                handleSelectTaxonomyView(nextSel, nextCefr)
              }
            />
          </div>

          {/* Right Content Area (9 Cols) */}
          <div className="lg:col-span-9 space-y-3">
            {/* Group Coverage Banner with 1-click CEFR toggle */}
            {selection.mode === "archived" ? (
              <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                <h2 className="text-lg font-bold text-slate-900">
                  {t("assessments:reviewFlow.archiveTitle")}
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-slate-600">
                  {t("assessments:reviewFlow.archiveHelp")}
                </p>
              </section>
            ) : (
              <GroupCoverageBanner
                taxonomy={taxonomy}
                selection={selection}
                activeCefrFilter={cefrFilter}
                onSelectGroupAndCefr={handleSelectTaxonomyView}
              />
            )}

            {/* Authoring & Actions Toolbar */}
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Contextual primary button */}
                  <Button
                    size="sm"
                    variant={isStimulusSkillSelected ? "outline" : "primary"}
                    onClick={() =>
                      openEditor({
                        open: true,
                        mode: "question",
                        editingEntry: null,
                      })
                    }
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    {t("assessments:catalog.actions.addQuestion")}
                  </Button>

                  <Button
                    size="sm"
                    variant={isStimulusSkillSelected ? "primary" : "outline"}
                    onClick={() =>
                      openEditor({
                        open: true,
                        mode: "questionSet",
                        editingEntry: null,
                      })
                    }
                  >
                    <Layers className="h-4 w-4 mr-1.5" />
                    {t("assessments:catalog.actions.addStimulusSet")}
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openAiWorkspace()}
                  >
                    <Sparkles className="h-4 w-4 mr-1.5 text-indigo-600" />
                    {t("assessments:live.addFromDocument")}
                  </Button>

                  {latestAiRun && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openAiWorkspace(true)}
                      className="border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 font-semibold"
                    >
                      <Sparkles className="h-3.5 w-3.5 mr-1.5 text-indigo-600" />
                      {t("assessments:aiWorkspace.resume")}
                    </Button>
                  )}
                </div>

                {/* Batch Actions & Fast-Approve */}
                <div className="flex flex-wrap items-center gap-2">
                  {selectedEntryIds.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedEntryIds([])}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                      >
                        {t("assessments:catalog.actions.clearSelection")}
                      </button>

                      {/* Delete drafts batch button */}
                      {selectedDraftIds.length > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setBatchDeleteConfirmOpen(true)}
                          className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:border-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1.5 text-rose-600" />
                          {t(
                            preview
                              ? "assessments:catalog.actions.deleteSelectedDrafts"
                              : "assessments:live.removeSelected",
                            { count: selectedDraftIds.length },
                          )}
                        </Button>
                      )}

                      <Button
                        size="sm"
                        disabled={!selectedApprovalIds.length}
                        onClick={() => void openApproval(selectedApprovalIds)}
                      >
                        <ShieldCheck className="h-4 w-4 mr-1.5" />
                        {t("assessments:catalog.actions.fastApproveSelected", {
                          count: selectedApprovalIds.length,
                        })}
                      </Button>
                    </>
                  ) : (
                    unapprovedEntriesInView.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        title={t("assessments:directory.approveDisplayedHelp")}
                        onClick={() =>
                          void openApproval(
                            unapprovedEntriesInView.map((e) => e.id),
                          )
                        }
                      >
                        <ShieldCheck className="h-4 w-4 mr-1.5 text-amber-600" />
                        {t("assessments:directory.approveDisplayed", {
                          count: unapprovedEntriesInView.length,
                        })}
                      </Button>
                    )
                  )}
                </div>
              </div>

              {/* Unified Search & Collapsible Filters Row */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                  <div className="min-w-0 relative flex-1 basis-56">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      data-catalog-bank-search
                      aria-label={t("assessments:directory.searchLabel")}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                      }}
                      placeholder={t("assessments:directory.searchHint")}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasFilters && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={resetDirectoryFilters}
                        className="shrink-0 text-xs text-indigo-600 hover:text-indigo-800"
                      >
                        {t("assessments:catalog.filters.reset")}
                      </Button>
                    )}

                    <span
                      className="inline-flex items-center gap-1.5 px-1 text-xs font-bold text-slate-700 tabular-nums"
                      title={t("assessments:directory.searchScope", {
                        bank: t(
                          bankType === "Practice"
                            ? "assessments:catalog.bankPracticeTitle"
                            : "assessments:catalog.bankPlacementTitle",
                        ),
                        scope: activeScopeLabel,
                      })}
                    >
                      {entriesQuery.isPending
                        ? t("assessments:live.loading")
                        : t("assessments:directory.resultsCount", {
                            count: totalCount,
                          })}
                    </span>
                  </div>
                </div>

                <div
                  className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 pt-2 border-t border-slate-100 text-xs"
                >
                    <div className="min-w-0 space-y-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t("assessments:catalog.filters.filterTypeLabel")}
                      </span>
                      <select
                        value={formatFilter}
                        onChange={(e) =>
                          changeFormat(e.target.value as CatalogFormat)
                        }
                        aria-label={t("assessments:directory.contentType")}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 text-xs"
                      >
                        <option value="all">
                          {t("assessments:directory.format.all")}
                        </option>
                        <option value="question">
                          {t("assessments:directory.format.question")}
                        </option>
                        <option value="reading">
                          {t("assessments:directory.format.reading")}
                        </option>
                        <option value="listening">
                          {t("assessments:directory.format.listening")}
                        </option>
                      </select>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t("assessments:catalog.filters.filterCefrLabel")}
                      </span>
                      <select
                        value={cefrFilter}
                        onChange={(e) => {
                          setCefrFilter(e.target.value as CefrBand | "All");
                        }}
                        aria-label={t("assessments:catalog.filters.allCefr")}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 text-xs"
                      >
                        <option value="All">
                          {t("assessments:catalog.filters.allCefrOption")}
                        </option>
                        {ALL_CEFR_BANDS.map((band) => (
                          <option key={band} value={band}>
                            {band}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t("assessments:catalog.filters.filterStatusLabel")}
                      </span>
                      <select
                        value={statusFilter}
                        disabled={selection.mode === "archived"}
                        onChange={(e) => {
                          setStatusFilter(
                            e.target.value as CatalogReviewStatus | "All",
                          );
                        }}
                        aria-label={t(
                          "assessments:catalog.filters.allReviewStatus",
                        )}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 text-xs"
                      >
                        <option value="All">
                          {t("assessments:catalog.filters.allReviewStatus")}
                        </option>
                        {CATALOG_REVIEW_STATES.map((status) => (
                          <option key={status} value={status}>
                            {t(`assessments:catalog.reviewStatus.${status}`)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t("assessments:catalog.filters.filterOriginLabel")}
                      </span>
                      <select
                        value={originFilter}
                        onChange={(e) => {
                          setOriginFilter(
                            e.target.value as CatalogOriginKind | "All",
                          );
                        }}
                        aria-label={t("assessments:catalog.filters.allOrigins")}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 text-xs"
                      >
                        <option value="All">
                          {t("assessments:catalog.filters.allOrigins")}
                        </option>
                        <option value="Manual">
                          {t("assessments:catalog.originKind.Manual")}
                        </option>
                        <option value="AI">
                          {t("assessments:catalog.originKind.AI")}
                        </option>
                        <option value="Import">
                          {t("assessments:catalog.originKind.Import")}
                        </option>
                        {preview && (
                          <option value="LegacyReconstructed">
                            {t(
                              "assessments:catalog.originKind.LegacyReconstructed",
                            )}
                          </option>
                        )}
                      </select>
                    </div>

                    <div className="min-w-0 col-span-2 sm:col-span-1 space-y-1">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {t("assessments:catalog.filters.filterSortLabel")}
                      </span>
                      <select
                        value={sortFilter}
                        onChange={(e) =>
                          updateDirectoryParams({ sort: e.target.value })
                        }
                        aria-label={t("assessments:directory.sortLabel")}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 text-xs"
                      >
                        <option value="recent">
                          {t("assessments:directory.sort.recent")}
                        </option>
                        <option value="relevance">
                          {t("assessments:directory.sort.relevance")}
                        </option>
                        <option value="code">
                          {t("assessments:directory.sort.code")}
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

            <div
              data-catalog-results
              className="space-y-3"
              aria-busy={entriesQuery.isFetching || batch.loading}
            >
              {highlightOutside && (
                <div
                  role="status"
                  className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm leading-6 text-sky-900"
                >
                  {t("assessments:directory.openEntryOutside")}{" "}
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => {
                      const entry = catalogPreviewStore
                        .getInitialEntriesSnapshot({ bankType })
                        .find((e) => e.id === batch.highlightId);
                      if (entry) previewEntry(entry);
                      else
                        toast.error(
                          <UiNotice
                            message={{
                              key: "assessments:directory.entryUnavailable",
                            }}
                          />,
                        );
                    }}
                  >
                    {t("assessments:directory.viewEntry")}
                  </button>
                </div>
              )}
              {deferredSearch !== searchQuery && (
                <p role="status" className="text-xs text-slate-500">
                  {t("assessments:directory.filtering")}
                </p>
              )}
              {entriesQuery.isPending && (
                <div role="status" className="space-y-3">
                  <span className="sr-only">
                    {t("assessments:live.loading")}
                  </span>
                  {[1, 2, 3].map((card) => (
                    <div
                      key={card}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="h-4 w-4 rounded bg-slate-200 animate-pulse" />
                          <div className="h-5 w-20 rounded-full bg-slate-100 animate-pulse" />
                          <div className="h-5 w-10 rounded-full bg-indigo-50 animate-pulse" />
                          <div className="h-5 w-24 rounded-full bg-slate-100 animate-pulse" />
                        </div>
                        <div className="h-5 w-20 rounded-full bg-emerald-50 animate-pulse" />
                      </div>
                      <div className="space-y-2 pl-6">
                        <div className="h-4 w-4/5 rounded bg-slate-200/90 animate-pulse" />
                        <div className="h-3.5 w-3/5 rounded bg-slate-100 animate-pulse" />
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 pl-6">
                        <div className="h-3 w-36 rounded bg-slate-100 animate-pulse" />
                        <div className="flex items-center gap-2">
                          <div className="h-7 w-16 rounded-lg bg-slate-100 animate-pulse" />
                          <div className="h-7 w-16 rounded-lg bg-slate-100 animate-pulse" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {entriesQuery.isError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  {t("assessments:directory.loadError")}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() =>
                      void (entriesQuery.isFetchNextPageError
                        ? entriesQuery.fetchNextPage()
                        : entriesQuery.refetch())
                    }
                  >
                    {t("common:actions.retry")}
                  </button>
                </div>
              )}
              {!entriesQuery.isError &&
                !entriesQuery.isPending &&
                allEntries.length === 0 &&
                (hasFilters ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                    <h2 className="font-semibold text-slate-800">
                      {t("assessments:directory.noResults")}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      {t("assessments:directory.noResultsHint")}
                    </p>
                    <Button
                      type="button"
                      className="mt-4"
                      variant="outline"
                      onClick={resetDirectoryFilters}
                    >
                      {t("assessments:catalog.filters.reset")}
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 sm:p-8 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 shadow-2xs mb-3">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      {t("assessments:catalog.onboardingTitle")}
                    </h2>
                    <p className="mx-auto mt-1 max-w-lg text-xs sm:text-sm text-slate-500">
                      {t("assessments:catalog.onboardingSubtitle")}
                    </p>

                    <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-left">
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 flex flex-col justify-between space-y-3">
                        <div>
                          <div className="flex items-center gap-1.5 text-indigo-700 font-bold text-xs uppercase tracking-wider">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              {t("assessments:catalog.onboardingDocumentTitle")}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-5 text-slate-600">
                            {t("assessments:catalog.onboardingDocumentDesc")}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          className="w-full bg-indigo-600 text-white hover:bg-indigo-700 font-semibold"
                          onClick={() => openAiWorkspace()}
                        >
                          <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                          {t("assessments:catalog.onboardingDocumentAction")}
                        </Button>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-3 shadow-2xs">
                        <div>
                          <div className="flex items-center gap-1.5 text-slate-800 font-bold text-xs uppercase tracking-wider">
                            <Layers className="h-3.5 w-3.5 text-slate-600" />
                            <span>
                              {t("assessments:catalog.onboardingSetTitle")}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-5 text-slate-600">
                            {t("assessments:catalog.onboardingSetDesc")}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full font-semibold"
                          onClick={() =>
                            openEditor({
                              open: true,
                              mode: "questionSet",
                              editingEntry: null,
                            })
                          }
                        >
                          <Layers className="h-3.5 w-3.5 mr-1.5" />
                          {t("assessments:catalog.onboardingSetAction")}
                        </Button>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-3 shadow-2xs">
                        <div>
                          <div className="flex items-center gap-1.5 text-slate-800 font-bold text-xs uppercase tracking-wider">
                            <Plus className="h-3.5 w-3.5 text-slate-600" />
                            <span>
                              {t("assessments:catalog.onboardingQuestionTitle")}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-5 text-slate-600">
                            {t("assessments:catalog.onboardingQuestionDesc")}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full font-semibold"
                          onClick={() =>
                            openEditor({
                              open: true,
                              mode: "question",
                              editingEntry: null,
                            })
                          }
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" />
                          {t("assessments:catalog.onboardingQuestionAction")}
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              {batch.visibleEntries.map((entry) => (
                <CatalogEntryRow
                  key={entry.id}
                  entry={entry}
                  selected={selectedEntryIds.includes(entry.id)}
                  highlighted={batch.highlightId === entry.id}
                  match={
                    searchQuery.trim()
                      ? searchCatalogEntry(entry, deferredSearch, filterParams)
                      : undefined
                  }
                  onPreview={(questionId) => previewEntry(entry, questionId)}
                  onEdit={(questionId) => editEntry(entry, questionId)}
                  onUpdateDetailLabel={handleUpdateQuestionDetailLabel}
                  onSelect={() => toggleSelectEntry(entry.id)}
                  onApprove={() => void openApproval([entry.id])}
                  onArchive={() =>
                    preview ? setArchiving(entry) : setDeletingDraftEntry(entry)
                  }
                  onDelete={() => setDeletingDraftEntry(entry)}
                />
              ))}
              <div
                ref={sentinel}
                data-catalog-batch-sentinel
                aria-hidden="true"
                className="h-px [overflow-anchor:none]"
              />
              {totalCount > 0 && (
                <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 [overflow-anchor:none]">
                  <div
                    data-catalog-progress
                    data-visible-count={batch.visibleCount}
                    data-total-count={totalCount}
                  >
                    <p
                      className="text-sm font-medium text-slate-700"
                      role="status"
                      aria-live="polite"
                    >
                      {t("assessments:directory.progress", {
                        shown: batch.visibleCount,
                        total: totalCount,
                      })}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {t(
                        batch.hasMore
                          ? "assessments:directory.autoLoadHint"
                          : "assessments:directory.endOfResults",
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const search = document.querySelector<HTMLInputElement>(
                          "[data-catalog-bank-search]",
                        );
                        search?.scrollIntoView({
                          block: "center",
                          behavior: "smooth",
                        });
                        search?.focus({ preventScroll: true });
                      }}
                    >
                      {t("assessments:directory.backToSearch")}
                    </Button>
                    {batch.hasMore && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={
                          batch.loading ||
                          entriesQuery.isFetching ||
                          overlayOpen
                        }
                        isLoading={batch.loading}
                        onClick={() => batch.loadMore()}
                      >
                        {t("assessments:directory.loadMore", {
                          count: Math.min(20, totalCount - batch.visibleCount),
                        })}
                      </Button>
                    )}
                  </div>
                </footer>
              )}
            </div>
          </div>
        </div>

        {/* =========================================================
          MODALS & SLIDE-OVER DRAWERS
      ========================================================= */}
        <ConfirmDialog
          open={Boolean(archiving)}
          title={t("assessments:reviewFlow.archiveConfirm")}
          description={t("assessments:reviewFlow.archiveHelp")}
          confirmLabel={t("assessments:reviewFlow.archiveAction")}
          busy={archiveBusy}
          helpText=""
          onCancel={() => setArchiving(null)}
          onConfirm={async () => {
            if (!archiving || archiveBusy) return;
            setArchiveBusy(true);
            try {
              await catalog.archiveEntry(bankType, archiving.id);
              setArchiving(null);
              toast.success(
                <UiNotice
                  message={{ key: "assessments:reviewFlow.archivedToast" }}
                />,
              );
              await refreshCatalogQueries();
            } catch {
              toast.error(
                <UiNotice
                  message={{ key: "assessments:reviewFlow.archiveFailed" }}
                />,
              );
            } finally {
              setArchiveBusy(false);
            }
          }}
        />
        {previewState && (
          <CatalogEntryPreview
            key={previewState.entry.id}
            entry={previewState.entry}
            initialQuestionId={previewState.questionId}
            onClose={() => setPreviewState(null)}
            onEdit={(questionId) => editEntry(previewState.entry, questionId)}
            onUpdateDetailLabel={handleUpdateQuestionDetailLabel}
          />
        )}
        {editorState.open && (
          <ItemAndSetEditorDrawer
            open={editorState.open}
            mode={editorState.mode}
            bankType={bankType}
            defaultSkillCode={selection.skillCode}
            defaultCefr={cefrFilter === "All" ? null : cefrFilter}
            editingEntry={editorState.editingEntry}
            onClose={() =>
              openEditor({
                open: false,
                mode: "question",
                editingEntry: null,
              })
            }
            uploadAudio={
              preview
                ? undefined
                : (file) => catalogApi.uploadAudio(bankType, file)
            }
            onSaveQuestion={async (draft, action) => {
              const saved = await catalog.saveQuestionDraft(draft, {
                fastApprove: action === "fastApprove",
                placementTargetEligibility: "Eligible",
              });
              (!preview &&
                action === "fastApprove" &&
                catalogRecord(saved).reviewStatus !== "Approved"
                ? toast.warning
                : toast.success)(
                <UiNotice
                  message={{
                    key: preview
                      ? action === "fastApprove"
                        ? "assessments:authoring.approvedPreview"
                        : "assessments:authoring.savedPreview"
                      : action === "fastApprove" &&
                          catalogRecord(saved).reviewStatus !== "Approved"
                        ? "assessments:live.savedDraftReviewPending"
                        : action === "fastApprove"
                          ? "assessments:live.approved"
                          : "assessments:live.draftSaved",
                  }}
                />,
              );
              batch.setHighlightId(saved.id);
              await refreshCatalogQueries();
              openEditor({
                open: false,
                mode: "question",
                editingEntry: null,
              });
            }}
            onSaveQuestionSet={async (setDraft, action) => {
              const saved = await catalog.saveQuestionSetDraft(setDraft, {
                fastApprove: action === "fastApprove",
                placementTargetEligibility: "Eligible",
              });
              (!preview &&
                action === "fastApprove" &&
                catalogRecord(saved).reviewStatus !== "Approved"
                ? toast.warning
                : toast.success)(
                <UiNotice
                  message={{
                    key: preview
                      ? action === "fastApprove"
                        ? "assessments:authoring.approvedPreview"
                        : "assessments:authoring.savedPreview"
                      : action === "fastApprove" &&
                          catalogRecord(saved).reviewStatus !== "Approved"
                        ? "assessments:live.savedDraftReviewPending"
                        : action === "fastApprove"
                          ? "assessments:live.approved"
                          : "assessments:live.draftSaved",
                  }}
                />,
              );
              batch.setHighlightId(saved.id);
              await refreshCatalogQueries();
              openEditor({
                open: false,
                mode: "questionSet",
                editingEntry: null,
              });
            }}
          />
        )}

        {fastApproveModalState.open && (
          <FastApproveConfirmDialog
            open={fastApproveModalState.open}
            bankType={bankType}
            totalSelectedCount={fastApproveStats.total}
            cleanCount={fastApproveStats.clean}
            warningCount={fastApproveStats.warnings}
            blockedCount={fastApproveStats.blocked}
            pendingCount={fastApproveStats.pending}
            failedItems={fastApproveStats.failedItems.map((entry) => ({
              id: entry.id,
              title: entry.title,
              reason: t(
                `assessments:live.errors.${entry.errorCode ?? "CATALOG_CHECK_FAILED"}`,
                {
                  defaultValue: t(
                    "assessments:live.errors.CATALOG_CHECK_FAILED",
                  ),
                },
              ),
            }))}
            onRetryChecks={() =>
              void openApproval(fastApproveModalState.entryIds, true)
            }
            warningItems={fastApproveStats.warningItems.map((entry) => ({
              id: entry.id,
              title: entry.title,
              reasons: entry.issues
                .filter((issue) => issue.severity === "warning")
                .map((issue) => ({
                  text: t(issue.i18nKey, {
                    ...issue.params,
                    defaultValue: t(
                      "assessments:authoring.validation.checkField",
                    ),
                  }),
                  evidence: issue.params?.evidence
                    ? String(issue.params.evidence)
                    : undefined,
                })),
            }))}
            blockedItems={fastApproveStats.blockedItems.map((entry) => {
              const dupIssue = entry.issues.find(
                (issue) =>
                  issue.code === "CATALOG_DUPLICATE_IN_BANK" ||
                  issue.code === "CATALOG_DUPLICATE_OTHER_BANK",
              );
              const duplicateId = dupIssue?.params?.evidence
                ? String(dupIssue.params.evidence)
                : undefined;
              return {
                id: entry.id,
                title:
                  entry.title.trim() ||
                  t("assessments:catalog.table.emptyPrompt"),
                reasons: entry.issues
                  .filter((issue) => issue.severity === "blocker")
                  .map((issue) =>
                    t(issue.i18nKey, {
                      defaultValue: t(
                        "assessments:authoring.validation.checkField",
                      ),
                      ...issue.params,
                    }),
                  ),
                canEdit: entry.canEdit,
                duplicateId,
                canDiscard: fastApproveModalState.entryIds.length > 1,
                discardLabelKey:
                  "assessments:reviewCheck.removeBlockedFromBatch",
              };
            })}
            onEditBlocked={(id) => {
              const entry = allEntries.find((item) => item.id === id);
              if (!entry) return;
              setFastApproveModalState({ open: false, entryIds: [] });
              editEntry(entry);
            }}
            onDiscardBlocked={(id) => {
              setSelectedEntryIds((prev) => prev.filter((item) => item !== id));
              setFastApproveModalState((prev) => {
                const nextIds = prev.entryIds.filter((item) => item !== id);
                return { open: nextIds.length > 0, entryIds: nextIds };
              });
            }}
            onViewDuplicate={(duplicateId) => {
              setFastApproveModalState({ open: false, entryIds: [] });
              const existing = allEntries.find(
                (item) => item.id === duplicateId,
              );
              if (existing) {
                void previewEntry(existing);
              } else {
                updateDirectoryParams({ status: "Approved", q: duplicateId });
              }
            }}
            singleItemSummary={
              singleItemSummary
                ? {
                    ...singleItemSummary,
                    title:
                      singleItemSummary.title.trim() ||
                      t("assessments:catalog.table.emptyPrompt"),
                  }
                : null
            }
            onClose={() => {
              qualityController.current?.abort();
              setFastApproveModalState({ open: false, entryIds: [] });
            }}
            onConfirm={handleConfirmFastApprove}
            isChecking={checkingQuality}
            preview={preview}
          />
        )}

        {/* Single Draft Deletion Confirmation */}
        <ConfirmDialog
          open={Boolean(deletingDraftEntry)}
          title={t(
            preview
              ? "assessments:catalog.actions.deleteDraftConfirmTitle"
              : "assessments:live.deleteTitle",
          )}
          description={t(
            preview
              ? "assessments:catalog.actions.deleteDraftConfirmDesc"
              : "assessments:live.deleteHelp",
          )}
          confirmLabel={t(
            preview
              ? "assessments:catalog.actions.deleteDraft"
              : "common:actions.delete",
          )}
          tone="danger"
          busy={isDeletingSingle}
          onCancel={() => setDeletingDraftEntry(null)}
          onConfirm={handleConfirmDeleteSingleDraft}
        />

        {/* Batch Drafts Deletion Confirmation */}
        <ConfirmDialog
          open={batchDeleteConfirmOpen}
          title={t(
            preview
              ? "assessments:catalog.actions.deleteBatchConfirmTitle"
              : "assessments:live.deleteTitle",
          )}
          description={t(
            preview
              ? "assessments:catalog.actions.deleteBatchConfirmDesc"
              : "assessments:live.deleteHelp",
            {
              count: selectedDraftIds.length,
            },
          )}
          confirmLabel={t(
            preview
              ? "assessments:catalog.actions.deleteSelectedDrafts"
              : "common:actions.delete",
            {
              count: selectedDraftIds.length,
            },
          )}
          tone="danger"
          busy={isDeletingBatch}
          onCancel={() => setBatchDeleteConfirmOpen(false)}
          onConfirm={handleConfirmBatchDeleteDrafts}
        />
      </div>
    </CatalogLookupContext.Provider>
  );
}

export default QuestionBankWorkspacePage;
