interface ClassNavigatorNoticeInput {
  selectedClassId: number | null;
  pageNumber: number;
  page: { pageNumber: number; items: readonly { id: number }[] } | null;
  loading: boolean;
  failed: boolean;
}

export type ClassNavigatorNotice =
  | "checking"
  | "outside"
  | "unavailable"
  | null;

/** Compare the URL selection only with the currently displayed directory page. */
export function getClassNavigatorNotice({
  selectedClassId,
  pageNumber,
  page,
  loading,
  failed,
}: ClassNavigatorNoticeInput): ClassNavigatorNotice {
  if (!Number.isSafeInteger(selectedClassId) || (selectedClassId ?? 0) <= 0)
    return null;
  if (loading) return "checking";
  // A failed request is not proof that the class is outside the current scope.
  if (failed) return "unavailable";
  if (!page || page.pageNumber !== pageNumber) return "checking";
  return page.items.some((item) => item.id === selectedClassId)
    ? null
    : "outside";
}
