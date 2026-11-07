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
export interface CatalogDocumentProposal {
  proposal: {
    id: string;
    entryKind: "question" | "questionSet";
    question: CatalogQuestionDraftPayload | null;
    set: CatalogQuestionSetDraftPayload | null;
    references: Array<{ segmentId: number; quote: string }>;
    warnings: string[];
  };
  savedEntryId: string | null;
}
export interface CatalogDocumentSettings {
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
  run: async (bank: CatalogBankType, id: number) =>
    (
      await client.post<CatalogDocumentJob>(
        `${base(bank)}/document-jobs/${id}/run`,
        undefined,
        { timeout: 220000 },
      )
    ).data,
  cancel: async (bank: CatalogBankType, id: number) => {
    await client.post(`${base(bank)}/document-jobs/${id}/cancel`);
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
};
