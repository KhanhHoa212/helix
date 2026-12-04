import React, { useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  FileUp,
  ListChecks,
  PartyPopper,
  Loader2,
  UserCheck,
  AlertCircle,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { PageHeader, Button, formatStatusLabel } from "@/components/ui";
import { ImportDropZone } from "@/components/common/ImportWizard/ImportDropZone";
import { ImportPreviewTable } from "@/components/common/ImportWizard/ImportPreviewTable";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { ImportResultSummary } from "../components/ImportResultSummary";
import {
  ClassAdmissionSelector,
  EMPTY_CLASS_ADMISSION,
  type ClassAdmissionValue,
} from "../components/ClassAdmissionSelector";
import { ClassCapacityBanner } from "../components/ClassCapacityBanner";
import {
  useValidateImport,
  useConfirmBulkImport,
  useClassLookup,
  downloadStudentImportTemplate,
} from "../hooks/useBulkImport";
import { getAdminApiErrorMessage } from "../hooks/useUsers";
import type {
  BulkImportValidationResult,
  BulkImportResult,
  ClassLookupProgram,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

function findSelectedClass(
  programs: ClassLookupProgram[] | undefined,
  classId: number | null,
) {
  if (!programs || classId === null) return null;
  for (const program of programs) {
    for (const course of program.courses) {
      const match = course.classes.find(
        (classItem) => classItem.id === classId,
      );
      if (match) return { classItem: match, program };
    }
  }
  return null;
}

export default function BulkImportUsersPage() {
  const navigate = useNavigate();
  const { t } = useTranslation("admin");
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [validationResult, setValidationResult] =
    useState<BulkImportValidationResult | null>(null);
  const [importResult, setImportResult] = useState<BulkImportResult | null>(
    null,
  );
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [classAdmission, setClassAdmission] = useState<ClassAdmissionValue>(
    EMPTY_CLASS_ADMISSION,
  );
  // Idempotency key: generated once per validated file, reused across
  // confirm retries so a lost response never creates duplicate accounts.
  const confirmRequestId = useRef<string | null>(null);

  const validateMutation = useValidateImport();
  const confirmMutation = useConfirmBulkImport();
  const classLookup = useClassLookup();

  const selection = useMemo(
    () => findSelectedClass(classLookup.data, classAdmission.classId),
    [classLookup.data, classAdmission.classId],
  );
  const selectedClass = selection?.classItem ?? null;
  const programNotActive =
    selection !== null && selection.program.status !== "Active";
  const classSelectionReady = selectedClass !== null && !programNotActive;
  const selectionMessage =
    selection !== null && programNotActive
      ? t("bulkImport.classAdmission.programNotActive", {
          program: selection.program.name,
          status: formatStatusLabel(selection.program.status),
        })
      : t("bulkImport.classAdmission.selectionRequired");
  // Only New and Existing rows take a seat; rows already in the class or deactivated are skipped.
  const accountCounts = useMemo(() => {
    const rows = validationResult?.rows ?? [];
    const count = (status: string) =>
      rows.filter((row) => row.isValid && row.accountStatus === status).length;
    const existing = count("Existing");
    return {
      existing,
      skipped: count("AlreadyInClass") + count("Inactive"),
      actionable: count("New") + existing,
    };
  }, [validationResult]);
  const capacityExceeded = Boolean(
    selectedClass &&
      validationResult &&
      accountCounts.actionable + selectedClass.enrolledCount >
        selectedClass.capacity,
  );
  const confirmDisabled =
    !validationResult ||
    !classSelectionReady ||
    accountCounts.actionable === 0 ||
    capacityExceeded ||
    confirmMutation.isPending;

  const handleFileSelected = async (file: File) => {
    if (!classSelectionReady) {
      const errorMsg = selectionMessage;
      setGeneralError(errorMsg);
      toast.error(errorMsg);
      return;
    }

    setGeneralError(null);
    setUploadedFile(file);
    toast.loading(t("bulkImport.validatingToast"), { id: "validate-file" });

    try {
      // The class is sent so existing student accounts are classified, not rejected.
      const result = await validateMutation.mutateAsync({
        file,
        classId: selectedClass?.id ?? null,
      });
      // The confirm button is gated on the class's seat count: refresh it now, right
      // before the admin decides, so seats freed elsewhere (drop, transfer) are counted.
      // The server still re-checks capacity on confirm.
      void classLookup.refetch();
      setValidationResult(result);
      confirmRequestId.current = crypto.randomUUID();
      setCurrentStep(2);
      toast.success(t("bulkImport.validationSuccessToast"), {
        id: "validate-file",
      });
    } catch (err) {
      const errorMsg = getAdminApiErrorMessage(
        err,
        t("bulkImport.validationErrorToast"),
      );
      setGeneralError(errorMsg);
      toast.error(errorMsg, { id: "validate-file" });
    }
  };

  const handleConfirmImport = async () => {
    if (!validationResult) return;

    const classId = selectedClass?.id ?? null;
    if (!classSelectionReady || classId === null) {
      const errorMsg = selectionMessage;
      setGeneralError(errorMsg);
      toast.error(errorMsg);
      return;
    }

    if (capacityExceeded) {
      const errorMsg = t("bulkImport.classCapacity.exceeded");
      setGeneralError(errorMsg);
      toast.error(errorMsg);
      return;
    }

    setGeneralError(null);
    // Skipped rows are sent too: the server re-classifies every row and reports them as skipped.
    const validRows = validationResult.rows
      .filter((r) => r.isValid)
      .map((r) => ({
        fullName: r.fullName,
        email: r.email,
        phone: r.phone || null,
      }));

    if (validRows.length === 0) {
      setGeneralError(t("bulkImport.noValidRows"));
      toast.error(t("bulkImport.noValidRows"));
      return;
    }

    toast.loading(
      t("bulkImport.creatingToast", { count: accountCounts.actionable }),
      { id: "confirm-import" },
    );

    try {
      const result = await confirmMutation.mutateAsync({
        clientRequestId:
          confirmRequestId.current ??
          (confirmRequestId.current = crypto.randomUUID()),
        rows: validRows,
        fileName: uploadedFile?.name,
        classId,
      });
      setImportResult(result);
      setCurrentStep(3);
      toast.success(
        t("bulkImport.confirmSuccessSummaryToast", {
          count: result.createdCount + (result.enrolledExistingCount ?? 0),
        }),
        { id: "confirm-import" },
      );
    } catch (err) {
      const errorMsg = getAdminApiErrorMessage(
        err,
        t("bulkImport.confirmErrorToast"),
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
    setClassAdmission(EMPTY_CLASS_ADMISSION);
    confirmRequestId.current = null;
  };

  const steps = [
    { num: 1, label: t("bulkImport.stepUpload"), icon: FileUp },
    { num: 2, label: t("bulkImport.stepPreview"), icon: ListChecks },
    { num: 3, label: t("bulkImport.stepComplete"), icon: PartyPopper },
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
          <span>{t("bulkImport.backLink")}</span>
        </Link>
        <PageHeader
          eyebrow={t("bulkImport.eyebrow")}
          title={t("bulkImport.title")}
          description={t("bulkImport.description")}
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

      {/* General Error Notice in Step 2 or 3 */}
      {currentStep !== 1 && generalError && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-rose-200/90 bg-rose-50/80 p-3.5 text-xs text-rose-800 transition-all duration-200 shadow-xs"
          role="alert"
        >
          <AlertCircle
            size={16}
            className="mt-0.5 shrink-0 text-rose-600 -translate-y-px"
            aria-hidden="true"
          />
          <div className="flex-1 space-y-0.5">
            <h4 className="text-xs font-bold text-rose-950 leading-snug">
              {t("bulkImport.processingError")}
            </h4>
            <p className="mb-0 text-rose-800/90 leading-relaxed font-normal">
              {generalError}
            </p>
          </div>
        </div>
      )}

      {/* Wizard Step Content */}
      {currentStep === 1 && (
        <div className="space-y-6">
          <ClassAdmissionSelector
            programs={classLookup.data ?? []}
            value={classAdmission}
            onChange={setClassAdmission}
            loading={classLookup.isPending}
            fetching={classLookup.isFetching}
            hasError={classLookup.isError}
            onRetry={() => void classLookup.refetch()}
            disabled={validateMutation.isPending}
          />
          <ImportDropZone
            onFileSelected={handleFileSelected}
            isValidating={validateMutation.isPending}
            onDownloadTemplate={downloadStudentImportTemplate}
            serverError={generalError}
            onClearServerError={() => setGeneralError(null)}
            proceedDisabled={!classSelectionReady}
            proceedHint={selectionMessage}
          />
        </div>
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
          topNotice={
            selectedClass ? (
              <ClassCapacityBanner
                className={selectedClass.name}
                enrolledCount={selectedClass.enrolledCount}
                capacity={selectedClass.capacity}
                incomingCount={accountCounts.actionable}
              />
            ) : undefined
          }
          validNotice={{
            title: t("bulkImport.allDataValidTitle"),
            body: (
              <>
                {t("bulkImport.allDataValidBody", {
                  count: validationResult.validCount,
                })}
                {accountCounts.existing + accountCounts.skipped > 0 && (
                  <span className="mt-1 block font-semibold">
                    {tr("imports:accountSummary", {
                      existing: accountCounts.existing,
                      skipped: accountCounts.skipped,
                    })}
                  </span>
                )}
              </>
            ),
          }}
          errorNotice={(errorCount, validCount) => ({
            title:
              validCount === 0
                ? t("bulkImport.allRowsInvalidTitle")
                : t("bulkImport.errorsDetectedTitle"),
            body:
              validCount === 0 ? (
                <>{t("bulkImport.allRowsInvalidBody", { count: errorCount })}</>
              ) : (
                <>
                  {t("bulkImport.errorsDetectedBody", {
                    errorCount,
                    validCount,
                  })}
                </>
              ),
          })}
          headerAction={
            <Button
              variant="primary"
              icon={confirmMutation.isPending ? Loader2 : UserCheck}
              onClick={handleConfirmImport}
              disabled={confirmDisabled}
              className="ml-auto min-w-[190px]"
            >
              {confirmMutation.isPending
                ? t("bulkImport.creatingAccountsBtn")
                : accountCounts.actionable === 0
                  ? t("bulkImport.noActionableAccounts")
                  : t("bulkImport.importStudentsBtn", {
                      count: accountCounts.actionable,
                    })}
            </Button>
          }
          footerActions={
            <Button
              variant="primary"
              icon={confirmMutation.isPending ? Loader2 : UserCheck}
              onClick={handleConfirmImport}
              disabled={confirmDisabled}
              className="min-w-[210px]"
            >
              {confirmMutation.isPending
                ? t("bulkImport.creatingAccountsBtn")
                : accountCounts.actionable === 0
                  ? t("bulkImport.noActionableAccounts")
                  : t("bulkImport.importStudentsBtn", {
                      count: accountCounts.actionable,
                    })}
            </Button>
          }
        />
      )}

      {currentStep === 3 && importResult && (
        <ImportResultSummary
          result={importResult}
          onReset={handleReset}
          onNavigateToUsers={() => navigate("/admin/users")}
          onNavigateToClass={
            importResult.classId
              ? () =>
                  navigate(
                    `/admin/academic/classes/${importResult.classId}/students`,
                  )
              : undefined
          }
        />
      )}

      {/* Active Processing Modal Overlay */}
      {confirmMutation.isPending && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4 text-center">
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-brand-200 animate-ping opacity-25" />
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <DolphinSpinner size={30} className="text-brand-600" />
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-ink">
                {t("bulkImport.modalTitle")}
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                {t("bulkImport.modalDesc")}
              </p>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-brand-600 rounded-full animate-pulse w-full" />
            </div>
            <p className="text-[11px] font-semibold text-brand-700 uppercase tracking-wider">
              {t("bulkImport.modalStatus")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
