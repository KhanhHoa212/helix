import type { ReactNode } from "react";

/**
 * Frame shared by the class-wide views (materials, assignments, results), matching the
 * mentor's class views: title with an optional count, one-line description, then content.
 * The class name is not repeated here; the page header already shows it.
 */
export default function ViewShell({
  meta,
  title,
  description,
  action,
  children,
}: {
  meta?: string;
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col bg-transparent p-4 sm:p-6">
      <div className="flex min-w-0 flex-col gap-4 border-b border-line pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2 className="text-xl font-semibold text-ink">{title}</h2>
            {meta ? (
              <span className="text-xs tabular-nums text-ink-muted">
                {meta}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-pretty text-sm leading-5 text-ink-muted">
            {description}
          </p>
        </div>
        {action}
      </div>
      <div className="flex-1 space-y-4 pt-4">{children}</div>
    </div>
  );
}
