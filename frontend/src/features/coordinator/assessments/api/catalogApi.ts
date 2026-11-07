import client from "@/shared/api/client";
import { normalizeApiError } from "@/shared/api/apiError";
import type { PagedResponse } from "@/shared/types/api";
import type { CatalogDirectoryFilters } from "../directory/catalogDirectoryModel";
import type { CatalogEditorLookups } from "../editor/catalogLookups";
import type {
  CatalogBankType,
  CatalogEntryDto,
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  CatalogTaxonomySummaryDto,
} from "../types/catalog";

const base = "/QuestionCatalog";
export const catalogBankFromParams = (
  params: URLSearchParams,
): CatalogBankType =>
  params.get("bank") === "Practice" ? "Practice" : "Placement";
export const catalogPreviewEnabled = (params: URLSearchParams) =>
  import.meta.env.DEV && params.get("preview") === "1";

export interface CatalogQualityFinding {
  code: string;
  severity: "blocker" | "warning";
  message: string;
  evidence?: string | null;
  field?: string | null;
}
export interface CatalogQualityCheck {
  id: number;
  contentFingerprint: string;
  executionStatus: "Pending" | "Running" | "Succeeded" | "Failed";
  findings: CatalogQualityFinding[];
  errorCode: string | null;
}
interface SavedVersion {
  entryId: string;
  versionId: number;
  updatedAt: string;
}
interface SaveOptions {
  fastApprove?: boolean;
  reviewNotes?: string;
}
const record = (entry: CatalogEntryDto) =>
  entry.entryKind === "question" ? entry.item : entry.set;

export function catalogErrorKey(error: unknown) {
  const normalized = normalizeApiError(error);
  return `assessments:live.errors.${normalized.code || (normalized.status === 403 ? "FORBIDDEN" : "DEFAULT")}`;
}

async function getEntry(bank: CatalogBankType, id: string) {
  const { data } = await client.get<CatalogEntryDto>(
    `${base}/${bank}/entries/${encodeURIComponent(id)}`,
  );
  if (data.entryKind === "questionSet" && data.set.stimulus.audioStorageKey) {
    const result = await client.get<{ url: string }>(
      `${base}/${bank}/assets/access`,
      {
        params: { storageKey: data.set.stimulus.audioStorageKey },
      },
    );
    data.set.stimulus.audioUrl = result.data.url;
  }
  return data;
}
async function check(bank: CatalogBankType, id: string, signal?: AbortSignal) {
  return (
    await client.post<CatalogQualityCheck>(
      `${base}/${bank}/entries/${encodeURIComponent(id)}/checks`,
      undefined,
      { signal },
    )
  ).data;
}
async function approve(
  bank: CatalogBankType,
  entry: CatalogEntryDto,
  report: CatalogQualityCheck,
  note = "",
) {
  await client.post<SavedVersion>(
    `${base}/${bank}/entries/${encodeURIComponent(entry.id)}/approve`,
    {
      expectedUpdatedAt: record(entry).updatedAt,
      qualityCheckId: report.id,
      reviewComment: note,
    },
  );
  return getEntry(bank, entry.id);
}
async function finishSave(
  bank: CatalogBankType,
  saved: SavedVersion,
  options?: SaveOptions,
) {
  let entry = await getEntry(bank, saved.entryId);
  if (options?.fastApprove) {
    try {
      const report = await check(bank, entry.id);
      if (
        report.executionStatus === "Succeeded" &&
        !report.findings.some((f) => f.severity === "blocker")
      )
        entry = await approve(bank, entry, report, options.reviewNotes);
    } catch {
      // The draft is already durable. Never turn an unsuccessful approval into an Approved toast.
      // The list exposes the saved draft and lets the Coordinator inspect/retry its check.
    }
  }
  return entry;
}

export const catalogApi = {
  initialize: async () => {
    await client.post(`${base}/initialize`);
  },
  getLookups: async (): Promise<CatalogEditorLookups> => ({
    ...(await client.get<CatalogEditorLookups>(`${base}/lookups`)).data,
    live: true,
  }),
  getSummary: async (bank: CatalogBankType) =>
    (await client.get<CatalogTaxonomySummaryDto>(`${base}/${bank}/summary`))
      .data,
  getDirectory: async (
    filters: CatalogDirectoryFilters,
    page: number,
    signal?: AbortSignal,
  ) =>
    (
      await client.get<PagedResponse<CatalogEntryDto>>(
        `${base}/${filters.bankType}/entries`,
        {
          signal,
          params: {
            pageNumber: page,
            pageSize: 20,
            search: filters.search || undefined,
            skillCode: ["skill", "group"].includes(filters.viewMode ?? "")
              ? filters.skillCode
              : undefined,
            groupKey:
              filters.viewMode === "group" ? filters.groupKey : undefined,
            cefr: filters.cefr === "All" ? undefined : filters.cefr,
            reviewStatus:
              filters.viewMode === "needsReview"
                ? "Draft"
                : filters.reviewStatus === "All"
                  ? undefined
                  : filters.reviewStatus,
            originKind:
              filters.originKind === "All" ? undefined : filters.originKind,
            format: filters.format,
            sort: filters.sort,
            uncategorized: filters.viewMode === "uncategorized" || undefined,
          },
        },
      )
    ).data,
  getEntry,
  getDraftSuccessor: async (bank: CatalogBankType, id: string) =>
    (
      await client.get<CatalogEntryDto | null>(
        `${base}/${bank}/entries/${encodeURIComponent(id)}/draft`,
      )
    ).data || null,
  check,
  approve,
  saveQuestionDraft: async (
    draft: CatalogQuestionDraftPayload,
    options?: SaveOptions,
  ) => {
    const saved = (
      await client.post<SavedVersion>(
        `${base}/${draft.bankType}/questions`,
        draft,
      )
    ).data;
    return finishSave(draft.bankType, saved, options);
  },
  saveQuestionSetDraft: async (
    draft: CatalogQuestionSetDraftPayload,
    options?: SaveOptions,
  ) => {
    const saved = (
      await client.post<SavedVersion>(`${base}/${draft.bankType}/sets`, draft)
    ).data;
    return finishSave(draft.bankType, saved, options);
  },
  deleteEntry: async (bank: CatalogBankType, entry: CatalogEntryDto) => {
    await client.delete(
      `${base}/${bank}/entries/${encodeURIComponent(entry.id)}`,
      {
        data: { expectedUpdatedAt: record(entry).updatedAt },
      },
    );
  },
  uploadAudio: async (bank: CatalogBankType, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return (
      await client.post<{ storageKey: string; url: string }>(
        `${base}/${bank}/assets/audio`,
        body,
      )
    ).data;
  },
};
