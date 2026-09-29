import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, Send } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Button,
  DataTable,
  Field,
  InlineNotice,
  PageHeader,
  buttonClassName,
} from "@/components/ui";
import { studentImportsApi } from "@/features/student-imports/api/studentImportsApi";
import { useSubmitImportBatch } from "@/features/student-imports/hooks/useStudentImports";
import ImportRequestError from "@/features/student-imports/components/ImportRequestError";
import type {
  ImportValidationResult,
  SubmitImportBatchInput,
} from "@/features/student-imports/types";
import { cn } from "@/shared/utils/cn";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export default function StudentImportPage() {
  const navigate = useNavigate();
  const submit = useSubmitImportBatch();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportValidationResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [validating, setValidating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dragging, setDragging] = useState(false);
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
    requestId.current = null;
    setValidating(false);
    setPreview(null);
    setError(null);
    setFile(null);
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".xlsx")) {
      setError(
        new Error("Choose an Excel .xlsx file using the provided template."),
      );
      return;
    }
    if (selected.size === 0 || selected.size > MAX_FILE_BYTES) {
      setError(new Error("Choose a non-empty file no larger than 5 MB."));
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
      )
        setError(cause);
    } finally {
      if (validationRequest.current === controller) setValidating(false);
    }
  }

  async function submitForReview() {
    if (!payload.current || submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      // Preserve this exact payload and request ID after failures so retry is idempotent.
      const batch = await submit.mutateAsync(payload.current);
      toast.success("Student list submitted for review.");
      navigate(`/hope-school/import/history/${batch.id}`, { replace: true });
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="HOPE SCHOOL"
        title="Import students"
        description="Prepare a student list for Coordinator or Admin review. Accounts are created only after approval."
      />
      <div className="flex flex-wrap gap-3">
        <Link
          to="/hope-school/import/history"
          className={buttonClassName({ variant: "secondary" })}
        >
          View import history
        </Link>
        <Button
          variant="secondary"
          icon={Download}
          disabled={downloading}
          onClick={() => void downloadTemplate()}
        >
          {downloading ? "Downloading…" : "Download .xlsx template"}
        </Button>
      </div>
      <InlineNotice title="Every row must be valid before submission">
        Use the Students sheet in the template: full name and email are required
        (maximum 150 characters each); phone is optional. Upload 1–500 students
        in a .xlsx file up to 5 MB. Correct every invalid row and upload again.
      </InlineNotice>
      <section className="rounded-xl border border-line bg-white p-5">
        <h2 className="mb-4 text-lg font-bold text-ink">
          1. Upload and validate
        </h2>
        <div
          className={cn(
            "rounded-lg border-2 border-dashed p-6",
            dragging ? "border-brand-600 bg-brand-50" : "border-line",
          )}
          onDragOver={(event) => {
            event.preventDefault();
            if (!submit.isPending) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            selectFile(event.dataTransfer.files[0]);
          }}
        >
          <Field
            label="Student list (.xlsx)"
            hint="Choose a file or drop it here."
          >
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={submit.isPending}
              onChange={(event) => selectFile(event.target.files?.[0])}
              className="w-full min-w-0 text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-brand-50 file:px-3 file:py-2 file:text-brand-800"
            />
          </Field>
          {file && (
            <p className="mt-3 break-all text-sm text-ink-muted">
              {file.name} · {(file.size / 1024).toFixed(1)} KB
            </p>
          )}
        </div>
        <Button
          icon={FileSpreadsheet}
          disabled={!file || validating || submit.isPending}
          onClick={() => void validateFile()}
          className="mt-4"
        >
          {validating ? "Validating file…" : "Validate file"}
        </Button>
      </section>
      {error ? <ImportRequestError error={error} /> : null}
      {preview && (
        <section className="space-y-4 rounded-xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold text-ink">2. Review student list</h2>
          <p className="text-sm text-ink-muted" role="status">
            {preview.totalRows} rows · {preview.validCount} valid ·{" "}
            {preview.errorCount} invalid
          </p>
          {!canSubmit && (
            <InlineNotice tone="warning" title="Submission is blocked">
              Correct all errors in the file, then select and validate it again.
              No rows will be silently skipped.
            </InlineNotice>
          )}
          <div className="max-h-[32rem] overflow-auto">
            <DataTable
              rows={preview.rows}
              rowKey="rowNumber"
              emptyTitle="No student rows found"
              emptyText="Add at least one student to the template and upload it again."
              columns={[
                { key: "rowNumber", label: "Excel row" },
                {
                  key: "fullName",
                  label: "Full name",
                  render: (row) => row.fullName || "—",
                },
                {
                  key: "email",
                  label: "Email",
                  render: (row) => row.email || "—",
                },
                {
                  key: "phone",
                  label: "Phone",
                  render: (row) => row.phone || "—",
                },
                {
                  key: "errors",
                  label: "Validation",
                  render: (row) =>
                    row.isValid ? (
                      <span className="text-emerald-700">Valid</span>
                    ) : (
                      <span className="text-red-700">
                        {row.errors.map((item) => item.message).join(" · ")}
                      </span>
                    ),
                },
              ]}
            />
          </div>
          <Button
            icon={Send}
            disabled={!canSubmit || validating || submit.isPending}
            onClick={() => void submitForReview()}
          >
            {submit.isPending ? "Submitting…" : "Submit for review"}
          </Button>
        </section>
      )}
    </div>
  );
}
