import {
  Archive,
  BrainCircuit,
  ChartColumn,
  ClipboardCheck,
  DatabaseZap,
  Eraser,
  HeartPulse,
  Sparkles,
  Tags,
  type LucideIcon,
} from "lucide-react";
import type {
  MonitoringAi,
  MonitoringWorker,
  MonitoringWorkerKey,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { Panel } from "./MonitoringBlocks";
import {
  QUEUE_ICONS,
  STATUS_META,
  Skeleton,
  StatusLabel,
  bySeverity,
  formatAge,
  formatWhen,
  needsAttention,
  tr,
} from "./monitoringUi";

const panelCls = "";
const text = (key: string, options?: Record<string, unknown>) =>
  tr(`admin:${key}`, options);

const WORKER_ICONS: Record<MonitoringWorkerKey, LucideIcon> = {
  ...QUEUE_ICONS,
  attendanceFinalization: ClipboardCheck,
  assistantRetention: Eraser,
  auditArchive: Archive,
  selfStudyAi: Sparkles,
  selfStudyBankWarmer: DatabaseZap,
  aiUsage: ChartColumn,
  exerciseTopics: Tags,
};

/** Seconds between two ISO times, so "3 seconds ago" is measured against the server's own clock. */
function secondsBetween(earlier: string, later: string) {
  return Math.max(
    0,
    Math.round(
      (new Date(later).getTime() - new Date(earlier).getTime()) / 1000,
    ),
  );
}

export function workerName(key: MonitoringWorkerKey) {
  return text(`monitoring.workers.names.${key}`);
}

/** Why a worker needs a look, in one sentence; null while it is fine. */
export function workerReason(worker: MonitoringWorker) {
  if (worker.reason === "stopped")
    return worker.stoppedWith
      ? text("monitoring.workers.reasons.stoppedWith", {
          type: worker.stoppedWith,
        })
      : text("monitoring.workers.reasons.stopped");
  if (worker.reason === "silent")
    return text("monitoring.workers.reasons.silent", {
      age: formatAge(worker.silentAfterSeconds),
    });
  if (worker.reason === "failing")
    return text("monitoring.workers.reasons.failing", {
      count: worker.consecutiveFailures,
    });
  return null;
}

/** The sentence under Gemini's status. */
export function aiReason(ai: MonitoringAi) {
  const traffic = ai.traffic;
  switch (ai.reason) {
    case "down":
      return text("monitoring.ai.reasons.down", {
        count: traffic.consecutiveFailures,
      });
    case "auth":
      return text("monitoring.ai.reasons.auth");
    case "quota":
      return text("monitoring.ai.reasons.quota", {
        count: traffic.quotaLimited,
        minutes: traffic.windowMinutes,
      });
    case "failing":
      return text("monitoring.ai.reasons.failing", {
        count: traffic.failures,
        minutes: traffic.windowMinutes,
      });
    case "noCalls":
      return text("monitoring.ai.reasons.noCalls");
    case "notConfigured":
      return text("monitoring.ai.reasons.notConfigured");
    default:
      return text("monitoring.ai.reasons.healthy", {
        minutes: traffic.windowMinutes,
      });
  }
}

/**
 * Every background worker of the server that answered: is its task alive, when did it last finish a round,
 * and does it keep failing. Workers this server does not run fold into one line at the bottom.
 */
export function WorkersPanel({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation("admin");
  const running = data
    ? [...data.workers].filter((w) => w.status !== "Off").sort(bySeverity)
    : [];
  const off = data ? data.workers.filter((w) => w.status === "Off") : [];

  return (
    <Panel
      flush
      className={cn(panelCls, className)}
      title={
        <span className="inline-flex items-center gap-2">
          <HeartPulse size={17} aria-hidden="true" className="text-brand-700" />
          {t("monitoring.workers.title")}
        </span>
      }
      description={t("monitoring.workers.description")}
    >
      {!data ? (
        <div aria-busy="true" className="space-y-3 px-4 sm:px-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {running.map((worker) => {
              // A worker a newer server reports before this page knows it still gets an icon, never a blank page.
              const Icon = WORKER_ICONS[worker.key] ?? HeartPulse;
              const reason = workerReason(worker);
              const lastLoop = worker.lastLoopAt
                ? t("monitoring.workers.lastLoop", {
                    age: formatAge(
                      secondsBetween(worker.lastLoopAt, data.checkedAt),
                    ),
                  })
                : t("monitoring.workers.noLoopYet");
              return (
                <li
                  key={worker.key}
                  className="flex items-center gap-3 px-4 py-3 sm:px-5"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-50 text-ink-muted">
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">
                      {workerName(worker.key)}
                    </p>
                    <p
                      className={cn(
                        "truncate text-xs",
                        reason
                          ? STATUS_META[worker.status].text
                          : "text-ink-subtle",
                      )}
                    >
                      {reason ?? lastLoop}
                    </p>
                  </div>
                  <div className="hidden shrink-0 text-right text-xs text-ink-subtle sm:block">
                    {worker.intervalSeconds !== null
                      ? t("monitoring.workers.every", {
                          age: formatAge(worker.intervalSeconds),
                        })
                      : t("monitoring.workers.onDemand")}
                    {worker.lastFailureAt && worker.lastFailureType && (
                      <span className="block">
                        {t("monitoring.workers.lastFailure", {
                          type: worker.lastFailureType,
                          when: formatWhen(worker.lastFailureAt, i18n.language),
                        })}
                      </span>
                    )}
                  </div>
                  <StatusLabel
                    status={worker.status}
                    label={t(`monitoring.status.${worker.status}`)}
                    className="w-24 shrink-0 justify-end"
                  />
                </li>
              );
            })}
          </ul>
          {running.length === 0 && (
            <p className="px-4 pb-2 text-sm text-ink-muted sm:px-5">
              {t("monitoring.workers.noneRunning")}
            </p>
          )}
          {off.length > 0 && (
            <p className="mt-2 px-4 text-xs text-ink-subtle sm:px-5">
              {t("monitoring.workers.offList", {
                count: off.length,
                names: off.map((w) => workerName(w.key)).join(", "),
              })}
            </p>
          )}
          <p className="mt-2 px-4 text-xs text-ink-subtle sm:px-5">
            {t("monitoring.workers.threshold")}
          </p>
        </>
      )}
    </Panel>
  );
}

/** Gemini as this server sees it: calls of the last hour, what went wrong, and which models answered. */
export function GeminiPanel({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation("admin");
  const ai = data?.ai;
  const traffic = ai?.traffic;
  const number = (value: number) => value.toLocaleString(i18n.language);
  const kinds = traffic
    ? ([
        ["quota", traffic.quotaLimited],
        ["auth", traffic.authFailures],
        ["unavailable", traffic.unavailable],
        ["timeout", traffic.timeouts],
        ["rejected", traffic.rejected],
      ] as const)
    : [];

  return (
    <Panel
      className={cn(panelCls, className)}
      title={
        <span className="inline-flex items-center gap-2">
          <BrainCircuit
            size={17}
            aria-hidden="true"
            className="text-brand-700"
          />
          {t("monitoring.ai.title")}
        </span>
      }
      description={t("monitoring.ai.description", {
        minutes: traffic?.windowMinutes ?? 60,
      })}
      action={
        ai ? (
          <StatusLabel
            status={ai.status}
            label={t(`monitoring.status.${ai.status}`)}
            className="text-sm"
          />
        ) : undefined
      }
    >
      {!ai || !traffic ? (
        <div aria-busy="true" className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-5 w-3/4" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <p
            className={cn(
              "text-sm",
              needsAttention(ai.status)
                ? STATUS_META[ai.status].text
                : "text-ink-muted",
            )}
          >
            {aiReason(ai)}
          </p>
          {needsAttention(ai.status) &&
            (ai.reason === "down" ||
              ai.reason === "auth" ||
              ai.reason === "quota" ||
              ai.reason === "failing") && (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-ink-muted">
                {t(`monitoring.ai.actions.${ai.reason}`)}
              </p>
            )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <p className="text-xs text-ink-muted">
                {t("monitoring.ai.calls")}
              </p>
              <p className="text-lg font-semibold tabular-nums text-ink">
                {number(traffic.calls)}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">
                {t("monitoring.ai.failures")}
              </p>
              <p
                className={cn(
                  "text-lg font-semibold tabular-nums",
                  traffic.failures > 0 ? "text-red-700" : "text-ink",
                )}
              >
                {number(traffic.failures)}
              </p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">
                {t("monitoring.ai.average")}
              </p>
              <p className="text-lg font-semibold tabular-nums text-ink">
                {traffic.averageMs !== null
                  ? `${number(traffic.averageMs)} ms`
                  : "—"}
              </p>
            </div>
          </div>

          {traffic.failures > 0 && (
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
              {kinds
                .filter(([, count]) => count > 0)
                .map(([kind, count]) => (
                  <div key={kind} className="contents">
                    <dt className="text-ink-muted">
                      {t(`monitoring.ai.kinds.${kind}`)}
                    </dt>
                    <dd className="text-right font-medium tabular-nums text-ink">
                      {number(count)}
                    </dd>
                  </div>
                ))}
            </dl>
          )}

          {traffic.models.length > 0 && (
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("monitoring.ai.models")}
              </p>
              <ul className="mt-1.5 space-y-1">
                {traffic.models.map((model) => (
                  <li
                    key={model.model}
                    className="flex items-baseline justify-between gap-3 text-sm"
                  >
                    <code className="min-w-0 truncate text-ink">
                      {model.model}
                    </code>
                    <span className="shrink-0 tabular-nums text-ink-muted">
                      {t("monitoring.ai.modelCalls", {
                        count: model.calls,
                        failed: model.failures,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-ink-subtle">
            {t("monitoring.ai.sinceStart", {
              calls: number(traffic.callsSinceStart),
              failures: number(traffic.failuresSinceStart),
            })}
            {traffic.lastSuccessAt &&
              ` · ${t("monitoring.ai.lastSuccess", { when: formatWhen(traffic.lastSuccessAt, i18n.language) })}`}
            {traffic.lastFailureAt &&
              traffic.lastFailureKind &&
              ` · ${t("monitoring.ai.lastFailure", {
                kind: t(`monitoring.ai.kinds.${traffic.lastFailureKind}`),
                when: formatWhen(traffic.lastFailureAt, i18n.language),
              })}`}
          </p>
          <p className="text-xs text-ink-subtle">
            {t("monitoring.ai.threshold")}
          </p>
        </div>
      )}
    </Panel>
  );
}
