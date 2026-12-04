import { useMemo } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AiUsageDailyPoint } from "@/features/admin/types/aiReports";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";
import { AXIS_TICK, CHART, formatCompact } from "./reportShared";

/** Daily operations (bars) and failed operations (line), with an accessible table behind a disclosure. */
export default function AiUsageTrendChart({
  daily,
}: {
  daily: AiUsageDailyPoint[];
}) {
  const { t } = useTranslation("admin");
  const data = useMemo(
    () =>
      daily.map((day) => ({
        ...day,
        label: formatDate(day.date, "DD/MM"),
      })),
    [daily],
  );
  const hasActivity = data.some((row) => row.operations + row.failed > 0);
  if (!hasActivity)
    return (
      <p className="m-0 px-5 py-8 text-center text-sm text-ink-muted">
        {t("aiReports.trend.noActivity")}
      </p>
    );

  return (
    <div className="px-5 pb-4 pt-5">
      <div
        className="h-72"
        role="img"
        aria-label={t("aiReports.trend.chartLabel")}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke={CHART.grid}
              strokeDasharray="3 4"
            />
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
              tickFormatter={(value: number) => formatNumber(value)}
            />
            <Tooltip
              cursor={{ fill: CHART.grid, opacity: 0.6 }}
              formatter={(value) => formatNumber(Number(value))}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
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
          </ComposedChart>
        </ResponsiveContainer>
      </div>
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
                  {t("aiReports.trend.tokens")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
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
                    {formatCompact(row.tokens)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
