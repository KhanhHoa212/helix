import type {
  ClassSetupIssue,
  ClassSetupIssueFilter,
  CoordinatorOverview,
} from "@/features/coordinator/types/dashboard";

/** Preview rows cannot supply totals for the full operational queue. */
export function setupCounts(
  counts: CoordinatorOverview["attentionCounts"] | undefined,
) {
  const values = counts && [
    counts.all,
    counts.mentor,
    counts.period,
    counts.schedule,
  ];
  const valid =
    counts &&
    values?.every((value) => Number.isInteger(value) && value >= 0) &&
    Math.max(counts.mentor, counts.period, counts.schedule) <= counts.all &&
    counts.all <= counts.mentor + counts.period + counts.schedule;
  return {
    All: valid ? counts.all : undefined,
    Mentor: valid ? counts.mentor : undefined,
    Period: valid ? counts.period : undefined,
    Schedule: valid ? counts.schedule : undefined,
  };
}

/** Match the headline to the legal next step while retaining every other gap. */
export function setupSummary(
  item: ClassSetupIssue,
  filter: ClassSetupIssueFilter,
) {
  const action = setupAction(item, filter);
  const gaps = [
    {
      titleKey: item.periodInvalid
        ? ("overview:datesReview" as const)
        : ("overview:periodMissing" as const),
      shortKey: "overview:gapPeriod" as const,
      missing: item.missingPeriod,
    },
    {
      titleKey: item.mentorUnavailable
        ? ("overview:mentorUnavailable" as const)
        : ("overview:mentorMissing" as const),
      shortKey: "overview:gapMentor" as const,
      missing: item.missingMentor || item.mentorUnavailable,
    },
    {
      titleKey: "overview:scheduleMissing" as const,
      shortKey: "overview:gapSchedule" as const,
      missing: item.missingSchedule,
    },
  ].filter((gap) => gap.missing);
  const titleKey =
    action.section === "period"
      ? item.periodInvalid
        ? ("overview:datesReview" as const)
        : ("overview:periodMissing" as const)
      : action.titleKey;
  return {
    action,
    titleKey,
    additionalGapKeys: gaps
      .filter((gap) => gap.titleKey !== titleKey)
      .map((gap) => gap.shortKey),
  };
}

/** Choose one legal next action; keep schedule prerequisites visible. */
export function setupAction(
  item: ClassSetupIssue,
  filter: ClassSetupIssueFilter,
) {
  const section =
    filter === "Mentor" && (item.missingMentor || item.mentorUnavailable)
      ? "mentor"
      : filter === "Period" && item.missingPeriod
        ? "period"
        : filter === "Schedule" && item.missingSchedule
          ? "schedule"
          : item.missingPeriod
            ? "period"
            : item.missingMentor || item.mentorUnavailable
              ? "mentor"
              : "schedule";
  const titleKey =
    section === "mentor"
      ? item.mentorUnavailable
        ? ("overview:mentorUnavailable" as const)
        : ("overview:mentorMissing" as const)
      : section === "period"
        ? item.periodInvalid
          ? ("overview:datesReview" as const)
          : ("overview:periodMissing" as const)
        : ("overview:scheduleMissing" as const);
  if (item.hasDeliveryStarted || item.status === "InProgress") {
    return {
      section: "",
      titleKey,
      labelKey: "overview:reviewClass" as const,
      descriptionKey: "overview:startedHelp" as const,
    };
  }
  if (section === "schedule" && item.missingPeriod) {
    return {
      section: "period",
      titleKey,
      labelKey: item.periodInvalid
        ? ("overview:reviewDates" as const)
        : ("overview:setPeriod" as const),
      descriptionKey: "overview:datesFirst" as const,
    };
  }
  return {
    section,
    titleKey,
    labelKey:
      section === "mentor"
        ? item.mentorUnavailable
          ? ("overview:replaceMentor" as const)
          : ("overview:assignMentor" as const)
        : section === "period"
          ? item.periodInvalid
            ? ("overview:reviewDates" as const)
            : ("overview:setPeriod" as const)
          : ("overview:configureSchedule" as const),
    descriptionKey:
      section === "mentor"
        ? ("overview:mentorFirst" as const)
        : section === "period"
          ? ("overview:periodHelp" as const)
          : ("overview:scheduleHelp" as const),
  };
}
