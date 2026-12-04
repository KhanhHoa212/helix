import { approvedCatalogEligibility } from "../catalogWorkflowPolicy";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import { catalogApi, type CatalogQualityCheck } from "./catalogApi";
import type { catalogPreviewStore } from "../preview/catalogPreviewStore";
import type { CatalogEntryDto, FastApproveResultDto } from "../types/catalog";

type Adapter = Pick<
  typeof catalogPreviewStore,
  | "getDraftSuccessor"
  | "saveQuestionDraft"
  | "saveQuestionSetDraft"
  | "updateQuestionDetailLabel"
  | "resolveStudentReports"
  | "fastApproveBatch"
  | "deleteEntry"
  | "deleteEntriesBatch"
  | "deleteAllDrafts"
  | "archiveEntry"
  | "importStructuredDrafts"
>;
const current = (entry: CatalogEntryDto) =>
  entry.entryKind === "question" ? entry.item : entry.set;

export function createCatalogLiveAdapter(
  getEntries: () => CatalogEntryDto[],
  getChecks: () => Record<string, CatalogQualityCheck>,
): Adapter {
  const find = (id: string) => {
    const entry = getEntries().find((item) => item.id === id);
    if (!entry)
      throw new ApiError({
        message: "Reload the catalog before changing this entry.",
        code: "CATALOG_VERSION_CONFLICT",
      });
    return entry;
  };
  return {
    getDraftSuccessor: () => null,
    saveQuestionDraft: (draft, options) =>
      catalogApi.saveQuestionDraft(draft, options),
    saveQuestionSetDraft: (draft, options) =>
      catalogApi.saveQuestionSetDraft(draft, options),
    updateQuestionDetailLabel: (bank, questionId, detailLabel) =>
      catalogApi.updateQuestionDetailLabel(bank, questionId, detailLabel),
    resolveStudentReports: (bank, questionVersionId) =>
      catalogApi.resolveStudentReports(bank, questionVersionId),
    deleteEntry: async (bank, id) => {
      await catalogApi.deleteEntry(bank, find(id));
    },
    archiveEntry: async (bank, id) => {
      await catalogApi.deleteEntry(bank, find(id));
    },
    deleteEntriesBatch: async (bank, ids) => {
      const uniqueEntries = Array.from(new Set(ids)).map((id) => find(id));
      return catalogApi.deleteEntriesBatch(bank, uniqueEntries);
    },
    deleteAllDrafts: async (bank, skillCode) =>
      catalogApi.deleteAllDrafts(bank, skillCode),
    fastApproveBatch: async (payload) => {
      const uniqueIds = Array.from(new Set(payload.entryIds));
      const drafts: CatalogEntryDto[] = [];
      const failures: NonNullable<FastApproveResultDto["failures"]> = [];
      for (const id of uniqueIds) {
        try {
          const entry = find(id);
          if (current(entry).reviewStatus === "Draft") {
            drafts.push(entry);
          }
        } catch (error) {
          failures.push({
            entryId: id,
            code: normalizeApiError(error).code || "DEFAULT",
          });
        }
      }
      const outcomes = drafts.length
        ? await catalogApi.approveBatch(
            payload.bankType,
            drafts.map((entry) => ({
              entry,
              report: getChecks()[entry.id],
              note: payload.reviewComment ?? "",
              skipAiCheck: true,
            })),
          )
        : [];
      let approvedCount = 0;
      for (const outcome of outcomes) {
        if (outcome.entry) {
          approvedCount++;
        } else {
          failures.push({
            entryId: outcome.entryId,
            code: outcome.errorCode || "DEFAULT",
            blockers: outcome.blockers,
          });
        }
      }
      return {
        approvedCount,
        skippedCount: uniqueIds.length - approvedCount,
        sealedTimestampUtc: new Date().toISOString(),
        targetEligibility: approvedCatalogEligibility,
        failures,
      };
    },
    importStructuredDrafts: async () => {
      throw new ApiError({
        message: "Use the document workspace to extract questions.",
        code: "CATALOG_DOCUMENT_FLOW_REQUIRED",
      });
    },
  };
}
