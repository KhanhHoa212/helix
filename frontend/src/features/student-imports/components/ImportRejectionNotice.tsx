import { useId } from "react";
import { UserX } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime, fromNow } from "@/shared/utils/date";

/**
 * The reviewer's batch-level rejection reason. A calm card instead of a full-width red alert:
 * the reason stays in normal ink colour so it reads as feedback to act on, and the rose accent
 * is limited to the border and the icon badge. Shared by the review and Hope School views.
 */
export default function ImportRejectionNotice({
  reason,
  reviewedByName,
  reviewedAt,
}: {
  reason: string;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  rejectedCount?: number;
}) {
  const { t } = useTranslation();
  const titleId = useId();

  const name = reviewedByName?.trim() || null;
  const time = reviewedAt ? formatDateTime(reviewedAt) : null;
  const relative = reviewedAt ? fromNow(reviewedAt) : null;

  return (
    <section
      role="status"
      aria-labelledby={titleId}
      className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 sm:p-5 shadow-xs"
    >
      <div className="flex items-start gap-3.5">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 shadow-2xs"
          aria-hidden="true"
        >
          <UserX className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={titleId} className="m-0 text-sm font-bold text-rose-950">
              {t("imports:rejectionNoticeTitle")}
            </h2>
            {name || time ? (
              <span className="text-xs text-rose-800/80">
                {name && time && relative
                  ? `${t("imports:rejectedByOnly", { name })} · ${time} (${relative})`
                  : name && time
                    ? t("imports:rejectedByAt", { name, time })
                    : name
                      ? t("imports:rejectedByOnly", { name })
                      : time}
              </span>
            ) : null}
          </div>

          <p className="mt-2 whitespace-pre-line break-words text-sm font-medium leading-relaxed text-rose-950">
            {reason}
          </p>
        </div>
      </div>
    </section>
  );
}
