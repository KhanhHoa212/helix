import type { AcademicTimeProgress } from "@/features/coordinator/types";

const labels: Record<AcademicTimeProgress, string> = {
  NotScheduled: "Delivery dates required",
  BeforeStart: "Before planned start",
  WithinPeriod: "Within planned delivery period",
  PeriodEnded: "Past planned end · review completion",
};

/** Secondary calendar context; never replaces the business status or server capabilities. */
export default function AcademicPeriodHint({
  progress,
  status,
}: {
  progress?: AcademicTimeProgress;
  status: string;
}) {
  if (!progress || status === "Archived" || status === "Completed") return null;
  return (
    <span
      className="text-xs font-normal text-ink-muted"
      title="Calendar progress in Vietnam time. This does not activate or complete the program/class."
    >
      {status === "Draft"
        ? `Preparation · ${progress === "PeriodEnded" ? "planned dates have passed" : labels[progress]}`
        : labels[progress]}
    </span>
  );
}
