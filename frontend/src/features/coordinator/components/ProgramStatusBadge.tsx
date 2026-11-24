import { useLanguage } from "@/shared/i18n";
import { academicStatus } from "@/features/coordinator/utils/academicMessage";
import { cn } from "@/shared/utils/cn";

export function ProgramStatusBadge({ status }: { status: string }) {
  useLanguage();
  let color = "bg-slate-100 text-slate-700 ring-slate-200/70";
  let dot = "bg-slate-400";

  if (status === "Active") {
    color = "bg-emerald-50 text-emerald-700 ring-emerald-200/80";
    dot = "bg-emerald-500";
  } else if (status === "Completed") {
    color = "bg-purple-50 text-purple-700 ring-purple-200/80";
    dot = "bg-purple-500";
  } else if (status === "Draft") {
    color = "bg-slate-100 text-slate-600 ring-slate-200/70";
    dot = "bg-slate-400";
  } else if (status === "Archived") {
    color = "bg-rose-50 text-rose-700 ring-rose-200/80";
    dot = "bg-rose-500";
  }

  return (
    <span
      className={cn(
        "inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        color,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dot)} />
      {academicStatus(status)}
    </span>
  );
}
