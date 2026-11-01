import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
export function MonitoringMetricCard({
  icon: Icon,
  label,
  value,
  caption,
  footer,
  tone = "blue",
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  caption: ReactNode;
  footer: ReactNode;
  tone?: "blue" | "green" | "purple" | "amber";
  onClick: (trigger: HTMLElement) => void;
}) {
  const colors = {
    blue: "bg-sky-50 text-sky-700",
    green: "bg-emerald-50 text-emerald-700",
    purple: "bg-violet-50 text-violet-700",
    amber: "bg-amber-50 text-amber-800",
  };
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget)}
      className="group flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-white p-3 text-left shadow-sm transition hover:border-brand-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 sm:p-4"
      aria-label={label}
    >
      <span className="flex items-start justify-between gap-2 text-xs font-semibold text-ink-muted">
        <span>{label}</span>
        <span
          className={`hidden h-8 w-8 shrink-0 place-items-center rounded-lg min-[400px]:grid ${colors[tone]}`}
        >
          <Icon size={17} />
        </span>
      </span>
      <span className="break-words text-2xl font-bold leading-tight tracking-tight text-brand-950 sm:text-3xl">
        {value}
      </span>
      <span className="text-xs leading-relaxed text-ink-muted">{caption}</span>
      <span className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2 text-xs font-semibold text-brand-700">
        {footer}
        <ArrowUpRight size={14} className="shrink-0" />
      </span>
    </button>
  );
}
