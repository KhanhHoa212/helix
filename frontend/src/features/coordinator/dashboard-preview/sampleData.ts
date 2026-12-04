/** Shared helpers of the coordinator monitoring numbers. */
export function percentage(
  numerator: number,
  denominator: number,
): number | null {
  return denominator > 0
    ? Math.round((numerator / denominator) * 1000) / 10
    : null;
}

/** Vietnam-local date only, matching session API dates without browser timezone drift. */
export function vietnamDate(now = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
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
