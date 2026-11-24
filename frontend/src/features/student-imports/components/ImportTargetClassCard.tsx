import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Info,
  School,
  UserRound,
  Users,
} from "lucide-react";
import { StatusBadge } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type { ImportBatchDetail } from "@/features/student-imports/types";

type SeatVerdict = {
  tone: "neutral" | "success" | "warning" | "danger";
  message: string;
};

const verdictClasses: Record<SeatVerdict["tone"], string> = {
  neutral: "border-line bg-white text-ink-muted",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  danger: "border-rose-200 bg-rose-50 text-rose-800",
};

/**
 * Which class, course and program the imported list is for, plus (for reviewers of a Pending
 * batch) whether the class has enough free seats. Seats needed come from the server: students
 * already actively enrolled in the class are skipped on approval and take no seat.
 */
export default function ImportTargetClassCard({
  batch,
  review,
}: {
  batch: ImportBatchDetail;
  review: boolean;
}) {
  const { t } = useTranslation();
  if (!batch.className) return null;

  const isRejected = batch.status === "Rejected";
  const capacity = batch.classCapacity ?? null;
  const active = batch.classActiveCount ?? 0;
  const freeSeats = capacity === null ? null : Math.max(capacity - active, 0);
  const seatsNeeded = batch.seatsNeeded ?? null;

  let verdict: SeatVerdict | null = null;
  if (
    review &&
    batch.status === "Pending" &&
    freeSeats !== null &&
    seatsNeeded !== null
  ) {
    if (seatsNeeded === 0) {
      verdict = { tone: "neutral", message: t("imports:seatsNone") };
    } else if (seatsNeeded <= freeSeats) {
      verdict = {
        tone: "success",
        message: t("imports:seatsEnough", { count: seatsNeeded }),
      };
    } else if (freeSeats === 0) {
      verdict = {
        tone: "danger",
        message: t("imports:seatsFull", { missing: seatsNeeded }),
      };
    } else {
      verdict = {
        tone: "warning",
        message: t("imports:seatsShort", {
          count: freeSeats,
          missing: seatsNeeded - freeSeats,
        }),
      };
    }
  }
  const VerdictIcon =
    verdict?.tone === "success"
      ? CheckCircle2
      : verdict?.tone === "neutral"
        ? Users
        : AlertTriangle;

  const period =
    batch.classStartDate && batch.classEndDate
      ? t("imports:classPeriod", {
          start: formatDate(batch.classStartDate),
          end: formatDate(batch.classEndDate),
        })
      : batch.classStartDate
        ? t("imports:classPeriodFrom", {
            date: formatDate(batch.classStartDate),
          })
        : batch.classEndDate
          ? t("imports:classPeriodUntil", {
              date: formatDate(batch.classEndDate),
            })
          : null;
  const courseLine = [batch.courseName, batch.programName]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={cn(
        "rounded-2xl p-4 shadow-xs sm:p-5",
        isRejected
          ? "border border-line bg-white"
          : "border border-brand-200 bg-brand-50/50",
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs",
            isRejected
              ? "bg-slate-100 text-slate-700"
              : "bg-brand-600 text-white",
          )}
        >
          <School className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              "text-xs font-semibold",
              isRejected ? "text-ink-muted" : "text-brand-800",
            )}
          >
            {isRejected
              ? t("imports:targetClassRequested")
              : t("imports:targetClassLabel")}
          </div>
          <div className="break-words text-lg font-bold leading-snug text-ink">
            {batch.className}
          </div>
          {courseLine ? (
            <div className="mt-0.5 break-words text-sm text-ink-muted">
              {courseLine}
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink">
            {batch.classStatus ? (
              <StatusBadge status={batch.classStatus} />
            ) : null}
            {period ? (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays
                  className="h-4 w-4 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                {period}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <UserRound
                className="h-4 w-4 shrink-0 text-brand-600"
                aria-hidden="true"
              />
              {batch.mentorName
                ? t("imports:classMentor", { name: batch.mentorName })
                : t("imports:classNoMentor")}
            </span>
            {capacity !== null && freeSeats !== null ? (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Users
                  className="h-4 w-4 shrink-0 text-brand-600"
                  aria-hidden="true"
                />
                {t("imports:classSeatsSummary", {
                  active,
                  capacity,
                  free: freeSeats,
                })}
              </span>
            ) : null}
          </div>

          {verdict ? (
            <div
              role="status"
              className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold leading-snug ${verdictClasses[verdict.tone]}`}
            >
              <VerdictIcon
                className="mt-px h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{verdict.message}</span>
            </div>
          ) : null}

          {isRejected ? (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
              <Info className="h-4 w-4 shrink-0 text-slate-400" />
              <span>{t("imports:targetClassRejectedNotice")}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
