import type { QuestionType } from "./index";

export type CatalogBankType = "Practice" | "Placement";
export type ProtectedPurpose = "None" | "Placement";
export type CatalogSkillCode =
  | "Grammar"
  | "Vocabulary"
  | "Reading"
  | "Listening";
export type CatalogItemFormat = "standalone" | "stimulusSet";

export type CefrBand = "PreA1" | "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export const ALL_CEFR_BANDS: readonly CefrBand[] = [
  "PreA1",
  "A1",
  "A2",
  "B1",
  "B2",
  "C1",
  "C2",
] as const;

export type CatalogReviewStatus =
  | "Draft"
  | "InReview"
  | "Approved"
  | "NeedsChanges"
  | "LegacyUnreviewed"
  | "Retired";

export type CatalogEligibilityStatus =
  | "Unvalidated"
  | "Pilot"
  | "Eligible"
  | "Suspended";

export type CatalogOriginKind =
  | "Manual"
  | "AI"
  | "Import"
  | "LegacyReconstructed";

/** The directory's origin filter: a stored origin, or one of two self-study views that sit beside them. */
export type CatalogOriginFilter =
  | CatalogOriginKind
  | "SelfStudyAi"
  | "Reported";

/** A student's report of a question from self-study, without who sent it. */
export interface CatalogStudentReportDto {
  id: number;
  reason: "WrongAnswer" | "Ambiguous" | "BadExplanation" | "Typo" | "Other";
  note: string | null;
  createdAt: string;
}

export type StimulusKind = "Reading" | "Listening";

export interface CatalogDetailLabelCountDto {
  label: string;
  count: number;
}

export interface SkillTreeBranchDto {
  skillAreaId: number;
  skillCode: CatalogSkillCode;
  skillName: string;
  itemFormat: CatalogItemFormat;
  /** Unique active sets; totalCount continues to count questions. */
  stimulusSetCount?: number;
  totalCount: number;
  approvedCount: number;
  needsReviewCount: number;
  cefrCounts?: Record<CefrBand, number>;
  approvedCefrCounts?: Record<CefrBand, number>;
  missingCefrBands?: CefrBand[];
  detailLabels?: CatalogDetailLabelCountDto[];
}

export interface CatalogTaxonomySummaryDto {
  archivedCount?: number;
  bankId: number;
  bankType: CatalogBankType;
  bankName: string;
  protectedPurpose: ProtectedPurpose;
  totalItems: number;
  stimulusSetCount?: number;
  cefrCounts?: Record<CefrBand, number>;
  approvedCefrCounts?: Record<CefrBand, number>;
  approvedCount: number;
  inReviewCount: number;
  draftCount: number;
  needsChangesCount: number;
  eligibleCount?: number;
  pilotCount?: number;
  studentVisibilityReady: boolean;
  skills: SkillTreeBranchDto[];
  /** Skills the placement test draws on. Optional so an older API degrades to no warning. */
  placementSkills?: CatalogSkillCode[];
}

export interface ContentStimulusVersionDto {
  id: number;
  stimulusId: number;
  versionNumber: number;
  kind: StimulusKind;
  title: string;
  text: string | null;
  wordCount: number | null;
  audioUrl: string | null;
  audioStorageKey: string | null;
  transcript: string | null;
  durationSeconds: number | null;
  allowedPlays: number;
  targetCefr: CefrBand | null;
  reviewStatus: CatalogReviewStatus;
  sourceSegmentRef: string | null;
}

export interface QuestionVersionOptionDto {
  id: number;
  optionKey: string;
  content: string;
  displayOrder: number;
  isCorrect: boolean;
}

export interface QuestionExplanationDto {
  rationale: string;
  evidenceQuote?: string | null;
  commonMistakeNote?: string | null;
}

export type LinterSeverity = "blocker" | "warning";

export interface QuestionLinterIssueDto {
  code: string;
  severity: LinterSeverity;
  field: string;
  i18nKey: string;
  params?: Record<string, string | number>;
}

export interface CatalogQuestionVersionDto {
  id: number;
  questionId: number;
  bankId: number;
  bankType: CatalogBankType;
  versionNumber: number;
  supersedesVersionId: number | null;
  skillAreaId: number;
  skillCode: CatalogSkillCode;
  type: QuestionType;
  prompt: string;
  maxPoints: number;
  targetCefr: CefrBand | null;
  reviewStatus: CatalogReviewStatus;
  eligibilityStatus: CatalogEligibilityStatus;
  originKind: CatalogOriginKind;
  contentJobId: number | null;
  sourceDocumentName: string | null;
  sourceSegmentSnippet: string | null;
  sourceSegmentId?: number | null;
  detailLabel?: string | null;
  options: QuestionVersionOptionDto[];
  explanation: QuestionExplanationDto;
  contentHash: string | null;
  sealedAt: string | null;
  createdByUserId: number;
  createdByName: string;
  reviewedByUserId: number | null;
  reviewedByName: string | null;
  reviewNotes: string | null;
  updatedAt: string;
  linterIssues: QuestionLinterIssueDto[];
  /** Written by the AI for self-study; shown as "made by the system". */
  selfStudyGenerated?: boolean;
  /** Open self-study reports, newest first. */
  studentReports?: CatalogStudentReportDto[];
}

export interface CatalogQuestionSetVersionDto {
  id: number;
  questionSetId: number;
  bankId: number;
  bankType: CatalogBankType;
  versionNumber: number;
  supersedesVersionId: number | null;
  title: string;
  skillAreaId: number;
  skillCode: "Reading" | "Listening";
  targetCefr: CefrBand | null;
  reviewStatus: CatalogReviewStatus;
  eligibilityStatus: CatalogEligibilityStatus;
  originKind: CatalogOriginKind;
  contentJobId: number | null;
  sourceDocumentName: string | null;
  sourceSegmentSnippet: string | null;
  stimulus: ContentStimulusVersionDto;
  questions: CatalogQuestionVersionDto[];
  contentHash: string | null;
  sealedAt: string | null;
  createdByUserId: number;
  createdByName: string;
  reviewedByUserId: number | null;
  reviewedByName: string | null;
  reviewNotes: string | null;
  updatedAt: string;
  linterIssues: QuestionLinterIssueDto[];
}

export type CatalogEntryDto =
  | { entryKind: "question"; id: string; item: CatalogQuestionVersionDto }
  | {
      entryKind: "questionSet";
      id: string;
      set: CatalogQuestionSetVersionDto;
    };

export interface CatalogQuestionDraftPayload {
  id?: number | null;
  supersedesVersionId?: number | null;
  expectedUpdatedAt?: string;
  bankType: CatalogBankType;
  skillAreaId: number;
  skillCode: CatalogSkillCode;
  type: QuestionType;
  prompt: string;
  maxPoints: number;
  targetCefr: CefrBand | null;
  detailLabel?: string | null;
  options: Array<{
    optionKey: string;
    content: string;
    displayOrder: number;
    isCorrect: boolean;
  }>;
  explanation: QuestionExplanationDto;
  originKind?: CatalogOriginKind;
  contentJobId?: number | null;
  sourceDocumentName?: string | null;
  sourceSegmentSnippet?: string | null;
  sourceSegmentId?: number | null;
}

export interface CatalogQuestionSetDraftPayload {
  id?: number | null;
  supersedesVersionId?: number | null;
  expectedUpdatedAt?: string;
  bankType: CatalogBankType;
  title: string;
  skillAreaId: number;
  skillCode: "Reading" | "Listening";
  targetCefr: CefrBand | null;
  stimulus: {
    kind: StimulusKind;
    title: string;
    text: string | null;
    audioStorageKey: string | null;
    transcript: string | null;
    durationSeconds: number | null;
    allowedPlays: number;
  };
  questions: CatalogQuestionDraftPayload[];
  originKind?: CatalogOriginKind;
  contentJobId?: number | null;
  sourceDocumentName?: string | null;
  sourceSegmentSnippet?: string | null;
}

export type ContentJobStatus =
  | "Queued"
  | "Processing"
  | "Review"
  | "Completed"
  | "Failed"
  | "Cancelled";

export type ProposalDisposition = "pending" | "accepted" | "edited" | "skipped";

export interface AiProposedItemDto {
  proposalId: string;
  entryKind: "question" | "questionSet";
  selected: boolean;
  disposition: ProposalDisposition;
  suggestedSkillCode: CatalogSkillCode;
  suggestedSkillAreaId: number;
  suggestedCefr: CefrBand;
  confidencePercent: number;
  sourcePageOrSection: string;
  sourceExcerpt: string;
  questionDraft?: CatalogQuestionDraftPayload;
  setDraft?: CatalogQuestionSetDraftPayload;
  linterIssues: QuestionLinterIssueDto[];
}

export interface ContentJobDto {
  id: number;
  bankType: CatalogBankType;
  jobType: "DocumentAiGeneration" | "StructuredImport";
  status: ContentJobStatus;
  sourceDocumentId: number | null;
  sourceFileName: string;
  sourceFileSizeBytes: number;
  extractionSummary: string;
  requestedCefrBands: CefrBand[];
  requestedSkills: CatalogSkillCode[];
  totalProposals: number;
  cleanProposalsCount: number;
  warningProposalsCount: number;
  detectedGroupsCount: number;
  createdAt: string;
  completedAt: string | null;
  proposals: AiProposedItemDto[];
}

export interface PlacementBlueprintConfigDto {
  versionNumber: number;
  updatedAt: string;
  updatedByName: string;
  isActive: boolean;
  timeLimitMinutes: number;
  totalQuestionsTarget: number;
  evaluatedSkills: CatalogSkillCode[];
  stage1InitialBand: CefrBand;
  stage1ItemCount: number;
  stage2ItemCount: number;
  stage3ItemCount: number;
  allowPilotItems: boolean;
  pilotItemsMaxPerAttempt: number;
  cooldownDaysBeforeRetake: number;
  minimumEligibleItemsPerSkillCefr: number;
  referenceOnlyDisclaimer: boolean;
}

export interface FastApproveRequestPayload {
  bankType: CatalogBankType;
  entryIds: string[];
  onlyZeroWarningItems: boolean;
  placementTargetEligibility: "Pilot" | "Eligible";
  reviewComment?: string;
}

export interface FastApproveResultDto {
  approvedCount: number;
  skippedCount: number;
  sealedTimestampUtc: string;
  targetEligibility: CatalogEligibilityStatus;
  /** Entries left as drafts, with why; `blockers` names the findings when the code is CATALOG_REVIEW_BLOCKED. */
  failures?: Array<{
    entryId: string;
    code: string;
    blockers?: Array<{ code: string; evidence?: string | null }>;
  }>;
}
