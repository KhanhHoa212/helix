import { useTranslation } from "@/shared/i18n";
import { Clock, CheckCircle2, XCircle, Ban } from "lucide-react";
import type { ImportBatchStatus } from "@/features/student-imports/types";
import { cn } from "@/shared/utils/cn";

const badgeStyles: Record<
  ImportBatchStatus,
  {
    icon: typeof Clock;
    tone: string;
    bg: string;
    text: string;
    border: string;
    pulse?: boolean;
  }
> = {
  Pending: {
    icon: Clock,
    tone: "warning",
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200/80",
    pulse: true,
  },
  Approved: {
    icon: CheckCircle2,
    tone: "success",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200/80",
  },
  Rejected: {
    icon: XCircle,
    tone: "danger",
    bg: "bg-rose-50",
    text: "text-rose-800",
    border: "border-rose-200/80",
  },
  Cancelled: {
    icon: Ban,
    tone: "neutral",
    bg: "bg-slate-100",
    text: "text-slate-600",
    border: "border-slate-200",
  },
};

export default function ImportBatchStatusBadge({
  status,
  className,
}: {
  status: ImportBatchStatus;
  className?: string;
}) {
  const { t } = useTranslation();
  const conf = badgeStyles[status] ?? badgeStyles.Pending;
  const Icon = conf.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold shadow-xs transition-colors",
        conf.bg,
        conf.text,
        conf.border,
        className,
      )}
    >
      <Icon
        className={cn(
          "h-3.5 w-3.5 shrink-0",
          conf.pulse &&
            "animate-[pulse_2s_ease-in-out_infinite] text-amber-600",
        )}
      />
      <span>{t(`imports:status.${status}`)}</span>
    </span>
  );
}
