import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Modal } from "@/components/ui";
import type { MonitoringQueue } from "@/features/admin/api/systemMonitoringApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import {
  QUEUE_ICONS,
  STATUS_META,
  Skeleton,
  StatusLabel,
  failureLabel,
  formatAge,
  formatWhen,
  needsAttention,
} from "./monitoringUi";

function useQueueText() {
  const { t, i18n } = useTranslation("admin");
  const statusLabel = (queue: MonitoringQueue) =>
    t(`monitoring.status.${queue.status}`);
  const subline = (queue: MonitoringQueue) => {
    if (queue.status === "Off") return t("monitoring.reasons.workersOff");
    if (needsAttention(queue.status) && queue.reason)
      return t(`monitoring.reasons.${queue.reason}`, {
        count: queue.attention,
        age: formatAge(queue.oldestWaitingSeconds),
      });
    if (queue.key === "googleCalendar")
      return t("monitoring.queues.googleCalendar.connected", {
        count: queue.waiting,
      });
    return t(`monitoring.queues.${queue.key}.short`);
  };
  /** Calendar counts connections, not waiting jobs; every other row counts work still to do. */
  const waiting = (queue: MonitoringQueue) =>
    queue.key === "googleCalendar"
      ? "—"
      : queue.waiting.toLocaleString(i18n.language);
  /** Queues that keep no 24-hour completion/failure counts show "—" rather than a zero that looks measured. */
  const completed = (queue: MonitoringQueue) =>
    queue.key === "sessionCleanup" ||
    queue.key === "googleCalendar" ||
    queue.key === "pronunciation"
      ? "—"
      : queue.completed24h.toLocaleString(i18n.language);
  const failed = (queue: MonitoringQueue) =>
    queue.key === "sessionCleanup" || queue.key === "pronunciation"
      ? "—"
      : queue.failed24h.toLocaleString(i18n.language);
  return { t, i18n, statusLabel, subline, waiting, completed, failed };
}

/**
 * Every background queue in one table, worst first, so the eye lands on the row that needs work.
 * A row opens what the queue does, its thresholds and what to do next.
 */
export function QueueList({
  queues: allQueues,
  collapseOff,
  selectedKey: controlledKey,
  onSelectedKeyChange,
}: {
  queues: MonitoringQueue[] | undefined;
  /** Fold queues whose worker is off on this server into one row, so the ones that run stay in view. */
  collapseOff?: boolean;
  /** Optional external selection hook to jump into one queue's detail dialog. */
  selectedKey?: string | null;
  onSelectedKeyChange?: (key: string | null) => void;
}) {
  const { t, i18n, statusLabel, subline, waiting, completed, failed } =
    useQueueText();
  const [internalKey, setInternalKey] = useState<string | null>(null);
  const openKey = controlledKey !== undefined ? controlledKey : internalKey;
  const setOpenKey = (next: string | null) => {
    setInternalKey(next);
    onSelectedKeyChange?.(next);
  };
  const [showOff, setShowOff] = useState(false);
  const open = allQueues?.find((q) => q.key === openKey) ?? null;
  const offCount = allQueues?.filter((q) => q.status === "Off").length ?? 0;
  const queues =
    collapseOff && !showOff && offCount > 1
      ? allQueues?.filter((q) => q.status !== "Off")
      : allQueues;
  const offToggle =
    collapseOff && offCount > 1 ? (
      <button
        type="button"
        onClick={() => setShowOff((value) => !value)}
        aria-expanded={showOff}
        className="flex w-full items-center gap-3 border-t border-line px-4 py-3 text-left text-sm text-ink-muted hover:bg-slate-50 sm:px-5"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
          <STATUS_META.Off.icon size={17} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          {t("monitoring.queuesOff", { count: offCount })}
        </span>
        <span className="shrink-0 text-xs font-medium text-brand-700">
          {showOff ? t("monitoring.hideOff") : t("monitoring.showOff")}
        </span>
      </button>
    ) : null;

  if (!queues)
    return (
      <ul aria-busy="true" className="divide-y divide-line">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
            <Skeleton className="size-9 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className={cn("h-3", i % 2 ? "w-1/3" : "w-2/5")} />
              <Skeleton className={cn("h-3", i % 2 ? "w-1/2" : "w-1/4")} />
            </div>
            <Skeleton className="h-3 w-16" />
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <div className="hidden md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{t("monitoring.queuesTitle")}</caption>
          <thead>
            <tr className="border-y border-line bg-slate-50/60 text-left text-xs font-medium text-ink-subtle">
              <th scope="col" className="px-5 py-2.5 font-medium">
                {t("monitoring.columns.queue")}
              </th>
              <th
                scope="col"
                className="w-24 px-3 py-2.5 text-right font-medium"
              >
                {t("monitoring.columns.completed")}
              </th>
              <th
                scope="col"
                className="w-24 px-3 py-2.5 text-right font-medium"
              >
                {t("monitoring.columns.waiting")}
              </th>
              <th
                scope="col"
                className="w-24 px-3 py-2.5 text-right font-medium"
              >
                {t("monitoring.columns.failed")}
              </th>
              <th
                scope="col"
                className="w-28 px-3 py-2.5 text-right font-medium"
              >
                {t("monitoring.columns.oldest")}
              </th>
              <th scope="col" className="w-36 py-2.5 pl-3 pr-5 font-medium">
                {t("monitoring.columns.status")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {queues.map((queue) => {
              const Icon = QUEUE_ICONS[queue.key];
              const attention = needsAttention(queue.status);
              return (
                <tr
                  key={queue.key}
                  className="group cursor-pointer hover:bg-slate-50"
                  onClick={() => setOpenKey(queue.key)}
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-xl",
                          attention
                            ? cn(
                                STATUS_META[queue.status].soft,
                                STATUS_META[queue.status].text,
                              )
                            : "bg-slate-100 text-ink-muted",
                        )}
                      >
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <button
                          type="button"
                          className="text-left font-medium text-ink focus-visible:underline focus-visible:outline-none"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenKey(queue.key);
                          }}
                        >
                          {t(`monitoring.queues.${queue.key}.name`)}
                        </button>
                        <p
                          className={cn(
                            "mt-0.5 truncate text-xs",
                            attention
                              ? STATUS_META[queue.status].text
                              : "text-ink-subtle",
                          )}
                        >
                          {subline(queue)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-brand-700 font-medium">
                    {completed(queue)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink">
                    {waiting(queue)}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-3 text-right tabular-nums",
                      queue.failed24h > 0
                        ? "font-medium text-red-700"
                        : "text-ink",
                    )}
                  >
                    {failed(queue)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink-muted">
                    {formatAge(queue.oldestWaitingSeconds)}
                  </td>
                  <td className="py-3 pl-3 pr-5">
                    <div className="flex items-center justify-between gap-2">
                      <StatusLabel
                        status={queue.status}
                        label={statusLabel(queue)}
                      />
                      <ChevronRight
                        size={16}
                        aria-hidden="true"
                        className="text-ink-subtle opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {offToggle}
      </div>

      <ul className="divide-y divide-line border-t border-line md:hidden">
        {queues.map((queue) => {
          const Icon = QUEUE_ICONS[queue.key];
          const attention = needsAttention(queue.status);
          return (
            <li key={queue.key}>
              <button
                type="button"
                onClick={() => setOpenKey(queue.key)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50"
              >
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-xl",
                    attention
                      ? cn(
                          STATUS_META[queue.status].soft,
                          STATUS_META[queue.status].text,
                        )
                      : "bg-slate-100 text-ink-muted",
                  )}
                >
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">
                    {t(`monitoring.queues.${queue.key}.name`)}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-xs",
                      attention
                        ? STATUS_META[queue.status].text
                        : "text-ink-subtle",
                    )}
                  >
                    {subline(queue)}
                  </span>
                </span>
                <StatusLabel status={queue.status} label={statusLabel(queue)} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="md:hidden">{offToggle}</div>

      <Modal
        open={open !== null}
        onClose={() => setOpenKey(null)}
        title={open ? t(`monitoring.queues.${open.key}.name`) : ""}
        description={
          open ? t(`monitoring.queues.${open.key}.description`) : undefined
        }
      >
        {open && <QueueDetail queue={open} language={i18n.language} />}
      </Modal>
    </>
  );
}

function QueueDetail({
  queue,
  language,
}: {
  queue: MonitoringQueue;
  language: string;
}) {
  const { t, statusLabel, subline, waiting, completed, failed } =
    useQueueText();
  const meta = STATUS_META[queue.status];
  const Icon = meta.icon;
  const rows: { label: string; value: string; tone?: string }[] = [
    {
      label:
        queue.key === "googleCalendar"
          ? t("monitoring.detail.connections")
          : t("monitoring.columns.waiting"),
      value:
        queue.key === "googleCalendar"
          ? queue.waiting.toLocaleString(language)
          : waiting(queue),
    },
    {
      label: t("monitoring.detail.oldest"),
      value: formatAge(queue.oldestWaitingSeconds),
    },
    {
      label: t("monitoring.detail.failed"),
      value: failed(queue),
      tone: queue.failed24h > 0 ? "text-red-700" : undefined,
    },
    {
      label: t("monitoring.detail.completed"),
      value: completed(queue),
    },
  ];
  if (queue.lastFailureKind && queue.lastFailureAt)
    rows.push({
      label: t("monitoring.detail.lastFailure"),
      value: `${failureLabel(queue.lastFailureKind)} · ${formatWhen(queue.lastFailureAt, language)}`,
    });

  return (
    <div className="space-y-5">
      <div
        className={cn(
          "flex gap-3 rounded-2xl border p-4",
          meta.soft,
          meta.ring,
        )}
      >
        <Icon
          size={18}
          aria-hidden="true"
          className={cn("mt-0.5 shrink-0", meta.text)}
        />
        <div className="min-w-0">
          <p className={cn("text-sm font-medium", meta.text)}>
            {statusLabel(queue)}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">{subline(queue)}</p>
        </div>
      </div>
      <dl className="divide-y divide-line rounded-2xl border border-line">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-4 px-4 py-2.5"
          >
            <dt className="text-sm text-ink-muted">{row.label}</dt>
            <dd
              className={cn(
                "text-right text-sm font-medium tabular-nums text-ink",
                row.tone,
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="space-y-3 text-sm">
        <div>
          <h3 className="font-medium text-ink">
            {t("monitoring.detail.threshold")}
          </h3>
          <p className="mt-1 text-pretty text-ink-muted">
            {t(`monitoring.queues.${queue.key}.threshold`)}
          </p>
        </div>
        <div>
          <h3 className="font-medium text-ink">
            {t("monitoring.detail.action")}
          </h3>
          <p className="mt-1 text-pretty text-ink-muted">
            {queue.status === "Off"
              ? t("monitoring.detail.offAction")
              : t(`monitoring.queues.${queue.key}.action`)}
          </p>
        </div>
      </div>
    </div>
  );
}
