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
}

export function getClassEditorPeriodState({
  existing,
  startDate,
  endDate,
  deliveryStarted,
  existingTimetable,
  parentPeriod,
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
      ? "After teaching starts, the end date can only be kept or extended."
      : hasBothDates && endDate < startDate
        ? "End date must be on or after start date."
        : periodChanged &&
            hasBothDates &&
            parentPeriod &&
            (!parentStart || !parentEnd)
          ? "Set the parent program's start and end dates first."
          : periodChanged &&
              hasBothDates &&
              parentStart &&
              parentEnd &&
              (startDate < parentStart || endDate > parentEnd)
            ? `Class dates must be within ${parentStart} – ${parentEnd}.`
            : needsDates && Boolean(startDate || endDate) && !hasBothDates
              ? "Both start and end dates are required."
              : null;

  let dateRangeHint: string | null = null;
  if (existingTimetable && !deliveryStarted) {
    dateRangeHint =
      "Use Settings → Review and replace timetable to change delivery dates.";
  } else if (deliveryStarted) {
    if (!existing?.startDate && !existing?.endDate) {
      dateRangeHint =
        "Teaching has started. Set the missing delivery dates within the parent program's period; existing sessions must remain inside this period.";
    } else if (!existing.startDate) {
      dateRangeHint =
        "Set the missing start date. The end date can only be kept or extended; existing sessions must remain inside this period.";
    } else if (!existing.endDate) {
      dateRangeHint =
        "The start date is locked after teaching starts. Set the missing end date; existing sessions must remain inside this period.";
    } else {
      dateRangeHint =
        "Teaching has started: the start date is locked. Keep or extend the end date, then manage future sessions individually.";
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
