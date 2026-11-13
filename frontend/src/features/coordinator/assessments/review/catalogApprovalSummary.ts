import type { CatalogQualityCheck } from "../api/catalogApi";
import type { QuestionLinterIssueDto } from "../types/catalog";

/** Blocked items never count as clean or as approvable warnings. */
export function summarizeCatalogApprovalIssues(
  items: readonly (readonly QuestionLinterIssueDto[])[],
) {
  let clean = 0;
  let warnings = 0;
  let blocked = 0;
  for (const issues of items) {
    if (issues.some((issue) => issue.severity === "blocker")) blocked += 1;
    else if (issues.some((issue) => issue.severity === "warning"))
      warnings += 1;
    else clean += 1;
  }
  return { total: items.length, clean, warnings, blocked };
}

/** A missing or interrupted AI check is not evidence of a content defect. */
export function catalogReviewStatus(
  issues: readonly QuestionLinterIssueDto[],
  check: CatalogQualityCheck | undefined,
  requireCheck: boolean,
): "blocked" | "pending" | "failed" | "ready" {
  if (issues.some((issue) => issue.severity === "blocker")) return "blocked";
  if (!requireCheck || check?.executionStatus === "Succeeded") return "ready";
  return check?.executionStatus === "Failed" ? "failed" : "pending";
}
