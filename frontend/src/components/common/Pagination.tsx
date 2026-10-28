import React, { useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";
import { cn } from "@/shared/utils/cn";

const paginationButtonClasses =
  "pagination-step inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40";
const inactivePaginationButtonClasses =
  "border-line bg-white text-ink-muted enabled:hover:bg-slate-100 enabled:hover:text-ink";
const activePaginationButtonClasses = "bg-brand-600 text-white shadow-sm";

function visiblePages(
  page: number,
  totalPages: number,
): Array<number | string> {
  if (totalPages <= 7)
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, "ellipsis-end", totalPages];
  if (page >= totalPages - 3)
    return [
      1,
      "ellipsis-start",
      ...Array.from({ length: 5 }, (_, i) => totalPages - 4 + i),
    ];
  return [
    1,
    "ellipsis-start",
    page - 1,
    page,
    page + 1,
    "ellipsis-end",
    totalPages,
  ];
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
  variant = "default",
  className = "",
}: {
  page?: number;
  totalPages?: number;
  totalCount?: number;
  pageSize?: number;
  onChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  disabled?: boolean;
  hideOnSinglePage?: boolean;
  variant?: "default" | "docked";
  className?: string;
}) {
  const lastPage = Math.max(1, totalPages || 1);
  const safePage = Math.min(Math.max(1, page || 1), lastPage);

  useEffect(() => {
    if (!disabled && page > lastPage && onChange) onChange(lastPage);
    if (!disabled && page < 1 && onChange) onChange(1);
  }, [disabled, lastPage, onChange, page]);

  if (
    (totalCount !== undefined && totalCount <= 10) ||
    (totalCount === undefined && lastPage <= 1) ||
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

  if (variant === "docked") {
    return (
      <nav
        className={cn(
          "w-full min-w-0 shrink-0 border-t border-line bg-transparent px-3 py-2 text-xs text-ink-muted",
          className,
        )}
        aria-label="Pagination"
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span
            aria-live="polite"
            className="truncate text-[11px] font-medium text-ink-muted tabular-nums"
          >
            {totalCount !== undefined ? (
              <>
                <span>
                  {startItem}–{endItem}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-ink">
                  {totalCount.toLocaleString("en-US")}
                </span>
              </>
            ) : (
              <>
                Page <span className="font-semibold text-ink">{safePage}</span>{" "}
                of <span className="font-semibold text-ink">{lastPage}</span>
              </>
            )}
          </span>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={disabled || safePage <= 1}
              onClick={() => onChange?.(safePage - 1)}
              aria-label="Previous page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <span className="min-w-8 text-center text-[11px] font-semibold text-ink tabular-nums">
              {safePage} / {lastPage}
            </span>
            <button
              type="button"
              disabled={disabled || safePage >= lastPage}
              onClick={() => onChange?.(safePage + 1)}
              aria-label="Next page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav
      className={cn(
        "pagination-shell w-full min-w-0 rounded-2xl border border-line bg-white text-sm text-ink-muted",
        className,
      )}
      aria-label="Pagination"
    >
      <div className="pagination-layout flex min-w-0 items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <span
          aria-live="polite"
          className="pagination-summary text-xs tabular-nums sm:text-sm"
        >
          {totalCount !== undefined ? (
            <>
              <span className="pagination-range">
                Showing{" "}
                <span className="font-semibold text-ink">
                  {startItem.toLocaleString("en-US")}–
                  {endItem.toLocaleString("en-US")}
                </span>{" "}
                of{" "}
              </span>
              <span className="font-semibold text-ink">
                {totalCount.toLocaleString("en-US")}
              </span>{" "}
              entries
            </>
          ) : (
            <>
              Page <span className="font-semibold text-ink">{safePage}</span> of{" "}
              <span className="font-semibold text-ink">{lastPage}</span>
            </>
          )}
        </span>

        <div className="pagination-controls flex shrink-0 items-center gap-3">
          {onPageSizeChange &&
          (lastPage > 1 ||
            totalCount === undefined ||
            totalCount > PAGE_SIZE_OPTIONS[0]) ? (
            <label className="pagination-size flex items-center gap-2 text-xs">
              <span className="pagination-size-label">Per page</span>
              <select
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                disabled={disabled}
                className="h-10 rounded-xl border border-line bg-white px-2 text-base text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:cursor-not-allowed disabled:opacity-40 md:text-sm"
                aria-label="Items per page"
              >
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {lastPage > 1 ? (
            <div className="flex shrink-0 items-center gap-2">
              <button
                className={`${paginationButtonClasses} ${inactivePaginationButtonClasses}`}
                type="button"
                disabled={disabled || safePage <= 1}
                onClick={() => onChange?.(safePage - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} aria-hidden="true" />
                <span className="pagination-step-label">Previous</span>
              </button>
              <div className="pagination-pages flex items-center gap-1 rounded-2xl border border-line/70 bg-slate-50 p-1 shadow-inner">
                {visiblePages(safePage, lastPage).map((item) =>
                  typeof item === "string" ? (
                    <span
                      className="inline-flex h-9 w-9 items-center justify-center text-ink-muted select-none"
                      aria-hidden="true"
                      key={item}
                    >
                      …
                    </span>
                  ) : (
                    <button
                      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-xl px-2 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${
                        item === safePage
                          ? activePaginationButtonClasses
                          : "text-ink-muted enabled:hover:bg-slate-200 enabled:hover:text-ink"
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
              </div>
              <span
                className="pagination-position hidden min-w-12 text-center text-xs font-semibold tabular-nums"
                aria-label={`Page ${safePage} of ${lastPage}`}
              >
                {safePage} / {lastPage}
              </span>
              <button
                className={`${paginationButtonClasses} ${inactivePaginationButtonClasses}`}
                type="button"
                disabled={disabled || safePage >= lastPage}
                onClick={() => onChange?.(safePage + 1)}
                aria-label="Next page"
              >
                <span className="pagination-step-label">Next</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
