/** One stop of today's route: what it is, where it sits in the plan, and where it sits on the route drawn today. */
export interface RouteEntry<T> {
  item: T;
  /** Its place in the plan: what opens it, and what the Hub keeps selected. */
  planIndex: number;
  /** Its place on today's route, counted from 1: the number the student sees. */
  position: number;
}

/**
 * Today's route as the student really walked it: the stops already done first, then the ones still open, each group in the plan's
 * order. The done part is always one unbroken stretch from the start, and the first open stop is the plan's next step, so a route never
 * shows a later stop done after an earlier one left open. Only the drawing changes: the plan keeps its order, and what counts as done
 * does not depend on it (any stop may be done first).
 */
export function routeOrder<T extends { done: boolean }>(
  items: readonly T[],
): RouteEntry<T>[] {
  const indexed = items.map((item, planIndex) => ({ item, planIndex }));
  return [
    ...indexed.filter((entry) => entry.item.done),
    ...indexed.filter((entry) => !entry.item.done),
  ].map((entry, at) => ({ ...entry, position: at + 1 }));
}
