import { AlertCircle, CheckCircle2, Users } from "lucide-react";
import { useTranslation } from "@/shared/i18n";

interface ClassCapacityBannerProps {
  className: string;
  enrolledCount: number;
  capacity: number;
  incomingCount: number;
}

export function ClassCapacityBanner({
  className,
  enrolledCount,
  capacity,
  incomingCount,
}: ClassCapacityBannerProps) {
  const { t } = useTranslation("admin");
  const projected = enrolledCount + incomingCount;
  const exceedsCapacity = projected > capacity;
  const remaining = Math.max(0, capacity - enrolledCount);

  return (
    <div
      className={`rounded-xl border p-4 text-xs shadow-xs ${
        exceedsCapacity
          ? "border-rose-200 bg-rose-50/80 text-rose-900"
          : "border-emerald-200 bg-emerald-50/70 text-emerald-900"
      }`}
      role={exceedsCapacity ? "alert" : "status"}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          {exceedsCapacity ? (
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
          )}
          <div className="space-y-1">
            <h4 className="text-sm font-bold leading-snug">
              {t("bulkImport.classCapacity.title", { name: className })}
            </h4>
            {exceedsCapacity ? (
              <p className="leading-relaxed">
                {t("bulkImport.classCapacity.exceeded")}
              </p>
            ) : (
              <p className="leading-relaxed">
                {t("bulkImport.classCapacity.available", {
                  remaining,
                })}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-current/15 bg-white/70 px-2.5 py-1.5">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {t("bulkImport.classCapacity.current", {
              enrolled: enrolledCount,
              capacity,
            })}
          </span>
          <span className="inline-flex items-center rounded-lg border border-current/15 bg-white/70 px-2.5 py-1.5">
            {t("bulkImport.classCapacity.incoming", {
              count: incomingCount,
            })}
          </span>
          <span className="inline-flex items-center rounded-lg border border-current/15 bg-white/70 px-2.5 py-1.5">
            {t("bulkImport.classCapacity.projected", {
              total: projected,
              capacity,
            })}
          </span>
        </div>
      </div>
    </div>
  );
}
