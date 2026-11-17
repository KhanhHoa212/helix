import type { DocumentIntakeMode } from "../catalogWorkflowPolicy";
import type { PagedResponse } from "@/shared/types/api";
import client from "@/shared/api/client";
import type {
  CatalogBankType,
  CatalogEntryDto,
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  CatalogSkillCode,
  CefrBand,
} from "../types/catalog";

export interface CatalogDocumentSource {
  id: number;
  name: string;
  size: number;
  extractionStatus: string;
  warnings: string[];
  segments: Array<{
    id: number;
    pageNumber: number | null;
    location: string;
    text: string;
  }>;
}
export interface CatalogCompletionNote {
  questionIndex: number;
  filledFields: Array<"answer" | "explanation" | "cefr">;
  sourceKeyDisagrees: boolean;
  aiAnswerKeys?: string[] | null;
  rationale?: string | null;
}

export interface CatalogDocumentProposal {
  proposal: {
    id: string;
    entryKind: "question" | "questionSet";
    question: CatalogQuestionDraftPayload | null;
    set: CatalogQuestionSetDraftPayload | null;
    references: Array<{ segmentId: number; quote: string }>;
    warnings: string[];
    completion?: CatalogCompletionNote[] | null;
  };
  savedEntryId: string | null;
  discarded?: boolean;
}
export interface CatalogDocumentSettings {
  autoClassify?: boolean;
  mode: DocumentIntakeMode;
  documentIds: number[];
  skills: CatalogSkillCode[];
  levels: CefrBand[];
  count: number;
  instruction: string;
  acknowledgePartialSources: boolean;
  idempotencyKey: string;
}
export interface CatalogDocumentJob {
  id: number;
  bankType: CatalogBankType;
  status:
    | "Queued"
    | "Processing"
    | "Review"
    | "Completed"
    | "Failed"
    | "Cancelled";
  errorCode: string | null;
  leaseUntil: string | null;
  settings: CatalogDocumentSettings;
  sources: CatalogDocumentSource[];
  manifest: {
    model: string;
    promptVersion: string;
    partial: boolean;
    processedSegments?: number;
    totalSegments?: number;
    completedBatches?: number;
    hasMoreSources?: boolean;
    aiCalls?: number;
    generatedProposals?: number;
    rejectedProposals?: number;
    rejectionReasons?: Record<string, number> | null;
    limitedByCount?: boolean;
    completionStatus?: "NotNeeded" | "Pending" | "Done" | "Failed";
    proposals: CatalogDocumentProposal[];
  };
}
const base = (bank: CatalogBankType) => `/QuestionCatalog/${bank}`;
export const catalogDocumentApi = {
  recent: async (bank: CatalogBankType) =>
    (
      await client.get<
        PagedResponse<{
          id: number;
          status: string;
          mode: string;
          updatedAt: string;
        }>
      >(`${base(bank)}/document-jobs`, {
        params: { pageNumber: 1, pageSize: 10 },
      })
    ).data,
  upload: async (bank: CatalogBankType, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return (
      await client.post<CatalogDocumentSource>(
        `${base(bank)}/documents`,
        form,
        { timeout: 60000 },
      )
    ).data;
  },
  start: async (bank: CatalogBankType, settings: CatalogDocumentSettings) =>
    (
      await client.post<CatalogDocumentJob>(
        `${base(bank)}/document-jobs`,
        settings,
      )
    ).data,
  get: async (bank: CatalogBankType, id: number) =>
    (await client.get<CatalogDocumentJob>(`${base(bank)}/document-jobs/${id}`))
      .data,
  run: async (
    bank: CatalogBankType,
    id: number,
    expectedCompletedBatches?: number,
    signal?: AbortSignal,
  ) =>
    (
      await client.post<CatalogDocumentJob>(
        `${base(bank)}/document-jobs/${id}/run`,
        undefined,
        { timeout: 220000, params: { expectedCompletedBatches }, signal },
      )
    ).data,
  complete: async (bank: CatalogBankType, id: number, signal?: AbortSignal) =>
    (
      await client.post<CatalogDocumentJob>(
        `${base(bank)}/document-jobs/${id}/complete`,
        undefined,
        { timeout: 220000, signal },
      )
    ).data,
  cancel: async (bank: CatalogBankType, id: number) => {
    await client.post(`${base(bank)}/document-jobs/${id}/cancel`);
  },
  discard: async (bank: CatalogBankType, id: number, proposalId: string) => {
    await client.delete(
      `${base(bank)}/document-jobs/${id}/proposals/${encodeURIComponent(proposalId)}`,
    );
  },
  save: async (
    bank: CatalogBankType,
    jobId: number,
    proposalId: string,
    payload:
      | { kind: "question"; value: CatalogQuestionDraftPayload }
      | { kind: "questionSet"; value: CatalogQuestionSetDraftPayload },
  ) =>
    (
      await client.post<CatalogEntryDto>(
        `${base(bank)}/document-jobs/${jobId}/proposals/${encodeURIComponent(proposalId)}/draft`,
        {
          question: payload.kind === "question" ? payload.value : null,
          set: payload.kind === "questionSet" ? payload.value : null,
        },
      )
    ).data,
  /**
   * Saves several proposals of one job in a single request (at most {@link MAX_SAVE_BATCH}). The server does it all or
   * nothing, so when this rejects, save the proposals one at a time to find the one that cannot be saved.
   */
  saveBatch: async (
    bank: CatalogBankType,
    jobId: number,
    items: Array<{ proposalId: string; payload: CatalogProposalPayload }>,
  ) =>
    (
      await client.post<CatalogProposalSaveResult[]>(
        `${base(bank)}/document-jobs/${jobId}/proposals/drafts`,
        {
          items: items.map(({ proposalId, payload }) => ({
            proposalId,
            question: payload.kind === "question" ? payload.value : null,
            set: payload.kind === "questionSet" ? payload.value : null,
          })),
        },
        { timeout: 120000 },
      )
    ).data,
};

export const MAX_SAVE_BATCH = 20;
export type CatalogProposalPayload =
  | { kind: "question"; value: CatalogQuestionDraftPayload }
  | { kind: "questionSet"; value: CatalogQuestionSetDraftPayload };
export interface CatalogProposalSaveResult {
  proposalId: string;
  entry: CatalogEntryDto;
}
