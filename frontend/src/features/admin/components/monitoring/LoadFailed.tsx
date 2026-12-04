import { AlertTriangle, RotateCcw } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

/** A quiet, one-line notice with a retry, in place of numbers the server could not give. */
export function LoadFailed({
  title,
  retrying,
  onRetry,
  className,
}: {
  title: string;
  retrying?: boolean;
  onRetry: () => void;
  className?: string;
}) {
  const { t } = useTranslation("classAssistant");
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
          <AlertTriangle size={17} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-pretty text-xs text-ink-muted">
            {t("report.loadErrorHint")}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-[var(--blue-50)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60 motion-reduce:transition-none"
      >
        <RotateCcw
          size={14}
          aria-hidden="true"
          className={cn(retrying && "animate-spin motion-reduce:animate-none")}
        />
        {t("report.retry")}
      </button>
    </div>
  );
}
