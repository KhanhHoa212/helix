/** Presentation helpers for real monitoring counts; never synthesize observations. */
export function percentage(
  numerator: number,
  denominator: number,
): number | null {
  return denominator > 0
    ? Math.round((numerator / denominator) * 1000) / 10
    : null;
}
export function dateLabel(
  date: string,
  short = false,
  locale = "en-GB",
): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: short ? "short" : "long",
    ...(short ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** Calendar dates are already Vietnam-local; retain the year in range summaries. */
export function dateRangeLabels(from: string, to: string, locale = "en-GB") {
  const label = (value: string, year: boolean) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      ...(year ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  return {
    from: label(from, from.slice(0, 4) !== to.slice(0, 4)),
    to: label(to, true),
  };
}
