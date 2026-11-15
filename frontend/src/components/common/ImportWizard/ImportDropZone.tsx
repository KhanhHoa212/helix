import { type UiMessage, formatUiMessage } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import React, { useRef, useState } from "react";
import {
  UploadCloud,
  Download,
  FileCheck,
  FileX,
  CheckCircle2,
  Info,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface ImportDropZoneProps {
  onFileSelected: (file: File) => void;
  isValidating: boolean;
  onDownloadTemplate: () => Promise<void>;
  templateButtonLabel?: string;
  maxSizeLabel?: string;
  maxRowsLabel?: string;
  serverError?: React.ReactNode;
  onClearServerError?: () => void;
  /** Blocks the validate action until a prerequisite (e.g. class selection) is met. */
  proceedDisabled?: boolean;
  proceedHint?: string;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function ImportDropZone({
  onFileSelected,
  isValidating,
  onDownloadTemplate,
  templateButtonLabel,
  maxSizeLabel = "5 MB",
  maxRowsLabel,
  serverError,
  onClearServerError,
  proceedDisabled = false,
  proceedHint,
}: ImportDropZoneProps) {
  useTranslation("hopeRep");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [clientError, setClientError] = useState<UiMessage | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const validateAndSetFile = (file: File) => {
    setClientError(null);
    onClearServerError?.();

    const isXlsx = file.name.toLowerCase().endsWith(".xlsx");

    if (!isXlsx) {
      setClientError({ key: "hopeRep:fileType" });
      setSelectedFile(null);
      return;
    }

    if (file.size === 0) {
      setClientError({ key: "hopeRep:emptyFile" });
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setClientError({
        key: "hopeRep:fileTooLarge",
        values: { size: maxSizeLabel },
      });
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      validateAndSetFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      validateAndSetFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
  };

  const handleDownloadTemplate = async () => {
    try {
      setIsDownloading(true);
      await onDownloadTemplate();
    } catch {
      setClientError({ key: "hopeRep:downloadFailed" });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleProceed = () => {
    if (selectedFile) {
      onFileSelected(selectedFile);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${formatNumber(bytes)} B`;
    if (bytes < 1024 * 1024)
      return `${formatNumber(bytes / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`;
    return `${formatNumber(bytes / (1024 * 1024), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
  };

  return (
    <div className="space-y-6">
      {/* Instructions & Template Download Card */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink">
              {tr("hopeRep:downloadTitle")}
            </h3>
            <p className="text-sm text-ink-muted">
              {tr("hopeRep:templateHelp")}
            </p>
          </div>
          <Button
            variant="secondary"
            icon={Download}
            onClick={handleDownloadTemplate}
            disabled={isDownloading}
            className="shrink-0 border-brand-200 bg-brand-50/80 text-brand-700 hover:bg-brand-100 hover:text-brand-900 transition-colors shadow-xs font-medium"
          >
            {isDownloading
              ? tr("hopeRep:downloading")
              : (templateButtonLabel ?? tr("hopeRep:template"))}
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-line/60 pt-4 text-xs">
          <div className="flex items-center gap-2 rounded-lg border border-line/60 bg-slate-50/70 px-3 py-2">
            <CheckCircle2
              size={14}
              className="text-brand-600 shrink-0 -translate-y-px"
              aria-hidden="true"
            />
            <span className="text-ink-muted leading-tight">
              <strong className="text-ink font-semibold">{tr("hopeRep:nameColumn")}</strong>{" "}
              {tr("hopeRep:nameRule")}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-line/60 bg-slate-50/70 px-3 py-2">
            <CheckCircle2
              size={14}
              className="text-brand-600 shrink-0 -translate-y-px"
              aria-hidden="true"
            />
            <span className="text-ink-muted leading-tight">
              <strong className="text-ink font-semibold">{tr("hopeRep:emailColumn")}</strong>{" "}
              {tr("hopeRep:emailRule")}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-line/60 bg-slate-50/70 px-3 py-2">
            <CheckCircle2
              size={14}
              className="text-brand-600 shrink-0 -translate-y-px"
              aria-hidden="true"
            />
            <span className="text-ink-muted leading-tight">
              <strong className="text-ink font-semibold">{tr("hopeRep:phoneColumn")}</strong>{" "}
              {tr("hopeRep:phoneRule")}
            </span>
          </div>
        </div>
      </div>

      {/* Drop Zone */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-sm space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-ink">
            {tr("hopeRep:uploadTitle")}
          </h3>
          <p className="text-sm text-ink-muted">
            {tr("hopeRep:uploadHelp", {
              rows: maxRowsLabel ?? tr("hopeRep:maxRows"),
            })}
          </p>
        </div>

        <div
          role="button"
          tabIndex={isValidating ? -1 : 0}
          aria-label={tr("hopeRep:uploadTitle")}
          aria-disabled={isValidating}
          onKeyDown={(event) => {
            if (!isValidating && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDrop={isValidating ? undefined : handleDrop}
          onDragOver={isValidating ? undefined : handleDragOver}
          onDragLeave={isValidating ? undefined : handleDragLeave}
          onClick={
            isValidating ? undefined : () => fileInputRef.current?.click()
          }
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors duration-200 ${
            isValidating
              ? "border-brand-300 bg-brand-50/40 cursor-wait"
              : dragOver
                ? "border-brand-500 bg-brand-50/50 cursor-pointer"
                : serverError
                  ? "border-rose-400 bg-rose-50/20 cursor-pointer"
                  : selectedFile
                    ? "border-emerald-500 bg-emerald-50/30 cursor-pointer"
                    : "border-line hover:border-brand-400 hover:bg-brand-50/20 cursor-pointer"
          }`}
        >
          <input
            aria-label={tr("hopeRep:uploadTitle")}
            ref={fileInputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={handleFileChange}
            className="hidden"
            disabled={isValidating}
          />

          {isValidating ? (
            <div className="space-y-3 py-3 animate-in fade-in">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                <DolphinSpinner size={30} className="text-brand-600" />
              </div>
              <div>
                <p className="text-base font-bold text-ink">
                  {tr("hopeRep:validatingTitle")}
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  {tr("hopeRep:validatingHelp")}
                </p>
              </div>
            </div>
          ) : selectedFile ? (
            <div className="space-y-3">
              <div
                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full transition-colors ${
                  serverError
                    ? "bg-rose-100 text-rose-600"
                    : "bg-emerald-100 text-emerald-700"
                }`}
              >
                {serverError ? <FileX size={28} /> : <FileCheck size={28} />}
              </div>
              <div>
                <p className="text-base font-bold text-ink break-all">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  {tr("hopeRep:sizeLabel")}
                  {formatFileSize(selectedFile.size)}
                </p>
              </div>
              <p
                onClick={(e) => {
                  e.stopPropagation();
                  onClearServerError?.();
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="text-xs text-brand-700 hover:text-brand-900 underline font-medium cursor-pointer"
              >
                {tr("hopeRep:anotherFile")}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                <UploadCloud size={28} />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">
                  {tr("hopeRep:dropHere")}{" "}
                  <span className="text-brand-600 font-semibold underline hover:text-brand-700">
                    {tr("hopeRep:browseDevice")}
                  </span>
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  {tr("hopeRep:fileLimits", {
                    size: maxSizeLabel,
                    rows: maxRowsLabel ?? tr("hopeRep:maxRows"),
                  })}
                </p>
              </div>
            </div>
          )}
        </div>

        {clientError && (
          <div
            className="flex items-start gap-2.5 rounded-xl border border-rose-200/90 bg-rose-50/80 p-3.5 text-xs text-rose-800 transition-all duration-200 shadow-xs"
            role="alert"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-600 -translate-y-px" aria-hidden="true" />
            <div className="flex-1 space-y-0.5">
              <h4 className="text-xs font-bold text-rose-950 leading-snug">{tr("hopeRep:fileSelectionError")}</h4>
              <p className="mb-0 text-rose-800/90 leading-relaxed font-normal">
                {formatUiMessage(clientError)}
              </p>
            </div>
          </div>
        )}

        {serverError && (
          <div
            className="flex items-start gap-2.5 rounded-xl border border-rose-200/90 bg-rose-50/80 p-3.5 text-xs text-rose-800 transition-all duration-200 shadow-xs"
            role="alert"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-600 -translate-y-px" aria-hidden="true" />
            <div className="flex-1 leading-relaxed font-medium">
              {serverError}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-4 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <Info size={15} />
            <span>
              {proceedDisabled && proceedHint
                ? proceedHint
                : tr("hopeRep:activationNote")}
            </span>
          </div>
          <Button
            variant="primary"
            icon={isValidating ? Loader2 : undefined}
            disabled={!selectedFile || isValidating || proceedDisabled}
            onClick={handleProceed}
            className="min-w-[170px]"
          >
            {isValidating
              ? tr("hopeRep:validating")
              : tr("hopeRep:validateAction")}
          </Button>
        </div>
      </div>
    </div>
  );
}
