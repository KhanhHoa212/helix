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
