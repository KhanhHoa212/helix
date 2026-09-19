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
}

export default function AcademicHierarchySummary({
  items,
  label = "Academic structure summary",
}: AcademicHierarchySummaryProps) {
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
