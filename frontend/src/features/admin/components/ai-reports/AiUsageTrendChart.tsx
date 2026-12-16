import { useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Segmented } from "@/features/admin/components/monitoring/MonitoringBlocks";
import type {
  AiUsageDailyPoint,
  AiUsageErrorDay,
} from "@/features/admin/types/aiReports";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";
import AiChartTooltip from "./AiChartTooltip";
import { errorCodeColor, errorCodeLabel } from "./errorCodes";
import { AXIS_TICK, CHART, formatCompact, type LooseT } from "./reportShared";

type View = "operations" | "tokens" | "errors";

const errorKey = (code: string) => `err:${code}`;

/**
 * Daily trend with a view switch (operations, tokens, and failures per error code when `errors` is given).
 * Passing `onSelectDay` makes a click on a day select it. The accessible table sits behind a disclosure.
 */
export default function AiUsageTrendChart({
  daily,
  errors,
  selectedDay = null,
  onSelectDay,
}: {
  daily: AiUsageDailyPoint[];
  errors?: { codes: string[]; days: AiUsageErrorDay[] };
  selectedDay?: string | null;
  onSelectDay?: (date: string) => void;
}) {
  const { t } = useTranslation("admin");
  const tr = t as unknown as LooseT;
  const [view, setView] = useState<View>("operations");
  const data = useMemo(() => {
    const byDay = new Map(errors?.days.map((day) => [day.date, day.byCode]));
    return daily.map((day) => {
      const row: Record<string, string | number> = {
        ...day,
        label: formatDate(day.date, "DD/MM"),
      };
      for (const code of errors?.codes ?? [])
        row[errorKey(code)] =
          byDay.get(day.date)?.find((item) => item.errorCode === code)?.count ??
          0;
      return row;
    });
  }, [daily, errors]);

  const hasActivity = daily.some((row) => row.operations + row.failed > 0);
  if (!hasActivity)
    return (
      <p className="m-0 px-5 py-8 text-center text-sm text-ink-muted">
        {t("aiReports.trend.noActivity")}
      </p>
    );

  const activeView: View = view === "errors" && !errors ? "operations" : view;
  const hasTokens = daily.some((row) => row.tokens > 0);
  const hasErrors = daily.some((row) => row.failed > 0);
  const emptyMessage =
    activeView === "tokens" && !hasTokens
      ? t("aiReports.trend.noTokens")
      : activeView === "errors" && !hasErrors
        ? t("aiReports.trend.noErrors")
        : null;
  const selectedLabel = selectedDay
    ? data.find((row) => row.date === selectedDay)?.label
    : undefined;
  const chartLabel =
    activeView === "tokens"
      ? t("aiReports.trend.tokensChartLabel")
      : activeView === "errors"
        ? t("aiReports.trend.errorsChartLabel")
        : t("aiReports.trend.chartLabel");
  const options: { value: View; label: string }[] = [
    { value: "operations", label: t("aiReports.trend.operations") },
    { value: "tokens", label: t("aiReports.trend.tokens") },
    ...(errors
      ? [{ value: "errors" as const, label: t("aiReports.trend.errors") }]
      : []),
  ];

  const handleClick = (state: {
    activeTooltipIndex?: number | string | null;
  }) => {
    if (!onSelectDay || state?.activeTooltipIndex == null) return;
    const index = Number(state.activeTooltipIndex);
    if (!Number.isInteger(index)) return;
    const date = data[index]?.date;
    if (typeof date === "string") onSelectDay(date);
  };

  return (
    <div className="px-5 pb-4 pt-5">
      <div className="mb-3">
        <Segmented
          value={activeView}
          options={options}
          onChange={setView}
          label={t("aiReports.trend.view")}
        />
      </div>
      {emptyMessage ? (
        <p className="m-0 px-5 py-8 text-center text-sm text-ink-muted">
          {emptyMessage}
        </p>
      ) : (
        <div
          className="h-72 [&_:focus:not(:focus-visible)]:outline-none"
          role="img"
          aria-label={chartLabel}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              style={onSelectDay ? { cursor: "pointer" } : undefined}
              onClick={onSelectDay ? handleClick : undefined}
            >
              <CartesianGrid
                vertical={false}
                stroke={CHART.grid}
                strokeDasharray="3 4"
              />
              {selectedLabel ? (
                <ReferenceArea
                  x1={selectedLabel}
                  x2={selectedLabel}
                  fill={CHART.selected}
                  fillOpacity={1}
                  ifOverflow="visible"
                />
              ) : null}
              <XAxis
                dataKey="label"
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value: number) =>
                  activeView === "tokens"
                    ? formatCompact(value)
                    : formatNumber(value)
                }
              />
              <Tooltip
                cursor={{ fill: CHART.cursor }}
                content={
                  <AiChartTooltip
                    hideZero={activeView === "errors"}
                    totalLabel={
                      activeView === "tokens"
                        ? t("aiReports.trend.totalTokens")
                        : undefined
                    }
                    format={
                      activeView === "tokens" ? formatCompact : formatNumber
                    }
                  />
                }
              />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              {activeView === "operations" ? (
                <>
                  <Bar
                    dataKey="operations"
                    name={t("aiReports.trend.operations")}
                    fill={CHART.brand}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={22}
                  />
                  <Line
                    dataKey="failed"
                    name={t("aiReports.trend.failed")}
                    type="monotone"
                    stroke={CHART.danger}
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={false}
                  />
                </>
              ) : null}
              {activeView === "tokens" ? (
                <>
                  <Bar
                    dataKey="inputTokens"
                    stackId="tokens"
                    name={t("aiReports.stats.inputTokens")}
                    fill={CHART.input}
                    maxBarSize={22}
                  />
                  <Bar
                    dataKey="outputTokens"
                    stackId="tokens"
                    name={t("aiReports.stats.outputTokens")}
                    fill={CHART.output}
                    maxBarSize={22}
                  />
                  <Bar
                    dataKey="thinkingTokens"
                    stackId="tokens"
                    name={t("aiReports.stats.thinkingTokens")}
                    fill={CHART.thinking}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={22}
                  />
                </>
              ) : null}
              {activeView === "errors"
                ? errors?.codes.map((code) => (
                    <Bar
                      key={code}
                      dataKey={errorKey(code)}
                      stackId="errors"
                      name={errorCodeLabel(code, tr)}
                      fill={errorCodeColor(code)}
                      maxBarSize={22}
                    />
                  ))
                : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-brand-800">
          {t("aiReports.trend.showTable")}
        </summary>
        <div className="mt-3 max-h-72 overflow-auto rounded-md border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-surface-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-bold">
                  {t("aiReports.trend.date")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("aiReports.trend.operations")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("aiReports.trend.failed")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("aiReports.stats.inputTokens")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("aiReports.stats.outputTokens")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("aiReports.stats.thinkingTokens")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-bold">
                  {t("aiReports.trend.totalTokens")}
                </th>
                {onSelectDay ? (
                  <th scope="col" className="px-3 py-2 text-right font-bold">
                    <span className="sr-only">
                      {t("aiReports.trend.viewDayErrors")}
                    </span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {daily.map((row) => (
                <tr key={row.date} className="border-t border-line">
                  <th scope="row" className="px-3 py-1.5 font-medium">
                    {formatDate(row.date)}
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatNumber(row.operations)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatNumber(row.failed)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatCompact(row.inputTokens)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatCompact(row.outputTokens)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatCompact(row.thinkingTokens)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatCompact(row.tokens)}
                  </td>
                  {onSelectDay ? (
                    <td className="px-3 py-1.5 text-right">
                      {row.failed > 0 ? (
                        <button
                          type="button"
                          aria-pressed={selectedDay === row.date}
                          onClick={() => onSelectDay(row.date)}
                          className={
                            selectedDay === row.date
                              ? "rounded-md border border-brand-600 bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800"
                              : "rounded-md border border-line px-2 py-0.5 text-xs font-semibold text-brand-800 hover:bg-brand-50"
                          }
                        >
                          {t("aiReports.trend.viewDayErrors")}
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
