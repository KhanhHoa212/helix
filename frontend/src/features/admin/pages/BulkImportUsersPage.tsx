import React, { useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowLeft, Check, FileUp, ListChecks, PartyPopper, Loader2, UserCheck } from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { PageHeader, InlineNotice, Button } from "@/components/ui";
import { ImportDropZone } from "@/components/common/ImportWizard/ImportDropZone";
import { ImportPreviewTable } from "@/components/common/ImportWizard/ImportPreviewTable";
import { ImportResultSummary } from "../components/ImportResultSummary";
import { useValidateImport, useConfirmBulkImport, downloadStudentImportTemplate } from "../hooks/useBulkImport";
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
  // Idempotency key: generated once per validated file, reused across
  // confirm retries so a lost response never creates duplicate accounts.
  const confirmRequestId = useRef<string | null>(null);

  const validateMutation = useValidateImport();
  const confirmMutation = useConfirmBulkImport();

  const handleFileSelected = async (file: File) => {
    setGeneralError(null);
    setUploadedFile(file);
    toast.loading("Analyzing and validating Excel file...", { id: "validate-file" });

    try {
      const result = await validateMutation.mutateAsync(file);
      setValidationResult(result);
      confirmRequestId.current = crypto.randomUUID();
      setCurrentStep(2);
      toast.success("File validation complete! Please preview the data.", { id: "validate-file" });
    } catch (err) {
      const errorMsg = getAdminApiErrorMessage(
        err,
        "Unable to validate file. Please ensure the file matches the template format and try again.",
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
      setGeneralError("No valid rows found to import.");
      toast.error("No valid rows found to import.");
      return;
    }

    toast.loading(`Creating ${validRows.length} student accounts...`, { id: "confirm-import" });

    try {
      const result = await confirmMutation.mutateAsync({
        clientRequestId:
          confirmRequestId.current ?? (confirmRequestId.current = crypto.randomUUID()),
        rows: validRows,
        fileName: uploadedFile?.name,
      });
      setImportResult(result);
      setCurrentStep(3);
      toast.success(`Created ${result.createdCount} student accounts. Activation emails were queued.`, { id: "confirm-import" });
    } catch (err) {
      const errorMsg = getAdminApiErrorMessage(
        err,
        "Unable to create student accounts. Please try again later.",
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
    confirmRequestId.current = null;
  };

  const handleReset = () => {
    setCurrentStep(1);
    setUploadedFile(null);
    setValidationResult(null);
    setImportResult(null);
    setGeneralError(null);
    confirmRequestId.current = null;
  };

  const steps = [
    { num: 1, label: "Upload & Template", icon: FileUp },
    { num: 2, label: "Preview & Verify", icon: ListChecks },
    { num: 3, label: "Complete Import", icon: PartyPopper },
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
          <span>Back to User Management</span>
        </Link>
        <PageHeader
          eyebrow="ADMINISTRATOR"
          title="Bulk student import"
          description="Quickly import students from an Excel (.xlsx) file. The system validates the data and queues account activation emails after creation."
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
        <InlineNotice tone="danger" title="Processing error">
          {generalError}
        </InlineNotice>
      )}

      {/* Wizard Step Content */}
      {currentStep === 1 && (
        <ImportDropZone
          onFileSelected={handleFileSelected}
          isValidating={validateMutation.isPending}
          onDownloadTemplate={downloadStudentImportTemplate}
        />
      )}

      {currentStep === 2 && validationResult && (
        <ImportPreviewTable
          fileName={uploadedFile?.name || "student_list.xlsx"}
          summary={{
            totalRows: validationResult.totalRows,
            validCount: validationResult.validCount,
            errorCount: validationResult.errorCount,
          }}
          rows={validationResult.rows}
          isConfirming={confirmMutation.isPending}
          onBack={handleBackToStep1}
          validNotice={{
            title: "All data is valid",
            body: (
              <>
                All <strong>{validationResult.validCount} students</strong> are valid and ready for account creation.
              </>
            ),
          }}
          errorNotice={(errorCount, validCount) => ({
            title: "Rows with errors detected",
            body: (
              <>
                There are <strong>{errorCount} invalid rows</strong> that will be skipped.
                If you proceed, the system will only create accounts for{" "}
                <strong>{validCount} valid students</strong>. You can also go back to correct the file and upload again.
              </>
            ),
          })}
          headerAction={
            <Button
              variant="primary"
              icon={confirmMutation.isPending ? Loader2 : UserCheck}
              onClick={handleConfirmImport}
              disabled={validationResult.validCount === 0 || confirmMutation.isPending}
              className="ml-auto min-w-[190px]"
            >
              {confirmMutation.isPending
                ? "Creating accounts..."
                : `Create ${validationResult.validCount} accounts →`}
            </Button>
          }
          footerActions={
            <Button
              variant="primary"
              icon={confirmMutation.isPending ? Loader2 : UserCheck}
              onClick={handleConfirmImport}
              disabled={validationResult.validCount === 0 || confirmMutation.isPending}
              className="min-w-[210px]"
            >
              {confirmMutation.isPending
                ? "Creating accounts..."
                : `Create ${validationResult.validCount} student accounts →`}
            </Button>
          }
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
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4 text-center">
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-brand-200 animate-ping opacity-25" />
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <Loader2 size={30} className="animate-spin text-brand-600" />
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-ink">
                Importing students in progress...
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                The system is initializing accounts, generating secure activation tokens, and queuing an activation email for each student. Please do not close this page.
              </p>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-brand-600 rounded-full animate-pulse w-full" />
            </div>
            <p className="text-[11px] font-semibold text-brand-700 uppercase tracking-wider">
              Saving to database & queuing activation emails
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
