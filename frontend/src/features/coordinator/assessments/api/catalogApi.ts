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

async function withAudioUrl(bank: CatalogBankType, data: CatalogEntryDto) {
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
async function getEntry(bank: CatalogBankType, id: string) {
  const { data } = await client.get<CatalogEntryDto>(
    `${base}/${bank}/entries/${encodeURIComponent(id)}`,
  );
  return withAudioUrl(bank, data);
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
async function checkBatch(
  bank: CatalogBankType,
  entryIds: string[],
  signal?: AbortSignal,
): Promise<Record<string, CatalogQualityCheck>> {
  if (entryIds.length === 0) return {};
  if (entryIds.length === 1) {
    const id = entryIds[0];
    return { [id]: await check(bank, id, signal) };
  }
  try {
    return (
      await client.post<Record<string, CatalogQualityCheck>>(
        `${base}/${bank}/entries/checks-batch`,
        { entryIds },
        { signal },
      )
    ).data;
  } catch (error) {
    if (normalizeApiError(error).status !== 404) throw error;
    return Object.fromEntries(
      await Promise.all(
        entryIds.map(
          async (id) => [id, await check(bank, id, signal)] as const,
        ),
      ),
    );
  }
}
async function approve(
  bank: CatalogBankType,
  entry: CatalogEntryDto,
  report?: CatalogQualityCheck,
  note = "",
  skipAiCheck = false,
) {
  await client.post<SavedVersion>(
    `${base}/${bank}/entries/${encodeURIComponent(entry.id)}/approve`,
    {
      expectedUpdatedAt: record(entry).updatedAt,
      qualityCheckId: report?.id ?? 0,
      reviewComment: note,
      skipAiCheck,
    },
  );
  return getEntry(bank, entry.id);
}
/** The server approves at most this many entries in one request. */
export const MAX_APPROVE_BATCH = 20;
export interface CatalogApprovalRequest {
  entry: CatalogEntryDto;
  report?: CatalogQualityCheck;
  note?: string;
  skipAiCheck?: boolean;
}
/** What happened to one requested entry: the approved entry as stored, or the error code that left it as it was. */
export type CatalogApprovalOutcome =
  | { entryId: string; entry: CatalogEntryDto; errorCode?: undefined }
  | {
      entryId: string;
      entry?: undefined;
      errorCode: string;
      /** What blocks it, when the code is CATALOG_REVIEW_BLOCKED. */
      blockers?: CatalogApprovalBlocker[];
    };
/** A finding that blocks an approval: a finding code and its evidence, such as the copy it duplicates. */
export interface CatalogApprovalBlocker {
  code: string;
  evidence?: string | null;
}
interface ApprovalOutcomeDto {
  entryId: string;
  entry: CatalogEntryDto | null;
  errorCode: string | null;
  blockers?: CatalogApprovalBlocker[] | null;
}
async function approveOneByOne(
  bank: CatalogBankType,
  items: CatalogApprovalRequest[],
): Promise<CatalogApprovalOutcome[]> {
  const outcomes: CatalogApprovalOutcome[] = [];
  for (const { entry, report, note, skipAiCheck } of items) {
    try {
      outcomes.push({
        entryId: entry.id,
        entry: await approve(bank, entry, report, note, Boolean(skipAiCheck)),
      });
    } catch (error) {
      outcomes.push({
        entryId: entry.id,
        errorCode: normalizeApiError(error).code || "DEFAULT",
      });
    }
  }
  return outcomes;
}
/**
 * Approves several drafts with one request per {@link MAX_APPROVE_BATCH} (one lock, one transaction and one read-back on
 * the server) instead of an approval and a reload each. An entry the server refuses comes back with its error code and
 * the others are still approved. If a group request itself fails (an older server, a network error), that group falls
 * back to one approval per entry, which reports exactly which entry is the problem.
 */
async function approveBatch(
  bank: CatalogBankType,
  items: CatalogApprovalRequest[],
): Promise<CatalogApprovalOutcome[]> {
  // Even one entry goes through the batch endpoint: only it says what blocks an approval.
  if (items.length === 0) return [];
  const outcomes: CatalogApprovalOutcome[] = [];
  for (let i = 0; i < items.length; i += MAX_APPROVE_BATCH) {
    const group = items.slice(i, i + MAX_APPROVE_BATCH);
    try {
      const { data } = await client.post<ApprovalOutcomeDto[]>(
        `${base}/${bank}/entries/approve-batch`,
        {
          items: group.map(({ entry, report, note, skipAiCheck }) => ({
            entryId: entry.id,
            expectedUpdatedAt: record(entry).updatedAt,
            qualityCheckId: report?.id ?? 0,
            reviewComment: note ?? "",
            skipAiCheck: Boolean(skipAiCheck),
          })),
        },
      );
      const byId = new Map(data.map((outcome) => [outcome.entryId, outcome]));
      for (const { entry } of group) {
        const outcome = byId.get(entry.id);
        if (outcome?.entry) {
          outcomes.push({
            entryId: entry.id,
            entry: await withAudioUrl(bank, outcome.entry),
          });
        } else {
          outcomes.push({
            entryId: entry.id,
            errorCode: outcome?.errorCode || "DEFAULT",
            blockers: outcome?.blockers ?? undefined,
          });
        }
      }
    } catch {
      outcomes.push(...(await approveOneByOne(bank, group)));
    }
  }
  return outcomes;
}
async function finishSave(
  bank: CatalogBankType,
  saved: SavedVersion,
  options?: SaveOptions,
) {
  let entry = await getEntry(bank, saved.entryId);
  if (options?.fastApprove) {
    try {
      entry = await approve(
        bank,
        entry,
        undefined,
        options.reviewNotes ?? "",
        true,
      );
    } catch {
      // The draft is already durable. Never turn an unsuccessful approval into an Approved toast.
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
            skillCode:
              filters.viewMode === "skill" ? filters.skillCode : undefined,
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
  checkBatch,
  approve,
  approveBatch,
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
  updateQuestionDetailLabel: async (
    bank: CatalogBankType,
    questionId: number,
    detailLabel: string | null,
  ) =>
    (
      await client.put<{
        questionId: number;
        detailLabel: string | null;
        updatedAt: string;
      }>(`${base}/${bank}/questions/${questionId}/detail-label`, {
        detailLabel,
      })
    ).data,
  /** Closes the open self-study reports of one question version; returns how many were open. */
  resolveStudentReports: async (
    bank: CatalogBankType,
    questionVersionId: number,
  ) =>
    (
      await client.post<{ resolved: number }>(
        `${base}/${bank}/questions/${questionVersionId}/student-reports/resolve`,
      )
    ).data.resolved,
  deleteEntry: async (bank: CatalogBankType, entry: CatalogEntryDto) => {
    await client.delete(
      `${base}/${bank}/entries/${encodeURIComponent(entry.id)}`,
      {
        data: { expectedUpdatedAt: record(entry).updatedAt },
      },
    );
  },
  deleteEntriesBatch: async (
    bank: CatalogBankType,
    entries: CatalogEntryDto[],
  ): Promise<{ deletedCount: number }> => {
    if (entries.length === 0) return { deletedCount: 0 };
    if (entries.length === 1) {
      await catalogApi.deleteEntry(bank, entries[0]);
      return { deletedCount: 1 };
    }
    let deletedCount = 0;
    const chunkSize = 200;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const group = entries.slice(i, i + chunkSize);
      try {
        const { data } = await client.post<{ deletedCount: number }>(
          `${base}/${bank}/entries/delete-batch`,
          {
            items: group.map((entry) => ({
              entryId: entry.id,
              expectedUpdatedAt: record(entry).updatedAt,
            })),
          },
        );
        deletedCount += data.deletedCount;
      } catch (error) {
        if (normalizeApiError(error).status !== 404) throw error;
        for (const entry of group) {
          await catalogApi.deleteEntry(bank, entry);
          deletedCount++;
        }
      }
    }
    return { deletedCount };
  },
  deleteAllDrafts: async (
    bank: CatalogBankType,
    skillCode?: string | null,
  ): Promise<{ deletedCount: number }> => {
    const { data } = await client.post<{ deletedCount: number }>(
      `${base}/${bank}/drafts/delete-all`,
      { skillCode: skillCode || null },
    );
    return data;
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
