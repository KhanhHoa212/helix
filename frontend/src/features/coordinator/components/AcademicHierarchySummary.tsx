import { Link } from "react-router-dom";
import { cn } from "@/shared/utils/cn";

interface AcademicHierarchySummaryItem {
  label: string;
  value: number | string;
  note?: string;
  to?: string;
}

interface AcademicHierarchySummaryProps {
  items: AcademicHierarchySummaryItem[];
  label?: string;
  variant?: "tiles" | "inline" | "cards";
}

export default function AcademicHierarchySummary({
  items,
  label = "Academic structure summary",
  variant = "tiles",
}: AcademicHierarchySummaryProps) {
  if (variant === "inline") {
    return (
      <div
        className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-line bg-white px-5 py-3 text-sm shadow-xs"
        aria-label={label}
      >
        {items.map((item, idx) => {
          const content = (
            <span className="inline-flex items-center gap-2">
              <strong className="text-base font-extrabold text-brand-900">{item.value}</strong>
              <span className="text-sm font-medium text-ink-muted">{item.label}</span>
            </span>
          );

          return (
            <div key={item.label} className="flex items-center gap-x-6">
              {idx > 0 ? (
                <span className="select-none font-bold text-ink-subtle" aria-hidden="true">
                  ·
                </span>
              ) : null}
              {item.to ? (
                <Link
                  to={item.to}
                  className="rounded transition-colors hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
                >
                  {content}
                </Link>
              ) : (
                content
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (variant === "cards") {
    return (
      <div
        className="grid grid-cols-2 gap-4 sm:grid-cols-4"
        aria-label={label}
      >
        {items.map((item) => {
          const content = (
            <>
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
                {item.label}
              </span>
              <strong className="mt-1 block text-xl font-extrabold text-brand-900">
                {item.value}
              </strong>
            </>
          );

          return item.to ? (
            <Link
              key={item.label}
              to={item.to}
              className="flex flex-col justify-center rounded-lg border border-line bg-white p-4 no-underline shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              {content}
            </Link>
          ) : (
            <div
              key={item.label}
              className="flex flex-col justify-center rounded-lg border border-line bg-white p-4 shadow-xs"
            >
              {content}
            </div>
          );
        })}
      </div>
    );
  }

  const columns =
    items.length >= 4
      ? "lg:grid-cols-4"
      : items.length === 3
        ? "lg:grid-cols-3"
        : "sm:grid-cols-2";

  return (
    <div
      className={cn(
        "grid gap-px overflow-hidden rounded-sm border border-line bg-line",
        columns,
      )}
      aria-label={label}
    >
      {items.map((item) => {
        const content = (
          <>
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
              {item.label}
            </span>
            <strong className="mt-2 text-[30px] font-extrabold leading-none text-brand-900">
              {item.value}
            </strong>
            {item.note ? (
              <span className="mt-2 text-xs leading-relaxed text-ink-muted">
                {item.note}
              </span>
            ) : null}
          </>
        );

        return item.to ? (
          <Link
            key={item.label}
            className="flex min-h-[118px] flex-col justify-center bg-white px-5 py-4 no-underline transition-colors hover:bg-brand-50 focus-visible:z-[1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600"
            to={item.to}
          >
            {content}
          </Link>
        ) : (
          <div
            key={item.label}
            className="flex min-h-[118px] flex-col justify-center bg-white px-5 py-4"
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}
