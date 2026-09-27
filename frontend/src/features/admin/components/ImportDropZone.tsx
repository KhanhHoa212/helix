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
import { downloadStudentImportTemplate } from "../hooks/useBulkImport";

interface ImportDropZoneProps {
  onFileSelected: (file: File) => void;
  isValidating: boolean;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function ImportDropZone({
  onFileSelected,
  isValidating,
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
      setClientError("Chỉ chấp nhận file định dạng .xlsx. Vui lòng sử dụng file mẫu chuẩn.");
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setClientError("Dung lượng file vượt quá giới hạn cho phép (tối đa 5 MB).");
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
      await downloadStudentImportTemplate();
    } catch {
      setClientError("Không thể tải file mẫu. Vui lòng thử lại sau.");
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
              1. Tải về file Excel mẫu
            </h3>
            <p className="text-sm text-ink-muted">
              File mẫu chuẩn gồm 2 sheet: <strong>Students</strong> (nhập dữ liệu học viên) và <strong>Instructions</strong> (hướng dẫn chi tiết quy tắc).
            </p>
          </div>
          <Button
            variant="secondary"
            icon={Download}
            onClick={handleDownloadTemplate}
            disabled={isDownloading}
            className="shrink-0"
          >
            {isDownloading ? "Đang tải mẫu..." : "Tải file mẫu (.xlsx)"}
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-line/50 pt-4 text-xs text-ink-muted">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 text-accent-600 shrink-0" />
            <span><strong>Cột họ và tên:</strong> Bắt buộc, tối đa 150 ký tự</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 text-accent-600 shrink-0" />
            <span><strong>Cột email:</strong> Bắt buộc, đúng định dạng, không trùng lặp</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 text-accent-600 shrink-0" />
            <span><strong>Số điện thoại:</strong> Tùy chọn, đúng chuẩn VN (10 chữ số)</span>
          </div>
        </div>
      </div>

      {/* Drop Zone */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-sm space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-ink">
            2. Tải lên danh sách học viên
          </h3>
          <p className="text-sm text-ink-muted">
            Kéo thả file <code>.xlsx</code> vào khung bên dưới hoặc bấm nút để chọn từ máy tính (tối đa 500 dòng/lần).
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
                  Đang phân tích & kiểm tra file Excel...
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  Đang đối soát định dạng, họ tên, email và kiểm tra trùng lặp trên hệ thống...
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
                  Dung lượng: {formatFileSize(selectedFile.size)}
                </p>
              </div>
              <p className="text-xs text-accent-700 underline font-medium">
                Bấm vào đây để chọn file khác
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-ink-muted">
                <UploadCloud size={28} />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">
                  Kéo thả file .xlsx vào đây hoặc{" "}
                  <span className="text-accent-600 underline">chọn từ thiết bị</span>
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  Định dạng hỗ trợ: Microsoft Excel (.xlsx) · Giới hạn: 5 MB / 500 học viên
                </p>
              </div>
            </div>
          )}
        </div>

        {clientError && (
          <InlineNotice tone="danger" title="Lỗi chọn file">
            {clientError}
          </InlineNotice>
        )}

        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <Info size={15} />
            <span>Mật khẩu sẽ do học viên tự thiết lập qua link kích hoạt gửi về email.</span>
          </div>
          <Button
            variant="primary"
            icon={isValidating ? Loader2 : undefined}
            disabled={!selectedFile || isValidating}
            onClick={handleProceed}
            className="min-w-[170px]"
          >
            {isValidating ? "Đang kiểm tra..." : "Kiểm tra dữ liệu →"}
          </Button>
        </div>
      </div>
    </div>
  );
}
