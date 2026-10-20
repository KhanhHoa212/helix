import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Clock,
  Download,
  FileText,
  Paperclip,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  InlineNotice,
  PageHeader,
  StatusBadge,
  Toast,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { AssignmentAttachment } from "@/features/assignments/types";
import type { SubmissionFile } from "@/features/submissions/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { fileSubmissionState } from "@/features/student/fileSubmissionState";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";

export default function AssignmentDetailPage() {
  const { assignmentId } = useParams();
  return <AssignmentDetail key={assignmentId} assignmentId={assignmentId} />;
}

function AssignmentDetail({ assignmentId }: { assignmentId?: string }) {
  const navigate = useNavigate();
  const assignmentIdNumber = Number(assignmentId);
  const validId =
    /^\d+$/.test(assignmentId ?? "") &&
    Number.isSafeInteger(assignmentIdNumber) &&
    assignmentIdNumber > 0;

  const [textResponse, setTextResponse] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [withdrawing, setWithdrawing] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const mutationLock = useRef(false);
  const fileLock = useRef(false);
  const [openingFile, setOpeningFile] = useState(false);
  const request = useRef<{ text: string; files: File[]; key: string } | null>(
    null,
  );
  const navigation = useUnsavedChanges(
    busy || Boolean(textResponse.trim() || files.length),
  );

  const resource = useApiResource(
    async (signal) => {
      const page = await assignmentsApi.list(
        { assignmentId: assignmentIdNumber, pageNumber: 1, pageSize: 1 },
        { signal },
      );
      const assignment = pageItems(page).find(
        (item) => String(item.id) === String(assignmentId),
      );
      if (!assignment) {
        throw new ApiError({
          message: "Assignment not found.",
          status: 404,
        });
      }
      return assignment;
    },
    [assignmentId],
    { enabled: validId },
  );

  const attachments = useApiResource(
    (signal) => assignmentsApi.attachments(assignmentIdNumber, { signal }),
    [assignmentIdNumber],
    { enabled: validId },
  );

  const assignment = resource.data;
  const state = assignment ? fileSubmissionState(assignment) : null;
  const current = state?.current;

  const addFiles = (newFiles: FileList | null) => {
    if (busy || !newFiles || newFiles.length === 0) return;
    const maxFiles = assignment?.maxSubmissionFiles || 3;

    const accepted: File[] = [];
    for (let i = 0; i < newFiles.length; i++) {
      const file = newFiles[i];
      if (file.size === 0) {
        setNotice({ tone: "danger", text: `File "${file.name}" is empty.` });
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setNotice({
          tone: "danger",
          text: `File "${file.name}" exceeds the 10 MB limit.`,
        });
        continue;
      }
      if (files.length + accepted.length >= maxFiles) {
        setNotice({
          tone: "danger",
          text: `You can upload a maximum of ${maxFiles} files.`,
        });
        break;
      }
      accepted.push(file);
    }

    if (accepted.length > 0) {
      setFiles((prev) => [...prev, ...accepted]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleOpenConfirm = () => {
    if (busy) return;
    if (!textResponse.trim() && files.length === 0) {
      setNotice({
        tone: "danger",
        text: "Please provide either a text response or at least one file before submitting.",
      });
      return;
    }
    setConfirmSubmitOpen(true);
  };

  const executeSubmit = async () => {
    if (mutationLock.current || !assignment) return;
    if (!fileSubmissionState(assignment).canSubmit) {
      setConfirmSubmitOpen(false);
      setNotice({
        tone: "danger",
        text: "This assignment is no longer accepting a submission. Refresh its status.",
      });
      return;
    }
    if (!textResponse.trim() && !files.length) return;
    mutationLock.current = true;
    setBusy(true);
    setConfirmSubmitOpen(false);
    const text = textResponse.trim();
    if (
      !request.current ||
      request.current.text !== text ||
      request.current.files.length !== files.length ||
      request.current.files.some((file, index) => file !== files[index])
    ) {
      request.current = { text, files: [...files], key: crypto.randomUUID() };
    }
    try {
      await submissionsApi.create(
        {
          assignmentId: assignmentIdNumber,
          textResponse: textResponse.trim() || undefined,
          files,
          idempotencyKey: request.current.key,
        },
        (event) =>
          setProgress(
            event.total ? Math.round((event.loaded * 100) / event.total) : 0,
          ),
      );
      setTextResponse("");
      setFiles([]);
      request.current = null;
      setNotice({
        tone: "success",
        text: "Your assignment has been submitted successfully.",
      });
      resource.reload();
    } catch (error) {
      // Preserve inputs in state if network fails
      setNotice({
        tone: "danger",
        text: `Submission failed: ${normalizeApiError(error).message}. Your draft is preserved.`,
      });
    } finally {
      mutationLock.current = false;
      setBusy(false);
      setProgress(0);
    }
  };

  const withdraw = async () => {
    if (!current || mutationLock.current || !state?.canWithdraw) return;
    mutationLock.current = true;
    setBusy(true);
    try {
      await submissionsApi.withdraw(current.id, current.updatedAt);
      setWithdrawing(false);
      setNotice({
        tone: "success",
        text: "Submission has been withdrawn. You may submit again before the deadline.",
      });
      resource.reload();
    } catch (error) {
      setNotice({
        tone: "danger",
        text: normalizeApiError(error).message,
      });
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };

  const openFile = async (loadUrl: () => Promise<string>) => {
    if (fileLock.current) return;
    fileLock.current = true;
    setOpeningFile(true);
    // Open synchronously inside the click so browsers do not block the signed URL.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    try {
      if (!tab) throw new Error("Allow pop-ups to open the file.");
      tab.location.replace(await loadUrl());
    } catch (error) {
      tab?.close();
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      fileLock.current = false;
      setOpeningFile(false);
    }
  };
  const openAttachment = (item: AssignmentAttachment) =>
    openFile(() =>
      assignmentsApi.attachmentAccess(assignmentIdNumber, item.id),
    );

  const openSubmissionFile = (item: SubmissionFile) => {
    if (!current) return;
    return openFile(
      async () => (await submissionsApi.fileAccess(current.id, item.id)).url,
    );
  };

  if (!validId)
    return <ErrorState error={{ message: "Invalid assignment." }} />;
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  if (!assignment)
    return <ErrorState error={{ message: "Assignment not found." }} />;
  if (assignment.hasInteractiveExercise)
    return (
      <Navigate to={`/student/assignments/${assignment.id}/exercise`} replace />
    );

  // Business rule evaluations
  const { isPastDue, canSubmit, canWithdraw, maxAttempts } = state!;

  return (
    <main className="grid gap-6">
      {/* Navigation Header */}
      <div>
        <Button
          size="sm"
          variant="ghost"
          icon={ArrowLeft}
          onClick={() =>
            navigate(
              assignment.sessionId
                ? studentSlotPath(assignment.classId, assignment.sessionId)
                : "/student/assignments",
            )
          }
          className="mb-3 text-ink-muted hover:text-ink"
        >
          {assignment.sessionId ? "Back to slot" : "Back to assignments"}
        </Button>
        <PageHeader
          eyebrow={
            <span className="text-brand-800">
              STUDENT · {assignment.className?.toUpperCase()}
            </span>
          }
          title={assignment.title}
          description={`Skill area: ${assignment.skillAreaName} · Maximum Score: ${assignment.maxScore} pts`}
          meta={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={assignment.status || "Unknown"} />
              {isPastDue ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">
                  <Clock size={13} /> Past Due
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-muted">
                  <Calendar size={13} /> Due{" "}
                  {new Date(assignment.deadline).toLocaleString()}
                </span>
              )}
            </div>
          }
        />
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: Instructions and Reference Attachments (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-xl border border-line bg-white p-6 shadow-xs space-y-4">
            <div className="border-b border-line pb-3">
              <h2 className="text-base font-extrabold text-ink">
                Assignment Instructions
              </h2>
            </div>
            <div className="prose prose-sm max-w-none text-ink-muted leading-relaxed whitespace-pre-line">
              {assignment.instructions ||
                "No detailed instructions provided by mentor."}
            </div>

            {/* Reference Materials / Attachments from Mentor */}
            <div className="pt-4 border-t border-line space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle flex items-center gap-2">
                <Paperclip size={14} />
                Mentor Reference Materials ({(attachments.data || []).length})
              </h3>
              {attachments.loading ? (
                <p role="status" className="text-sm text-ink-muted">
                  Loading reference files…
                </p>
              ) : attachments.error ? (
                <ErrorState
                  error={attachments.error}
                  onRetry={attachments.reload}
                />
              ) : (attachments.data || []).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {attachments.data?.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={openingFile}
                      onClick={() => openAttachment(item)}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg border border-line bg-surface-muted hover:border-brand-300 hover:bg-brand-50/50 text-left transition group cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText
                          size={18}
                          className="text-brand-700 shrink-0"
                        />
                        <span className="text-xs font-semibold text-ink group-hover:text-brand-900 truncate">
                          {item.fileName}
                        </span>
                      </div>
                      <Download
                        size={15}
                        className="text-ink-subtle group-hover:text-brand-700 shrink-0"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-subtle italic">
                  No reference files attached to this assignment.
                </p>
              )}
            </div>
          </section>

          {/* Submission Guidelines & Policy Card */}
          <section className="rounded-xl border border-line bg-[#fbfcfd] p-5 text-xs text-ink-muted space-y-2">
            <h4 className="font-bold text-ink flex items-center gap-2">
              <AlertCircle size={15} className="text-brand-700" />
              Submission Guidelines
            </h4>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Maximum file limit:{" "}
                <strong>{assignment.maxSubmissionFiles || 3} file(s)</strong>{" "}
                (up to 10 MB per file).
              </li>
              <li>
                Resubmission policy:{" "}
                <strong>
                  {assignment.allowResubmission
                    ? `Allowed before deadline (max ${maxAttempts} total attempts)`
                    : "Single submission only (resubmission not permitted)"}
                </strong>
                .
              </li>
              {assignment.latePenaltyPercent > 0 && (
                <li>
                  Late penalty:{" "}
                  <strong>{assignment.latePenaltyPercent}%</strong> penalty when
                  submitted after deadline.
                </li>
              )}
            </ul>
          </section>
        </div>

        {/* Right Column: Submission Status / Submission Action Card (1 Col) */}
        <div className="space-y-6">
          <section className="rounded-xl border border-line bg-white p-6 shadow-xs space-y-5">
            <div className="border-b border-line pb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-ink">
                Your Submission
              </h2>
              {current && <StatusBadge status={current.status || "Unknown"} />}
            </div>

            {/* State 1: Already Submitted */}
            {current ? (
              <div className="space-y-4">
                <div className="rounded-lg bg-surface-muted p-4 space-y-3 border border-line">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>Status:</span>
                    <strong className="text-ink">{current.status}</strong>
                  </div>
                  {current.submittedAt && (
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Submitted at:</span>
                      <strong className="text-ink">
                        {new Date(current.submittedAt).toLocaleString()}
                      </strong>
                    </div>
                  )}
                  {current.textResponse && (
                    <div className="pt-2 border-t border-line space-y-1">
                      <span className="text-[11px] font-bold text-ink-subtle uppercase">
                        Your text response:
                      </span>
                      <p className="text-xs text-ink bg-white p-2.5 rounded border border-line whitespace-pre-wrap">
                        {current.textResponse}
                      </p>
                    </div>
                  )}
                </div>

                {/* Submitted Files List */}
                {current.files.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-ink-subtle uppercase tracking-wider block">
                      Uploaded Files ({current.files.length})
                    </span>
                    <div className="grid gap-2">
                      {current.files.map((file) => (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-line p-2.5 bg-white text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText
                              size={16}
                              className="text-brand-700 shrink-0"
                            />
                            <span className="truncate font-medium text-ink">
                              {file.fileName}
                            </span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={openingFile}
                            icon={Download}
                            onClick={() => openSubmissionFile(file)}
                          >
                            Download
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Returned Evaluation / Mentor Grade & Feedback */}
                {current.status === "Returned" && current.currentGrade && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 uppercase">
                        Evaluation Result
                      </span>
                      <strong className="text-base font-extrabold text-emerald-800">
                        {current.currentGrade.score} / {assignment.maxScore} pts
                      </strong>
                    </div>
                    <div className="pt-2 border-t border-emerald-200/60">
                      <span className="text-[11px] font-bold text-emerald-900">
                        Mentor Feedback:
                      </span>
                      <p className="text-xs text-emerald-950 mt-1 italic leading-relaxed">
                        "{current.currentGrade.feedback}"
                      </p>
                    </div>
                    {current.currentGrade.changeReason && (
                      <p className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/40">
                        Adjustment note: {current.currentGrade.changeReason}
                      </p>
                    )}
                  </div>
                )}

                {/* Withdraw Submission Button (Guarded by Deadline) */}
                {canWithdraw && (
                  <div className="pt-2 border-t border-line">
                    <Button
                      variant="secondary"
                      icon={Trash2}
                      onClick={() => setWithdrawing(true)}
                      className="w-full text-red-600 hover:text-red-700 hover:border-red-300"
                    >
                      Withdraw submission
                    </Button>
                    <p className="text-[11px] text-ink-subtle text-center mt-2">
                      You may withdraw your work and resubmit before the
                      deadline.
                    </p>
                  </div>
                )}
              </div>
            ) : canSubmit ? (
              /* State 2: Form to Upload & Submit */
              <div className="space-y-4">
                {/* Text Response Field */}
                <div>
                  <label
                    htmlFor="student-text-response"
                    className="block text-xs font-bold text-ink mb-1.5"
                  >
                    Written Response (optional)
                  </label>
                  <textarea
                    id="student-text-response"
                    rows={4}
                    disabled={busy}
                    value={textResponse}
                    onChange={(e) => setTextResponse(e.target.value)}
                    placeholder="Type your answer or add comments for your mentor..."
                    className="w-full rounded-lg border border-line p-3 text-base md:text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  />
                </div>

                {/* Drag and Drop File Upload Area */}
                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5">
                    Attach Files ({files.length}/
                    {assignment.maxSubmissionFiles || 3})
                  </label>
                  <label
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      addFiles(event.dataTransfer.files);
                    }}
                    className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-line hover:border-brand-400 rounded-xl bg-[#fafbfc] hover:bg-brand-50/30 transition cursor-pointer text-center"
                  >
                    <Upload size={22} className="text-brand-600 mb-2" />
                    <span className="text-xs font-bold text-brand-900">
                      Click to browse or drop files here
                    </span>
                    <span className="text-[11px] text-ink-subtle mt-1">
                      PDF, DOCX, TXT, images up to 10 MB each
                    </span>
                    <input
                      type="file"
                      multiple
                      disabled={busy}
                      className="sr-only"
                      onChange={(e) => {
                        addFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {/* Selected File Chips */}
                {files.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold text-ink-subtle uppercase block">
                      Ready to upload:
                    </span>
                    <div className="space-y-1.5">
                      {files.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg border border-line bg-surface-muted text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText
                              size={15}
                              className="text-brand-700 shrink-0"
                            />
                            <span className="truncate font-medium text-ink">
                              {file.name}
                            </span>
                            <span className="text-[10px] text-ink-subtle shrink-0">
                              ({Math.round(file.size / 1024)} KB)
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => removeFile(idx)}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-red-700 hover:text-red-800 cursor-pointer"
                            title="Remove file"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Progress Bar during upload */}
                {busy && (
                  <div className="space-y-1.5 pt-2">
                    <div className="flex justify-between text-xs text-brand-900 font-bold">
                      <span>Uploading submission...</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-line overflow-hidden">
                      <div
                        className="h-full bg-brand-600 transition-all duration-200"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Submit Action Button */}
                <Button
                  icon={Send}
                  disabled={
                    busy || (!textResponse.trim() && files.length === 0)
                  }
                  onClick={handleOpenConfirm}
                  className="w-full"
                >
                  {busy ? `Submitting (${progress}%)` : "Submit assignment"}
                </Button>
              </div>
            ) : (
              /* State 3: Closed or cannot submit */
              <InlineNotice
                tone="info"
                title={
                  state!.remainingAttempts === 0
                    ? "No submission attempts remain"
                    : "Submissions are closed"
                }
              >
                {state!.remainingAttempts === 0
                  ? "The permitted attempts for this assignment have been used. Contact your mentor."
                  : isPastDue
                    ? "The deadline for this assignment has expired and late submissions are not accepted."
                    : "This assignment is currently not accepting submissions."}
              </InlineNotice>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={navigation.state === "blocked"}
        title="Leave the assignment?"
        description="Unsent text and selected files will be lost. Wait for confirmation if a submission is in progress."
        confirmLabel="Leave page"
        cancelLabel="Stay"
        busy={busy}
        onCancel={() => navigation.state === "blocked" && navigation.reset()}
        onConfirm={() => navigation.state === "blocked" && navigation.proceed()}
      />

      {/* Pre-Submission Review Dialog (Summary modal before upload) */}
      <ConfirmDialog
        open={confirmSubmitOpen}
        title="Ready to submit your assignment?"
        description={
          `You are about to submit ${files.length} file(s)` +
          (textResponse.trim() ? " and a written text response." : ".") +
          (!assignment.allowResubmission
            ? " Notice: This assignment does not permit resubmission once sent."
            : " You may modify or resubmit your work before the deadline.")
        }
        confirmLabel="Confirm & Submit"
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={executeSubmit}
      />

      {/* Withdraw Confirmation Modal */}
      <ConfirmDialog
        open={withdrawing}
        title="Withdraw current submission?"
        description="Your submitted files will be removed from the server. You can upload a new submission before the deadline expires."
        confirmLabel="Withdraw"
        tone="danger"
        busy={busy}
        onCancel={() => setWithdrawing(false)}
        onConfirm={withdraw}
      />

      {/* Toast Feedback */}
      {notice && (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      )}
    </main>
  );
}
