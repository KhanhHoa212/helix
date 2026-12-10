import { PlacementDeliverySettings } from "../components/PlacementDeliverySettings";
import { PlacementPoolHealth } from "../components/PlacementPoolHealth";
import { catalogDocumentApi } from "../api/catalogDocumentApi";
import {
  catalogRecord,
  computeCatalogApprovalPercent,
  isCatalogDraft,
  isMutableCatalogDraft,
} from "../review/catalogReviewModel";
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
import { toast } from "@/shared/utils/toast";
import {
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronsUpDown,
  ClipboardCheck,
  Clock,
  FileUp,
  Layers,
  List,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { cn } from "@/shared/utils/cn";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import ActionMenu, {
  type ActionMenuItem,
} from "@/components/common/ActionMenu";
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
import { catalogPreviewStore } from "../preview/catalogPreviewStore";
import {
  ALL_CEFR_BANDS,
  type CatalogBankType,
  type CatalogEntryDto,
  type CatalogOriginFilter,
  type CatalogOriginKind,
  type CatalogQuestionVersionDto,
  type CatalogReviewStatus,
  type CatalogSkillCode,
  type CefrBand,
  type FastApproveResultDto,
} from "../types/catalog";
import {
  CatalogTaxonomySidebar,
  type CatalogViewSelection,
} from "../components/CatalogTaxonomySidebar";
import { GroupCoverageBanner } from "../components/GroupCoverageBanner";
import { ItemAndSetEditorDrawer } from "../components/ItemAndSetEditorDrawer";
import { aiWorkspaceStore } from "../ai/aiWorkspaceStore";
import { assessmentRoutes } from "../paths";
import {
  catalogApi,
  catalogBankFromParams,
  catalogPreviewEnabled,
  catalogErrorKey,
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
  const [isApprovingDirect, setIsApprovingDirect] = useState(false);
  const [reviewFailures, setReviewFailures] = useState<
    NonNullable<FastApproveResultDto["failures"]>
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
  const setOriginFilter = (value: CatalogOriginFilter | "All") =>
    updateDirectoryParams({ origin: value });

  // Deletion modal + optimistic background hide state
  const [deletingDraftEntry, setDeletingDraftEntry] =
    useState<CatalogEntryDto | null>(null);
  const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false);
  const [deleteAllDraftsConfirmOpen, setDeleteAllDraftsConfirmOpen] =
    useState(false);
  const [pendingDeletedIds, setPendingDeletedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingDeleteAllDrafts, setPendingDeleteAllDrafts] = useState(false);

  // Modals & Drawers
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: "question" | "questionSet";
    editingEntry: CatalogEntryDto | null;
  }>({ open: false, mode: "question", editingEntry: null });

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
    refetchInterval: (query) => {
      const status = String(query.state.data?.items[0]?.status ?? "");
      return status === "Queued" || status === "Processing" ? 3000 : false;
    },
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

  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 900px)").matches
      : true,
  );
  const [bankSwitcherOpen, setBankSwitcherOpen] = useState(false);
  const bankSwitcherRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bankSwitcherOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        bankSwitcherRef.current &&
        !bankSwitcherRef.current.contains(event.target as Node)
      )
        setBankSwitcherOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBankSwitcherOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [bankSwitcherOpen]);
  const [workspaceTab, setWorkspaceTab] = useState<
    "questions" | "coverage" | "settings"
  >("questions");
  const activeTab =
    workspaceTab === "settings" && (bankType !== "Placement" || preview)
      ? "questions"
      : workspaceTab;
  const pendingReviewCount = Math.max(
    0,
    taxonomy.totalItems - taxonomy.approvedCount,
  );
  const approvalPercent = computeCatalogApprovalPercent(
    taxonomy.approvedCount,
    taxonomy.totalItems,
  );

  const activeSkillBranch =
    selection.mode === "skill" && selection.skillCode
      ? (taxonomy.skills.find((s) => s.skillCode === selection.skillCode) ??
        null)
      : null;
  const scopeApprovedCount = activeSkillBranch
    ? activeSkillBranch.approvedCount
    : taxonomy.approvedCount;
  const scopeTotalCount = activeSkillBranch
    ? activeSkillBranch.totalCount
    : taxonomy.totalItems;
  const scopeDraftCount = Math.max(0, scopeTotalCount - scopeApprovedCount);
  const scopeStimulusSetCount =
    (activeSkillBranch
      ? activeSkillBranch.stimulusSetCount
      : taxonomy.stimulusSetCount) ?? 0;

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
        () => ({}),
      ),
    [allEntries],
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
      deletingDraftEntry ||
      archiving ||
      batchDeleteConfirmOpen ||
      deleteAllDraftsConfirmOpen,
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
  const handleResolveStudentReports = async (questionVersionId: number) => {
    await catalog.resolveStudentReports(bankType, questionVersionId);
    const cleared = (q: CatalogQuestionVersionDto) =>
      q.id === questionVersionId ? { ...q, studentReports: [] } : q;
    setPreviewState((current) =>
      !current
        ? null
        : current.entry.entryKind === "question"
          ? {
              ...current,
              entry: { ...current.entry, item: cleared(current.entry.item) },
            }
          : {
              ...current,
              entry: {
                ...current.entry,
                set: {
                  ...current.entry.set,
                  questions: current.entry.set.questions.map(cleared),
                },
              },
            },
    );
    await refreshCatalogQueries();
    toast.success(
      <UiNotice
        message={{ key: "assessments:catalog.studentReports.resolved" }}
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

  const displayedEntries = batch.visibleEntries.filter(
    (entry) =>
      !pendingDeletedIds.has(entry.id) &&
      !(
        pendingDeleteAllDrafts &&
        isCatalogDraft(catalogRecord(entry).reviewStatus)
      ),
  );

  const isDraftView =
    selection.mode === "needsReview" || statusFilter === "Draft";
  const draftScopeCount = useMemo(() => {
    if (pendingDeleteAllDrafts) return 0;
    const rawCount =
      selection.mode === "skill" && selection.skillCode
        ? (() => {
            const branch = taxonomy.skills.find(
              (s) => s.skillCode === selection.skillCode,
            );
            return branch
              ? Math.max(0, branch.totalCount - branch.approvedCount)
              : 0;
          })()
        : pendingReviewCount;
    return Math.max(0, rawCount - pendingDeletedIds.size);
  }, [
    pendingDeleteAllDrafts,
    selection.mode,
    selection.skillCode,
    taxonomy.skills,
    pendingReviewCount,
    pendingDeletedIds.size,
  ]);

  const unapprovedEntriesInView = displayedEntries.filter((e) => {
    const st =
      e.entryKind === "question" ? e.item.reviewStatus : e.set.reviewStatus;
    return isCatalogDraft(st);
  });

  const selectedApprovalIds = selectedEntryIds.filter(
    (id) =>
      !pendingDeletedIds.has(id) &&
      allEntries.some(
        (e) => e.id === id && isCatalogDraft(catalogRecord(e).reviewStatus),
      ),
  );
  const selectedDraftIds = selectedEntryIds.filter((id) => {
    if (pendingDeletedIds.has(id)) return false;
    const entry = allEntries.find((e) => e.id === id);
    if (!entry) return false;
    return !preview || isMutableCatalogDraft(catalogRecord(entry));
  });

  const handleConfirmDeleteSingleDraft = () => {
    if (!deletingDraftEntry) return;
    const target = deletingDraftEntry;
    const toastId = `catalog-del-${target.id}`;
    // Close modal & hide row immediately; execute soft-delete smoothly in background.
    setDeletingDraftEntry(null);
    setPendingDeletedIds((prev) => {
      const next = new Set(prev);
      next.add(target.id);
      return next;
    });
    setSelectedEntryIds((prev) => prev.filter((id) => id !== target.id));
    toast.info(
      <UiNotice
        message={{
          key: "assessments:catalog.actions.deletingSingleInBackground",
        }}
      />,
      { id: toastId, duration: 10000 },
    );
    void (async () => {
      try {
        await catalog.deleteEntry(bankType, target.id);
        await refreshCatalogQueries();
        toast.success(
          <UiNotice
            message={{
              key: preview
                ? "assessments:catalog.actions.draftDeletedToast"
                : "assessments:live.deleted",
            }}
          />,
          { id: toastId, duration: 3500 },
        );
      } catch {
        toast.error(
          <UiNotice message={{ key: "assessments:deleteFailed" }} />,
          { id: toastId, duration: 4500 },
        );
      } finally {
        setPendingDeletedIds((prev) => {
          if (!prev.has(target.id)) return prev;
          const next = new Set(prev);
          next.delete(target.id);
          return next;
        });
      }
    })();
  };

  const handleConfirmBatchDeleteDrafts = () => {
    if (selectedDraftIds.length === 0) return;
    const targetIds = [...selectedDraftIds];
    const toastId = `catalog-del-batch-${bankType}`;
    // Close modal & clear rows immediately; run single-transaction batch delete in background.
    setBatchDeleteConfirmOpen(false);
    setPendingDeletedIds((prev) => {
      const next = new Set(prev);
      for (const id of targetIds) next.add(id);
      return next;
    });
    setSelectedEntryIds((prev) => prev.filter((id) => !targetIds.includes(id)));
    toast.info(
      <UiNotice
        message={{
          key: "assessments:catalog.actions.deletingInBackground",
          values: { count: targetIds.length },
        }}
      />,
      { id: toastId, duration: 15000 },
    );
    void (async () => {
      try {
        const res = await catalog.deleteEntriesBatch(bankType, targetIds);
        await refreshCatalogQueries();
        toast.success(
          <UiNotice
            message={{
              key: preview
                ? "assessments:catalog.actions.batchDeletedToast"
                : "assessments:live.removedCount",
              values: { count: res.deletedCount },
            }}
          />,
          { id: toastId, duration: 3500 },
        );
      } catch {
        toast.error(
          <UiNotice message={{ key: "assessments:deleteFailed" }} />,
          { id: toastId, duration: 4500 },
        );
        await refreshCatalogQueries();
      } finally {
        setPendingDeletedIds((prev) => {
          const next = new Set(prev);
          for (const id of targetIds) next.delete(id);
          return next;
        });
      }
    })();
  };

  const handleConfirmDeleteAllDrafts = () => {
    const skillScope = selection.mode === "skill" ? selection.skillCode : null;
    const toastId = `catalog-del-all-drafts-${bankType}`;
    setDeleteAllDraftsConfirmOpen(false);
    setPendingDeleteAllDrafts(true);
    setSelectedEntryIds([]);
    toast.info(
      <UiNotice
        message={{
          key: "assessments:catalog.actions.deletingAllDraftsInBackground",
        }}
      />,
      { id: toastId, duration: 15000 },
    );
    void (async () => {
      try {
        const res = await catalog.deleteAllDrafts(bankType, skillScope);
        await refreshCatalogQueries();
        toast.success(
          <UiNotice
            message={{
              key: "assessments:catalog.actions.deletedAllDraftsToast",
              values: { count: res.deletedCount },
            }}
          />,
          { id: toastId, duration: 3500 },
        );
      } catch {
        toast.error(
          <UiNotice message={{ key: "assessments:deleteFailed" }} />,
          { id: toastId, duration: 4500 },
        );
        await refreshCatalogQueries();
      } finally {
        setPendingDeleteAllDrafts(false);
      }
    })();
  };

  async function openApproval(entryIds: string[]) {
    if (isApprovingDirect || entryIds.length === 0) return;
    const toastId = `catalog-approve-${bankType}`;
    setIsApprovingDirect(true);
    setReviewFailures([]);
    toast.info(
      <UiNotice
        message={{
          key: "assessments:catalog.actions.approvingInBackground",
          values: { count: entryIds.length },
        }}
      />,
      { id: toastId, duration: 15000 },
    );
    try {
      const res = await catalog.fastApproveBatch({
        bankType,
        entryIds,
        onlyZeroWarningItems: false,
        placementTargetEligibility: "Eligible",
        reviewComment: "",
      });
      setReviewFailures(res.failures ?? []);
      if (res.approvedCount > 0) {
        toast.success(
          <UiNotice
            message={{
              key: "assessments:catalog.fastApprove.approvedCount",
              values: { count: res.approvedCount },
            }}
          />,
          { id: toastId, duration: 3500 },
        );
      } else if (res.skippedCount > 0) {
        toast.warning(
          <UiNotice
            message={{
              key: "assessments:catalog.fastApprove.skippedCount",
              values: { count: res.skippedCount },
            }}
          />,
          { id: toastId, duration: 4500 },
        );
      } else {
        toast.dismiss(toastId);
      }
      setSelectedEntryIds([]);
      await refreshCatalogQueries();
    } catch {
      toast.error(
        <UiNotice message={{ key: "assessments:live.errors.DEFAULT" }} />,
        { id: toastId, duration: 4500 },
      );
    } finally {
      setIsApprovingDirect(false);
    }
  }

  const isStimulusSkillSelected =
    selection.skillCode === "Reading" || selection.skillCode === "Listening";

  // Only offer to continue a document run that still has something to do, not one that already finished or failed.
  const latestAiStatus = String(latestAiRun?.status ?? "");
  const resumableAiRun =
    Boolean(latestAiRun) &&
    ["setup", "processing", "ready", "Queued", "Processing", "Review"].includes(
      latestAiStatus,
    );
  const aiRunProcessing =
    latestAiStatus === "processing" ||
    latestAiStatus === "Queued" ||
    latestAiStatus === "Processing";
  const aiRunReady = latestAiStatus === "ready" || latestAiStatus === "Review";

  const addQuestionItem: ActionMenuItem = {
    label: t("assessments:catalog.actions.addQuestion"),
    icon: Plus,
    onSelect: () =>
      openEditor({ open: true, mode: "question", editingEntry: null }),
  };
  const addSetItem: ActionMenuItem = {
    label: t("assessments:catalog.actions.addStimulusSet"),
    icon: Layers,
    onSelect: () =>
      openEditor({ open: true, mode: "questionSet", editingEntry: null }),
  };
  const addContentItems: ActionMenuItem[] = [
    ...(isStimulusSkillSelected
      ? [addSetItem, addQuestionItem]
      : [addQuestionItem, addSetItem]),
    {
      label: t("assessments:live.addFromDocument"),
      icon: FileUp,
      divider: true,
      onSelect: () => openAiWorkspace(),
    },
  ];

  const transitionKey = `${bankType}:${selection.mode}:${selection.skillCode ?? ""}:${cefrFilter}`;

  if (!preview && !taxonomyQuery.data) {
    const error = taxonomyQuery.error;
    if (error) {
      return (
        <div className="mx-auto max-w-4xl p-6">
          <h1 className="text-xl font-bold text-ink">
            {t("assessments:live.title")}
          </h1>
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-line bg-surface p-5 text-sm leading-6 text-ink-muted"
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
      <div
        className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent"
        aria-busy="true"
        role="status"
      >
        <header className="shrink-0 px-4 py-2 sm:px-5 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="h-3 w-40 rounded assessments-shimmer" />
              <div className="h-6 w-52 rounded assessments-shimmer" />
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-brand-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
              <span>{t("assessments:live.loading")}</span>
            </div>
          </div>
        </header>
        <div className="mx-4 mb-5 mt-2 flex min-w-0 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
          <div className="hidden w-64 shrink-0 flex-col gap-2 rounded-2xl border border-line/70 bg-white p-3 min-[900px]:flex min-[1200px]:w-[272px]">
            {[1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="h-10 rounded-xl assessments-shimmer" />
            ))}
          </div>
          <div className="min-w-0 flex-1 space-y-3 rounded-2xl border border-line/70 bg-white p-5">
            {[1, 2, 3].map((card) => (
              <div
                key={card}
                className="space-y-3 rounded-xl border border-line/80 bg-white p-4"
              >
                <div className="h-4 w-3/4 rounded assessments-shimmer" />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="h-9 rounded-xl assessments-shimmer" />
                  <div className="h-9 rounded-xl assessments-shimmer" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const bankTitle = t(
    bankType === "Practice"
      ? "assessments:catalog.bankPracticeTitle"
      : "assessments:catalog.bankPlacementTitle",
  );

  const workspaceTabs: Array<{
    key: "questions" | "coverage" | "settings";
    label: string;
    icon: React.ElementType;
    badge?: number;
  }> = [
    {
      key: "questions",
      label: t("assessments:catalog.tabs.questions"),
      icon: List,
      badge: totalCount,
    },
    {
      key: "coverage",
      label: t("assessments:catalog.tabs.coverage"),
      icon: BarChart3,
    },
    ...(bankType === "Placement" && !preview
      ? [
          {
            key: "settings" as const,
            label: t("assessments:catalog.tabs.deliverySettings"),
            icon: Settings2,
          },
        ]
      : []),
  ];

  return (
    <CatalogLookupContext.Provider value={lookups}>
      {/* Cloned floating-card shell matching Mentor TeachingWorkspacePage */}
      <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent px-4 sm:px-6 lg:px-[clamp(22px,3.2vw,52px)]">
        {/* ─── 1. Unified Page Header aligned to AppShell margins ─── */}
        <header className="relative z-30 mx-auto w-full max-w-[1480px] shrink-0 pb-3 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Left: Breadcrumb + Bank Switcher Title + Inline Stat */}
            <div className="min-w-0">
              <div className="mb-1 flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTaxonomyView(
                      { mode: "all", skillCode: null },
                      "All",
                    );
                    setWorkspaceTab("questions");
                  }}
                  className="shrink-0 hover:text-brand-700"
                >
                  {t("assessments:catalog.title")}
                </button>
                <span aria-hidden="true">/</span>
                <span className="truncate">{activeScopeLabel}</span>
              </div>

              <div
                className="relative flex min-w-0 flex-wrap items-center gap-2.5"
                ref={bankSwitcherRef}
              >
                <h1 className="m-0 min-w-0 break-words text-2xl font-bold leading-tight tracking-tight text-ink">
                  {bankTitle}
                </h1>
                <button
                  type="button"
                  onClick={() => setBankSwitcherOpen((prev) => !prev)}
                  aria-label={t("assessments:catalog.bankSwitchLabel")}
                  aria-expanded={bankSwitcherOpen}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface hover:text-ink"
                >
                  <ChevronsUpDown className="size-4" />
                </button>

                {bankSwitcherOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 top-full z-50 mt-1.5 w-80 max-w-[calc(100vw-32px)] rounded-xl border border-line bg-surface p-2 shadow-xl ring-1 ring-slate-900/5"
                  >
                    <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold text-ink-muted">
                      <span>{t("assessments:catalog.title")}</span>
                      <span className="text-brand-700">
                        {t("assessments:catalog.switchBank")}
                      </span>
                    </div>
                    <div className="space-y-1 p-0.5">
                      {(["Placement", "Practice"] as const).map((tabBank) => {
                        const isSelected = bankType === tabBank;
                        const count =
                          tabBank === "Placement"
                            ? placementApproved
                            : practiceApproved;
                        return (
                          <button
                            key={tabBank}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            onClick={() => {
                              handleSwitchBank(tabBank);
                              setBankSwitcherOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-2 rounded-xl border p-2.5 text-left text-sm transition-colors",
                              isSelected
                                ? "border-brand-200/80 bg-brand-50/90 font-semibold text-brand-950"
                                : "border-transparent text-ink-muted hover:bg-slate-50 hover:text-ink",
                            )}
                          >
                            <span className="truncate">
                              {t(
                                tabBank === "Placement"
                                  ? "assessments:catalog.bankPlacementTitle"
                                  : "assessments:catalog.bankPracticeTitle",
                              )}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className="rounded border border-line/60 bg-slate-50 px-1.5 py-0.5 text-xs font-medium tabular-nums text-ink-muted">
                                {count}
                              </span>
                              {isSelected && (
                                <Check className="size-3.5 text-brand-700" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <span className="hidden items-center gap-1.5 text-xs tabular-nums text-ink-muted sm:inline-flex">
                  <CheckCircle2 className="size-3.5 text-emerald-600" />
                  {t("assessments:catalog.navCount", {
                    approved: taxonomy.approvedCount,
                    total: taxonomy.totalItems,
                  })}
                </span>
              </div>
            </div>

            {/* Right: Standalone Results Link (Placement) + Refresh */}
            <div className="flex min-w-0 max-w-full items-center gap-1.5">
              {bankType === "Placement" && (
                <Link
                  to="/coordinator/assessments/results"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink shadow-2xs transition-colors hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-800"
                >
                  <ClipboardCheck className="size-4 shrink-0 text-emerald-600" />
                  <span>{t("assessments:catalog.viewCompetencyResults")}</span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => void refreshCatalogQueries()}
                aria-label={t("common:actions.refresh")}
                title={t("common:actions.refresh")}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:border-brand-300 hover:text-brand-700"
              >
                <RotateCcw
                  className={cn(
                    "size-4",
                    entriesQuery.isFetching && "animate-spin",
                  )}
                />
              </button>
            </div>
          </div>
        </header>

        {/* ─── 2. Collapsed Left Panel Re-Open Bar ─── */}
        {!panelOpen && activeTab !== "settings" && (
          <div className="mx-auto mb-3 w-full max-w-[1480px]">
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-between bg-surface min-[900px]:w-auto"
              onClick={() => setPanelOpen(true)}
            >
              <span className="inline-flex items-center gap-2">
                <Layers className="size-4 shrink-0 text-brand-600" />
                {activeScopeLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 font-normal text-ink-muted">
                {t("assessments:catalog.showPanel")}
                <ChevronDown className="size-4" />
              </span>
            </Button>
          </div>
        )}

        {/* ─── 3. 2-Column Floating Rounded-2xl Cards aligned to AppShell margins ─── */}
        <div className="mx-auto mb-6 flex w-full max-w-[1480px] min-w-0 flex-1 flex-col items-start gap-4 min-[900px]:flex-row">
          {/* Left Sticky Floating Card */}
          {panelOpen && activeTab !== "settings" && (
            <div className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line bg-surface min-[900px]:sticky min-[900px]:top-3 min-[900px]:max-h-[calc(100dvh-76px)] min-[900px]:w-64 min-[900px]:overflow-hidden min-[1200px]:w-[272px]">
              <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
                <h2 className="text-sm font-semibold text-ink">
                  {t("assessments:catalog.navTitle")}
                </h2>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  aria-label={t("assessments:catalog.hidePanel")}
                  title={t("assessments:catalog.hidePanel")}
                  className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
                >
                  <ChevronLeft className="size-4" />
                </button>
              </div>

              {/* Overall Progress Gauge */}
              <div className="shrink-0 px-4 pb-2.5">
                <div className="mb-1 flex justify-between gap-2 text-[10px] tabular-nums text-ink-muted">
                  <span>
                    {taxonomy.approvedCount} / {taxonomy.totalItems}
                  </span>
                  <span>{approvalPercent}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={approvalPercent}
                  className="h-1 overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="h-full rounded-full bg-brand-500 transition-all duration-300"
                    style={{ width: `${approvalPercent}%` }}
                  />
                </div>
              </div>

              {/* Taxonomy List */}
              <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
                <CatalogTaxonomySidebar
                  embedded
                  taxonomy={taxonomy}
                  selection={selection}
                  activeCefr={cefrFilter}
                  onSelect={(nextSel, nextCefr) => {
                    handleSelectTaxonomyView(nextSel, nextCefr);
                    setWorkspaceTab("questions");
                    if (
                      typeof window !== "undefined" &&
                      !window.matchMedia("(min-width: 900px)").matches
                    ) {
                      setPanelOpen(false);
                    }
                  }}
                />
              </div>
            </div>
          )}

          {/* Right Floating Main Card */}
          <div className="flex w-full min-w-0 flex-1 flex-col overflow-clip rounded-2xl border border-line bg-surface">
            {/* Card Top Bar */}
            <div className="shrink-0 bg-surface px-4 pt-4 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {/* Square Soft-Blue Context Badge */}
                  <div
                    aria-hidden="true"
                    className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
                  >
                    {activeTab === "settings" ? (
                      <Settings2 className="size-5 text-brand-700" />
                    ) : (
                      <>
                        <strong className="text-lg font-semibold leading-6 tabular-nums">
                          {entriesQuery.isPending ? "…" : totalCount}
                        </strong>
                        <span className="text-[10px] font-medium leading-3">
                          {t("assessments:catalog.unitQuestion")}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-0.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-ink-muted">
                        {bankTitle}
                      </span>
                      {activeTab !== "settings" && cefrFilter !== "All" && (
                        <button
                          type="button"
                          data-active-cefr-filter={cefrFilter}
                          onClick={() => setCefrFilter("All")}
                          aria-label={t(
                            "assessments:catalog.filters.clearCefr",
                            { level: cefrFilter },
                          )}
                          className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800 hover:bg-brand-100"
                        >
                          <span>{cefrFilter}</span>
                          <X className="size-3" />
                        </button>
                      )}
                    </div>
                    <h2 className="break-words text-lg font-semibold text-ink">
                      {activeTab === "settings"
                        ? t("assessments:catalog.tabs.deliverySettings")
                        : activeScopeLabel}
                    </h2>
                    {activeTab === "settings" ? (
                      <p className="mt-1 text-xs leading-5 text-ink-muted">
                        {t("assessments:catalog.bankPlacementSubtitle")}
                      </p>
                    ) : (
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="size-3.5 text-emerald-500" />
                          {scopeApprovedCount}{" "}
                          {t("assessments:catalog.filterApproved")}
                        </span>
                        {activeSkillBranch && scopeStimulusSetCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Layers className="size-3.5 text-brand-500" />
                            {t(
                              "assessments:catalog.coverageBanner.stimulusSetsCount",
                              { count: scopeStimulusSetCount },
                            )}
                          </span>
                        )}
                        {(scopeDraftCount > 0 || !activeSkillBranch) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (activeSkillBranch) {
                                setStatusFilter("Draft");
                              } else {
                                handleSelectTaxonomyView(
                                  { mode: "needsReview", skillCode: null },
                                  "All",
                                );
                              }
                              setWorkspaceTab("questions");
                            }}
                            className="inline-flex items-center gap-1 transition-colors hover:text-brand-700"
                          >
                            <Clock className="size-3.5 text-amber-500" />
                            {scopeDraftCount}{" "}
                            {t("assessments:catalog.viewNeedsReview")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Primary Actions (mobile-safe wrapping, zero clipping) */}
                <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:shrink-0">
                  <Button
                    variant="outline"
                    icon={FileUp}
                    size="sm"
                    onClick={() => openAiWorkspace()}
                  >
                    {t("assessments:live.addFromDocument")}
                  </Button>
                  <ActionMenu
                    triggerText={t("assessments:catalog.actions.addContent")}
                    triggerIcon={Plus}
                    triggerVariant="primary"
                    items={addContentItems}
                  />
                </div>
              </div>

              {/* Separated Background AI Status Strip */}
              {resumableAiRun && (
                <button
                  type="button"
                  onClick={() => openAiWorkspace(true)}
                  className={cn(
                    "mt-3 flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition-colors",
                    aiRunProcessing
                      ? "border-brand-200 bg-brand-50/70 text-brand-900 hover:bg-brand-100/70"
                      : aiRunReady
                        ? "border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100/80"
                        : "border-brand-200/80 bg-slate-50 text-ink hover:bg-slate-100",
                  )}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    {aiRunProcessing ? (
                      <Loader2 className="size-3.5 shrink-0 animate-spin text-brand-600" />
                    ) : aiRunReady ? (
                      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <FileUp className="size-3.5 shrink-0 text-brand-600" />
                    )}
                    <span className="truncate">
                      {aiRunProcessing
                        ? t("assessments:aiWorkspace.backgroundProcessing")
                        : aiRunReady
                          ? t("assessments:aiWorkspace.backgroundReady")
                          : t("assessments:aiWorkspace.resume")}
                    </span>
                  </span>
                  <ChevronDown
                    className="size-3.5 shrink-0 -rotate-90 opacity-70"
                    aria-hidden="true"
                  />
                </button>
              )}

              {/* Unified Single Tab Bar INSIDE White Card */}
              <nav
                aria-label={t("assessments:catalog.title")}
                className="mt-3 flex min-w-0 items-center gap-4 overflow-x-auto border-b border-line/60 sm:gap-6"
              >
                {workspaceTabs.map((tab) => {
                  const TabIcon = tab.icon;
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setWorkspaceTab(tab.key)}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-xs font-medium transition-colors",
                        isActive
                          ? "border-brand-600 text-brand-700"
                          : "border-transparent text-ink-muted hover:text-ink",
                      )}
                    >
                      <TabIcon
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{tab.label}</span>
                      {tab.badge !== undefined && (
                        <span
                          aria-hidden="true"
                          className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] tabular-nums"
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Card Body */}
            <div
              key={activeTab}
              className="assessments-fade-enter min-w-0 space-y-4 p-4 sm:p-5"
            >
              {preview && (
                <p className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-xs leading-5 text-brand-900">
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
                        {failure.blockers && failure.blockers.length > 0 && (
                          <ul className="mt-1 list-[circle] pl-5">
                            {failure.blockers.map((blocker) => (
                              <li
                                key={`${blocker.code}-${blocker.evidence ?? ""}`}
                              >
                                {t(
                                  `assessments:live.findings.${blocker.code}`,
                                  {
                                    defaultValue: blocker.code,
                                  },
                                )}
                                {blocker.evidence &&
                                  ` ${t("assessments:live.blockerEvidence", {
                                    evidence: blocker.evidence,
                                  })}`}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeTab === "coverage" && (
                <div className="space-y-4">
                  {bankType === "Placement" && !preview && (
                    <PlacementPoolHealth />
                  )}
                  <GroupCoverageBanner
                    defaultMatrixOpen
                    taxonomy={taxonomy}
                    selection={selection}
                    activeCefrFilter={cefrFilter}
                    listNarrowed={selection.mode !== "all" || hasFilters}
                    onSelectGroupAndCefr={(nextSel, nextCefr) => {
                      handleSelectTaxonomyView(nextSel, nextCefr);
                      setWorkspaceTab("questions");
                    }}
                  />
                </div>
              )}

              {activeTab === "settings" &&
                bankType === "Placement" &&
                !preview && <PlacementDeliverySettings inline />}

              {activeTab === "questions" && (
                <>
                  {selection.mode === "archived" && (
                    <section className="rounded-xl border border-line/80 bg-slate-50/60 px-4 py-3">
                      <h3 className="text-sm font-semibold text-ink">
                        {t("assessments:reviewFlow.archiveTitle")}
                      </h3>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {t("assessments:reviewFlow.archiveHelp")}
                      </p>
                    </section>
                  )}

                  {/* Clean Search + Dropdown Filter + Batch Strip */}
                  <div className="space-y-2.5 rounded-xl border border-line/80 bg-slate-50/40 p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="relative min-w-0 flex-1">
                        <Search
                          size={14}
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                        />
                        <input
                          data-catalog-bank-search
                          aria-label={t("assessments:directory.searchLabel")}
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={t("assessments:directory.searchHint")}
                          className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted outline-none transition-colors focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                        />
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        {selectedEntryIds.length > 0 ? (
                          <span className="inline-flex h-8 items-center rounded-lg border border-brand-200 bg-brand-50 px-2.5 text-xs font-semibold tabular-nums text-brand-800">
                            {t(
                              "assessments:catalog.actions.selectedCountLabel",
                              {
                                count: selectedEntryIds.length,
                              },
                            )}
                          </span>
                        ) : (
                          <>
                            {isDraftView && draftScopeCount > 0 && (
                              <button
                                type="button"
                                data-testid="delete-all-drafts-btn"
                                onClick={() =>
                                  setDeleteAllDraftsConfirmOpen(true)
                                }
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200/90 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100/80"
                              >
                                <Trash2 className="size-3.5" />
                                <span>
                                  {t(
                                    "assessments:catalog.actions.deleteAllDrafts",
                                    { count: draftScopeCount },
                                  )}
                                </span>
                              </button>
                            )}
                            {unapprovedEntriesInView.length > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                isLoading={isApprovingDirect}
                                disabled={isApprovingDirect}
                                onClick={() =>
                                  void openApproval(
                                    unapprovedEntriesInView.map((e) => e.id),
                                  )
                                }
                              >
                                <ShieldCheck className="mr-1 size-3.5 text-emerald-600" />
                                {t(
                                  "assessments:catalog.actions.approveDisplayedDirect",
                                  {
                                    count: unapprovedEntriesInView.length,
                                  },
                                )}
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                      <CoordinatorSelectDropdown
                        size="sm"
                        value={cefrFilter}
                        onChange={(val) => setCefrFilter(val)}
                        ariaLabel={t("assessments:catalog.filters.allCefr")}
                        className="w-full min-w-0 sm:w-auto sm:min-w-[118px]"
                        options={[
                          {
                            value: "All" as const,
                            label: t("assessments:catalog.filters.allCefr"),
                          },
                          ...ALL_CEFR_BANDS.map((band) => ({
                            value: band,
                            label: band,
                          })),
                        ]}
                      />
                      <CoordinatorSelectDropdown
                        size="sm"
                        value={formatFilter}
                        onChange={(val) => changeFormat(val)}
                        ariaLabel={t("assessments:directory.contentType")}
                        className="w-full min-w-0 sm:w-auto sm:min-w-[130px]"
                        options={[
                          {
                            value: "all" as CatalogFormat,
                            label: t("assessments:directory.format.all"),
                          },
                          {
                            value: "question" as CatalogFormat,
                            label: t("assessments:directory.format.question"),
                          },
                          {
                            value: "reading" as CatalogFormat,
                            label: t("assessments:directory.format.reading"),
                          },
                          {
                            value: "listening" as CatalogFormat,
                            label: t("assessments:directory.format.listening"),
                          },
                        ]}
                      />
                      <CoordinatorSelectDropdown
                        size="sm"
                        value={statusFilter}
                        disabled={selection.mode === "archived"}
                        onChange={(val) => setStatusFilter(val)}
                        ariaLabel={t(
                          "assessments:catalog.filters.allReviewStatus",
                        )}
                        className="w-full min-w-0 sm:w-auto sm:min-w-[130px]"
                        options={[
                          {
                            value: "All" as const,
                            label: t(
                              "assessments:catalog.filters.allReviewStatus",
                            ),
                          },
                          ...CATALOG_REVIEW_STATES.map((status) => ({
                            value: status,
                            label: t(
                              `assessments:catalog.reviewStatus.${status}`,
                            ),
                          })),
                        ]}
                      />
                      <CoordinatorSelectDropdown
                        size="sm"
                        value={originFilter}
                        onChange={(val) => setOriginFilter(val)}
                        ariaLabel={t("assessments:catalog.filters.allOrigins")}
                        className="w-full min-w-0 sm:w-auto sm:min-w-[125px]"
                        options={[
                          {
                            value: "All" as const,
                            label: t("assessments:catalog.filters.allOrigins"),
                          },
                          {
                            value: "Manual" as CatalogOriginKind,
                            label: t("assessments:catalog.originKind.Manual"),
                          },
                          {
                            value: "AI" as CatalogOriginKind,
                            label: t("assessments:catalog.originKind.AI"),
                          },
                          {
                            value: "Import" as CatalogOriginKind,
                            label: t("assessments:catalog.originKind.Import"),
                          },
                          // Self-study: questions the AI wrote for students, and questions students reported.
                          ...(bankType === "Practice"
                            ? (["SelfStudyAi", "Reported"] as const).map(
                                (value) => ({
                                  value: value as CatalogOriginFilter,
                                  label: t(
                                    `assessments:catalog.originKind.${value}`,
                                  ),
                                }),
                              )
                            : []),
                          ...(preview
                            ? [
                                {
                                  value:
                                    "LegacyReconstructed" as CatalogOriginKind,
                                  label: t(
                                    "assessments:catalog.originKind.LegacyReconstructed",
                                  ),
                                },
                              ]
                            : []),
                        ]}
                      />
                      <CoordinatorSelectDropdown
                        size="sm"
                        align="right"
                        value={sortFilter}
                        onChange={(val) => updateDirectoryParams({ sort: val })}
                        ariaLabel={t("assessments:directory.sortLabel")}
                        className="col-span-2 w-full min-w-0 sm:col-span-1 sm:w-auto sm:min-w-[125px]"
                        options={[
                          {
                            value: "recent",
                            label: t("assessments:directory.sort.recent"),
                          },
                          {
                            value: "relevance",
                            label: t("assessments:directory.sort.relevance"),
                          },
                          {
                            value: "code",
                            label: t("assessments:directory.sort.code"),
                          },
                        ]}
                      />
                      {hasFilters && (
                        <button
                          type="button"
                          onClick={resetDirectoryFilters}
                          className="col-span-2 justify-self-start px-2 py-1 text-xs font-semibold text-brand-700 hover:underline sm:col-span-1"
                        >
                          {t("assessments:catalog.filters.reset")}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Question Cards List */}
                  <div
                    key={transitionKey}
                    data-catalog-results
                    className="assessments-stage-enter space-y-3"
                    aria-busy={entriesQuery.isFetching || batch.loading}
                  >
                    {highlightOutside && (
                      <div
                        role="status"
                        className="rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm leading-6 text-brand-900"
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
                      <p role="status" className="text-xs text-ink-subtle">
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
                            className="space-y-3 rounded-xl border border-line/80 bg-white p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="h-4 w-4 rounded assessments-shimmer" />
                                <div className="h-5 w-20 rounded-full assessments-shimmer" />
                                <div className="h-5 w-10 rounded-full assessments-shimmer" />
                              </div>
                              <div className="h-5 w-20 rounded-full assessments-shimmer" />
                            </div>
                            <div className="space-y-2 pl-6">
                              <div className="h-4 w-4/5 rounded assessments-shimmer" />
                              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                                <div className="h-9 rounded-xl assessments-shimmer" />
                                <div className="h-9 rounded-xl assessments-shimmer" />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {entriesQuery.isError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
                      >
                        {t("assessments:directory.loadError")}{" "}
                        <button
                          type="button"
                          className="font-semibold underline"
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
                        <div className="rounded-xl border border-line/80 bg-slate-50/40 p-8 text-center">
                          <h3 className="font-semibold text-ink">
                            {t("assessments:directory.noResults")}
                          </h3>
                          <p className="mt-1.5 text-xs text-ink-muted">
                            {t("assessments:directory.noResultsHint")}
                          </p>
                          <Button
                            type="button"
                            className="mt-4"
                            size="sm"
                            variant="outline"
                            onClick={resetDirectoryFilters}
                          >
                            {t("assessments:catalog.filters.reset")}
                          </Button>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-line-dark bg-slate-50/30 p-6 text-center sm:p-8">
                          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700">
                            <FileUp className="size-5" />
                          </div>
                          <h3 className="text-base font-semibold text-ink">
                            {t("assessments:catalog.onboardingTitle")}
                          </h3>
                          <p className="mx-auto mt-1 max-w-lg text-xs text-ink-muted">
                            {t("assessments:catalog.onboardingSubtitle")}
                          </p>

                          <div className="mt-5 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                            <div className="flex flex-col justify-between space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4">
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-700">
                                  <FileUp className="size-3.5" />
                                  <span>
                                    {t(
                                      "assessments:catalog.onboardingDocumentTitle",
                                    )}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-5 text-ink-muted">
                                  {t(
                                    "assessments:catalog.onboardingDocumentDesc",
                                  )}
                                </p>
                              </div>
                              <Button
                                size="sm"
                                className="w-full"
                                onClick={() => openAiWorkspace()}
                              >
                                <FileUp className="mr-1.5 size-3.5" />
                                {t(
                                  "assessments:catalog.onboardingDocumentAction",
                                )}
                              </Button>
                            </div>

                            <div className="flex flex-col justify-between space-y-3 rounded-xl border border-line bg-white p-4">
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                                  <Layers className="size-3.5 text-brand-600" />
                                  <span>
                                    {t(
                                      "assessments:catalog.onboardingSetTitle",
                                    )}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-5 text-ink-muted">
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
                                <Layers className="mr-1.5 size-3.5" />
                                {t("assessments:catalog.onboardingSetAction")}
                              </Button>
                            </div>

                            <div className="flex flex-col justify-between space-y-3 rounded-xl border border-line bg-white p-4">
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                                  <Plus className="size-3.5 text-brand-600" />
                                  <span>
                                    {t(
                                      "assessments:catalog.onboardingQuestionTitle",
                                    )}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-5 text-ink-muted">
                                  {t(
                                    "assessments:catalog.onboardingQuestionDesc",
                                  )}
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
                                <Plus className="mr-1 size-3.5" />
                                {t(
                                  "assessments:catalog.onboardingQuestionAction",
                                )}
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    {displayedEntries.map((entry) => (
                      <CatalogEntryRow
                        key={entry.id}
                        entry={entry}
                        selected={selectedEntryIds.includes(entry.id)}
                        highlighted={batch.highlightId === entry.id}
                        match={
                          searchQuery.trim()
                            ? searchCatalogEntry(
                                entry,
                                deferredSearch,
                                filterParams,
                              )
                            : undefined
                        }
                        onPreview={(questionId) =>
                          previewEntry(entry, questionId)
                        }
                        onEdit={(questionId) => editEntry(entry, questionId)}
                        onUpdateDetailLabel={handleUpdateQuestionDetailLabel}
                        onSelect={() => toggleSelectEntry(entry.id)}
                        onApprove={() => void openApproval([entry.id])}
                        onArchive={() =>
                          preview
                            ? setArchiving(entry)
                            : setDeletingDraftEntry(entry)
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
                      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/80 bg-slate-50/40 px-4 py-3 [overflow-anchor:none]">
                        <div
                          data-catalog-progress
                          data-visible-count={batch.visibleCount}
                          data-total-count={totalCount}
                        >
                          <p
                            className="text-xs font-semibold tabular-nums text-ink"
                            role="status"
                            aria-live="polite"
                          >
                            {t("assessments:directory.progress", {
                              shown: batch.visibleCount,
                              total: totalCount,
                            })}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              const search =
                                document.querySelector<HTMLInputElement>(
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
                                count: Math.min(
                                  20,
                                  totalCount - batch.visibleCount,
                                ),
                              })}
                            </Button>
                          )}
                        </div>
                      </footer>
                    )}
                  </div>

                  {selectedEntryIds.length > 0 && (
                    <div
                      role="region"
                      data-catalog-sticky-bulk-bar
                      aria-label={t(
                        "assessments:catalog.actions.selectedCountLabel",
                        { count: selectedEntryIds.length },
                      )}
                      className="assessments-fade-enter sticky bottom-3 z-20 mt-2 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-brand-200 bg-white/95 px-3.5 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur-sm [overflow-anchor:none]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-800">
                          {t("assessments:catalog.actions.selectedCountLabel", {
                            count: selectedEntryIds.length,
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedEntryIds([])}
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink"
                        >
                          {t("assessments:catalog.actions.clearSelection")}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedDraftIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setBatchDeleteConfirmOpen(true)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200/80 bg-rose-500/10 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-500/15"
                          >
                            <Trash2 className="size-3.5" />
                            <span>
                              {t(
                                preview
                                  ? "assessments:catalog.actions.deleteSelectedDrafts"
                                  : "assessments:live.removeSelected",
                                { count: selectedDraftIds.length },
                              )}
                            </span>
                          </button>
                        )}
                        <Button
                          size="sm"
                          isLoading={isApprovingDirect}
                          disabled={
                            isApprovingDirect || !selectedApprovalIds.length
                          }
                          onClick={() => void openApproval(selectedApprovalIds)}
                        >
                          <ShieldCheck className="mr-1 size-3.5" />
                          {t(
                            "assessments:catalog.actions.approveSelectedDirect",
                            { count: selectedApprovalIds.length },
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </>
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
            onResolveStudentReports={handleResolveStudentReports}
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
          onCancel={() => setBatchDeleteConfirmOpen(false)}
          onConfirm={handleConfirmBatchDeleteDrafts}
        />

        {/* Delete All Drafts Confirmation */}
        <ConfirmDialog
          open={deleteAllDraftsConfirmOpen}
          title={t("assessments:catalog.actions.deleteAllDraftsTitle")}
          description={t("assessments:catalog.actions.deleteAllDraftsDesc", {
            count: draftScopeCount,
          })}
          confirmLabel={t(
            "assessments:catalog.actions.deleteAllDraftsConfirm",
            { count: draftScopeCount },
          )}
          tone="danger"
          onCancel={() => setDeleteAllDraftsConfirmOpen(false)}
          onConfirm={handleConfirmDeleteAllDrafts}
        />
      </div>
    </CatalogLookupContext.Provider>
  );
}

export default QuestionBankWorkspacePage;
