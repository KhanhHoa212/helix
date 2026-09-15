import { useState } from "react";
import { Download, Send, Trash2 } from "lucide-react";
import { useParams } from "react-router-dom";
import {
  Button,
  Field,
  InlineNotice,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  UploadZone,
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

export default function AssignmentDetailPage() {
  const { assignmentId } = useParams();
  const [textResponse, setTextResponse] = useState("");
  const assignmentIdNumber = Number(assignmentId);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    async (signal) => {
      const page = await assignmentsApi.list(
        { pageNumber: 1, pageSize: 100 },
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
  );
  const attachments = useApiResource(
    (signal) => assignmentsApi.attachments(assignmentIdNumber, { signal }),
    [assignmentIdNumber],
  );
  const assignment = resource.data;
  const current = assignment?.currentSubmission;
  const addFile = (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setNotice({
        tone: "danger",
        text: "Each file must be 10 MB or smaller.",
      });
      return;
    }
    const maxFiles = assignment?.maxSubmissionFiles || 1;
    if (files.length >= maxFiles) {
      setNotice({
        tone: "danger",
        text: `You can upload up to ${maxFiles} files.`,
      });
      return;
    }
    setFiles((items) => [...items, file]);
  };
  const submit = async () => {
    if (busy || (!textResponse.trim() && !files.length)) return;
    setBusy(true);
    try {
      await submissionsApi.create(
        {
          assignmentId: assignmentIdNumber,
          textResponse: textResponse.trim() || undefined,
          files,
        },
        (event) =>
          setProgress(
            event.total ? Math.round((event.loaded * 100) / event.total) : 0,
          ),
      );
      setTextResponse("");
      setFiles([]);
      setNotice({ tone: "success", text: "Submission uploaded." });
      resource.reload();
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };
  const withdraw = async () => {
    if (!current || busy) return;
    setBusy(true);
    try {
      await submissionsApi.withdraw(current.id, current.updatedAt);
      setWithdrawing(false);
      setNotice({ tone: "success", text: "Submission withdrawn." });
      resource.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setNotice({
        tone: "danger",
        text: value.message,
      });
    } finally {
      setBusy(false);
    }
  };
  const openAttachment = async (item: AssignmentAttachment) => {
    try {
      const accessUrl = await assignmentsApi.attachmentAccess(
        assignmentIdNumber,
        item.id,
      );
      window.open(accessUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    }
  };
  const openSubmissionFile = async (item: SubmissionFile) => {
    if (!current) return;
    try {
      const access = await submissionsApi.fileAccess(current.id, item.id);
      window.open(access.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    }
  };
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  if (!assignment)
    return <ErrorState error={{ message: "Assignment not found." }} />;
  const canSubmit = assignment.status === "Published" && !assignment.isPastDue;
  return (
    <>
      <PageHeader
        eyebrow="STUDENT · ASSIGNMENT"
        title={assignment.title}
        description={`${assignment.className} · Due ${new Date(assignment.deadline).toLocaleString()}`}
        meta={<StatusBadge status={assignment.status || "Unknown"} />}
      />
      <Section title="Instructions">
        <p>{assignment.instructions || "No instructions provided."}</p>
        <div className="grid gap-2">
          {(attachments.data || []).map((item) => (
            <Button
              key={item.id}
              variant="ghost"
              icon={Download}
              onClick={() => openAttachment(item)}
            >
              {item.fileName}
            </Button>
          ))}
        </div>
      </Section>
      <Section
        title="Your submission"
        description={`Maximum ${assignment.maxSubmissionFiles} files, 10 MB per file.`}
      >
        {current ? (
          <div className="mb-5 grid gap-3 rounded-md border border-line bg-surface-muted p-4">
            <StatusBadge status={current.status || "Unknown"} />
            <p>{current.textResponse || "No text response."}</p>
            {current.files.map((item) => (
              <Button
                key={item.id}
                variant="ghost"
                icon={Download}
                onClick={() => openSubmissionFile(item)}
              >
                {item.fileName}
              </Button>
            ))}
            {current.status !== "Returned" ? (
              <Button
                variant="secondary"
                icon={Trash2}
                onClick={() => setWithdrawing(true)}
              >
                Withdraw submission
              </Button>
            ) : null}
            {current.status === "Returned" && current.currentGrade ? (
              <InlineNotice
                tone="success"
                title={`Score: ${current.currentGrade.score}/${assignment.maxScore}`}
              >
                {current.currentGrade.feedback}
              </InlineNotice>
            ) : null}
          </div>
        ) : canSubmit ? (
          <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
            <Field label="Text response">
              <textarea
                rows={6}
                value={textResponse}
                onChange={(event) => setTextResponse(event.target.value)}
              />
            </Field>
            <div className="col-span-full max-md:col-auto">
              <UploadZone maxSizeMb={10} onChange={addFile} />
              {files.map((file, index) => (
                <div
                  key={`${file.name}-${index}`}
                  className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-1 py-2 last:border-b-0"
                >
                  <span>{file.name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setFiles((items) =>
                        items.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
            <Button
              icon={Send}
              disabled={busy || (!textResponse.trim() && !files.length)}
              onClick={submit}
            >
              {busy ? `Uploading ${progress}%` : "Submit assignment"}
            </Button>
          </div>
        ) : (
          <InlineNotice title="Submissions are closed">
            This assignment is not accepting submissions.
          </InlineNotice>
        )}
      </Section>
      <ConfirmDialog
        open={withdrawing}
        title="Withdraw submission?"
        description="Your current submission will be removed. You may only submit again if the assignment remains open and resubmission is allowed."
        confirmLabel="Withdraw submission"
        busy={busy}
        onCancel={() => setWithdrawing(false)}
        onConfirm={withdraw}
      />
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
