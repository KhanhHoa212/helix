import { Link } from "react-router-dom";
import type { SystemMonitoring } from "@/features/admin/api/systemMonitoringApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import {
  STATUS_META,
  Skeleton,
  formatClock,
  needsAttention,
  tr,
} from "./monitoringUi";
import { workerName } from "./WorkerAndAiHealth";

/** The parts that need a look, worst first, in words the admin knows. */
export function attentionNames(data: SystemMonitoring) {
  const t = (key: string) => tr(`admin:${key}`);
  const names: { status: SystemMonitoring["overall"]; name: string }[] = [];
  if (needsAttention(data.database.status))
    names.push({ status: data.database.status, name: t("monitoring.database") });
  if (needsAttention(data.server.status))
    names.push({ status: data.server.status, name: t("monitoring.server.title") });
  for (const worker of data.workers)
    if (needsAttention(worker.status))
      names.push({ status: worker.status, name: workerName(worker.key) });
  if (needsAttention(data.ai.status))
    names.push({ status: data.ai.status, name: t("monitoring.ai.title") });
  for (const queue of data.queues)
    if (needsAttention(queue.status))
      names.push({ status: queue.status, name: t(`monitoring.queues.${queue.key}.name`) });
  if (needsAttention(data.security.status))
    names.push({ status: data.security.status, name: t("monitoring.security.title") });
  return names.sort((a, b) =>
    a.status === b.status ? 0 : a.status === "Critical" ? -1 : 1,
  );
}

/**
 * One sentence that answers "is everything fine?" before any number is read. Colour and icon follow the
 * worst part; the time beside it says how fresh the answer is.
 */
export function SystemStatusStrip({
  data,
  isFetching,
  isStale,
  link,
}: {
  data: SystemMonitoring | undefined;
  isFetching?: boolean;
  /** The last refresh failed and the strip still shows the previous answer. */
  isStale?: boolean;
  /** Overview: the strip leads to the monitoring page. */
  link?: boolean;
}) {
  const { t, i18n } = useTranslation("admin");

  if (!data)
    return (
      <div
        aria-busy="true"
        className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 sm:px-5"
      >
        <Skeleton className="size-9 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-3 w-1/4" />
        </div>
        <span className="sr-only" role="status">
          {t("monitoring.loading")}
        </span>
      </div>
    );

  const status = data.overall;
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  const names = attentionNames(data);
  const critical = names.filter((n) => n.status === "Critical").length;
  const warnings = names.length - critical;
  const headline =
    status === "Critical"
      ? warnings > 0
        ? t("monitoring.strip.criticalAndWarning", { count: critical, warnings })
        : t("monitoring.strip.critical", { count: critical })
      : status === "Warning"
        ? t("monitoring.strip.warning", { count: names.length })
        : status === "Healthy"
          ? t("monitoring.strip.healthy")
          : t("monitoring.strip.unknown");
  const detail =
    names.length > 0
      ? names.map((n) => n.name).join(", ")
      : data.database.latencyMs !== null && data.database.status !== "Critical"
        ? t("monitoring.strip.detail", {
            ms: data.database.latencyMs,
            people: data.people.activeUsers,
          })
        : t("monitoring.strip.databaseDown");

  const tone =
    status === "Critical"
      ? "border-red-200 bg-red-50"
      : status === "Warning"
        ? "border-amber-200 bg-amber-50"
        : "border-line bg-white";

  return (
    <section
      role={status === "Critical" ? "alert" : "status"}
      aria-label={t("monitoring.strip.label")}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border p-4 sm:px-5",
        tone,
      )}
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-xl",
          status === "Healthy" || status === "Off" || status === "Unknown"
            ? meta.soft
            : "bg-white/70",
          meta.text,
        )}
      >
        <Icon size={19} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p
          className={cn(
            "text-sm font-semibold",
            status === "Healthy" ? "text-ink" : meta.text,
          )}
        >
          {headline}
        </p>
        <p className="mt-0.5 truncate text-sm text-ink-muted" title={detail}>
          {detail}
        </p>
        {!data.workersEnabled && (
          <p className="mt-1 text-xs text-ink-subtle">
            {t("monitoring.strip.workersOff")}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <p
          className={cn(
            "flex items-center gap-2 text-xs tabular-nums",
            isStale ? "text-amber-700" : "text-ink-subtle",
          )}
        >
          <span className="relative flex size-2" aria-hidden="true">
            {isFetching && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
            )}
            <span
              className={cn(
                "relative inline-flex size-2 rounded-full",
                isStale ? "bg-amber-500" : "bg-emerald-500",
              )}
            />
          </span>
          {isStale
            ? t("monitoring.strip.stale", {
                time: formatClock(data.checkedAt, i18n.language),
              })
            : t("monitoring.strip.updated", {
                time: formatClock(data.checkedAt, i18n.language),
              })}
        </p>
        {link && (
          <Link
            to="/admin/monitoring"
            className="inline-flex h-9 items-center rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink hover:bg-slate-50"
          >
            {t("monitoring.strip.open")}
          </Link>
        )}
      </div>
    </section>
  );
}
