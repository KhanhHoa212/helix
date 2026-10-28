interface DeliveryPeriod {
  startDate?: string | null;
  endDate?: string | null;
}

interface ClassEditorPeriodInput {
  existing?: DeliveryPeriod | null;
  startDate: string;
  endDate: string;
  deliveryStarted: boolean;
  existingTimetable: boolean;
  // Only provide a parent period after its detail request has succeeded.
  parentPeriod?: DeliveryPeriod | null;
  messages?: ClassEditorPeriodMessages;
}

/** UI wording is injected; the default keeps this pure helper usable without i18n. */
export interface ClassEditorPeriodMessages {
  endLocked: string;
  order: string;
  parentDates: string;
  withinDates: (start: string, end: string) => string;
  both: string;
  replaceTimetable: string;
  missingBoth: string;
  missingStart: string;
  missingEnd: string;
  startedHint: string;
}

const defaultMessages: ClassEditorPeriodMessages = {
  endLocked:
    "After teaching starts, the end date can only be kept or extended.",
  order: "End date must be on or after start date.",
  parentDates: "Set the parent program's start and end dates first.",
  withinDates: (start, end) => `Class dates must be within ${start} – ${end}.`,
  both: "Both start and end dates are required.",
  replaceTimetable:
    "Use Settings → Review and replace timetable to change delivery dates.",
  missingBoth:
    "Teaching has started. Set the missing delivery dates within the parent program's period; existing sessions must remain inside this period.",
  missingStart:
    "Set the missing start date. The end date can only be kept or extended; existing sessions must remain inside this period.",
  missingEnd:
    "The start date is locked after teaching starts. Set the missing end date; existing sessions must remain inside this period.",
  startedHint:
    "Teaching has started: the start date is locked. Keep or extend the end date, then manage future sessions individually.",
};

export function getClassEditorPeriodState({
  existing,
  startDate,
  endDate,
  deliveryStarted,
  existingTimetable,
  parentPeriod,
  messages = defaultMessages,
}: ClassEditorPeriodInput) {
  const periodChanged =
    !existing ||
    startDate !== (existing.startDate || "") ||
    endDate !== (existing.endDate || "");
  const needsDates =
    !existing ||
    Boolean(existing.startDate || existing.endDate) ||
    periodChanged;
  const hasBothDates = Boolean(startDate && endDate);
  const parentStart = parentPeriod?.startDate;
  const parentEnd = parentPeriod?.endDate;

  const dateRangeError =
    deliveryStarted &&
    existing?.endDate &&
    (!endDate || endDate < existing.endDate)
      ? messages.endLocked
      : hasBothDates && endDate < startDate
        ? messages.order
        : periodChanged &&
            hasBothDates &&
            parentPeriod &&
            (!parentStart || !parentEnd)
          ? messages.parentDates
          : periodChanged &&
              hasBothDates &&
              parentStart &&
              parentEnd &&
              (startDate < parentStart || endDate > parentEnd)
            ? messages.withinDates(parentStart, parentEnd)
            : needsDates && Boolean(startDate || endDate) && !hasBothDates
              ? messages.both
              : null;

  let dateRangeHint: string | null = null;
  if (existingTimetable && !deliveryStarted) {
    dateRangeHint = messages.replaceTimetable;
  } else if (deliveryStarted) {
    if (!existing?.startDate && !existing?.endDate) {
      dateRangeHint = messages.missingBoth;
    } else if (!existing.startDate) {
      dateRangeHint = messages.missingStart;
    } else if (!existing.endDate) {
      dateRangeHint = messages.missingEnd;
    } else {
      dateRangeHint = messages.startedHint;
    }
  }

  return {
    periodChanged,
    needsDates,
    hasBothDates,
    dateRangeError,
    dateRangeHint,
  };
}
