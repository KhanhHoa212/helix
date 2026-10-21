import React, { useEffect } from "react";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";

const paginationButtonClasses =
  "inline-flex min-h-10 min-w-10 items-center justify-center rounded-md border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40";
const inactivePaginationButtonClasses =
  "border-line bg-surface text-ink hover:border-brand-600 hover:text-brand-700";
const activePaginationButtonClasses =
  "border-brand-700 bg-brand-700 text-white shadow-sm font-bold";

function visiblePages(
  page: number,
  totalPages: number,
): Array<number | string> {
  if (totalPages <= 7)
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const values = [...pages]
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);
  return values.flatMap((value, index) => {
    const previous = values[index - 1];
    return previous && value - previous > 1
      ? ["ellipsis-" + value, value]
      : [value];
  });
}

export default function Pagination({
  page = 1,
  totalPages = 1,
  totalCount = undefined,
  pageSize = DEFAULT_PAGE_SIZE,
  onChange,
  onPageSizeChange = undefined,
  disabled = false,
  hideOnSinglePage = false,
}: {
  page?: number;
  totalPages?: number;
  totalCount?: number;
  pageSize?: number;
  onChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  disabled?: boolean;
  hideOnSinglePage?: boolean;
}) {
  const lastPage = Math.max(1, totalPages || 1);
  const safePage = Math.min(Math.max(1, page || 1), lastPage);

  useEffect(() => {
    if (!disabled && page > lastPage && onChange) onChange(lastPage);
    if (!disabled && page < 1 && onChange) onChange(1);
  }, [disabled, lastPage, onChange, page]);

  if (
    totalCount === 0 ||
    (totalPages === 0 && totalCount === undefined) ||
    (hideOnSinglePage && lastPage <= 1)
  ) {
    return null;
  }

  const startItem = (safePage - 1) * pageSize + 1;
  const endItem =
    totalCount !== undefined
      ? Math.min(safePage * pageSize, totalCount)
      : safePage * pageSize;

  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-4 border-t border-line bg-white px-5 py-4 text-sm text-ink-muted"
      aria-label="Pagination"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span aria-live="polite" className="text-xs sm:text-sm">
          {totalCount !== undefined ? (
            <>
              Showing{" "}
              <span className="font-semibold text-ink">
                {totalCount > 0 ? startItem : 0}
              </span>{" "}
              to <span className="font-semibold text-ink">{endItem}</span> of{" "}
              <span className="font-semibold text-ink">{totalCount}</span>{" "}
              entries
            </>
          ) : (
            <>
              Page <span className="font-semibold text-ink">{safePage}</span> of{" "}
              <span className="font-semibold text-ink">{lastPage}</span>
            </>
          )}
        </span>

        {onPageSizeChange ? (
          <div className="flex items-center gap-1.5 text-xs">
            <span>Show:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="min-h-9 rounded-md border border-line bg-white px-2 py-1 text-xs text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
              aria-label="Items per page"
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / page
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <button
          className={`${paginationButtonClasses} ${inactivePaginationButtonClasses}`}
          type="button"
          disabled={disabled || safePage <= 1}
          onClick={() => onChange?.(safePage - 1)}
          aria-label="Previous page"
        >
          Previous
        </button>
        {visiblePages(safePage, lastPage).map((item) =>
          typeof item === "string" ? (
            <span
              className="min-w-6 text-center text-ink-subtle select-none"
              aria-hidden="true"
              key={item}
            >
              ...
            </span>
          ) : (
            <button
              className={`${paginationButtonClasses} ${
                item === safePage
                  ? activePaginationButtonClasses
                  : inactivePaginationButtonClasses
              }`}
              type="button"
              aria-current={item === safePage ? "page" : undefined}
              aria-label={`Go to page ${item}`}
              disabled={disabled}
              onClick={() => item !== safePage && onChange?.(item)}
              key={item}
            >
              {item}
            </button>
          ),
        )}
        <button
          className={`${paginationButtonClasses} ${inactivePaginationButtonClasses}`}
          type="button"
          disabled={disabled || safePage >= lastPage}
          onClick={() => onChange?.(safePage + 1)}
          aria-label="Next page"
        >
          Next
        </button>
      </div>
    </nav>
  );
}
