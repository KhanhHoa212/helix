import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Send,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  Search,
  History,
  Info,
  Loader2,
  FileUp,
  ListChecks,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button, DataTable, buttonClassName } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { studentImportsApi } from "@/features/student-imports/api/studentImportsApi";
import { useSubmitImportBatch } from "@/features/student-imports/hooks/useStudentImports";
import ImportRequestError from "@/features/student-imports/components/ImportRequestError";
import type {
  ImportPreviewRow,
  ImportValidationResult,
  SubmitImportBatchInput,
} from "@/features/student-imports/types";
import { cn } from "@/shared/utils/cn";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export default function StudentImportPage() {
  const navigate = useNavigate();
  const submit = useSubmitImportBatch();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportValidationResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [validating, setValidating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [previewFilter, setPreviewFilter] = useState<"all" | "valid" | "error">(
    "all",
  );
  const [previewSearch, setPreviewSearch] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  const [previewPageSize, setPreviewPageSize] = useState(50);

  const validationRequest = useRef<AbortController | null>(null);
  const payload = useRef<SubmitImportBatchInput | null>(null);
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => () => validationRequest.current?.abort(), []);

  function formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function selectFile(selected: File | undefined) {
    if (submitting.current) return;
    validationRequest.current?.abort();
    validationRequest.current = null;
    payload.current = null;
    requestId.current = null;
    setValidating(false);
    setPreview(null);
    setError(null);
    setPreviewSearch("");
    setPreviewFilter("all");
    setPreviewPage(1);
    setFile(null);

    if (!selected) return;

    if (!selected.name.toLowerCase().endsWith(".xlsx")) {
      setError(
        new Error(
          "Invalid file format. Please choose an Excel .xlsx file created from the official template.",
        ),
      );
      return;
    }

    if (selected.size === 0 || selected.size > MAX_FILE_BYTES) {
      setError(
        new Error(
          "File size out of range. Please choose a non-empty file no larger than 5 MB.",
        ),
      );
      return;
    }

    setFile(selected);
    requestId.current = crypto.randomUUID();
  }

  async function downloadTemplate() {
    setDownloading(true);
    setError(null);
    try {
      const blob = await studentImportsApi.template();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "student_import_template.xlsx";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Excel template downloaded.");
    } catch (cause) {
      setError(cause);
    } finally {
      setDownloading(false);
    }
  }

  async function validateFile() {
    if (!file || submitting.current) return;
    validationRequest.current?.abort();
    const controller = new AbortController();
    validationRequest.current = controller;
    payload.current = null;
    setPreview(null);
    setError(null);
    setValidating(true);

    try {
      const result = await studentImportsApi.validate(file, {
        signal: controller.signal,
      });

      if (controller.signal.aborted || validationRequest.current !== controller)
        return;

      setPreview(result);
      setPreviewPage(1);

      if (
        result.totalRows > 0 &&
        result.totalRows <= 500 &&
        result.errorCount === 0 &&
        result.validCount === result.totalRows &&
        result.rows.length === result.totalRows &&
        result.rows.every(
          (row) => row.isValid && row.fullName?.trim() && row.email?.trim(),
        )
      ) {
        payload.current = {
          clientRequestId: requestId.current ?? crypto.randomUUID(),
          fileName: file.name,
          rows: result.rows.map((row) => ({
            sourceRowNumber: row.rowNumber,
            fullName: row.fullName!.trim(),
            email: row.email!.trim(),
            phone: row.phone?.trim() || null,
          })),
        };
      }
    } catch (cause) {
      if (
        !controller.signal.aborted &&
        validationRequest.current === controller
      ) {
        setError(cause);
      }
    } finally {
      if (validationRequest.current === controller) setValidating(false);
    }
  }

  async function submitForReview() {
    if (!payload.current || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      const batch = await submit.mutateAsync(payload.current);
      toast.success("Student list successfully submitted for review!");
      navigate(`/hope-school-rep/import/history/${batch.id}`, { replace: true });
    } catch (cause) {
      setError(cause);
    } finally {
      submitting.current = false;
    }
  }

  const canSubmit =
    preview &&
    preview.totalRows > 0 &&
    preview.totalRows <= 500 &&
    preview.errorCount === 0 &&
    preview.validCount === preview.totalRows &&
    preview.rows.length === preview.totalRows &&
    preview.rows.every(
      (row) => row.isValid && row.fullName?.trim() && row.email?.trim(),
    );

  const filteredRows = (preview?.rows ?? []).filter((row) => {
    if (previewFilter === "valid" && !row.isValid) return false;
    if (previewFilter === "error" && row.isValid) return false;
    if (!previewSearch.trim()) return true;

    const term = previewSearch.toLowerCase().trim();
    return (
      row.fullName?.toLowerCase().includes(term) ||
      row.email?.toLowerCase().includes(term) ||
      row.phone?.toLowerCase().includes(term) ||
      String(row.rowNumber).includes(term)
    );
  });

  // Phân trang client cho preview (reset về trang 1 khi đổi filter/search).
  const previewTotalPages = Math.max(
    1,
    Math.ceil(filteredRows.length / previewPageSize),
  );
  const safePreviewPage = Math.min(
    Math.max(1, previewPage),
    previewTotalPages,
  );
  const pageRows = filteredRows.slice(
    (safePreviewPage - 1) * previewPageSize,
    safePreviewPage * previewPageSize,
  );

  function selectPreviewFilter(filter: "all" | "valid" | "error") {
    setPreviewFilter(filter);
    setPreviewPage(1);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* ─── Page Header ─── */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-1">
        <div>
          <h1 className="text-[24px] font-extrabold text-brand-950">
            Import Students
          </h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            Upload and validate Excel student rosters for Coordinator review. Student accounts are created upon approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/hope-school-rep/import/history"
            className={buttonClassName({ variant: "secondary" })}
          >
            <History size={16} />
            <span>Import history</span>
          </Link>
          <Button
            variant="secondary"
            icon={Download}
            disabled={downloading}
            onClick={() => void downloadTemplate()}
          >
            {downloading ? "Downloading…" : "Download template"}
          </Button>
        </div>
      </div>

      {/* ─── Step Indicator Wizard ─── */}
      <div className="rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-all",
                preview
                  ? "bg-emerald-600 text-white"
                  : "bg-brand-700 text-white ring-4 ring-brand-100",
              )}
            >
              {preview ? <CheckCircle2 size={18} /> : <FileUp size={16} />}
            </div>
            <div>
              <span className="block text-xs font-bold text-ink">
                1. Upload &amp; Validate
              </span>
              <span className="text-[11px] text-ink-subtle">
                Choose Excel file
              </span>
            </div>
          </div>

          <div
            className={cn(
              "mx-4 h-0.5 flex-1 transition-colors",
              preview ? "bg-emerald-500" : "bg-line",
            )}
          />

          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-all",
                preview
                  ? canSubmit
                    ? "bg-brand-700 text-white ring-4 ring-brand-100"
                    : "bg-rose-600 text-white"
                  : "bg-slate-100 text-ink-subtle",
              )}
            >
              <ListChecks size={16} />
            </div>
            <div>
              <span
                className={cn(
                  "block text-xs font-bold",
                  preview ? "text-ink" : "text-ink-subtle",
                )}
              >
                2. Preview &amp; Submit
              </span>
              <span className="text-[11px] text-ink-subtle">
                Inspect parsed rows
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Step 1: Upload and Template Section ─── */}
      <section className="space-y-4 rounded-[24px] border border-black/[0.04] bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        {/* Template Instructions Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
          <div>
            <h2 className="text-base font-bold text-ink">
              Roster File Requirements
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Prepare your spreadsheet according to the standard Hope School template.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={Download}
            disabled={downloading}
            onClick={() => void downloadTemplate()}
            className="shrink-0"
          >
            {downloading ? "Downloading…" : "Download .xlsx template"}
          </Button>
        </div>

        {/* 3 Guidelines */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs text-ink-muted">
          <div className="flex items-start gap-2 rounded-xl bg-surface-2 p-3">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
            <div>
              <strong className="block text-ink">Worksheet format</strong>
              <span>Must use the <code>Students</code> sheet in Microsoft Excel (.xlsx).</span>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-surface-2 p-3">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
            <div>
              <strong className="block text-ink">Required fields</strong>
              <span>Full Name &amp; Email are required (&le; 150 chars). Phone is optional.</span>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-surface-2 p-3">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
            <div>
              <strong className="block text-ink">Batch limits</strong>
              <span>1 to 500 rows per batch. File size must not exceed 5 MB.</span>
            </div>
          </div>
        </div>

        {/* Drop Zone Box */}
        <div
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!submit.isPending) {
              selectFile(e.dataTransfer.files?.[0]);
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!submit.isPending) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onClick={() => {
            if (!validating && !submit.isPending) {
              fileInputRef.current?.click();
            }
          }}
          className={cn(
            "group relative flex min-h-[170px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-all duration-200",
            dragging
              ? "border-accent-600 bg-accent-50/50 ring-4 ring-accent-100"
              : file
                ? "border-emerald-500 bg-emerald-50/20"
                : "border-line bg-surface-2 hover:border-brand-600 hover:bg-brand-50/25",
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={validating || submit.isPending}
            onChange={(e) => selectFile(e.target.files?.[0])}
            className="hidden"
          />

          {validating ? (
            <div className="flex flex-col items-center gap-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">
                  Analyzing &amp; validating Excel file…
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Checking names, emails, and data structure…
                </p>
              </div>
            </div>
          ) : file ? (
            <div className="flex flex-col items-center gap-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 shadow-xs">
                <FileCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">{file.name}</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Size: {formatBytes(file.size)} · Microsoft Excel (.xlsx)
                </p>
              </div>
              <span className="text-xs font-semibold text-accent-700 underline underline-offset-2">
                Click to choose another file
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-xs ring-1 ring-line transition-transform duration-200 group-hover:scale-105">
                <UploadCloud className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink">
                  Drag &amp; drop .xlsx file here, or{" "}
                  <span className="text-accent-600 underline underline-offset-2">
                    browse from computer
                  </span>
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Format: Microsoft Excel (.xlsx) · Maximum size: 5 MB
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Validation action bar */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Info className="h-4 w-4 text-brand-600 shrink-0" />
            <span>Click validate to check formatting before submission.</span>
          </div>

          <Button
            variant="primary"
            icon={validating ? Loader2 : FileSpreadsheet}
            disabled={!file || validating || submit.isPending}
            onClick={(e) => {
              e.stopPropagation();
              void validateFile();
            }}
          >
            {validating ? "Validating rows…" : "Validate file"}
          </Button>
        </div>
      </section>

      {/* Error notice */}
      {error ? <ImportRequestError error={error} /> : null}

      {/* ─── Step 2: Verification Results & Preview ─── */}
      {preview && (
        <section className="space-y-4 rounded-[24px] border border-black/[0.04] bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] animate-in fade-in duration-200">
          <div>
            <h2 className="text-base font-bold text-ink">
              Roster Verification Results
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Inspect the parsed data. All errors must be resolved in Excel before submitting.
            </p>
          </div>

          {/* Metric cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <span className="text-xs font-semibold text-ink-muted">
                Total Rows
              </span>
              <div className="mt-1 text-2xl font-extrabold text-ink">
                {preview.totalRows}
              </div>
              <span className="text-[11px] text-ink-subtle">
                Parsed from sheet
              </span>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
              <span className="text-xs font-semibold text-emerald-800">
                Valid Records
              </span>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                {preview.validCount}
              </div>
              <span className="text-[11px] text-emerald-600">
                Ready to submit
              </span>
            </div>

            <div
              className={cn(
                "rounded-xl border p-3.5",
                preview.errorCount > 0
                  ? "border-rose-200 bg-rose-50/60"
                  : "border-line bg-surface-2",
              )}
            >
              <span
                className={cn(
                  "text-xs font-semibold",
                  preview.errorCount > 0 ? "text-rose-800" : "text-ink-muted",
                )}
              >
                Errors Detected
              </span>
              <div
                className={cn(
                  "mt-1 text-2xl font-extrabold",
                  preview.errorCount > 0 ? "text-rose-700" : "text-ink-subtle",
                )}
              >
                {preview.errorCount}
              </div>
              <span
                className={cn(
                  "text-[11px]",
                  preview.errorCount > 0 ? "text-rose-600" : "text-ink-subtle",
                )}
              >
                {preview.errorCount > 0
                  ? "Must correct in Excel"
                  : "All records are valid"}
              </span>
            </div>
          </div>

          {/* Filter tabs & search */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-3">
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-2 p-1 text-xs">
              <button
                type="button"
                onClick={() => selectPreviewFilter("all")}
                className={cn(
                  "rounded-lg px-3 py-1 font-semibold transition-colors",
                  previewFilter === "all"
                    ? "bg-white text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                All ({preview.totalRows})
              </button>
              <button
                type="button"
                onClick={() => selectPreviewFilter("valid")}
                className={cn(
                  "rounded-lg px-3 py-1 font-semibold transition-colors",
                  previewFilter === "valid"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-emerald-700 hover:bg-emerald-50",
                )}
              >
                Valid ({preview.validCount})
              </button>
              {preview.errorCount > 0 && (
                <button
                  type="button"
                  onClick={() => selectPreviewFilter("error")}
                  className={cn(
                    "rounded-lg px-3 py-1 font-semibold transition-colors",
                    previewFilter === "error"
                      ? "bg-rose-600 text-white shadow-xs"
                      : "text-rose-700 hover:bg-rose-50",
                  )}
                >
                  Errors ({preview.errorCount})
                </button>
              )}
            </div>

            <div className="relative min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <input
                type="search"
                value={previewSearch}
                onChange={(e) => {
                  setPreviewSearch(e.target.value);
                  setPreviewPage(1);
                }}
                placeholder="Search rows…"
                className="h-9 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Table */}
          <div className="max-h-[28rem] overflow-auto rounded-xl border border-line bg-white">
            <DataTable<ImportPreviewRow>
              rows={pageRows}
              rowKey="rowNumber"
              emptyTitle="No rows match filter"
              emptyText="Try switching filter to 'All' or clearing search."
              columns={[
                {
                  key: "rowNumber",
                  label: "Excel Row",
                  render: (row) => (
                    <span className="font-mono text-xs font-semibold text-ink-muted">
                      #{row.rowNumber}
                    </span>
                  ),
                },
                {
                  key: "fullName",
                  label: "Student Name",
                  render: (row) => (
                    <span className="font-semibold text-ink">
                      {row.fullName || <span className="italic text-rose-600">Missing name</span>}
                    </span>
                  ),
                },
                {
                  key: "email",
                  label: "Email Address",
                  render: (row) => (
                    <span className={cn("text-xs", !row.email && "italic text-rose-600")}>
                      {row.email || "Missing email"}
                    </span>
                  ),
                },
                {
                  key: "phone",
                  label: "Phone",
                  render: (row) => (
                    <span className="text-xs text-ink-muted">
                      {row.phone || "—"}
                    </span>
                  ),
                },
                {
                  key: "errors",
                  label: "Verification Status",
                  render: (row) =>
                    row.isValid ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        <span>Valid</span>
                      </span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {row.errors.map((item: { field: string; message: string }, idx: number) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700"
                          >
                            <AlertCircle className="h-3 w-3 shrink-0 text-rose-500" />
                            <span>{item.message}</span>
                          </span>
                        ))}
                      </div>
                    ),
                },
              ]}
            />
          </div>

          <Pagination
            page={safePreviewPage}
            totalPages={previewTotalPages}
            totalCount={filteredRows.length}
            pageSize={previewPageSize}
            onChange={setPreviewPage}
            onPageSizeChange={(size) => {
              setPreviewPageSize(size);
              setPreviewPage(1);
            }}
            hideOnSinglePage
          />

          {/* Submission Bar */}
          <div
            className={cn(
              "flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between",
              canSubmit
                ? "border-emerald-200 bg-emerald-50/50"
                : "border-amber-200 bg-amber-50/50",
            )}
          >
            <div className="flex items-start gap-2.5">
              {canSubmit ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              )}
              <div>
                <p className="text-sm font-bold text-ink">
                  {canSubmit
                    ? `Ready to submit ${preview.totalRows} student records`
                    : "Cannot submit roster with errors"}
                </p>
                <p className="text-xs text-ink-muted">
                  {canSubmit
                    ? "Click below to dispatch your submission to the Coordinator review queue."
                    : `Please correct the ${preview.errorCount} error row(s) in your Excel file and upload again.`}
                </p>
              </div>
            </div>

            <Button
              variant="primary"
              size="lg"
              icon={submit.isPending ? Loader2 : Send}
              disabled={!canSubmit || validating || submit.isPending}
              onClick={() => void submitForReview()}
              className="shrink-0"
            >
              {submit.isPending ? "Submitting…" : "Submit for review"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
