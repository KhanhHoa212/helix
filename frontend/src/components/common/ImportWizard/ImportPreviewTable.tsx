import { formatImportIssue } from "@/shared/i18n/importErrors";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import React, { useState } from "react";
import { CheckCircle2, XCircle, ArrowLeft, Search, AlertCircle, AlertTriangle, UserCheck, UserPlus, Download } from "lucide-react";
import { downloadInvalidRowsCsv } from "./invalidRowsCsv";
import Pagination from "@/components/common/Pagination";
import { Badge, Button } from "@/components/ui";
import type { ImportAccountStatus, ImportPreviewRowLike, ImportValidationSummary } from "./types";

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
  /** Optional banner rendered above the file summary (e.g. capacity checks). */
  topNotice?: React.ReactNode;
}

type FilterTab = "all" | "valid" | "invalid";

/** Student import: tells the representative what submitting this row will do. */
function AccountStatusNote({ status }: { status: ImportAccountStatus }) {
  const skipped = status === "AlreadyInClass" || status === "Inactive";
  const Icon = skipped ? AlertTriangle : status === "Existing" ? UserCheck : UserPlus;
  const key = (
    {
      New: "imports:accountNew",
      Existing: "imports:accountExisting",
      AlreadyInClass: "imports:accountAlreadyInClass",
      Inactive: "imports:accountInactive",
    } as const
  )[status];
  return (
    <span
      className={`flex items-center gap-1 text-xs ${
        skipped ? "font-medium text-amber-700" : status === "Existing" ? "text-brand-700" : "text-emerald-700"
      }`}
    >
      <Icon size={13} className="shrink-0" /> {tr(key)}
    </span>
  );
}

export function ImportPreviewTable({
  fileName,
  summary,
  rows,
  isConfirming,
  onBack,
  backLabel = tr("hopeRep:backUpload"),
  headerAction,
  footerActions,
  validNotice,
  errorNotice,
  confirmDisabled = false,
  validRowNote = tr("hopeRep:readyCreate"),
  topNotice,
}: ImportPreviewTableProps) {
  useTranslation("hopeRep");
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
      {topNotice}

      {/* File & Status Summary Card */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
              {tr("hopeRep:validatedFile")}
            </p>
            <h3 className="break-words text-base font-bold text-ink mt-0.5">
              {fileName}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold">
              <span className="text-ink-muted">{tr("hopeRep:totalLabel")}</span>
              <span className="font-bold text-ink">
                {formatNumber(totalRows ?? 0)}
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 size={14} className="text-emerald-600" />
              <span>{tr("hopeRep:validLabel")}</span>
              <span className="font-bold">
                {formatNumber(validRowsCount ?? 0)}
              </span>
            </div>
            {errorRowsCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                <XCircle size={14} className="text-rose-600" />
                <span>{tr("hopeRep:errorsLabel")}</span>
                <span className="font-bold">
                  {formatNumber(errorRowsCount ?? 0)}
                </span>
              </div>
            )}
            {headerAction}
          </div>
        </div>

        {/* Warning, Error or Success Notice */}
        <div className="mt-4">
          {errorRowsCount > 0 && resolvedErrorNotice ? (
            validRowsCount === 0 ? (
              <div
                className="flex flex-col gap-3 rounded-xl border border-rose-200/90 bg-rose-50/80 p-4 text-xs transition-all duration-200 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                role="alert"
              >
                <div className="flex items-center gap-3">
                  <AlertCircle size={20} className="shrink-0 text-rose-600" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-bold text-rose-950 leading-snug">
                      {resolvedErrorNotice.title}
                    </h4>
                    <div className="text-rose-800/90 leading-relaxed">
                      {resolvedErrorNotice.body}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 sm:self-center">
                  <button
                    type="button"
                    onClick={() => selectTab("invalid")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 shadow-2xs transition-colors hover:bg-rose-100/60"
                  >
                    {tr("hopeRep:errorRows", { count: errorRowsCount })}
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-100/70 px-3 py-1.5 text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-200/80"
                  >
                    <ArrowLeft size={13} />
                    {backLabel ?? tr("hopeRep:anotherFile")}
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="flex flex-col gap-3 rounded-xl border border-amber-200/90 bg-amber-50/80 p-4 text-xs transition-all duration-200 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                role="status"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle size={20} className="shrink-0 text-amber-600" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <h4 className="text-sm font-bold text-amber-950 leading-snug">
                      {resolvedErrorNotice.title}
                    </h4>
                    <div className="text-amber-800/90 leading-relaxed">
                      {resolvedErrorNotice.body}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 sm:self-center">
                  <button
                    type="button"
                    onClick={() => selectTab("invalid")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-2xs transition-colors hover:bg-amber-100/60"
                  >
                    {tr("hopeRep:errorRows", { count: errorRowsCount })}
                  </button>
                </div>
              </div>
            )
          ) : (
            <div
              className="flex items-center gap-3 rounded-xl border border-emerald-200/90 bg-emerald-50/80 p-4 text-xs transition-all duration-200 shadow-xs"
              role="status"
            >
              <CheckCircle2 size={20} className="shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-emerald-950 leading-snug">
                  {validNotice?.title ?? tr("hopeRep:allValid")}
                </h4>
                <div className="text-emerald-800/90 leading-relaxed">
                  {validNotice?.body ?? (
                    <>{tr("hopeRep:validRowsReady", { count: validRowsCount })}</>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Table Section */}
      <div className="rounded-xl border border-line bg-surface shadow-sm overflow-hidden">
        {/* Table Filters Header */}
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between bg-slate-50/50">
          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => selectTab("all")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === "all"
                  ? "bg-brand-600 text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {tr("hopeRep:allRows", { count: totalRows })}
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
              {tr("hopeRep:validRows", { count: validRowsCount })}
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
                {tr("hopeRep:errorRows", { count: errorRowsCount })}
              </button>
            )}
          </div>

          {errorRowsCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
              onClick={() => downloadInvalidRowsCsv(rows ?? [], fileName)}
            >
              {tr("hopeRep:downloadErrorRows")}
            </Button>
          )}

          {/* Search box */}
          <div className="relative sm:w-80">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              aria-label={tr("hopeRep:searchPreview")}
              placeholder={tr("hopeRep:searchPreview")}
              value={searchTerm}
              onChange={(e) => changeSearch(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 transition-colors"
            />
          </div>
        </div>

        {/* Rows Table */}
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-line bg-slate-100/90 backdrop-blur font-bold text-ink-muted uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 w-14">{tr("hopeRep:row")}</th>
                <th className="px-4 py-3">{tr("hopeRep:fullName")}</th>
                <th className="px-4 py-3">{tr("hopeRep:email")}</th>
                <th className="px-4 py-3">{tr("hopeRep:phone")}</th>
                <th className="px-4 py-3 w-28 text-center">
                  {tr("hopeRep:status")}
                </th>
                <th className="px-4 py-3">{tr("hopeRep:errorDetails")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-ink-muted"
                  >
                    {tr("hopeRep:noPreviewMatches")}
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
                        <span className="italic text-rose-500">
                          {tr("hopeRep:missingName")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {row.email || (
                        <span className="italic text-rose-500">
                          {tr("hopeRep:missingEmail")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {row.phone || "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {row.isValid ? (
                        <Badge tone="success">{tr("hopeRep:valid")}</Badge>
                      ) : (
                        <Badge tone="danger">{tr("hopeRep:error")}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.isValid && row.accountStatus ? (
                        <AccountStatusNote status={row.accountStatus} />
                      ) : row.isValid ? (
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
                              <span>{formatImportIssue(err)}</span>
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
