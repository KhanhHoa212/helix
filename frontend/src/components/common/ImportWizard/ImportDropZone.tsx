import React, { useRef, useState } from "react";
import {
  UploadCloud,
  Download,
  FileCheck,
  CheckCircle2,
  Info,
  Loader2,
} from "lucide-react";
import { Button, InlineNotice } from "@/components/ui";

interface ImportDropZoneProps {
  onFileSelected: (file: File) => void;
  isValidating: boolean;
  onDownloadTemplate: () => Promise<void>;
  templateButtonLabel?: string;
  maxSizeLabel?: string;
  maxRowsLabel?: string;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function ImportDropZone({
  onFileSelected,
  isValidating,
  onDownloadTemplate,
  templateButtonLabel = "Download template (.xlsx)",
  maxSizeLabel = "5 MB",
  maxRowsLabel = "500 students",
}: ImportDropZoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const validateAndSetFile = (file: File) => {
    setClientError(null);

    const isXlsx =
      file.name.toLowerCase().endsWith(".xlsx") ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    if (!isXlsx) {
      setClientError("Only .xlsx format is accepted. Please use the official template.");
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setClientError(`File size exceeds the ${maxSizeLabel} limit.`);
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
      setClientError("Unable to download template. Please try again later.");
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
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      {/* Instructions & Template Download Card */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink">
              1. Download Excel template
            </h3>
            <p className="text-sm text-ink-muted">
              The standard template includes 2 sheets: <strong>Students</strong> (enter student data) and <strong>Instructions</strong> (detailed rules).
            </p>
          </div>
          <Button
            variant="secondary"
            icon={Download}
            onClick={handleDownloadTemplate}
            disabled={isDownloading}
            className="shrink-0"
          >
            {isDownloading ? "Downloading..." : templateButtonLabel}
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-line/50 pt-4 text-xs text-ink-muted">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 text-accent-600 shrink-0" />
            <span><strong>Full name column:</strong> Required, max 150 characters</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 text-accent-600 shrink-0" />
            <span><strong>Email column:</strong> Required, valid format, no duplicates</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 text-accent-600 shrink-0" />
            <span><strong>Phone number:</strong> Optional, standard format (max 20 digits)</span>
          </div>
        </div>
      </div>

      {/* Drop Zone */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-sm space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-ink">
            2. Upload student list
          </h3>
          <p className="text-sm text-ink-muted">
            Drag and drop your <code>.xlsx</code> file into the area below or click to browse (up to {maxRowsLabel}/import).
          </p>
        </div>

        <div
          onDrop={isValidating ? undefined : handleDrop}
          onDragOver={isValidating ? undefined : handleDragOver}
          onDragLeave={isValidating ? undefined : handleDragLeave}
          onClick={isValidating ? undefined : () => fileInputRef.current?.click()}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors duration-200 ${
            isValidating
              ? "border-brand-300 bg-brand-50/40 cursor-wait"
              : dragOver
              ? "border-accent-600 bg-accent-50/50 cursor-pointer"
              : selectedFile
              ? "border-emerald-500 bg-emerald-50/30 cursor-pointer"
              : "border-line hover:border-accent-500 hover:bg-slate-50/50 cursor-pointer"
          }`}
        >
          <input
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
                <Loader2 size={30} className="animate-spin text-brand-600" />
              </div>
              <div>
                <p className="text-base font-bold text-ink">
                  Analyzing & validating Excel file...
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  Checking format, names, emails, and verifying potential system duplicates...
                </p>
              </div>
            </div>
          ) : selectedFile ? (
            <div className="space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <FileCheck size={28} />
              </div>
              <div>
                <p className="text-base font-bold text-ink">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Size: {formatFileSize(selectedFile.size)}
                </p>
              </div>
              <p className="text-xs text-accent-700 underline font-medium">
                Click here to choose another file
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-ink-muted">
                <UploadCloud size={28} />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">
                  Drag and drop .xlsx file here or{" "}
                  <span className="text-accent-600 underline">browse from device</span>
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  Supported format: Microsoft Excel (.xlsx) · Limit: {maxSizeLabel} / {maxRowsLabel}
                </p>
              </div>
            </div>
          )}
        </div>

        {clientError && (
          <InlineNotice tone="danger" title="File selection error">
            {clientError}
          </InlineNotice>
        )}

        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <Info size={15} />
            <span>Students will set their own passwords via the activation link sent to their email.</span>
          </div>
          <Button
            variant="primary"
            icon={isValidating ? Loader2 : undefined}
            disabled={!selectedFile || isValidating}
            onClick={handleProceed}
            className="min-w-[170px]"
          >
            {isValidating ? "Validating..." : "Validate data →"}
          </Button>
        </div>
      </div>
    </div>
  );
}
