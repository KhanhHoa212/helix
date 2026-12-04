import type {
  CatalogEntryDto,
  CatalogQuestionVersionDto,
  CatalogReviewStatus,
} from "../types/catalog";

export type CatalogApprovalStatus = "Draft" | "Approved";
// Preserve legacy transport/history values; approval and archival are separate UI concepts.
export function catalogApprovalStatus(
  status: CatalogReviewStatus,
): CatalogApprovalStatus | null {
  return status === "Retired"
    ? null
    : status === "Approved"
      ? "Approved"
      : "Draft";
}
export const isCatalogDraft = (status: CatalogReviewStatus) =>
  catalogApprovalStatus(status) === "Draft";
export const isMutableCatalogDraft = (
  record: Pick<CatalogQuestionVersionDto, "reviewStatus" | "sealedAt">,
) => record.reviewStatus === "Draft" && !record.sealedAt;
export const catalogRecord = (entry: CatalogEntryDto) =>
  entry.entryKind === "question" ? entry.item : entry.set;

/** Computes whole-number approval percentage capped at 99% until every item is approved. */
export function computeCatalogApprovalPercent(
  approved: number,
  total: number,
): number {
  if (total <= 0) return 0;
  if (approved >= total) return 100;
  return Math.min(99, Math.floor((approved / total) * 100));
}
