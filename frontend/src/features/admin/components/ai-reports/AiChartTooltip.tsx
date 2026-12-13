import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";

interface TooltipEntry {
  name?: string | number;
  value?: string | number | ReadonlyArray<string | number>;
  color?: string;
  payload?: { date?: string; tokens?: number };
}

/** Theme-aware chart tooltip (recharts' default has an inline white background). */
export default function AiChartTooltip({
  active,
  payload,
  totalLabel,
  hideZero = false,
  format = formatNumber,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipEntry>;
  totalLabel?: string;
  hideZero?: boolean;
  format?: (value: number) => string;
}) {
  const date = payload?.[0]?.payload?.date;
  if (!active || !payload || !date) return null;
  const entries = payload.filter(
    (entry) => !hideZero || Number(entry.value) > 0,
  );
  return (
    <div className="min-w-40 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1.5 mt-0 font-semibold text-ink">{formatDate(date)}</p>
      <ul className="m-0 list-none space-y-1 p-0">
        {entries.map((entry) => (
          <li
            key={String(entry.name)}
            className="flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ background: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-ink">
              {format(Number(entry.value))}
            </span>
          </li>
        ))}
        {totalLabel ? (
          <li className="flex items-center justify-between gap-4 border-t border-line pt-1">
            <span className="text-ink-muted">{totalLabel}</span>
            <span className="font-semibold tabular-nums text-ink">
              {format(payload[0]?.payload?.tokens ?? 0)}
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
