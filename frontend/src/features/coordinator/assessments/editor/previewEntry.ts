import {
  previewCatalogLookups,
  type CatalogEditorLookups,
} from "./catalogLookups";
import { areaId } from "./catalogEditorModel";
import type {
  CatalogEntryDto,
  CatalogQuestionVersionDto,
} from "../types/catalog";
import type { CatalogEditorDraft } from "./catalogEditorModel";

/** Display DTO only. Does not write to the preview store or increment version IDs. */
export function editorPreviewEntry(
  draft: CatalogEditorDraft,
  lookups: CatalogEditorLookups = previewCatalogLookups,
): CatalogEntryDto {
  const questions: CatalogQuestionVersionDto[] = draft.questions.map((q, i) => {
    const label = q.detailLabel?.trim() || null;
    return {
      ...q,
      id: i + 1,
      questionId: q.sourceQuestionId ?? i + 1,
      bankId: draft.bankType === "Practice" ? 10 : 20,
      versionNumber: q.sourceVersionNumber ?? 1,
      supersedesVersionId: q.supersedesVersionId ?? null,
      reviewStatus: "Draft",
      eligibilityStatus: "Unvalidated",
      originKind: q.originKind ?? "Manual",
      contentJobId: q.contentJobId ?? null,
      sourceDocumentName: q.sourceDocumentName ?? null,
      sourceSegmentSnippet: q.sourceSegmentSnippet ?? null,
      detailLabel: label,
      options: q.options.map((o, n) => ({ ...o, id: n + 1 })),
      contentHash: null,
      sealedAt: null,
      createdByUserId: 0,
      createdByName: "",
      reviewedByUserId: null,
      reviewedByName: null,
      reviewNotes: null,
      updatedAt: "",
      linterIssues: [],
    };
  });
  if (draft.kind === "question")
    return { entryKind: "question", id: "form-preview", item: questions[0] };
  const source =
    draft.source?.entryKind === "questionSet" ? draft.source.set : null;
  return {
    entryKind: "questionSet",
    id: "form-preview",
    set: {
      id: 0,
      questionSetId: source?.questionSetId ?? 0,
      bankId: draft.bankType === "Practice" ? 10 : 20,
      bankType: draft.bankType,
      versionNumber: source?.versionNumber ?? 1,
      supersedesVersionId: source?.id ?? null,
      title: draft.title,
      skillAreaId: areaId(draft.skillCode, lookups),
      skillCode: draft.skillCode as "Reading" | "Listening",
      targetCefr: questions[0]?.targetCefr ?? draft.defaultCefr ?? null,
      reviewStatus: "Draft",
      eligibilityStatus: "Unvalidated",
      originKind: source?.originKind ?? "Manual",
      contentJobId: source?.contentJobId ?? null,
      sourceDocumentName: source?.sourceDocumentName ?? null,
      sourceSegmentSnippet: source?.sourceSegmentSnippet ?? null,
      stimulus: {
        id: 0,
        stimulusId: 0,
        versionNumber: 1,
        kind: draft.skillCode as "Reading" | "Listening",
        title: draft.useSetTitle ? draft.title : draft.stimulusTitle,
        text: draft.text,
        transcript: draft.transcript,
        wordCount:
          draft.skillCode === "Reading" && draft.text.trim()
            ? draft.text.trim().split(/\s+/).length
            : null,
        audioStorageKey: draft.audio?.storageKey ?? draft.audio?.name ?? null,
        audioUrl: draft.audio?.url ?? null,
        durationSeconds: draft.audio?.durationSeconds ?? null,
        allowedPlays: draft.skillCode === "Listening" ? draft.allowedPlays : 0,
        targetCefr: draft.defaultCefr,
        reviewStatus: "Draft",
        sourceSegmentRef: source?.sourceSegmentSnippet ?? null,
      },
      questions,
      contentHash: null,
      sealedAt: null,
      createdByUserId: 0,
      createdByName: "",
      reviewedByUserId: null,
      reviewedByName: null,
      reviewNotes: null,
      updatedAt: "",
      linterIssues: [],
    },
  };
}
