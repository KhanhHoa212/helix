import { Brain, Clock, Coins, Cpu, Send, Target, Users } from "lucide-react";
import type { AiUsageTotals } from "@/features/admin/types/aiReports";
import { formatNumber, formatPercent } from "@/shared/i18n/formatting";
import { formatCompact, type Kpi, type LooseT } from "./reportShared";

/** Headline tiles shared by the overview and the per-feature page. */
export function buildAiUsageKpis(
  totals: AiUsageTotals,
  previous: AiUsageTotals | null,
  t: LooseT,
): Kpi[] {
  const count = (value: number) => formatNumber(value);
  const seconds = (value: number) =>
    t("aiReports.stats.seconds", {
      value: formatNumber(value, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    });
  const empty = t("aiReports.stats.noValue");
  return [
    {
      key: "operations",
      label: t("aiReports.stats.operations"),
      icon: Cpu,
      value: count(totals.operations),
      current: totals.operations,
      previous: previous?.operations ?? null,
      good: null,
      format: count,
    },
    {
      key: "successRate",
      label: t("aiReports.stats.successRate"),
      icon: Target,
      value:
        totals.successRate === null ? empty : formatPercent(totals.successRate),
      current: totals.successRate,
      previous: previous?.successRate ?? null,
      good: "up",
      format: (value) =>
        t("aiReports.stats.points", {
          value: formatNumber(value * 100, { maximumFractionDigits: 1 }),
        }),
    },
    {
      key: "requests",
      label: t("aiReports.stats.requests"),
      icon: Send,
      value: count(totals.requests),
      current: totals.requests,
      previous: previous?.requests ?? null,
      good: null,
      format: count,
    },
    {
      key: "inputTokens",
      label: t("aiReports.stats.inputTokens"),
      icon: Coins,
      value: formatCompact(totals.inputTokens),
      current: totals.inputTokens,
      previous: previous?.inputTokens ?? null,
      good: null,
      format: formatCompact,
    },
    {
      key: "outputTokens",
      label: t("aiReports.stats.outputTokens"),
      icon: Coins,
      value: formatCompact(totals.outputTokens),
      current: totals.outputTokens,
      previous: previous?.outputTokens ?? null,
      good: null,
      format: formatCompact,
    },
    {
      key: "thinkingTokens",
      label: t("aiReports.stats.thinkingTokens"),
      icon: Brain,
      value: formatCompact(totals.thinkingTokens),
      current: totals.thinkingTokens,
      previous: previous?.thinkingTokens ?? null,
      good: null,
      format: formatCompact,
    },
    {
      key: "latency",
      label: t("aiReports.stats.averageLatency"),
      icon: Clock,
      value:
        totals.averageLatencySeconds === null
          ? empty
          : seconds(totals.averageLatencySeconds),
      current: totals.averageLatencySeconds,
      previous: previous?.averageLatencySeconds ?? null,
      good: "down",
      format: seconds,
    },
    {
      key: "users",
      label: t("aiReports.stats.users"),
      icon: Users,
      value: count(totals.distinctUsers),
      current: totals.distinctUsers,
      previous: previous?.distinctUsers ?? null,
      good: null,
      format: count,
    },
  ];
}
