import { approvedCatalogEligibility } from "../catalogWorkflowPolicy";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import { catalogApi, type CatalogQualityCheck } from "./catalogApi";
import type { catalogPreviewStore } from "../preview/catalogPreviewStore";
import type { CatalogEntryDto } from "../types/catalog";

type Adapter = Pick<
  typeof catalogPreviewStore,
  | "getDraftSuccessor"
  | "saveQuestionDraft"
  | "saveQuestionSetDraft"
  | "updateQuestionDetailLabel"
  | "fastApproveBatch"
  | "deleteEntry"
  | "deleteEntriesBatch"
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
    deleteEntry: async (bank, id) => {
      await catalogApi.deleteEntry(bank, find(id));
    },
    archiveEntry: async (bank, id) => {
      await catalogApi.deleteEntry(bank, find(id));
    },
    deleteEntriesBatch: async (bank, ids) => {
      let deletedCount = 0;
      for (const id of new Set(ids)) {
        await catalogApi.deleteEntry(bank, find(id));
        deletedCount++;
      }
      return { deletedCount };
    },
    fastApproveBatch: async (payload) => {
      let approvedCount = 0;
      const failures: Array<{ entryId: string; code: string }> = [];
      for (const id of new Set(payload.entryIds)) {
        try {
          const entry = find(id);
          if (current(entry).reviewStatus !== "Draft") continue;
          const report =
            getChecks()[id] ?? (await catalogApi.check(payload.bankType, id));
          if (report.executionStatus !== "Succeeded")
            throw new ApiError({
              message: "The check did not finish.",
              code: report.errorCode ?? "CATALOG_CHECK_FAILED",
            });
          if (report.findings.some((f) => f.severity === "blocker"))
            throw new ApiError({
              message: "Resolve the blocking findings.",
              code: "CATALOG_REVIEW_BLOCKED",
            });
          if (
            payload.onlyZeroWarningItems &&
            report.findings.some((f) => f.severity === "warning")
          )
            throw new ApiError({
              message: "Review the warnings before approving this content.",
              code: "CATALOG_REVIEW_NOTE_REQUIRED",
            });
          await catalogApi.approve(
            payload.bankType,
            entry,
            report,
            payload.reviewComment,
          );
          approvedCount++;
        } catch (error) {
          failures.push({
            entryId: id,
            code: normalizeApiError(error).code || "DEFAULT",
          });
        }
      }
      return {
        approvedCount,
        skippedCount: payload.entryIds.length - approvedCount,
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
