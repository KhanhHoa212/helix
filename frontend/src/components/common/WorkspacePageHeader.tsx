import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

export interface WorkspacePageHeaderProps {
  /** Optional back link or breadcrumb rendered above the title row. */
  backLink?: ReactNode;
  /** Optional compact status pill or eyebrow above the title. */
  eyebrow?: ReactNode;
  /** Main page heading text or element. */
  title: ReactNode;
  /** Optional heading DOM id for aria-labelledby landmarks. */
  headingId?: string;
  /** Optional numeric or formatted total shown as a subtle pill beside the title. */
  count?: number | string | null;
  /** Optional status badge rendered beside the title. */
  badge?: ReactNode;
  /** Optional one-line subtitle or operational pulse below the title. */
  subtitle?: ReactNode;
  /** Right-aligned primary and secondary page controls. */
  actions?: ReactNode;
  /** Whether the page header data is currently refreshing. */
  busy?: boolean;
  className?: string;
}

/**
 * Single shared page header for workspace and management screens.
 * Keeps title position, typography (24px bold), count badge, subtitle rhythm,
 * and right-aligned action cluster identical across every page.
 */
export function WorkspacePageHeader({
  backLink,
  eyebrow,
  title,
  headingId,
  count,
  badge,
  subtitle,
  actions,
  busy,
  className,
}: WorkspacePageHeaderProps) {
  return (
    <header
      aria-labelledby={headingId}
      aria-busy={busy}
      className={cn("flex min-w-0 flex-col gap-2", className)}
    >
      {backLink}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          {eyebrow ? (
            <div className="mb-1 flex flex-wrap items-center gap-2">
              {eyebrow}
            </div>
          ) : null}

          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1
              id={headingId}
              className="m-0 min-w-0 break-words text-2xl font-bold leading-tight tracking-tight text-ink"
            >
              {title}
            </h1>
            {count !== undefined && count !== null && count !== "" ? (
              <span className="inline-flex h-6 shrink-0 items-center rounded-full border border-line bg-surface px-2.5 text-xs font-semibold tabular-nums text-brand-700">
                {count}
              </span>
            ) : null}
            {badge ? <span className="shrink-0">{badge}</span> : null}
          </div>

          {subtitle ? (
            <div className="mt-1 text-sm leading-relaxed text-ink-muted">
              {subtitle}
            </div>
          ) : null}
        </div>

        {actions ? (
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
