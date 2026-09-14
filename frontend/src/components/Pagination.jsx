import React from "react";

const paginationButtonClasses =
  "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand-600 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-45";

export default function Pagination({
  page,
  totalPages,
  onChange,
  disabled = false,
}) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <nav
      className="table-pagination flex flex-wrap items-center justify-end gap-3 border-t border-line px-5 py-4 text-sm text-ink-muted"
      aria-label="Pagination"
    >
      <button
        className={paginationButtonClasses}
        type="button"
        disabled={disabled || page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>
      <span>
        Page {page} of {totalPages}
      </span>
      <button
        className={paginationButtonClasses}
        type="button"
        disabled={disabled || page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
