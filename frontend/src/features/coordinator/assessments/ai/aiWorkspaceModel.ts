import {
  previewCatalogLookups,
  type CatalogEditorLookups,
} from "../editor/catalogLookups";
import { buildSampleAiIngestionJob } from "../catalogSeedData";
import {
  areaId,
  blankQuestion,
  createEditorDraft,
  editorIssues,
  questionPayload,
  setPayload,
  type CatalogEditorDraft,
} from "../editor/catalogEditorModel";
import type {
  AiProposedItemDto,
  CatalogBankType,
  CatalogEntryDto,
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  CatalogSkillCode,
  CefrBand,
  QuestionLinterIssueDto,
} from "../types/catalog";
import type { CatalogQualityCheck } from "../api/catalogApi";

export interface AiSourceSegment {
  id: string;
  location: string;
  text: string;
}
export interface AiSource {
  id: string;
  version: number;
  name: string;
  size: number;
  kind: "sample" | "local" | "remote";
  warnings?: string[];
  partial?: boolean;
  selected: boolean;
  removed: boolean;
  text: string;
  segments: AiSourceSegment[];
  previewUrl?: string;
  file?: File;
  template?: "language" | "reading";
}
export interface AiReference {
  sourceId: string;
  version: number;
  segmentId: string;
  location: string;
  quote: string;
}
export interface AiProposal {
  approvalFailure?: string;
  id: string;
  jobId: number;
  draft: CatalogEditorDraft;
  references: AiReference[];
  revision: number;
  selected: boolean;
  showIssues: boolean;
  savedRevision: number | null;
  savedEntry: CatalogEntryDto | null;
  removedFromBank?: boolean;
  savedChildren?: Record<string, number>;
  warnings?: string[];
  originalSuggestion: { skill: CatalogSkillCode; cefr: CefrBand | null };
}
export interface AiSettings {
  autoClassify?: boolean;
  mode?: "ExtractQuestions" | "GenerateQuestions";
  acknowledgePartialSources?: boolean;
  skills: CatalogSkillCode[];
  levels: CefrBand[];
  count: number;
  instruction: string;
}
export interface AiGenerationSummary {
  calls: number;
  generated: number;
  rejected: number;
  reasons: Record<string, number>;
}
export interface AiRun {
  live?: boolean;
  lookups?: CatalogEditorLookups;
  leaseUntil?: string | null;
  id: string;
  bank: CatalogBankType;
  jobId: number | null;
  /** Idempotency key of the next job start; renewed whenever a stuck job is replaced by a new one. */
  startKey?: string;
  /** What the last AI run returned and why some proposals were dropped. */
  generation?: AiGenerationSummary;
  sources: AiSource[];
  sourceSnapshot: AiSource[];
  settings: AiSettings;
  status: "setup" | "processing" | "ready" | "failed" | "cancelled";
  error: string | null;
  proposals: AiProposal[];
  dirty: boolean;
  busy: boolean;
  partial: boolean;
  discardedProposalCount?: number;
  sourceProgress?: {
    processedSegments: number;
    totalSegments: number;
    completedBatches: number;
    hasMoreSources: boolean;
  };
  view: {
    sourceOpen: boolean;
    sourceWide?: boolean;
    sourceId: string | null;
    segmentId: string | null;
    sourceReveal?: number;
    proposalId: string | null;
    focusField?: string;
    query: string;
    skill: string;
    level: string;
    sourceFilter: string;
    limit: number;
    listScroll: number;
  };
}

/**
 * A cancelled or failed job that produced nothing can be reconfigured: the next start creates a fresh job,
 * so the Coordinator is never stuck behind a job that can no longer run.
 */
export function canReconfigure(run: AiRun): boolean {
  return (
    Boolean(run.live) &&
    run.jobId !== null &&
    (run.status === "cancelled" || run.status === "failed") &&
    run.proposals.length === 0 &&
    (run.sourceProgress?.completedBatches ?? 0) === 0
  );
}

/** Settings and sources are frozen while a job is running or already holds results. */
export function inputsLocked(run: AiRun): boolean {
  return (
    run.busy ||
    run.status === "processing" ||
    Boolean(run.live && run.jobId !== null && !canReconfigure(run))
  );
}

/**
 * True when the text already looks like an exam bank (numbered questions with lettered options), where
 * extracting keeps the original wording while generating would rewrite it.
 */
export function looksLikeQuestionBank(text: string): boolean {
  // The second label is the Vietnamese word for "question". Its accented letter is built from a code point
  // because this is a matching pattern, not UI copy.
  const vietnameseQuestion = `c${String.fromCharCode(0xe2)}u`;
  const labels =
    text.match(
      new RegExp(
        `\\b(?:question|${vietnameseQuestion})\\s*\\d+\\s*[:.)]`,
        "gi",
      ),
    )?.length ?? 0;
  const options = text.match(/\b[A-D][.)]\s*\S/g)?.length ?? 0;
  return labels >= 3 && options >= 8;
}

export function sampleSources(bank: CatalogBankType): AiSource[] {
  const proposals = buildSampleAiIngestionJob(bank).proposals;
  return ["language", "reading"].map((template) => {
    const subset = proposals.filter(
      (p) => (p.entryKind === "questionSet") === (template === "reading"),
    );
    const segments = subset.map((p) => ({
      id: p.proposalId,
      location: p.sourcePageOrSection,
      text:
        p.entryKind === "questionSet"
          ? (p.setDraft!.stimulus.text ?? p.sourceExcerpt)
          : p.sourceExcerpt,
    }));
    return {
      id: `sample-${template}`,
      version: 1,
      name:
        template === "reading"
          ? "Career_Orientation_Reading_Sample.txt"
          : "Integrated_Language_Exercises_Sample.txt",
      size: new TextEncoder().encode(segments.map((s) => s.text).join("\n\n"))
        .length,
      kind: "sample" as const,
      selected: false,
      removed: false,
      text: segments.map((s) => `${s.location}\n${s.text}`).join("\n\n"),
      segments,
      template: template as "language" | "reading",
    };
  });
}

export function draftFromProposal(
  prop: Pick<AiProposedItemDto, "entryKind" | "questionDraft" | "setDraft">,
  bank: CatalogBankType,
  lookups: CatalogEditorLookups = previewCatalogLookups,
): CatalogEditorDraft {
  const raw = prop.questionDraft ?? prop.setDraft!;
  const skill =
    prop.entryKind === "questionSet"
      ? prop.setDraft!.skillCode
      : prop.questionDraft!.skillCode;
  const draft = createEditorDraft(
    prop.entryKind,
    bank,
    null,
    skill,
    null,
    lookups,
  );
  const payloads =
    prop.entryKind === "question"
      ? [prop.questionDraft!]
      : prop.setDraft!.questions;
  draft.questions = payloads.map((q) => ({
    ...blankQuestion(bank, q.skillCode, null, lookups, q.detailLabel ?? null),
    ...structuredClone(q),
    id: null,
    supersedesVersionId: null,
    bankType: bank,
    skillAreaId: areaId(q.skillCode, lookups),
    detailLabel: q.detailLabel ?? null,
    originKind: "AI",
  }));
  draft.skillCode = skill;
  draft.defaultCefr = raw.targetCefr;
  draft.defaultDetailLabel =
    prop.entryKind === "questionSet"
      ? (prop.setDraft!.questions[0]?.detailLabel ?? null)
      : (prop.questionDraft!.detailLabel ?? null);
  if (prop.setDraft) {
    const s = prop.setDraft.stimulus;
    draft.title = prop.setDraft.title;
    draft.stimulusTitle = s.title;
    draft.useSetTitle = s.title === draft.title;
    draft.text = s.text ?? "";
    draft.transcript = s.transcript ?? "";
    draft.allowedPlays = s.allowedPlays;
    draft.audio = s.audioStorageKey
      ? {
          name: s.audioStorageKey,
          storageKey: s.audioStorageKey,
          url: null,
          durationSeconds: s.durationSeconds,
          local: false,
        }
      : null;
  }
  return draft;
}

export function proposalIssues(
  proposal: AiProposal,
  intent: "draft" | "review" = "review",
  lookups: CatalogEditorLookups = previewCatalogLookups,
): QuestionLinterIssueDto[] {
  const issues = editorIssues(proposal.draft, intent, lookups);
  if (proposal.removedFromBank)
    issues.push({
      code: "CATALOG_SAVED_ENTRY_REMOVED",
      field: "source",
      severity: "blocker",
      i18nKey: "assessments:live.errors.CATALOG_SAVED_ENTRY_REMOVED",
    });
  const d = proposal.draft;
  if (
    (d.kind === "question" &&
      !["Grammar", "Vocabulary"].includes(d.questions[0]?.skillCode)) ||
    (d.kind === "questionSet" &&
      !["Reading", "Listening"].includes(d.skillCode))
  )
    issues.push({
      code: "AI_KIND_MISMATCH",
      field: "questions.0.skillCode",
      severity: "blocker",
      i18nKey: "assessments:aiWorkspace.kindMismatch",
    });
  if (!proposal.references.length)
    issues.push({
      code: "AI_SOURCE_REQUIRED",
      field: "source",
      severity: "blocker",
      i18nKey: "assessments:aiWorkspace.sourceRequired",
    });
  return issues;
}
export const isSaved = (p: AiProposal) => p.savedRevision === p.revision;
export function proposalReviewIssues(
  p: AiProposal,
  lookups: CatalogEditorLookups = previewCatalogLookups,
  check?: CatalogQualityCheck,
): QuestionLinterIssueDto[] {
  const issues = proposalIssues(p, "review", lookups);
  if (!check) return issues;
  if (check.executionStatus !== "Succeeded")
    return [
      ...issues,
      {
        code: check.errorCode ?? "CATALOG_CHECK_FAILED",
        field: "",
        severity: "blocker",
        i18nKey: `assessments:live.errors.${check.errorCode ?? "CATALOG_CHECK_FAILED"}`,
      },
    ];
  return [
    ...issues,
    ...check.findings.map((finding) => ({
      code: finding.code,
      field: (() => {
        const questions =
          p.savedEntry?.entryKind === "question"
            ? [p.savedEntry.item]
            : (p.savedEntry?.set.questions ?? []);
        return (finding.field ?? "").replace(
          /^questions\.(\d+)(?=\.|$)/,
          (match, id) => {
            const index = questions.findIndex(
              (question) => question.id === Number(id),
            );
            return index < 0 ? match : `questions.${index}`;
          },
        );
      })(),
      severity: finding.severity,
      i18nKey: `assessments:live.findings.${finding.code}`,
      params: { detail: finding.message, evidence: finding.evidence ?? "" },
    })),
  ];
}
export function proposalApproval(p: AiProposal): "Draft" | "Approved" {
  return isSaved(p) &&
    (p.savedEntry?.entryKind === "question"
      ? p.savedEntry.item
      : p.savedEntry?.set
    )?.reviewStatus === "Approved"
    ? "Approved"
    : "Draft";
}
export function proposalLevel(p: AiProposal): CefrBand | "mixed" | null {
  const levels = [...new Set(p.draft.questions.map((q) => q.targetCefr))];
  if (!levels.length || levels.includes(null)) return null;
  return levels.length === 1 ? levels[0] : "mixed";
}
export function proposalTitle(p: AiProposal) {
  return p.draft.kind === "questionSet"
    ? p.draft.title
    : (p.draft.questions[0]?.prompt ?? "");
}
export function filterProposals(run: AiRun, heldIds: readonly string[] = []) {
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[\u0111\u0110]/g, "d")
      .toLowerCase();
  const terms = normalize(run.view.query).trim().split(/\s+/).filter(Boolean);
  return run.proposals.filter((p) => {
    if (proposalApproval(p) === "Approved" && !heldIds.includes(p.id))
      return false;
    if (run.view.skill !== "all" && p.draft.skillCode !== run.view.skill)
      return false;
    if (
      run.view.level !== "all" &&
      !p.draft.questions.some((q) => q.targetCefr === run.view.level)
    )
      return false;
    if (
      run.view.sourceFilter !== "all" &&
      !p.references.some((r) => r.sourceId === run.view.sourceFilter)
    )
      return false;
    const sourceNames = p.references
      .map(
        (ref) =>
          run.sourceSnapshot.find((s) => s.id === ref.sourceId)?.name ?? "",
      )
      .join(" ");
    const labels = p.draft.questions
      .map((q) => q.detailLabel ?? "")
      .filter(Boolean)
      .join(" ");
    const haystack = normalize(
      `${p.id} ${proposalTitle(p)} ${labels} ${p.draft.questions.map((q) => q.prompt).join(" ")} ${sourceNames}`,
    );
    return terms.every((t) => haystack.includes(t));
  });
}

export function proposalPayload(
  p: AiProposal,
  run: AiRun,
):
  | { kind: "question"; value: CatalogQuestionDraftPayload }
  | { kind: "questionSet"; value: CatalogQuestionSetDraftPayload } {
  const names = p.references
    .map((r) => run.sourceSnapshot.find((s) => s.id === r.sourceId)?.name)
    .filter(Boolean)
    .join("; ");
  const provenance = {
    originKind:
      run.settings.mode === "ExtractQuestions"
        ? ("Import" as const)
        : ("AI" as const),
    contentJobId: p.jobId,
    sourceDocumentName: names,
    sourceSegmentSnippet: p.references
      .map((r) => `${r.location}: ${r.quote}`)
      .join("\n"),
  };
  const saved = p.savedEntry;
  const record = saved?.entryKind === "question" ? saved.item : saved?.set;
  if (p.draft.kind === "question")
    return {
      kind: "question",
      value: {
        ...questionPayload(p.draft.questions[0], run.lookups),
        ...provenance,
        id: record?.reviewStatus === "Draft" ? record.id : null,
        expectedUpdatedAt: record?.updatedAt,
        supersedesVersionId:
          record && record.reviewStatus !== "Draft" ? record.id : null,
      },
    };
  const value = setPayload(p.draft, run.lookups);
  return {
    kind: "questionSet",
    value: {
      ...value,
      ...provenance,
      id: record?.reviewStatus === "Draft" ? record.id : null,
      expectedUpdatedAt: record?.updatedAt,
      supersedesVersionId:
        record && record.reviewStatus !== "Draft" ? record.id : null,
      questions: value.questions.map((q, i) => ({
        ...q,
        ...provenance,
        expectedUpdatedAt:
          saved?.entryKind === "questionSet"
            ? saved.set.questions[i]?.updatedAt
            : undefined,
        id:
          saved?.entryKind === "questionSet" && record?.reviewStatus === "Draft"
            ? (p.savedChildren?.[p.draft.questions[i].clientId] ?? null)
            : null,
        supersedesVersionId:
          saved?.entryKind === "questionSet" && record?.reviewStatus !== "Draft"
            ? (p.savedChildren?.[p.draft.questions[i].clientId] ?? null)
            : null,
      })),
    },
  };
}
