import { useId, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Paperclip,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type {
  Assignment,
  AssignmentAttachment,
} from "@/features/assignments/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { FeedbackMessage } from "@/shared/types/api";

const deadlineFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function formatDeadline(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : deadlineFormatter.format(date);
}

function AssignmentReading({ assignment }: { assignment: Assignment }) {
  return (
    <div className="space-y-3 text-xs text-ink-muted">
      {assignment.status === "Draft" && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
          Draft — not published to students.
        </p>
      )}
      <div>
        <h5 className="mb-1 font-semibold text-ink-dark">Instructions</h5>
        <p className="whitespace-pre-wrap break-words">
          {assignment.instructions?.trim() || "No instructions provided."}
        </p>
      </div>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <dt className="font-medium text-ink-dark">Deadline (Vietnam Time)</dt>
          <dd>{formatDeadline(assignment.deadline)}</dd>
        </div>
        <div>
          <dt className="font-medium text-ink-dark">Skill / maximum score</dt>
          <dd>
            {assignment.skillAreaName} · {assignment.maxScore} pts
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-dark">Late submissions</dt>
          <dd>
            {assignment.allowLateSubmission
              ? `Allowed · ${assignment.latePenaltyPercent}% penalty`
              : "Not allowed"}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-dark">Resubmissions</dt>
          <dd>
            {assignment.allowResubmission
              ? `Allowed · up to ${assignment.maxResubmissionCount}`
              : "Not allowed"}
          </dd>
        </div>
      </dl>
      <p>
        {assignment.sessionId
          ? `Session-linked${assignment.sessionTitle ? ` · ${assignment.sessionTitle}` : ""}`
          : "Class-wide assignment · not linked to a session"}
      </p>
      {assignment.hasInteractiveExercise && (
        <p>
          Includes an interactive exercise. Exercise authoring and student
          attempts are managed in the teaching workspace.
        </p>
      )}
      {assignment.submissionCount != null && (
        <p className="border-t border-line pt-2">
          {assignment.submissionCount} submission records ·{" "}
          {assignment.pendingGradingCount ?? 0} awaiting grading
          <span className="mt-1 block text-ink-subtle">
            Records may include saved drafts and resubmissions; this is not a
            student completion rate.
          </span>
        </p>
      )}
    </div>
  );
}

function ReadOnlyAssignmentCard({
  assignment,
  onFeedback,
}: {
  assignment: Assignment;
  onFeedback: (msg: FeedbackMessage) => void;
}) {
  const [open, setOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const detailsId = useId();
  // Re-authorize and refresh only the selected assignment; no per-row attachment requests.
  const detail = useApiResource(
    (signal) =>
      assignmentsApi.list(
        {
          classId: assignment.classId,
          assignmentId: assignment.id,
          pageSize: 1,
        },
        { signal },
      ),
    [assignment.id, assignment.classId],
    {
      queryKey: [
        "assignments",
        "read-only-detail",
        assignment.classId,
        assignment.id,
      ],
      enabled: open,
    },
  );
  const current = detail.data?.items[0];
  const attachments = useApiResource(
    (signal) => assignmentsApi.attachments(assignment.id, { signal }),
    [assignment.id],
    {
      queryKey: ["assignments", assignment.id, "attachments"],
      enabled: open && !!current && !detail.error,
    },
  );
  const download = async (attachment: AssignmentAttachment) => {
    setDownloadingId(attachment.id);
    setAccessError(null);
    let tab: Window | null = null;
    try {
      // The access endpoint returns a view URL, not a forced-download disposition.
      // Reserve a separate tab before awaiting authorization so the workspace stays open.
      tab = window.open("about:blank", "_blank");
      if (!tab) throw new Error("Allow pop-ups to open this attachment.");
      tab.opener = null;
      const url = await assignmentsApi.attachmentAccess(
        assignment.id,
        attachment.id,
      );
      const target = new URL(url);
      if (target.protocol !== "https:")
        throw new Error("The attachment link is unavailable.");
      tab.location.href = target.href;
    } catch (error) {
      tab?.close();
      const message = normalizeApiError(error).message;
      setAccessError(message);
      onFeedback({ tone: "danger", text: message });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <article className="min-w-0 rounded-xl border border-line bg-white p-3.5">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen(!open)}
          className="min-w-0 text-left text-[13px] font-bold text-brand-900 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          <span className="break-words">{assignment.title}</span>
          <span className="mt-1 flex items-center gap-1 text-xs font-medium">
            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {open ? "Hide assignment" : "View assignment"}
          </span>
        </button>
        <StatusBadge status={current?.status ?? assignment.status} />
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        {current?.skillAreaName ?? assignment.skillAreaName} · Due{" "}
        {formatDeadline(current?.deadline ?? assignment.deadline)} (VN)
      </p>
      {assignment.submissionCount != null && !open && (
        <p className="mt-1 text-xs text-ink-muted">
          {assignment.submissionCount} submission records ·{" "}
          {assignment.pendingGradingCount ?? 0} awaiting grading
        </p>
      )}
      {open && (
        <div
          id={detailsId}
          className="mt-3 space-y-4 border-t border-line pt-3"
        >
          {detail.loading ? (
            <p role="status" className="text-xs text-ink-muted">
              Loading assignment…
            </p>
          ) : detail.error ? (
            <ErrorState error={detail.error} onRetry={detail.reload} />
          ) : !current ? (
            <p className="text-xs text-ink-muted">
              This assignment is no longer available in this class. Refresh the
              list.
            </p>
          ) : (
            <>
              <AssignmentReading assignment={current} />
              <div className="space-y-2">
                <h5 className="flex items-center gap-1.5 text-xs font-semibold text-ink-dark">
                  <Paperclip size={13} /> Attachments
                </h5>
                {attachments.loading ? (
                  <p role="status" className="text-xs text-ink-muted">
                    Loading attachments…
                  </p>
                ) : attachments.error ? (
                  <ErrorState
                    error={attachments.error}
                    onRetry={attachments.reload}
                  />
                ) : !attachments.data?.length ? (
                  <p className="text-xs text-ink-muted">No attachments.</p>
                ) : (
                  attachments.data.map((attachment) => (
                    <div
                      key={attachment.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2"
                    >
                      <span className="min-w-0 break-all text-xs text-ink">
                        {attachment.fileName}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        icon={
                          downloadingId === attachment.id
                            ? Loader2
                            : ExternalLink
                        }
                        disabled={downloadingId !== null}
                        onClick={() => void download(attachment)}
                      >
                        Open attachment
                      </Button>
                    </div>
                  ))
                )}
                {accessError && (
                  <p role="alert" className="text-xs text-red-700">
                    {accessError}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </article>
  );
}

interface ReadOnlyAssignmentListProps {
  classId: number;
  sessionId?: number;
  onFeedback: (msg: FeedbackMessage) => void;
}

function AssignmentList({
  classId,
  sessionId,
  onFeedback,
}: ReadOnlyAssignmentListProps) {
  const [page, setPage] = useState(1);
  const resource = useApiResource(
    (signal) =>
      assignmentsApi.list(
        {
          classId,
          sessionId,
          unassignedOnly: sessionId == null,
          pageNumber: page,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        { signal },
      ),
    [classId, sessionId, page],
    {
      queryKey: [
        "assignments",
        "coordinator-reading",
        classId,
        sessionId ?? "class-wide",
        page,
      ],
    },
  );
  if (resource.loading)
    return (
      <p role="status" className="py-4 text-xs text-ink-muted">
        Loading assignments…
      </p>
    );
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const data = resource.data;
  return (
    <section
      aria-label={sessionId ? "Session assignments" : "Class-wide assignments"}
      className="min-w-0 space-y-3"
    >
      <p className="text-xs text-ink-muted">
        Read-only · {data?.totalCount ?? 0} assignments. Open an assignment for
        instructions and attachments.
      </p>
      {data?.items.length ? (
        data.items.map((assignment) => (
          <ReadOnlyAssignmentCard
            key={assignment.id}
            assignment={assignment}
            onFeedback={onFeedback}
          />
        ))
      ) : (
        <p className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-ink-muted">
          {sessionId
            ? "No assignments linked to this session."
            : "No class-wide assignments found."}
        </p>
      )}
      <Pagination
        page={page}
        totalPages={data?.totalPages}
        totalCount={data?.totalCount}
        pageSize={DEFAULT_PAGE_SIZE}
        onChange={setPage}
        disabled={resource.refreshing}
        hideOnSinglePage
      />
    </section>
  );
}

export default function ReadOnlyAssignmentList(
  props: ReadOnlyAssignmentListProps,
) {
  return (
    <AssignmentList
      key={`${props.classId}:${props.sessionId ?? "class-wide"}`}
      {...props}
    />
  );
}
