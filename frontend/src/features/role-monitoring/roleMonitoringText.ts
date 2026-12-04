import {
  formatAge,
  formatWhen,
  tr,
} from "@/features/admin/components/monitoring/monitoringUi";
import type { RoleMonitoringItem } from "@/features/role-monitoring/api/roleMonitoringApi";
import {
  REASON_COUNT,
  type RoleItemConfig,
} from "@/features/role-monitoring/roleMonitoringConfig";

const CALENDAR_REASONS = new Set([
  "notConfigured",
  "notConnected",
  "reconnect",
  "syncError",
  "syncLate",
]);

/** A time line next to these would contradict the sentence (an old sync under "not connected", a job time while it is off). */
export const NO_TIME_REASONS = new Set([
  "workersOff",
  "notConfigured",
  "notConnected",
]);

export const text = (key: string, options?: Record<string, unknown>) =>
  tr(`admin:taskMonitoring.${key}`, options);

function secondsBetween(earlier: string, later: string) {
  return Math.max(
    0,
    Math.round(
      (new Date(later).getTime() - new Date(earlier).getTime()) / 1000,
    ),
  );
}

/** The values every sentence of an item may use: its counts, and its time both as an age and as a clock time. */
export function sentenceValues(
  item: RoleMonitoringItem,
  checkedAt: string,
  language: string,
) {
  return {
    waiting: item.waiting,
    attention: item.attention,
    failed: item.failed,
    done: item.done,
    stuck: item.stuck,
    age: item.at ? formatAge(secondsBetween(item.at, checkedAt)) : "—",
    when: item.at ? formatWhen(item.at, language) : "—",
  };
}

/** One sentence that says why the item has its status, or what "fine" means for it. */
export function itemSentence(
  item: RoleMonitoringItem,
  config: RoleItemConfig,
  checkedAt: string,
  language: string,
) {
  const values = sentenceValues(item, checkedAt, language);
  if (item.reason === "workersOff") return text("workersOff");
  if (item.reason && CALENDAR_REASONS.has(item.reason))
    return text(`items.googleCalendar.reasons.${item.reason}`, values);
  if (item.reason) {
    const field = REASON_COUNT[item.reason];
    return text(`items.${config.copy}.reasons.${item.reason}`, {
      ...values,
      count: field ? item[field] : 0,
    });
  }
  return text(`items.${config.copy}.healthy`, values);
}
