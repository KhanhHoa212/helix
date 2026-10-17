import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  ArrowLeft,
  Search,
} from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { Badge, Button, InlineNotice } from "@/components/ui";
import type {
  ImportPreviewRowLike,
  ImportValidationSummary,
} from "./types";

export interface ImportPreviewNotice {
  title: string;
  body: React.ReactNode;
}

interface ImportPreviewTableProps {
  fileName: string;
  summary: ImportValidationSummary;
  rows: ImportPreviewRowLike[];
  isConfirming: boolean;
  onBack: () => void;
  backLabel?: string;
  /** Confirm button on the summary card (e.g. "Create N accounts"). Hidden when omitted. */
  headerAction?: React.ReactNode;
  /** Footer action row (e.g. Back + Submit). Required to render. */
  footerActions: React.ReactNode;
  validNotice?: ImportPreviewNotice;
  errorNotice?: (errorCount: number, validCount: number) => ImportPreviewNotice;
  confirmDisabled?: boolean;
  validRowNote?: string;
}

type FilterTab = "all" | "valid" | "invalid";

const DEFAULT_VALID_NOTICE: ImportPreviewNotice = {
  title: "All data is valid",
  body: null,
};

export function ImportPreviewTable({
  fileName,
  summary,
  rows,
  isConfirming,
  onBack,
  backLabel = "Choose another file",
  headerAction,
  footerActions,
  validNotice = DEFAULT_VALID_NOTICE,
  errorNotice,
  confirmDisabled = false,
  validRowNote = "Ready to create account",
}: ImportPreviewTableProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const totalRows = summary.totalRows ?? 0;
  const validRowsCount = summary.validCount ?? 0;
  const errorRowsCount = summary.errorCount ?? 0;

  const filteredRows = React.useMemo(() => {
    return (rows ?? []).filter((row) => {
      // Filter by tab
      if (activeTab === "valid" && !row.isValid) return false;
      if (activeTab === "invalid" && row.isValid) return false;

      // Filter by search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const matchesName = row.fullName?.toLowerCase().includes(query);
        const matchesEmail = row.email?.toLowerCase().includes(query);
        const matchesPhone = row.phone?.toLowerCase().includes(query);
        return matchesName || matchesEmail || matchesPhone;
      }

      return true;
    });
  }, [rows, activeTab, searchTerm]);

  // Reset to page 1 when tab/search/data changes (per the pagination contract).
  const selectTab = (tab: FilterTab) => {
    setActiveTab(tab);
    setPage(1);
  };

  const changeSearch = (value: string) => {
    setSearchTerm(value);
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = filteredRows.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const resolvedErrorNotice = errorNotice?.(errorRowsCount, validRowsCount);

  return (
    <div className="space-y-6">
      {/* File & Status Summary Card */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
              Validated file
            </p>
            <h3 className="text-base font-bold text-ink mt-0.5">{fileName}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold">
              <span className="text-ink-muted">Total:</span>
              <span className="font-bold text-ink">{totalRows}</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 size={14} className="text-emerald-600" />
              <span>Valid:</span>
              <span className="font-bold">{validRowsCount}</span>
            </div>
            {errorRowsCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                <XCircle size={14} className="text-rose-600" />
                <span>Errors:</span>
                <span className="font-bold">{errorRowsCount}</span>
              </div>
            )}
            {headerAction}
          </div>
        </div>

        {/* Warning or Success Notice */}
        <div className="mt-4">
          {errorRowsCount > 0 && resolvedErrorNotice ? (
            <InlineNotice tone="warning" title={resolvedErrorNotice.title}>
              {resolvedErrorNotice.body}
            </InlineNotice>
          ) : (
            <InlineNotice tone="success" title={validNotice.title}>
              {validNotice.body ?? (
                <>
                  All <strong>{validRowsCount} students</strong> are valid and ready.
                </>
              )}
            </InlineNotice>
          )}
        </div>
      </div>

      {/* Table Section */}
      <div className="rounded-xl border border-line bg-surface shadow-sm overflow-hidden">
        {/* Table Filters Header */}
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between bg-slate-50/50">
          {/* Tabs */}
          <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => selectTab("all")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === "all"
                  ? "bg-brand-700 text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              All ({totalRows})
            </button>
            <button
              type="button"
              onClick={() => selectTab("valid")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === "valid"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Valid ({validRowsCount})
            </button>
            {errorRowsCount > 0 && (
              <button
                type="button"
                onClick={() => selectTab("invalid")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  activeTab === "invalid"
                    ? "bg-rose-600 text-white shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Errors ({errorRowsCount})
              </button>
            )}
          </div>

          {/* Search box */}
          <div className="relative sm:w-80">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              placeholder="Search by name, email..."
              value={searchTerm}
              onChange={(e) => changeSearch(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
            />
          </div>
        </div>

        {/* Rows Table */}
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-line bg-slate-100/90 backdrop-blur font-bold text-ink-muted uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 w-14">Row</th>
                <th className="px-4 py-3">Full name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone number</th>
                <th className="px-4 py-3 w-28 text-center">Status</th>
                <th className="px-4 py-3">Error details / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    No records match the current filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={`transition-colors hover:bg-slate-50/70 ${
                      !row.isValid ? "bg-rose-50/20" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-medium text-ink-muted">
                      #{row.rowNumber}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {row.fullName || (
                        <span className="italic text-rose-500">(Missing name)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {row.email || (
                        <span className="italic text-rose-500">(Missing email)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {row.phone || "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {row.isValid ? (
                        <Badge tone="success">Valid</Badge>
                      ) : (
                        <Badge tone="danger">Error</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.isValid ? (
                        <span className="text-emerald-700 text-xs flex items-center gap-1">
                          <CheckCircle2 size={13} /> {validRowNote}
                        </span>
                      ) : (
                        <div className="space-y-1">
                          {row.errors.map((err, i) => (
                            <div
                              key={i}
                              className="text-rose-700 font-medium text-xs flex items-start gap-1"
                            >
                              <XCircle size={13} className="shrink-0 mt-0.5" />
                              <span>{err.message}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          totalPages={totalPages}
          totalCount={filteredRows.length}
          pageSize={pageSize}
          onChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          hideOnSinglePage
        />
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between pt-2">
        <Button
          variant="secondary"
          icon={ArrowLeft}
          onClick={onBack}
          disabled={isConfirming || confirmDisabled}
        >
          {backLabel}
        </Button>

        <div className="flex items-center gap-3">{footerActions}</div>
      </div>
    </div>
  );
}
