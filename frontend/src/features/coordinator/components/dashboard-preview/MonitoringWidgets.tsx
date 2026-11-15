import {
  comparisonRows,
  percentage,
  sampleSupport,
  type SampleClass,
} from "@/features/coordinator/dashboard-preview/sampleData";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { ChevronRight } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Percent, PreviewPanel, type InspectSample } from "./PreviewPrimitives";
export function HealthWidget({
  classes,
  weeks,
  inspect,
}: {
  classes: SampleClass[];
  weeks: number;
  inspect: InspectSample;
}) {
  const { t } = useTranslation();

  const rows = [...classes].sort(
    (a, b) => (a.health ?? Infinity) - (b.health ?? Infinity),
  );
  return (
    <PreviewPanel
      title={t("monitoring:healthTitle")}
      description={t("monitoring:healthHelp")}
    >
      <div className="space-y-1">
        {rows.slice(0, 5).map((item) => {
          const aggregate = comparisonRows([item], "Class", weeks)[0];
          return (
            <button
              key={item.id}
              type="button"
              onClick={(event) =>
                inspect(
                  {
                    title: {
                      key: "monitoring:healthNamed",
                      values: { name: item.name },
                    },
                    description: {
                      key: "monitoring:healthEvidence",
                    },
                    facts: [
                      {
                        label: {
                          key: "monitoring:healthScore",
                        },
                        value:
                          item.health === null
                            ? {
                                key: "monitoring:notEnoughEvidence",
                              }
                            : {
                                key: "monitoring:healthOutOf100",
                                values: { count: item.health },
                              },
                      },
                      {
                        label: {
                          key: "monitoring:attendance",
                        },
                        value:
                          aggregate.attendance === null
                            ? { key: "monitoring:unknown" }
                            : {
                                key: "monitoring:ofRecorded",
                                values: { percent: aggregate.attendance },
                              },
                      },
                      {
                        label: {
                          key: "monitoring:submission",
                        },
                        value:
                          aggregate.completion === null
                            ? { key: "monitoring:unknown" }
                            : {
                                key: "monitoring:ofDue",
                                values: { percent: aggregate.completion },
                              },
                      },
                      {
                        label: {
                          key: "monitoring:latestQueue",
                        },
                        value: {
                          key: "monitoring:awaitingCount",
                          values: { count: aggregate.grading },
                        },
                      },
                      {
                        label: {
                          key: "monitoring:evidenceCoverage",
                        },
                        value:
                          aggregate.coverage === null
                            ? { key: "monitoring:unknown" }
                            : {
                                key: "monitoring:attendanceRecorded",
                                values: { percent: aggregate.coverage },
                              },
                      },
                    ],
                    note: {
                      key: "monitoring:healthLimit",
                    },
                  },
                  event.currentTarget,
                )
              }
              className="flex w-full items-center gap-3 rounded-xl py-3 text-left hover:bg-brand-50 focus-visible:outline-brand-600"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-sm font-bold tabular-nums text-brand-800">
                {item.health ?? "—"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-brand-950">
                  {item.name}
                </p>
                <p className="mt-1 text-[10px] text-ink-subtle">
                  {t("monitoring:attendance")}
                  <Percent value={aggregate.attendance} /> ·
                  {t("monitoring:submitted")}{" "}
                  <Percent value={aggregate.completion} />
                </p>
              </div>
              <ChevronRight size={14} className="text-ink-subtle" />
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-ink-subtle">
        {t("monitoring:sampleClassSummary", {
          shown: Math.min(rows.length, 5),
          total: rows.length,
          unknown: rows.filter((item) => item.health === null).length,
        })}
      </p>
    </PreviewPanel>
  );
}
export function SupportWidget({
  classes,
  inspect,
}: {
  classes: SampleClass[];
  inspect: InspectSample;
}) {
  const { t } = useTranslation();

  const support = sampleSupport.filter((student) =>
    classes.some((item) => item.id === student.classId),
  );
  const risk = [
    {
      key: "supported" as const,
      label: t("monitoring:noFlag"),
      color: "#237a47",
    },
    { key: "watch" as const, label: t("monitoring:watch"), color: "#d18b00" },
    {
      key: "priority" as const,
      label: t("monitoring:priority"),
      color: "#b93632",
    },
    {
      key: "unknown" as const,
      label: t("monitoring:unknown"),
      color: "#c4d5df",
    },
  ].map((item) => ({
    ...item,
    value: classes.reduce((sum, cls) => sum + cls.risk[item.key], 0),
  }));
  const total = risk.reduce((sum, item) => sum + item.value, 0);
  return (
    <PreviewPanel
      title={t("monitoring:supportTitle")}
      description={t("monitoring:supportHelp")}
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_200px] gap-6">
        <div className="divide-y divide-line/70">
          {support.length ? (
            support.map((student) => (
              <button
                key={student.name}
                type="button"
                className="block w-full rounded-lg py-3 text-left focus-visible:outline-brand-600"
                onClick={(event) =>
                  inspect(
                    {
                      title: student.name,
                      description: {
                        key: "monitoring:fictionalLearner",
                        values: {
                          name:
                            classes.find((item) => item.id === student.classId)
                              ?.name ?? "",
                        },
                      },
                      facts: [
                        {
                          label: {
                            key: "monitoring:supportLabel",
                          },
                          value: {
                            key: `monitoring:tier.${student.level}` as const,
                          },
                        },
                        {
                          label: {
                            key: "monitoring:reason",
                          },
                          value: {
                            key: student.reason,
                          },
                        },
                        {
                          label: {
                            key: "monitoring:evidence",
                          },
                          value: {
                            key: student.evidence,
                          },
                        },
                      ],
                      note: {
                        key: "monitoring:supportLimit",
                      },
                    },
                    event.currentTarget,
                  )
                }
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-brand-950">
                    {student.name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-1 text-[10px] font-semibold ${student.level === "Priority" ? "bg-[var(--red-100)] text-[var(--red-700)]" : student.level === "Unknown" ? "bg-brand-50 text-ink-muted" : "bg-[var(--yellow-100)] text-[var(--yellow-800)]"}`}
                  >
                    {t(`monitoring:tier.${student.level}`)}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
                  {t(student.reason)}
                </p>
                <span className="mt-1 inline-block text-[10px] font-semibold text-brand-700">
                  {t("monitoring:reviewEvidence")}
                </span>
              </button>
            ))
          ) : (
            <p className="py-6 text-sm text-ink-muted">
              {t("monitoring:noNamedCases")}
            </p>
          )}
        </div>
        <div className="border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <div className="relative h-36">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart accessibilityLayer>
                <Pie
                  data={risk}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={43}
                  outerRadius={62}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {risk.map((item) => (
                    <Cell key={item.key} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value, name) => [
                    typeof value === "number" ? formatNumber(value) : value,
                    t("monitoring:sampleTooltip", { name: String(name) }),
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <strong className="text-xl font-bold text-brand-950">
                {formatNumber(total)}
              </strong>
              <span className="text-[10px] text-ink-subtle">
                {t("monitoring:sampleLearners")}
              </span>
            </div>
          </div>
          <dl className="space-y-2 text-xs">
            {risk.map((item) => (
              <div key={item.key} className="flex justify-between">
                <dt className="flex items-center gap-2 text-ink-muted">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: item.color }}
                  />
                  {item.label}
                </dt>
                <dd className="font-semibold tabular-nums text-brand-950">
                  {item.value}{" "}
                  <span className="font-normal text-ink-subtle">
                    (<Percent value={percentage(item.value, total)} />)
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </PreviewPanel>
  );
}
