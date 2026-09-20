import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

interface ContextLink {
  label: string;
  to: string;
}

interface ContextOption {
  id: number;
  label: string;
}

export default function AcademicContextSwitcher({
  ancestors,
  label,
  currentLabel,
  value,
  options,
  loading = false,
  variant = "panel",
  onChange,
}: {
  ancestors: ContextLink[];
  label: string;
  currentLabel: string;
  value: number;
  options: ContextOption[];
  loading?: boolean;
  variant?: "panel" | "compact";
  onChange: (id: number) => void;
}) {
  const availableOptions = options.length
    ? options
    : [{ id: value, label: currentLabel }];

  if (variant === "compact") {
    return (
      <label className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-xs font-semibold text-ink-subtle">
          Switch {label}
        </span>
        <select
          className="min-h-9 min-w-0 max-w-56 rounded-sm border border-line-dark bg-white px-2.5 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/10"
          aria-label={`Switch ${label}`}
          value={value}
          disabled={loading || availableOptions.length <= 1}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {availableOptions.map((item) => (
            <option value={item.id} key={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <nav
      className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-4 py-3 shadow-sm"
      aria-label="Academic context switcher"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
        <span className="mr-1 text-[10px] font-extrabold uppercase tracking-wider text-brand-700">
          Current context
        </span>
        {ancestors.map((item) => (
          <span
            className="inline-flex min-w-0 items-center gap-1.5"
            key={item.to}
          >
            <Link
              className="max-w-[220px] truncate font-semibold text-ink-muted hover:text-brand-700 hover:underline"
              to={item.to}
            >
              {item.label}
            </Link>
            <ChevronRight
              className="shrink-0 text-ink-subtle"
              size={13}
              aria-hidden="true"
            />
          </span>
        ))}
        <strong className="max-w-[260px] truncate text-ink">
          {currentLabel}
        </strong>
      </div>
      <label className="flex min-w-[260px] items-center gap-2 max-sm:w-full max-sm:min-w-0">
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
          Switch {label}
        </span>
        <select
          className="min-h-10 min-w-0 flex-1 rounded-sm border border-line-dark bg-white px-3 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/10"
          aria-label={`Switch ${label}`}
          value={value}
          disabled={loading || availableOptions.length <= 1}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {availableOptions.map((item) => (
            <option value={item.id} key={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
