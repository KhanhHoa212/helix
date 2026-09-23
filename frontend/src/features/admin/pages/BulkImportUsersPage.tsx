import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowLeft, Check, FileUp, ListChecks, PartyPopper, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, InlineNotice } from "@/components/ui";
import { ImportDropZone } from "../components/ImportDropZone";
import { ImportPreviewTable } from "../components/ImportPreviewTable";
import { ImportResultSummary } from "../components/ImportResultSummary";
import { useValidateImport, useConfirmBulkImport } from "../hooks/useBulkImport";
import { getAdminApiErrorMessage } from "../hooks/useUsers";
import type { BulkImportValidationResult, BulkImportResult } from "../types";

export default function BulkImportUsersPage() {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [validationResult, setValidationResult] =
    useState<BulkImportValidationResult | null>(null);
  const [importResult, setImportResult] = useState<BulkImportResult | null>(
    null,
  );
  const [generalError, setGeneralError] = useState<string | null>(null);

  const validateMutation = useValidateImport();
  const confirmMutation = useConfirmBulkImport();

  const handleFileSelected = async (file: File) => {
    setGeneralError(null);
    setUploadedFile(file);
    toast.loading("Đang phân tích và kiểm tra file Excel...", { id: "validate-file" });

    try {
      const result = await validateMutation.mutateAsync(file);
      setValidationResult(result);
      setCurrentStep(2);
      toast.success("Kiểm tra file hoàn tất! Vui lòng xem trước dữ liệu.", { id: "validate-file" });
    } catch (err) {
      const errorMsg = getAdminApiErrorMessage(
        err,
        "Không thể kiểm tra file. Vui lòng đảm bảo file đúng định dạng mẫu và thử lại.",
      );
      setGeneralError(errorMsg);
      toast.error(errorMsg, { id: "validate-file" });
    }
  };

  const handleConfirmImport = async () => {
    if (!validationResult) return;

    setGeneralError(null);
    const validRows = validationResult.rows
      .filter((r) => r.isValid)
      .map((r) => ({
        fullName: r.fullName,
        email: r.email,
        phone: r.phone || null,
      }));

    if (validRows.length === 0) {
      setGeneralError("Không có dòng hợp lệ nào để tiến hành import.");
      toast.error("Không có dòng hợp lệ nào để tiến hành import.");
      return;
    }

    toast.loading(`Đang tạo ${validRows.length} tài khoản học viên...`, { id: "confirm-import" });

    try {
      const result = await confirmMutation.mutateAsync({
        rows: validRows,
        fileName: uploadedFile?.name,
      });
      setImportResult(result);
      setCurrentStep(3);
      toast.success(`Đã tạo thành công ${result.createdCount} tài khoản học viên!`, { id: "confirm-import" });
    } catch (err) {
      const errorMsg = getAdminApiErrorMessage(
        err,
        "Không thể tạo tài khoản học viên. Vui lòng thử lại sau.",
      );
      setGeneralError(errorMsg);
      toast.error(errorMsg, { id: "confirm-import" });
    }
  };

  const handleBackToStep1 = () => {
    setCurrentStep(1);
    setUploadedFile(null);
    setValidationResult(null);
    setGeneralError(null);
  };

  const handleReset = () => {
    setCurrentStep(1);
    setUploadedFile(null);
    setValidationResult(null);
    setImportResult(null);
    setGeneralError(null);
  };

  const steps = [
    { num: 1, label: "Tải file & Chọn mẫu", icon: FileUp },
    { num: 2, label: "Xem trước & Kiểm tra", icon: ListChecks },
    { num: 3, label: "Hoàn tất import", icon: PartyPopper },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Back link & Header */}
      <div>
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-ink mb-2"
        >
          <ArrowLeft size={14} />
          <span>Quay lại Quản lý Người dùng</span>
        </Link>
        <PageHeader
          eyebrow="QUẢN TRỊ VIÊN"
          title="Thêm danh sách học viên (Bulk Import)"
          description="Nhập danh sách học viên nhanh chóng từ file Excel (.xlsx). Hệ thống tự động kiểm tra dữ liệu và gửi email kích hoạt tài khoản."
        />
      </div>

      {/* Step Indicator Wizard */}
      <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between max-w-2xl mx-auto">
          {steps.map((step, idx) => {
            const isCompleted = currentStep > step.num;
            const isCurrent = currentStep === step.num;
            const Icon = step.icon;

            return (
              <React.Fragment key={step.num}>
                {idx > 0 && (
                  <div
                    className={`h-0.5 flex-1 mx-2 sm:mx-4 transition-colors ${
                      currentStep >= step.num ? "bg-accent-600" : "bg-line"
                    }`}
                  />
                )}
                <div className="flex flex-col items-center gap-1.5 text-center">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-all ${
                      isCompleted
                        ? "bg-emerald-600 text-white shadow-xs"
                        : isCurrent
                        ? "bg-brand-700 text-white ring-4 ring-brand-100 shadow-sm"
                        : "bg-slate-100 text-ink-muted"
                    }`}
                  >
                    {isCompleted ? <Check size={16} /> : <Icon size={16} />}
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      isCurrent
                        ? "text-brand-700 font-bold"
                        : isCompleted
                        ? "text-emerald-700"
                        : "text-ink-muted"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* General Error Notice */}
      {generalError && (
        <InlineNotice tone="danger" title="Lỗi xử lý">
          {generalError}
        </InlineNotice>
      )}

      {/* Wizard Step Content */}
      {currentStep === 1 && (
        <ImportDropZone
          onFileSelected={handleFileSelected}
          isValidating={validateMutation.isPending}
        />
      )}

      {currentStep === 2 && validationResult && (
        <ImportPreviewTable
          validationResult={validationResult}
          fileName={uploadedFile?.name || "danh_sach_hoc_vien.xlsx"}
          onConfirm={handleConfirmImport}
          onBack={handleBackToStep1}
          isConfirming={confirmMutation.isPending}
        />
      )}

      {currentStep === 3 && importResult && (
        <ImportResultSummary
          result={importResult}
          onReset={handleReset}
          onNavigateToUsers={() => navigate("/admin/users")}
        />
      )}

      {/* Active Processing Modal Overlay */}
      {confirmMutation.isPending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4 text-center">
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-brand-200 animate-ping opacity-25" />
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <Loader2 size={30} className="animate-spin text-brand-600" />
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-ink">
                Đang tiến hành import học viên...
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Hệ thống đang khởi tạo tài khoản, sinh mã kích hoạt bảo mật và điều phối gửi email đến từng học viên. Quá trình này sẽ hoàn tất ngay, vui lòng không đóng trang.
              </p>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-brand-600 rounded-full animate-pulse w-full" />
            </div>
            <p className="text-[11px] font-semibold text-brand-700 uppercase tracking-wider">
              Đang lưu vào cơ sở dữ liệu & gửi email kích hoạt
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
