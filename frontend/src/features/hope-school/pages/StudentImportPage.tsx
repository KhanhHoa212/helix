import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  FileUp,
  History,
  ListChecks,
  Loader2,
  Send,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "@/shared/utils/toast";
import { Button, PageHeader } from "@/components/ui";
import { ImportDropZone } from "@/components/common/ImportWizard/ImportDropZone";
import { ImportPreviewTable } from "@/components/common/ImportWizard/ImportPreviewTable";
import { studentImportsApi } from "@/features/student-imports/api/studentImportsApi";
import { useSubmitImportBatch } from "@/features/student-imports/hooks/useStudentImports";
import ImportRequestError from "@/features/student-imports/components/ImportRequestError";
import type { SubmitImportBatchInput } from "@/features/student-imports/types";
import type { ImportValidationResult } from "@/features/student-imports/types";

export default function StudentImportPage() {
  const navigate = useNavigate();
  const submit = useSubmitImportBatch();

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportValidationResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [validating, setValidating] = useState(false);

  const validationRequest = useRef<AbortController | null>(null);
  const payload = useRef<SubmitImportBatchInput | null>(null);
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => () => validationRequest.current?.abort(), []);

  function selectFile(selected: File | undefined) {
    if (submitting.current) return;
    validationRequest.current?.abort();
    validationRequest.current = null;
    payload.current = null;
    requestId.current = crypto.randomUUID();
    setValidating(false);
    setPreview(null);
    setError(null);
    setFile(null);

    if (!selected) return;
    setFile(selected);
    requestId.current = crypto.randomUUID();
    void validateFile(selected);
  }

  async function downloadTemplate() {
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
  }

  async function validateFile(target?: File) {
    const current = target ?? file;
    if (!current || submitting.current) return;
    validationRequest.current?.abort();
    const controller = new AbortController();
    validationRequest.current = controller;
    payload.current = null;
    setPreview(null);
    setError(null);
    setValidating(true);

    try {
      const result = await studentImportsApi.validate(current, {
        signal: controller.signal,
      });

      if (controller.signal.aborted || validationRequest.current !== controller)
        return;

      setPreview(result);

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
          fileName: current.name,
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

  function handleBackToUpload() {
    validationRequest.current?.abort();
    validationRequest.current = null;
    payload.current = null;
    requestId.current = null;
    setPreview(null);
    setError(null);
    setFile(null);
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

  const steps = [
    { num: 1, label: "Upload & Validate", icon: FileUp },
    { num: 2, label: "Preview & Submit", icon: ListChecks },
  ];
  const currentStep = preview ? 2 : 1;

  return (
    <div className="space-y-6 pb-12">
      {/* Back link & Header */}
      <div>
        <Link
          to="/hope-school-rep/import/history"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-ink mb-2"
        >
          <History size={14} />
          <span>Import history</span>
        </Link>
        <PageHeader
          eyebrow="HOPE SCHOOL"
          title="Import Students"
          description="Upload and validate Excel student rosters for Coordinator review. Student accounts are created upon approval."
        />
      </div>

      {/* Step Indicator Wizard */}
      <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-center gap-6 sm:gap-10 max-w-xl mx-auto">
          {steps.map((step, idx) => {
            const isCompleted = currentStep > step.num;
            const isCurrent = currentStep === step.num;
            const Icon = step.icon;

            return (
              <React.Fragment key={step.num}>
                {idx > 0 && (
                  <div
                    className={`h-0.5 w-24 sm:w-40 transition-colors ${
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
      {error ? <ImportRequestError error={error} /> : null}

      {/* Step 1: Upload */}
      {!preview && (
        <ImportDropZone
          onFileSelected={selectFile}
          isValidating={validating}
          onDownloadTemplate={downloadTemplate}
        />
      )}

      {/* Step 2: Preview & Submit */}
      {preview && (
        <ImportPreviewTable
          fileName={file?.name || "student_list.xlsx"}
          summary={{
            totalRows: preview.totalRows,
            validCount: preview.validCount,
            errorCount: preview.errorCount,
          }}
          rows={preview.rows}
          isConfirming={submit.isPending}
          onBack={handleBackToUpload}
          validRowNote="Ready to submit"
          validNotice={{
            title: "All data is valid",
            body: (
              <>
                All <strong>{preview.validCount} students</strong> are valid and ready to submit for Coordinator review.
              </>
            ),
          }}
          errorNotice={(errorCount) => ({
            title: "Rows with errors detected",
            body: (
              <>
                There are <strong>{errorCount} invalid rows</strong> that must be corrected in Excel.
                Submission requires <strong>zero errors</strong> — please fix the file and upload again.
              </>
            ),
          })}
          headerAction={
            <Button
              variant="primary"
              icon={submit.isPending ? Loader2 : Send}
              onClick={() => void submitForReview()}
              disabled={!canSubmit || submit.isPending}
              className="ml-auto min-w-[190px]"
            >
              {submit.isPending ? "Submitting…" : "Submit for review →"}
            </Button>
          }
          footerActions={
            <Button
              variant="primary"
              icon={submit.isPending ? Loader2 : Send}
              onClick={() => void submitForReview()}
              disabled={!canSubmit || submit.isPending}
              className="min-w-[210px]"
            >
              {submit.isPending ? "Submitting…" : "Submit for review →"}
            </Button>
          }
        />
      )}
    </div>
  );
}
