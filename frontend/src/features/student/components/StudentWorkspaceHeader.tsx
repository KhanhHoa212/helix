import type { ReactNode } from "react";
import { DolphinMascot } from "@/components/common/DolphinMascot";

/** Compact workspace heading, with Phin in the document flow rather than over the content. */
export function StudentWorkspaceHeader({
  title,
  count,
  hint,
  actions,
}: {
  title: string;
  count?: number;
  hint: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-w-0 flex-col gap-4 rounded-[22px] border border-[var(--blue-100)] bg-white p-4 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:px-5 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-brand-50"
        >
          <DolphinMascot size={58} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[var(--blue-950)]">
              {title}
            </h1>
            {count !== undefined && (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-800">
                {count}
              </span>
            )}
          </div>
          <p className="mt-1 max-w-xl text-sm text-ink-muted">{hint}</p>
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
