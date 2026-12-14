/**
 * The Learning Hub opens its history drawer with `?history=1`. A past set opened from the drawer carries `from=history`, so
 * going back from it opens the drawer again.
 */
export const HISTORY_PARAM = "history";

export const HUB_HISTORY_PATH = `/student/learning?${HISTORY_PARAM}=1`;

export const historySessionPath = (sessionId: number) =>
  `/student/self-study?session=${sessionId}&from=${HISTORY_PARAM}`;

export const isFromHistory = (params: URLSearchParams) =>
  params.get("from") === HISTORY_PARAM;
