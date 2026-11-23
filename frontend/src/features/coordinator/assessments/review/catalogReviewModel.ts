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
