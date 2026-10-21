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
      title: item.periodInvalid
        ? "Delivery dates need review"
        : "Delivery period missing",
      short: "delivery period",
      missing: item.missingPeriod,
    },
    {
      title: item.mentorUnavailable
        ? "Assigned mentor unavailable"
        : "Mentor not assigned",
      short: "mentor",
      missing: item.missingMentor || item.mentorUnavailable,
    },
    {
      title: "Weekly schedule missing",
      short: "weekly schedule",
      missing: item.missingSchedule,
    },
  ].filter((gap) => gap.missing);
  const title =
    action.section === "period"
      ? item.periodInvalid
        ? "Delivery dates need review"
        : "Delivery period missing"
      : action.title;
  return {
    action,
    title,
    additionalGaps: gaps
      .filter((gap) => gap.title !== title)
      .map((gap) => gap.short),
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
  const title =
    section === "mentor"
      ? item.mentorUnavailable
        ? "Assigned mentor unavailable"
        : "Mentor not assigned"
      : section === "period"
        ? item.periodInvalid
          ? "Delivery dates need review"
          : "Delivery period missing"
        : "Weekly schedule missing";
  if (item.hasDeliveryStarted || item.status === "InProgress") {
    return {
      section: "",
      title,
      label: "Review class",
      description:
        "Delivery has started. Review setup and individual sessions.",
    };
  }
  if (section === "schedule" && item.missingPeriod) {
    return {
      section: "period",
      title,
      label: item.periodInvalid
        ? "Review delivery dates"
        : "Set delivery period",
      description:
        "Set the delivery dates before configuring the weekly schedule.",
    };
  }
  return {
    section,
    title,
    label:
      section === "mentor"
        ? item.mentorUnavailable
          ? "Replace mentor"
          : "Assign mentor"
        : section === "period"
          ? item.periodInvalid
            ? "Review delivery dates"
            : "Set delivery period"
          : "Configure schedule",
    description:
      section === "mentor"
        ? "Assign a mentor before generating sessions."
        : section === "period"
          ? "Review class dates and keep them within the parent program's period."
          : "Define the recurring days and times for this class.",
  };
}
