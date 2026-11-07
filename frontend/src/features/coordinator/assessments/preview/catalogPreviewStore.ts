import {
  catalogApprovalStatus,
  catalogRecord,
  isCatalogDraft,
  isMutableCatalogDraft,
} from "../review/catalogReviewModel";
import {
  createEditorDraft,
  editorIssues,
  questionDraftReviewIssues,
} from "../editor/catalogEditorModel";
import {
  searchCatalogEntry,
  sortCatalogEntries,
  type CatalogFormat,
  type CatalogSort,
} from "../directory/catalogDirectoryModel";
/** UI prototype only: in-memory sample data. No HTTP, database writes or durable persistence. */

import {
  buildInitialCatalogEntries,
  buildSampleAiIngestionJob,
  computeTaxonomySummaryFromEntries,
  INITIAL_PLACEMENT_BLUEPRINT,
  SEED_CONTENT_TOPICS,
  SEED_LEARNING_OBJECTIVES,
} from "../catalogSeedData";
import {
  validateCatalogQuestionDraft,
  validateCatalogQuestionSetDraft,
} from "../catalogValidation";
import type {
  AiProposedItemDto,
  CatalogBankType,
  CatalogEligibilityStatus,
  CatalogEntryDto,
  CatalogOriginKind,
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  CatalogQuestionSetVersionDto,
  CatalogQuestionVersionDto,
  CatalogReviewStatus,
  CatalogSkillCode,
  CatalogTaxonomySummaryDto,
  CefrBand,
  ContentJobDto,
  FastApproveRequestPayload,
  FastApproveResultDto,
  PlacementBlueprintConfigDto,
} from "../types/catalog";

interface CatalogMemoryState {
  entriesByBank: Record<CatalogBankType, CatalogEntryDto[]>;
  jobsByBank: Record<CatalogBankType, ContentJobDto[]>;
  blueprint: PlacementBlueprintConfigDto;
  nextId: number;
}

const previewAudio = new Map<string, string>();
const workspaceAudio = new Map<string, string>();
export function retainWorkspaceAudio(owner: string, key: string, url: string) {
  const previous = workspaceAudio.get(owner);
  workspaceAudio.set(owner, key);
  previewAudio.set(key, url);
  if (previous && previous !== key) prunePreviewAudio();
}
export function releaseWorkspaceAudio(owner: string) {
  workspaceAudio.delete(owner);
  prunePreviewAudio();
}
export function registerPreviewAudio(key: string, url: string) {
  previewAudio.set(key, url);
}
export function releaseUncommittedPreviewAudio(key: string) {
  const used = Object.values(memoryState.entriesByBank)
    .flat()
    .some(
      (e) =>
        e.entryKind === "questionSet" && e.set.stimulus.audioStorageKey === key,
    );
  if (!used && ![...workspaceAudio.values()].includes(key))
    previewAudio.delete(key);
}
export function isPreviewAudioRetained(url: string) {
  return [...previewAudio.values()].includes(url);
}
function prunePreviewAudio() {
  const keys = new Set(
    Object.values(memoryState.entriesByBank)
      .flat()
      .flatMap((e) =>
        e.entryKind === "questionSet" && e.set.stimulus.audioStorageKey
          ? [e.set.stimulus.audioStorageKey]
          : [],
      ),
  );
  for (const key of workspaceAudio.values()) keys.add(key);
  for (const [key, url] of previewAudio)
    if (!keys.has(key)) {
      URL.revokeObjectURL(url);
      previewAudio.delete(key);
    }
}

const memoryState: CatalogMemoryState = {
  entriesByBank: {
    Practice: buildInitialCatalogEntries("Practice"),
    Placement: buildInitialCatalogEntries("Placement"),
  },
  jobsByBank: {
    Practice: [buildSampleAiIngestionJob("Practice")],
    Placement: [
      buildSampleAiIngestionJob(
        "Placement",
        "Hope_Placement_Calibration_Source.pdf",
      ),
    ],
  },
  blueprint: structuredClone(INITIAL_PLACEMENT_BLUEPRINT),
  nextId: 9000,
};

function computeSimpleContentHash(_input: string): null {
  return null;
}

function resolveObjectiveMeta(objectiveId: number | null) {
  if (!objectiveId) return { code: null, name: null };
  for (const node of SEED_LEARNING_OBJECTIVES) {
    if (node.id === objectiveId) return { code: node.code, name: node.name };
    for (const child of node.children ?? []) {
      if (child.id === objectiveId)
        return { code: child.code, name: child.name };
    }
  }
  return { code: `OBJ-${objectiveId}`, name: `Objective #${objectiveId}` };
}

function resolveTopicNames(topicIds: number[]): string[] {
  return topicIds.map(
    (id) =>
      SEED_CONTENT_TOPICS.find((t) => t.id === id)?.name ?? `Topic #${id}`,
  );
}

function resolveGroupName(
  skillCode: CatalogSkillCode,
  groupKey: string,
  primaryObjectiveId: number | null,
  topicIds: number[],
): string {
  const topicMatch = SEED_CONTENT_TOPICS.find((t) => t.code === groupKey);
  if (topicMatch) return topicMatch.name;
  const objMatch = SEED_LEARNING_OBJECTIVES.find((o) => o.code === groupKey);
  if (objMatch) return objMatch.name;
  if (skillCode === "Vocabulary" && topicIds.length > 0) {
    return resolveTopicNames(topicIds)[0];
  }
  return resolveObjectiveMeta(primaryObjectiveId).name ?? groupKey;
}

function draftToQuestionVersion(
  draft: CatalogQuestionDraftPayload,
  options?: {
    existingId?: number;
    versionNumber?: number;
    reviewStatus?: CatalogReviewStatus;
    eligibilityStatus?: CatalogEligibilityStatus;
  },
): CatalogQuestionVersionDto {
  const questions = memoryState.entriesByBank[draft.bankType].flatMap((e) =>
    e.entryKind === "question" ? [e.item] : e.set.questions,
  );
  const previous = questions.find(
    (q) => q.id === (draft.id ?? draft.supersedesVersionId),
  );
  const nextVersion = previous
    ? Math.max(
        ...questions
          .filter((q) => q.questionId === previous.questionId)
          .map((q) => q.versionNumber),
      ) + 1
    : 1;
  const id = options?.existingId ?? ++memoryState.nextId;
  const bankId = draft.bankType === "Practice" ? 10 : 20;
  const objMeta = resolveObjectiveMeta(draft.primaryObjectiveId);
  const topicNames = resolveTopicNames(draft.topicIds);
  const groupName = resolveGroupName(
    draft.skillCode,
    draft.groupKey,
    draft.primaryObjectiveId,
    draft.topicIds,
  );
  const linterIssues = validateCatalogQuestionDraft(draft);
  const reviewStatus = options?.reviewStatus ?? "Draft";
  const nowIso = new Date().toISOString();
  const isSealed = reviewStatus === "InReview" || reviewStatus === "Approved";

  return {
    id,
    questionId: previous?.questionId ?? id,
    bankId,
    bankType: draft.bankType,
    versionNumber:
      options?.versionNumber ??
      (draft.id ? (previous?.versionNumber ?? 1) : nextVersion),
    supersedesVersionId: draft.supersedesVersionId ?? null,
    skillAreaId: draft.skillAreaId,
    skillCode: draft.skillCode,
    groupKey: draft.groupKey,
    groupName,
    type: draft.type,
    prompt: draft.prompt,
    maxPoints: draft.maxPoints,
    targetCefr: draft.targetCefr,
    reviewStatus,
    eligibilityStatus:
      options?.eligibilityStatus ??
      (reviewStatus === "Approved" ? "Eligible" : "Unvalidated"),
    originKind: draft.originKind ?? "Manual",
    contentJobId: draft.contentJobId ?? null,
    sourceDocumentName: draft.sourceDocumentName ?? null,
    sourceSegmentSnippet: draft.sourceSegmentSnippet ?? null,
    primaryObjectiveId: draft.primaryObjectiveId,
    primaryObjectiveCode: objMeta.code,
    primaryObjectiveName: objMeta.name,
    secondaryObjectiveIds: draft.secondaryObjectiveIds,
    topicIds: draft.topicIds,
    topicNames,
    options: draft.options.map((opt) => ({
      id:
        (draft.id
          ? previous?.options.find((o) => o.optionKey === opt.optionKey)?.id
          : null) ?? ++memoryState.nextId,
      optionKey: opt.optionKey,
      content: opt.content,
      displayOrder: opt.displayOrder,
      isCorrect: opt.isCorrect,
    })),
    explanation: draft.explanation,
    contentHash: isSealed
      ? computeSimpleContentHash(
          `${draft.prompt}:${draft.options.map((o) => o.content).join("|")}`,
        )
      : null,
    sealedAt: isSealed ? nowIso : null,
    createdByUserId: 0,
    createdByName: "UI preview",
    reviewedByUserId: reviewStatus === "Approved" ? 0 : null,
    reviewedByName: reviewStatus === "Approved" ? "UI preview" : null,
    reviewNotes: null,
    updatedAt: nowIso,
    linterIssues,
  };
}

function draftToQuestionSetVersion(
  setDraft: CatalogQuestionSetDraftPayload,
  options?: {
    existingId?: number;
    versionNumber?: number;
    reviewStatus?: CatalogReviewStatus;
    eligibilityStatus?: CatalogEligibilityStatus;
  },
): CatalogQuestionSetVersionDto {
  const previousEntry = memoryState.entriesByBank[setDraft.bankType].find(
    (e) =>
      e.entryKind === "questionSet" &&
      e.set.id === (setDraft.id ?? setDraft.supersedesVersionId),
  );
  const previous =
    previousEntry?.entryKind === "questionSet" ? previousEntry.set : null;
  const sets = memoryState.entriesByBank[setDraft.bankType].flatMap((entry) =>
    entry.entryKind === "questionSet" ? [entry.set] : [],
  );
  const nextVersion = previous
    ? Math.max(
        ...sets
          .filter((set) => set.questionSetId === previous.questionSetId)
          .map((set) => set.versionNumber),
      ) + 1
    : 1;
  const nextStimulusVersion = previous
    ? Math.max(
        ...sets
          .filter(
            (set) => set.stimulus.stimulusId === previous.stimulus.stimulusId,
          )
          .map((set) => set.stimulus.versionNumber),
      ) + 1
    : 1;
  const id = options?.existingId ?? ++memoryState.nextId;
  const bankId = setDraft.bankType === "Practice" ? 10 : 20;
  const objMeta = resolveObjectiveMeta(setDraft.primaryObjectiveId);
  const topicNames = resolveTopicNames(setDraft.topicIds);
  const groupName = resolveGroupName(
    setDraft.skillCode,
    setDraft.groupKey,
    setDraft.primaryObjectiveId,
    setDraft.topicIds,
  );
  const linterIssues = validateCatalogQuestionSetDraft(setDraft);
  const reviewStatus = options?.reviewStatus ?? "Draft";
  const eligibilityStatus =
    options?.eligibilityStatus ??
    (reviewStatus === "Approved" ? "Eligible" : "Unvalidated");
  const nowIso = new Date().toISOString();
  const isSealed = reviewStatus === "InReview" || reviewStatus === "Approved";

  const wordCount = setDraft.stimulus.text
    ? setDraft.stimulus.text.trim().split(/\s+/).filter(Boolean).length
    : null;

  const childQuestions = setDraft.questions.map((qDraft) =>
    draftToQuestionVersion(
      {
        ...qDraft,
        bankType: setDraft.bankType,
        skillAreaId: setDraft.skillAreaId,
        skillCode: setDraft.skillCode,
        groupKey: qDraft.groupKey,
        primaryObjectiveId: qDraft.primaryObjectiveId,
        topicIds: qDraft.topicIds,
        originKind: qDraft.originKind ?? setDraft.originKind ?? "Manual",
        contentJobId: qDraft.contentJobId ?? setDraft.contentJobId ?? null,
        sourceDocumentName:
          qDraft.sourceDocumentName ?? setDraft.sourceDocumentName ?? null,
      },
      { existingId: qDraft.id ?? undefined, reviewStatus, eligibilityStatus },
    ),
  );

  return {
    id,
    questionSetId: previous?.questionSetId ?? id,
    bankId,
    bankType: setDraft.bankType,
    versionNumber:
      options?.versionNumber ??
      (setDraft.id ? (previous?.versionNumber ?? 1) : nextVersion),
    supersedesVersionId: setDraft.supersedesVersionId ?? null,
    title: setDraft.title,
    skillAreaId: setDraft.skillAreaId,
    skillCode: setDraft.skillCode,
    groupKey: setDraft.groupKey,
    groupName,
    targetCefr: setDraft.targetCefr,
    reviewStatus,
    eligibilityStatus,
    originKind: setDraft.originKind ?? "Manual",
    contentJobId: setDraft.contentJobId ?? null,
    sourceDocumentName: setDraft.sourceDocumentName ?? null,
    sourceSegmentSnippet: setDraft.sourceSegmentSnippet ?? null,
    primaryObjectiveId: setDraft.primaryObjectiveId,
    primaryObjectiveCode: objMeta.code,
    primaryObjectiveName: objMeta.name,
    topicIds: setDraft.topicIds,
    topicNames,
    stimulus: {
      id: setDraft.id
        ? (previous?.stimulus.id ?? ++memoryState.nextId)
        : ++memoryState.nextId,
      stimulusId: previous?.stimulus.stimulusId ?? id,
      versionNumber: setDraft.id
        ? (previous?.stimulus.versionNumber ?? 1)
        : nextStimulusVersion,
      kind: setDraft.stimulus.kind,
      title: setDraft.stimulus.title || setDraft.title,
      text: setDraft.stimulus.text,
      wordCount,
      audioUrl:
        previewAudio.get(setDraft.stimulus.audioStorageKey ?? "") ??
        (previous?.stimulus.audioStorageKey ===
        setDraft.stimulus.audioStorageKey
          ? previous.stimulus.audioUrl
          : null),
      audioStorageKey: setDraft.stimulus.audioStorageKey,
      transcript: setDraft.stimulus.transcript,
      durationSeconds: setDraft.stimulus.durationSeconds,
      allowedPlays: setDraft.stimulus.allowedPlays,
      targetCefr: setDraft.targetCefr,
      reviewStatus,
      sourceSegmentRef: setDraft.sourceSegmentSnippet ?? null,
    },
    questions: childQuestions,
    contentHash: isSealed
      ? computeSimpleContentHash(
          `set:${setDraft.title}:${childQuestions.map((c) => c.prompt).join("|")}`,
        )
      : null,
    sealedAt: isSealed ? nowIso : null,
    createdByUserId: 0,
    createdByName: "UI preview",
    reviewedByUserId: reviewStatus === "Approved" ? 0 : null,
    reviewedByName: reviewStatus === "Approved" ? "UI preview" : null,
    reviewNotes: null,
    updatedAt: nowIso,
    linterIssues,
  };
}

export function currentCatalogReviewIssues(
  entry: CatalogEntryDto,
  lookups?: import("../editor/catalogLookups").CatalogEditorLookups,
) {
  return editorIssues(
    createEditorDraft(
      entry.entryKind,
      catalogRecord(entry).bankType,
      entry,
      null,
      null,
      null,
      lookups,
    ),
    "review",
    lookups,
  );
}
function sameCatalogFamily(left: CatalogEntryDto, right: CatalogEntryDto) {
  return left.entryKind === "question" && right.entryKind === "question"
    ? left.item.questionId === right.item.questionId
    : left.entryKind === "questionSet" &&
        right.entryKind === "questionSet" &&
        left.set.questionSetId === right.set.questionSetId;
}

function mutableFamilyDraft(list: CatalogEntryDto[], source: CatalogEntryDto) {
  return list.find(
    (entry) =>
      sameCatalogFamily(entry, source) &&
      isMutableCatalogDraft(catalogRecord(entry)),
  );
}

function checkNewSuccessor(
  list: CatalogEntryDto[],
  kind: CatalogEntryDto["entryKind"],
  supersedesVersionId?: number | null,
) {
  if (supersedesVersionId == null) return;
  const source = list.find(
    (entry) =>
      entry.entryKind === kind &&
      catalogRecord(entry).id === supersedesVersionId,
  );
  if (!source) throw new Error("The source version could not be found.");
  if (mutableFamilyDraft(list, source))
    throw new Error(
      "A draft version already exists. Open the existing draft to continue editing.",
    );
}

function retireOlderVersions(list: CatalogEntryDto[], next: CatalogEntryDto) {
  const current = catalogRecord(next);
  for (const entry of list) {
    const previous = catalogRecord(entry);
    const sameFamily = sameCatalogFamily(entry, next);
    if (
      !sameFamily ||
      previous.id === current.id ||
      previous.versionNumber >= current.versionNumber ||
      previous.reviewStatus === "Retired"
    )
      continue;
    // Keep a calibrated Placement version while a newer version is only a pilot.
    const replacesApproval =
      current.reviewStatus === "Approved" &&
      !(
        current.bankType === "Placement" &&
        current.eligibilityStatus !== "Eligible" &&
        previous.eligibilityStatus === "Eligible"
      );
    if (isCatalogDraft(previous.reviewStatus) || replacesApproval) {
      previous.reviewStatus = "Retired";
      previous.updatedAt = new Date().toISOString();
    }
  }
}
export interface CatalogEntriesFilterParams {
  bankType: CatalogBankType;
  viewMode?:
    | "all"
    | "needsReview"
    | "uncategorized"
    | "skill"
    | "group"
    | "archived";
  skillCode?: CatalogSkillCode | null;
  groupKey?: string | null;
  cefr?: CefrBand | "All";
  reviewStatus?: CatalogReviewStatus | "All";
  originKind?: CatalogOriginKind | "All";
  search?: string;
  format?: CatalogFormat;
  sort?: CatalogSort;
}

export function filterCatalogEntriesLocally(
  entries: CatalogEntryDto[],
  params: CatalogEntriesFilterParams,
): CatalogEntryDto[] {
  return sortCatalogEntries(
    structuredClone(
      entries.filter((entry) => {
        const archived = catalogRecord(entry).reviewStatus === "Retired";
        if (
          archived !==
          (params.viewMode === "archived" || params.reviewStatus === "Retired")
        )
          return false;
        if (params.format === "question" && entry.entryKind !== "question")
          return false;
        if (
          params.format === "reading" &&
          (entry.entryKind !== "questionSet" ||
            entry.set.skillCode !== "Reading")
        )
          return false;
        if (
          params.format === "listening" &&
          (entry.entryKind !== "questionSet" ||
            entry.set.skillCode !== "Listening")
        )
          return false;
        const skillCode =
          entry.entryKind === "question"
            ? entry.item.skillCode
            : entry.set.skillCode;
        const groupKey =
          entry.entryKind === "question"
            ? entry.item.groupKey
            : entry.set.groupKey;
        const cefr =
          entry.entryKind === "question"
            ? entry.item.targetCefr
            : entry.set.targetCefr;
        const reviewStatus =
          entry.entryKind === "question"
            ? entry.item.reviewStatus
            : entry.set.reviewStatus;
        const originKind =
          entry.entryKind === "question"
            ? entry.item.originKind
            : entry.set.originKind;
        const hasTaxonomy =
          entry.entryKind === "question"
            ? Boolean(
                entry.item.primaryObjectiveId &&
                  entry.item.topicIds.length &&
                  entry.item.targetCefr,
              )
            : entry.set.questions.length > 0 &&
              entry.set.questions.every(
                (q) =>
                  q.primaryObjectiveId && q.topicIds.length && q.targetCefr,
              );

        // A set must contain one question matching the combined group/level scope.
        // Matching the group on one question and CEFR on another would mislead coverage filters.
        if (
          entry.entryKind === "questionSet" &&
          ((params.viewMode === "group" && params.groupKey) ||
            (params.cefr && params.cefr !== "All"))
        ) {
          const matchesChild = entry.set.questions.some(
            (q) =>
              (params.viewMode !== "group" ||
                !params.groupKey ||
                q.groupKey === params.groupKey) &&
              (!params.cefr ||
                params.cefr === "All" ||
                q.targetCefr === params.cefr),
          );
          if (!matchesChild) return false;
        }

        if (params.viewMode === "needsReview") {
          if (!isCatalogDraft(reviewStatus)) return false;
        } else if (params.viewMode === "uncategorized") {
          if (hasTaxonomy) return false;
        } else if (params.viewMode === "skill" && params.skillCode) {
          if (skillCode !== params.skillCode) return false;
        } else if (
          params.viewMode === "group" &&
          params.skillCode &&
          params.groupKey
        ) {
          if (
            skillCode !== params.skillCode ||
            (entry.entryKind === "questionSet"
              ? !entry.set.questions.some((q) => q.groupKey === params.groupKey)
              : groupKey !== params.groupKey)
          )
            return false;
        }

        if (
          params.cefr &&
          params.cefr !== "All" &&
          (entry.entryKind === "questionSet"
            ? !entry.set.questions.some((q) => q.targetCefr === params.cefr)
            : cefr !== params.cefr)
        ) {
          return false;
        }
        if (
          params.reviewStatus &&
          params.reviewStatus !== "All" &&
          params.reviewStatus !== "Retired" &&
          catalogApprovalStatus(reviewStatus) !==
            catalogApprovalStatus(params.reviewStatus)
        ) {
          return false;
        }
        if (
          params.originKind &&
          params.originKind !== "All" &&
          originKind !== params.originKind
        ) {
          return false;
        }

        if (!searchCatalogEntry(entry, params.search ?? "", params).matched)
          return false;

        return true;
      }),
    ),
    params.search ?? "",
    params.sort ?? "recent",
    params,
  );
}

export const catalogPreviewStore = {
  getEntryById: (
    bankType: CatalogBankType,
    entryId: string,
  ): CatalogEntryDto | null => {
    const entry = memoryState.entriesByBank[bankType].find(
      (item) => item.id === entryId,
    );
    return entry ? structuredClone(entry) : null;
  },

  getDraftSuccessor: (
    bankType: CatalogBankType,
    entryId: string,
  ): CatalogEntryDto | null => {
    const entries = memoryState.entriesByBank[bankType];
    const source = entries.find((entry) => entry.id === entryId);
    const draft = source ? mutableFamilyDraft(entries, source) : null;
    return draft ? structuredClone(draft) : null;
  },

  getInitialTaxonomySnapshot: (
    bankType: CatalogBankType,
  ): CatalogTaxonomySummaryDto =>
    computeTaxonomySummaryFromEntries(
      bankType,
      memoryState.entriesByBank[bankType],
    ),

  getInitialEntriesSnapshot: (
    params: CatalogEntriesFilterParams,
  ): CatalogEntryDto[] =>
    filterCatalogEntriesLocally(
      memoryState.entriesByBank[params.bankType],
      params,
    ),

  getInitialJobsSnapshot: (bankType: CatalogBankType): ContentJobDto[] =>
    structuredClone(memoryState.jobsByBank[bankType]),

  getInitialBlueprintSnapshot: (): PlacementBlueprintConfigDto =>
    structuredClone(memoryState.blueprint),

  getTaxonomySummary: async (
    bankType: CatalogBankType,
  ): Promise<CatalogTaxonomySummaryDto> => {
    return computeTaxonomySummaryFromEntries(
      bankType,
      memoryState.entriesByBank[bankType],
    );
  },

  getEntries: async (
    params: CatalogEntriesFilterParams,
  ): Promise<CatalogEntryDto[]> => {
    return filterCatalogEntriesLocally(
      memoryState.entriesByBank[params.bankType],
      params,
    );
  },

  saveQuestionDraft: async (
    draft: CatalogQuestionDraftPayload,
    options?: {
      submitToReview?: boolean;
      fastApprove?: boolean;
      placementTargetEligibility?: "Pilot" | "Eligible";
      reviewNotes?: string;
    },
  ): Promise<CatalogEntryDto> => {
    if (draft.id == null)
      checkNewSuccessor(
        memoryState.entriesByBank[draft.bankType],
        "question",
        draft.supersedesVersionId,
      );
    if (draft.id != null) {
      const existing = memoryState.entriesByBank[draft.bankType].find(
        (e) => e.entryKind === "question" && e.item.id === draft.id,
      );
      if (!existing)
        throw new Error(
          "The draft version could not be found. Reopen the content to continue.",
        );
      if (!isMutableCatalogDraft(catalogRecord(existing)))
        throw new Error(
          "Create a draft version to edit approved or historical content.",
        );
    }
    if (options?.fastApprove) {
      const issues = questionDraftReviewIssues(draft);
      if (issues.some((i) => i.severity === "blocker"))
        throw new Error("Preview question has blocking validation issues.");
    }
    const targetReviewStatus: CatalogReviewStatus = options?.fastApprove
      ? "Approved"
      : "Draft";
    const targetEligibility: CatalogEligibilityStatus = options?.fastApprove
      ? draft.bankType === "Placement"
        ? (options.placementTargetEligibility ?? "Eligible")
        : "Unvalidated"
      : "Unvalidated";

    const list = memoryState.entriesByBank[draft.bankType];

    const version = draftToQuestionVersion(draft, {
      existingId: draft.id ?? undefined,
      reviewStatus: targetReviewStatus,
      eligibilityStatus: targetEligibility,
    });

    if (options?.fastApprove)
      version.reviewNotes = options.reviewNotes?.trim() || null;
    const newEntry: CatalogEntryDto = {
      entryKind: "question",
      id: `q-${version.id}`,
      item: version,
    };

    if (
      options?.fastApprove &&
      currentCatalogReviewIssues(newEntry).some(
        (issue) => issue.severity === "blocker",
      )
    )
      throw new Error("Preview question has blocking validation issues.");

    const existingIdx = list.findIndex(
      (e) => e.entryKind === "question" && e.item.id === version.id,
    );

    if (existingIdx >= 0) {
      list[existingIdx] = newEntry;
    } else {
      list.unshift(newEntry);
    }

    retireOlderVersions(list, newEntry);
    prunePreviewAudio();
    return structuredClone(newEntry);
  },

  saveQuestionSetDraft: async (
    setDraft: CatalogQuestionSetDraftPayload,
    options?: {
      submitToReview?: boolean;
      fastApprove?: boolean;
      placementTargetEligibility?: "Pilot" | "Eligible";
      reviewNotes?: string;
    },
  ): Promise<CatalogEntryDto> => {
    if (setDraft.id == null)
      checkNewSuccessor(
        memoryState.entriesByBank[setDraft.bankType],
        "questionSet",
        setDraft.supersedesVersionId,
      );
    if (setDraft.id != null) {
      const existing = memoryState.entriesByBank[setDraft.bankType].find(
        (e) => e.entryKind === "questionSet" && e.set.id === setDraft.id,
      );
      if (!existing)
        throw new Error(
          "The draft version could not be found. Reopen the content to continue.",
        );
      if (!isMutableCatalogDraft(catalogRecord(existing)))
        throw new Error(
          "Create a draft version to edit approved or historical content.",
        );
    }
    if (options?.fastApprove) {
      const issues = validateCatalogQuestionSetDraft(setDraft);
      if (issues.some((i) => i.severity === "blocker"))
        throw new Error("Preview set has blocking validation issues.");
    }
    const targetReviewStatus: CatalogReviewStatus = options?.fastApprove
      ? "Approved"
      : "Draft";
    const targetEligibility: CatalogEligibilityStatus = options?.fastApprove
      ? setDraft.bankType === "Placement"
        ? (options.placementTargetEligibility ?? "Eligible")
        : "Unvalidated"
      : "Unvalidated";

    const list = memoryState.entriesByBank[setDraft.bankType];

    const setVersion = draftToQuestionSetVersion(setDraft, {
      existingId: setDraft.id ?? undefined,
      reviewStatus: targetReviewStatus,
      eligibilityStatus: targetEligibility,
    });

    if (options?.fastApprove)
      setVersion.reviewNotes = options.reviewNotes?.trim() || null;
    const newEntry: CatalogEntryDto = {
      entryKind: "questionSet",
      id: `set-${setVersion.id}`,
      set: setVersion,
    };

    if (
      options?.fastApprove &&
      currentCatalogReviewIssues(newEntry).some(
        (issue) => issue.severity === "blocker",
      )
    )
      throw new Error("Preview set has blocking validation issues.");

    const existingIdx = list.findIndex(
      (e) => e.entryKind === "questionSet" && e.set.id === setVersion.id,
    );

    if (existingIdx >= 0) {
      list[existingIdx] = newEntry;
    } else {
      list.unshift(newEntry);
    }

    retireOlderVersions(list, newEntry);
    prunePreviewAudio();
    return structuredClone(newEntry);
  },

  decideReview: async (payload: {
    bankType: CatalogBankType;
    entryId: string;
    decision: "Approve" | "NeedsChanges" | "SubmitForReview";
    placementTargetEligibility?: "Pilot" | "Eligible";
    reviewNotes?: string;
  }): Promise<void> => {
    const list = memoryState.entriesByBank[payload.bankType];

    const target = list.find((e) => e.id === payload.entryId);

    if (!target) return;

    const nowIso = new Date().toISOString();

    if (catalogRecord(target).reviewStatus === "Retired")
      throw new Error("Archived content cannot be approved.");
    if (
      payload.decision !== "Approve" &&
      !isMutableCatalogDraft(catalogRecord(target))
    )
      throw new Error("Create a new draft version first.");
    if (
      payload.decision === "Approve" &&
      currentCatalogReviewIssues(target).some((i) => i.severity === "blocker")
    )
      throw new Error("Resolve blocking issues before approval.");
    const nextStatus: CatalogReviewStatus =
      payload.decision === "Approve" ? "Approved" : "Draft";

    if (target.entryKind === "question") {
      target.item.reviewStatus = nextStatus;
      if (nextStatus === "Approved") {
        target.item.sealedAt = target.item.sealedAt ?? nowIso;
        target.item.contentHash =
          target.item.contentHash ??
          computeSimpleContentHash(target.item.prompt);
      }
      if (nextStatus === "Approved") {
        target.item.reviewedByUserId = 2;
        target.item.reviewedByName = "UI preview";
        if (payload.bankType === "Placement") {
          target.item.eligibilityStatus =
            payload.placementTargetEligibility ?? "Eligible";
        }
      }
      if (payload.reviewNotes !== undefined) {
        target.item.reviewNotes = payload.reviewNotes;
      }
      target.item.updatedAt = nowIso;
    } else {
      target.set.reviewStatus = nextStatus;
      target.set.stimulus.reviewStatus = nextStatus;
      if (nextStatus === "Approved") {
        target.set.sealedAt = target.set.sealedAt ?? nowIso;
        target.set.contentHash =
          target.set.contentHash ?? computeSimpleContentHash(target.set.title);
      }
      if (nextStatus === "Approved") {
        target.set.reviewedByUserId = 2;
        target.set.reviewedByName = "UI preview";
        if (payload.bankType === "Placement") {
          target.set.eligibilityStatus =
            payload.placementTargetEligibility ?? "Eligible";
        }
      }
      for (const child of target.set.questions) {
        child.reviewStatus = nextStatus;
        if (nextStatus === "Approved" && payload.bankType === "Placement") {
          child.eligibilityStatus =
            payload.placementTargetEligibility ?? "Eligible";
        }
      }
      if (payload.reviewNotes !== undefined) {
        target.set.reviewNotes = payload.reviewNotes;
      }
      target.set.updatedAt = nowIso;
    }
    if (nextStatus === "Approved") retireOlderVersions(list, target);
  },

  fastApproveBatch: async (
    payload: FastApproveRequestPayload,
  ): Promise<FastApproveResultDto> => {
    const list = memoryState.entriesByBank[payload.bankType];

    const nowIso = new Date().toISOString();

    let approvedCount = 0;

    let skippedCount = 0;

    for (const entryId of new Set(payload.entryIds)) {
      const entry = list.find((e) => e.id === entryId);
      if (!entry) {
        skippedCount++;
        continue;
      }

      if (!isCatalogDraft(catalogRecord(entry).reviewStatus)) {
        skippedCount++;
        continue;
      }
      const issues = currentCatalogReviewIssues(entry);
      const hasBlocker = issues.some((i) => i.severity === "blocker");
      const hasWarning = issues.some((i) => i.severity === "warning");

      if (hasBlocker || (payload.onlyZeroWarningItems && hasWarning)) {
        skippedCount += 1;
        continue;
      }

      if (entry.entryKind === "question") {
        entry.item.reviewStatus = "Approved";
        entry.item.sealedAt = entry.item.sealedAt ?? nowIso;
        entry.item.contentHash =
          entry.item.contentHash ?? computeSimpleContentHash(entry.item.prompt);
        entry.item.reviewedByUserId = 2;
        entry.item.reviewedByName = "UI preview";
        if (payload.reviewComment) {
          entry.item.reviewNotes = payload.reviewComment;
        }
        if (payload.bankType === "Placement") {
          entry.item.eligibilityStatus = payload.placementTargetEligibility;
        }
        entry.item.updatedAt = nowIso;
      } else {
        entry.set.reviewStatus = "Approved";
        entry.set.stimulus.reviewStatus = "Approved";
        entry.set.sealedAt = entry.set.sealedAt ?? nowIso;
        entry.set.contentHash =
          entry.set.contentHash ?? computeSimpleContentHash(entry.set.title);
        entry.set.reviewedByUserId = 2;
        entry.set.reviewedByName = "UI preview";
        if (payload.reviewComment) {
          entry.set.reviewNotes = payload.reviewComment;
        }
        if (payload.bankType === "Placement") {
          entry.set.eligibilityStatus = payload.placementTargetEligibility;
        }
        for (const child of entry.set.questions) {
          child.reviewStatus = "Approved";
          child.sealedAt = child.sealedAt ?? nowIso;
          child.contentHash =
            child.contentHash ?? computeSimpleContentHash(child.prompt);
          if (payload.bankType === "Placement") {
            child.eligibilityStatus = payload.placementTargetEligibility;
          }
        }
        entry.set.updatedAt = nowIso;
      }
      retireOlderVersions(list, entry);
      approvedCount += 1;
    }

    return {
      approvedCount,
      skippedCount,
      sealedTimestampUtc: nowIso,
      targetEligibility:
        payload.bankType === "Placement"
          ? payload.placementTargetEligibility
          : "Unvalidated",
    };
  },

  startWholeDocumentAiIngestion: async (payload: {
    bankType: CatalogBankType;
    fileName: string;
    fileSizeBytes: number;
    requestedCefrBands: CefrBand[];
    requestedSkills: CatalogSkillCode[];
  }): Promise<ContentJobDto> => {
    const job = buildSampleAiIngestionJob(payload.bankType, payload.fileName);

    job.id = ++memoryState.nextId;

    job.sourceFileSizeBytes = payload.fileSizeBytes || 1_420_000;

    job.requestedCefrBands = payload.requestedCefrBands;

    job.requestedSkills = payload.requestedSkills;

    job.createdAt = new Date().toISOString();

    job.completedAt = new Date().toISOString();

    memoryState.jobsByBank[payload.bankType].unshift(job);

    return job;
  },

  commitAiJobProposals: async (payload: {
    bankType: CatalogBankType;
    jobId: number;
    proposals: AiProposedItemDto[];
    commitMode: "saveDrafts" | "submitForReview" | "fastApprove";
    onlyZeroWarningItems?: boolean;
    placementTargetEligibility?: "Pilot" | "Eligible";
  }): Promise<{ committedCount: number }> => {
    const list = memoryState.entriesByBank[payload.bankType];

    let committedCount = 0;

    for (const prop of payload.proposals) {
      if (!prop.selected || prop.disposition === "skipped") continue;
      const reviewStatus: CatalogReviewStatus =
        payload.commitMode === "fastApprove" ? "Approved" : "Draft";
      const eligibilityStatus: CatalogEligibilityStatus =
        payload.commitMode === "fastApprove" && payload.bankType === "Placement"
          ? (payload.placementTargetEligibility ?? "Eligible")
          : "Unvalidated";

      let entry: CatalogEntryDto | null = null;
      if (prop.entryKind === "question" && prop.questionDraft) {
        const version = draftToQuestionVersion(
          {
            ...prop.questionDraft,
            id: null,
            supersedesVersionId: null,
            bankType: payload.bankType,
            skillCode: prop.suggestedSkillCode,
            skillAreaId: prop.suggestedSkillAreaId,
            groupKey: prop.suggestedGroupKey,
            targetCefr: prop.suggestedCefr,
            primaryObjectiveId: prop.suggestedObjectiveId,
            topicIds: prop.suggestedTopicIds,
            originKind: "AI",
            contentJobId: payload.jobId,
          },
          { reviewStatus, eligibilityStatus },
        );
        entry = {
          entryKind: "question",
          id: `q-${version.id}`,
          item: version,
        };
      } else if (prop.entryKind === "questionSet" && prop.setDraft) {
        const setSkill =
          prop.suggestedSkillCode === "Listening" ? "Listening" : "Reading";
        const setVersion = draftToQuestionSetVersion(
          {
            ...prop.setDraft,
            id: null,
            supersedesVersionId: null,
            questions: prop.setDraft.questions.map((question) => ({
              ...question,
              id: null,
              supersedesVersionId: null,
            })),
            bankType: payload.bankType,
            skillCode: setSkill,
            skillAreaId: prop.suggestedSkillAreaId,
            groupKey: prop.suggestedGroupKey,
            targetCefr: prop.suggestedCefr,
            primaryObjectiveId: prop.suggestedObjectiveId,
            topicIds: prop.suggestedTopicIds,
            originKind: "AI",
            contentJobId: payload.jobId,
          },
          { reviewStatus, eligibilityStatus },
        );
        entry = {
          entryKind: "questionSet",
          id: `set-${setVersion.id}`,
          set: setVersion,
        };
      }
      if (!entry) continue;
      if (payload.commitMode === "fastApprove") {
        const issues = currentCatalogReviewIssues(entry);
        if (
          issues.some(
            (issue) =>
              issue.severity === "blocker" ||
              (payload.onlyZeroWarningItems && issue.severity === "warning"),
          )
        )
          continue;
      }
      list.unshift(entry);
      committedCount++;
    }

    return { committedCount };
  },

  importStructuredDrafts: async (payload: {
    bankType: CatalogBankType;
    fileName: string;
    questions: CatalogQuestionDraftPayload[];
    commitMode: "saveDrafts" | "fastApprove";
    placementTargetEligibility?: "Pilot" | "Eligible";
  }): Promise<{ importedCount: number }> => {
    const list = memoryState.entriesByBank[payload.bankType];

    const jobId = ++memoryState.nextId;

    let importedCount = 0;

    for (const draft of payload.questions) {
      // An import creates new content, never edits an existing family by IDs from a file.
      const imported: CatalogQuestionDraftPayload = {
        ...draft,
        id: null,
        supersedesVersionId: null,
        bankType: payload.bankType,
        originKind: "Import",
        contentJobId: jobId,
        sourceDocumentName: payload.fileName,
      };
      if (
        payload.commitMode === "fastApprove" &&
        questionDraftReviewIssues(imported).some(
          (issue) => issue.severity === "blocker",
        )
      )
        continue;
      const reviewStatus: CatalogReviewStatus =
        payload.commitMode === "fastApprove" ? "Approved" : "Draft";
      const eligibilityStatus: CatalogEligibilityStatus =
        payload.commitMode === "fastApprove" && payload.bankType === "Placement"
          ? (payload.placementTargetEligibility ?? "Eligible")
          : "Unvalidated";
      const version = draftToQuestionVersion(imported, {
        reviewStatus,
        eligibilityStatus,
      });
      list.unshift({
        entryKind: "question",
        id: `q-${version.id}`,
        item: version,
      });
      importedCount += 1;
    }

    return { importedCount };
  },

  archiveEntry: async (
    bankType: CatalogBankType,
    entryId: string,
  ): Promise<void> => {
    const entry = memoryState.entriesByBank[bankType].find(
      (e) => e.id === entryId,
    );
    if (!entry) throw new Error("Content was not found.");
    catalogRecord(entry).reviewStatus = "Retired";
    catalogRecord(entry).updatedAt = new Date().toISOString();
  },
  deleteEntry: async (
    bankType: CatalogBankType,
    entryId: string,
  ): Promise<void> => {
    const list = memoryState.entriesByBank[bankType];

    const idx = list.findIndex((e) => e.id === entryId);

    if (idx >= 0) {
      const entry = list[idx];
      if (!isMutableCatalogDraft(catalogRecord(entry)))
        throw new Error("Only preview drafts can be deleted.");
      list.splice(idx, 1);
      prunePreviewAudio();
    }
  },

  deleteEntriesBatch: async (
    bankType: CatalogBankType,
    entryIds: string[],
  ): Promise<{ deletedCount: number }> => {
    const list = memoryState.entriesByBank[bankType];

    const idSet = new Set(entryIds);

    const initialLength = list.length;

    memoryState.entriesByBank[bankType] = list.filter(
      (e) => !idSet.has(e.id) || !isMutableCatalogDraft(catalogRecord(e)),
    );
    prunePreviewAudio();

    return {
      deletedCount: initialLength - memoryState.entriesByBank[bankType].length,
    };
  },

  getPlacementBlueprint: async (): Promise<PlacementBlueprintConfigDto> => {
    return structuredClone(memoryState.blueprint);
  },

  updatePlacementBlueprint: async (
    nextConfig: Omit<
      PlacementBlueprintConfigDto,
      "versionNumber" | "updatedAt" | "updatedByName"
    >,
  ): Promise<PlacementBlueprintConfigDto> => {
    memoryState.blueprint = {
      ...nextConfig,
      versionNumber: memoryState.blueprint.versionNumber + 1,
      updatedAt: new Date().toISOString(),
      updatedByName: "UI preview",
    };

    return structuredClone(memoryState.blueprint);
  },
};
