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
import type { CatalogCompletionNote } from "../api/catalogDocumentApi";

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
  completion?: CatalogCompletionNote[];
  /** The Coordinator has checked the answers the AI filled in. Client-side only; it never reaches the saved question. */
  aiAnswersConfirmed?: boolean;
  originalSuggestion: { skill: CatalogSkillCode; cefr: CefrBand | null };
}
export interface AiSettings {
  autoClassify?: boolean;
  mode?: "ExtractQuestions" | "GenerateQuestions" | null;
  modePinned?: boolean;
  countOverride?: number | null;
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
  limitedByCount?: boolean;
  completionStatus?: "NotNeeded" | "Pending" | "Done" | "Failed";
  completing?: boolean;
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
export interface SourceAnalysis {
  kind: "questions" | "prose" | "ambiguous" | "mixed";
  estimatedQuestions: number;
  wordCount: number;
  confidence: "high" | "low";
}

export interface SourceDetectionSummary {
  items: Array<{ source: AiSource; analysis: SourceAnalysis }>;
  suggestedMode: "ExtractQuestions" | "GenerateQuestions" | null;
  hasConflict: boolean;
  extractSources: AiSource[];
  generateSources: AiSource[];
  ambiguousSources: AiSource[];
  estimatedExtractQuestions: number;
  estimatedGenerateQuestions: number;
  totalWords: number;
}

export function estimateGenerateCount(wordCount: number): number {
  return Math.max(5, Math.min(20, Math.round(wordCount / 150)));
}

export function analyzeSource(text: string): SourceAnalysis {
  const normalized = text.replace(/\r\n?/g, "\n");
  const trimmed = normalized.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  if (!wordCount) {
    return {
      kind: "ambiguous",
      estimatedQuestions: 0,
      wordCount: 0,
      confidence: "low",
    };
  }

  // Match both "Question N" and the localized Vietnamese question prefix constructed via charCode.
  const vietnameseQuestion = `c${String.fromCharCode(0xe2)}u`;
  const leadingQuestionPrefix = new RegExp(
    `^\\s*(?:(?:question|${vietnameseQuestion}|q\\.?)\\s*\\d+[:.)]?|\\d{1,3}[.)])\\s*`,
    "i",
  );
  const starterPattern = new RegExp(
    `^\\s*(?:(?:question|${vietnameseQuestion}|q\\.?)\\s*\\d+\\s*[:.)]|\\d{1,3}[.)]\\s+\\S)`,
    "i",
  );
  // The label may end with ".", ")", ":" or "/" (Vietnamese worksheets often write "A/ answer").
  const singleOptionPattern = /^\s*(?:\(([A-Ha-h])\)|([A-Ha-h])[.):/])\s+\S/;
  const inlineOptionPattern = /(?:^|\s)(?:\(([A-D])\)|([A-D])[.)/])\s+\S/gi;

  const lines = normalized.split("\n");
  let questionStarters = 0;
  let clusters = 0;
  let currentLetters = new Set<string>();
  let lastOptionLine = -10;

  const flushCluster = () => {
    if (
      currentLetters.size >= 2 &&
      currentLetters.has("A") &&
      currentLetters.has("B")
    ) {
      clusters += 1;
    }
    currentLetters = new Set<string>();
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (starterPattern.test(line)) {
      questionStarters += 1;
    }
    const afterPrefix = line.replace(leadingQuestionPrefix, "");
    const inlineMatches = Array.from(afterPrefix.matchAll(inlineOptionPattern))
      .map((m) => (m[1] ?? m[2] ?? "").toUpperCase())
      .filter(Boolean);
    if (inlineMatches.length >= 2) {
      let lineLetters = new Set<string>();
      for (const letter of inlineMatches) {
        if (letter === "A" && lineLetters.has("A") && lineLetters.has("B")) {
          flushCluster();
          if (
            lineLetters.size >= 2 &&
            lineLetters.has("A") &&
            lineLetters.has("B")
          ) {
            clusters += 1;
          }
          lineLetters = new Set<string>();
        }
        lineLetters.add(letter);
      }
      if (
        lineLetters.size >= 2 &&
        lineLetters.has("A") &&
        lineLetters.has("B")
      ) {
        flushCluster();
        clusters += 1;
        lastOptionLine = i;
        continue;
      }
    }

    const optMatch = afterPrefix.match(singleOptionPattern);
    if (optMatch) {
      const letter = (optMatch[1] ?? optMatch[2] ?? "").toUpperCase();
      if (letter === "A") {
        flushCluster();
        currentLetters.add("A");
        lastOptionLine = i;
      } else if (
        i - lastOptionLine <= 4 &&
        (currentLetters.size > 0 || letter === "B")
      ) {
        currentLetters.add(letter);
        lastOptionLine = i;
      }
    }
  }
  flushCluster();

  if (clusters === 1) {
    return {
      kind: "ambiguous",
      estimatedQuestions: 1,
      wordCount,
      confidence: "low",
    };
  }
  if (clusters >= 2) {
    const avgWords = wordCount / clusters;
    const lowDensity =
      (wordCount > 1200 && avgWords > 250) ||
      (clusters === 2 && wordCount > 500);
    if (lowDensity) {
      return {
        kind: "mixed",
        estimatedQuestions: clusters,
        wordCount,
        confidence: "low",
      };
    }
    return {
      kind: "questions",
      estimatedQuestions: clusters,
      wordCount,
      confidence: "high",
    };
  }

  if (questionStarters >= 3 || wordCount < 40) {
    return {
      kind: "ambiguous",
      estimatedQuestions: questionStarters >= 2 ? questionStarters : 0,
      wordCount,
      confidence: "low",
    };
  }
  return {
    kind: "prose",
    estimatedQuestions: 0,
    wordCount,
    confidence: "high",
  };
}

export function summarizeSourcesDetection(
  sources: Array<AiSource>,
): SourceDetectionSummary {
  const items = sources.map((source) => ({
    source,
    analysis: analyzeSource(source.text),
  }));
  const extractSources = items
    .filter(
      (x) =>
        x.analysis.kind === "questions" && x.analysis.confidence === "high",
    )
    .map((x) => x.source);
  const generateSources = items
    .filter(
      (x) => x.analysis.kind === "prose" && x.analysis.confidence === "high",
    )
    .map((x) => x.source);
  const ambiguousSources = items
    .filter(
      (x) =>
        !(
          (x.analysis.kind === "questions" || x.analysis.kind === "prose") &&
          x.analysis.confidence === "high"
        ),
    )
    .map((x) => x.source);

  const hasConflict = extractSources.length > 0 && generateSources.length > 0;
  let suggestedMode: "ExtractQuestions" | "GenerateQuestions" | null = null;
  if (items.length > 0 && extractSources.length === items.length) {
    suggestedMode = "ExtractQuestions";
  } else if (items.length > 0 && generateSources.length === items.length) {
    suggestedMode = "GenerateQuestions";
  }

  const totalWords = items.reduce((sum, x) => sum + x.analysis.wordCount, 0);
  const estimatedExtractQuestions = items.reduce(
    (sum, x) => sum + x.analysis.estimatedQuestions,
    0,
  );
  const estimatedGenerateQuestions =
    totalWords > 0 ? estimateGenerateCount(totalWords) : 5;

  return {
    items,
    suggestedMode,
    hasConflict,
    extractSources,
    generateSources,
    ambiguousSources,
    estimatedExtractQuestions,
    estimatedGenerateQuestions,
    totalWords,
  };
}

export function looksLikeQuestionBank(text: string): boolean {
  const analysis = analyzeSource(text);
  return (
    analysis.kind === "questions" ||
    (analysis.kind === "mixed" && analysis.estimatedQuestions >= 2)
  );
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
  // An answer key the AI chose is only a suggestion: saving a draft is fine, approving needs a person to confirm or change it.
  if (intent === "review")
    for (const index of unconfirmedAiAnswerQuestions(proposal))
      issues.push({
        code: "AI_ANSWER_UNCONFIRMED",
        field: `questions.${index}.options`,
        severity: "blocker",
        i18nKey: "assessments:live.errors.AI_ANSWER_UNCONFIRMED",
      });
  return issues;
}

/**
 * Questions whose correct answer is still exactly the one the AI filled in and that nobody has confirmed.
 * Changing the answer counts as the Coordinator's own decision, so it is no longer reported.
 */
export function unconfirmedAiAnswerQuestions(p: AiProposal): number[] {
  if (p.aiAnswersConfirmed || !p.completion?.length) return [];
  if (proposalApproval(p) === "Approved") return [];
  return p.completion.flatMap((note) => {
    if (!note.filledFields.includes("answer") || !note.aiAnswerKeys?.length)
      return [];
    const question = p.draft.questions[note.questionIndex];
    if (!question) return [];
    const current = question.options
      .filter((option) => option.isCorrect)
      .map((option) => option.optionKey)
      .sort();
    const suggested = [...note.aiAnswerKeys].sort();
    return current.length === suggested.length &&
      current.every((key, i) => key === suggested[i])
      ? [note.questionIndex]
      : [];
  });
}

/**
 * Brings what the AI completed into a draft the Coordinator has already edited. Only a field that the server filled in
 * for the first time is applied, and only while the local value is still empty, so earlier edits are never overwritten.
 */
export function mergeCompletionIntoDraft(
  local: CatalogEditorDraft,
  server: CatalogEditorDraft,
  previousNotes: CatalogCompletionNote[] | undefined,
  nextNotes: CatalogCompletionNote[] | undefined,
): { draft: CatalogEditorDraft; changed: boolean } {
  if (!nextNotes?.length || local.questions.length !== server.questions.length)
    return { draft: local, changed: false };
  let changed = false;
  const questions = local.questions.map((question, index) => {
    const note = nextNotes.find((item) => item.questionIndex === index);
    const filled = server.questions[index];
    if (!note || !filled) return question;
    const known =
      previousNotes?.find((item) => item.questionIndex === index)
        ?.filledFields ?? [];
    const fresh = note.filledFields.filter((field) => !known.includes(field));
    let next = question;
    if (
      fresh.includes("answer") &&
      !question.options.some((option) => option.isCorrect) &&
      filled.options.some((option) => option.isCorrect)
    )
      next = {
        ...next,
        options: next.options.map((option) => ({
          ...option,
          isCorrect:
            filled.options.find((item) => item.optionKey === option.optionKey)
              ?.isCorrect ?? false,
        })),
      };
    if (
      fresh.includes("explanation") &&
      !question.explanation.rationale.trim() &&
      filled.explanation.rationale.trim()
    )
      next = {
        ...next,
        explanation: {
          ...next.explanation,
          rationale: filled.explanation.rationale,
        },
      };
    if (fresh.includes("cefr") && !question.targetCefr && filled.targetCefr)
      next = { ...next, targetCefr: filled.targetCefr };
    if (next !== question) changed = true;
    return next;
  });
  return changed
    ? { draft: { ...local, questions }, changed }
    : { draft: local, changed };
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
export interface GroupedReference {
  sourceId: string;
  segmentId: string;
  location: string;
  /** Distinct, non-empty quotations the proposal cites from this place. */
  quotes: string[];
  /** Position of the group's first reference in `proposal.references`, for opening the source viewer. */
  index: number;
}

/**
 * One entry per place in the source. A reading set is often cited once per question, which would otherwise show the
 * same "Reading.docx - Text" chip several times.
 */
export function groupReferences(references: AiReference[]): GroupedReference[] {
  const groups = new Map<string, GroupedReference>();
  references.forEach((reference, index) => {
    const key = `${reference.sourceId}:${reference.segmentId}`;
    const quote = reference.quote?.trim() ?? "";
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        sourceId: reference.sourceId,
        segmentId: reference.segmentId,
        location: reference.location,
        quotes: quote ? [quote] : [],
        index,
      });
    } else if (quote && !existing.quotes.includes(quote)) {
      existing.quotes.push(quote);
    }
  });
  return [...groups.values()];
}

export interface GroupedProposalIssue {
  key: string;
  issue: QuestionLinterIssueDto;
  count: number;
}

export function groupProposalIssues(
  issues: QuestionLinterIssueDto[],
): GroupedProposalIssue[] {
  const map = new Map<string, GroupedProposalIssue>();
  for (const issue of issues) {
    const key = `${issue.severity}:${issue.code}:${issue.i18nKey}:${JSON.stringify(issue.params ?? {})}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { key, issue, count: 1 });
    }
  }
  return Array.from(map.values());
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
