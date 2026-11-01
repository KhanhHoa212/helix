import { getLocale } from "./config";

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(getLocale(), options).format(value);
}

/** Pass a ratio (0.85), not a percentage (85). No changes to stored precision. */
export function formatPercent(
  value: number,
  maximumFractionDigits = 0,
): string {
  return formatNumber(value, { style: "percent", maximumFractionDigits });
}

/** For an existing percentage (e.g. a returned grade of 90.25), retain its digits. */
export function formatPercentageValue(
  value: number,
  maximumFractionDigits = 20,
): string {
  return `${formatNumber(value, { maximumFractionDigits })}%`;
}
