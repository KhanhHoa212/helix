import { PAGE_SIZE_OPTIONS } from "@/shared/constants/pagination";

function positiveId(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}
function page(params: URLSearchParams): number {
  const n = positiveId(params.get("page"));
  return n && n <= 2147483647 ? n : 1;
}
function pageSize(params: URLSearchParams, fallback: number): number {
  const n = Number(params.get("pageSize"));
  return PAGE_SIZE_OPTIONS.includes(n) ? n : fallback;
}
/** URL values are UI state only; API enum values never depend on the language. */
export function readHopeStudentFilters(params: URLSearchParams) {
  const rawStatus = params.get("status");
  const status =
    rawStatus === "Placed" ||
    rawStatus === "Unassigned" ||
    rawStatus === "Moved"
      ? rawStatus
      : "All";
  const rawProgram = positiveId(params.get("programId"));
  const rawCourse = positiveId(params.get("courseId"));
  return {
    search: params.get("search") ?? "",
    status,
    programId: status === "Unassigned" ? undefined : rawProgram,
    courseId: status === "Unassigned" ? undefined : rawCourse,
    scopeConflict:
      status === "Unassigned" &&
      (params.has("programId") || params.has("courseId")),
    page: page(params),
    pageSize: pageSize(params, 10),
  };
}
export function readHopeProgramFilters(params: URLSearchParams) {
  const status = params.get("status");
  const enrollment = params.get("enrollment");
  const sort = params.get("sort");
  return {
    search: params.get("search") ?? "",
    // Hope School never sees Draft programs; the default ("All") is Active programs.
    // Old links with status=Active or status=Draft fall back to that default.
    status: status === "Completed" ? status : "All",
    enrollment:
      enrollment === "with-students" || enrollment === "without-students"
        ? enrollment
        : "all",
    sort:
      sort &&
      [
        "most-students",
        "most-classes",
        "start-date",
        "name-asc",
        "name-desc",
      ].includes(sort)
        ? sort
        : "start-date",
    page: page(params),
    pageSize: pageSize(params, 10),
  };
}
export function updateHopeFilters(
  current: URLSearchParams,
  patch: Record<string, string | null | undefined>,
  resetPage = true,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(patch)) {
    if (value == null || value === "") next.delete(key);
    else next.set(key, value);
  }
  if (patch.status === "Unassigned") {
    next.delete("programId");
    next.delete("courseId");
  }
  if (resetPage) next.delete("page");
  return next;
}
