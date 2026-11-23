/** Calendar progress reaches today's stops, but never tomorrow's.
 * Compare Vietnam date keys rather than lesson status or the browser timezone.
 */
export function voyageProgress(dates: readonly string[], today: string) {
  const reached = dates.map(
    (date) =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      date <= today,
  );
  const runs: [number, number][] = [];
  let start = -1;
  let lastIndex = -1;
  for (let index = 0; index <= dates.length; index++) {
    if (reached[index]) {
      if (start < 0) start = index;
      if (lastIndex < 0 || dates[index] >= dates[lastIndex]) lastIndex = index;
    } else if (start >= 0) {
      if (index - start >= 2) runs.push([start, index - 1]);
      start = -1;
    }
  }
  return { runs, lastIndex };
}
