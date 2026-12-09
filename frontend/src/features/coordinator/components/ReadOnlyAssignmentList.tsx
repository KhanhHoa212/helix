import { getLocale } from "@/shared/i18n/config";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import {
  formatAcademicMessage,
  type AcademicError,
} from "@/features/coordinator/utils/academicMessage";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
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
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { AcademicFeedback as FeedbackMessage } from "@/features/coordinator/utils/academicMessage";

const deadlineFormatter = () =>
  new Intl.DateTimeFormat(getLocale(), {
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
    ? translate("academic:classContent.unavailable")
    : deadlineFormatter().format(date);
}

function AssignmentReading({ assignment }: { assignment: Assignment }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 text-xs text-ink-muted">
      {assignment.status === "Draft" && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
          {t("academic:classContent.draftHint")}
        </p>
      )}
      <div>
        <h5 className="mb-1 font-semibold text-ink-dark">
          {t("academic:classContent.instructions")}
        </h5>
        <p className="whitespace-pre-wrap break-words">
          {assignment.instructions?.trim() ||
            t("academic:classContent.noInstructions")}
        </p>
      </div>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <dt className="font-medium text-ink-dark">
            {t("academic:classContent.deadline")}
          </dt>
          <dd>{formatDeadline(assignment.deadline)}</dd>
        </div>
        <div>
          <dt className="font-medium text-ink-dark">
            {t("academic:classContent.skillScore")}
          </dt>
          <dd>
            {assignment.skillAreaName} ·{" "}
            {t("academic:classContent.points", {
              score: formatNumber(assignment.maxScore, {
                maximumFractionDigits: 20,
              }),
            })}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-dark">
            {t("academic:classContent.lateSubmission")}
          </dt>
          <dd>
            {assignment.allowLateSubmission
              ? t("academic:classContent.latePenalty", {
                  percent: formatPercentageValue(assignment.latePenaltyPercent),
                })
              : t("academic:classContent.notAllowed")}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-dark">
            {t("academic:classContent.resubmissions")}
          </dt>
          <dd>
            {assignment.allowResubmission
              ? t("academic:classContent.resubmissionLimit", {
                  count: assignment.maxResubmissionCount,
                })
              : t("academic:classContent.notAllowed")}
          </dd>
        </div>
      </dl>
      <p>
        {assignment.sessionId
          ? `${t("academic:classContent.sessionLinked")}${assignment.sessionTitle ? ` · ${assignment.sessionTitle}` : ""}`
          : t("academic:classContent.classAssignmentHint")}
      </p>
      {assignment.hasInteractiveExercise && (
        <p>{t("academic:classContent.exerciseHint")}</p>
      )}
      {assignment.submissionCount != null && (
        <p className="border-t border-line pt-2">
          {t("academic:classContent.records", {
            total: assignment.submissionCount,
            pending: assignment.pendingGradingCount ?? 0,
          })}
          <span className="mt-1 block text-ink-subtle">
            {t("academic:classContent.recordsHint")}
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
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [accessError, setAccessError] = useState<AcademicError>(null);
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
      if (!tab)
        throw new ApiError({
          code: "ATTACHMENT_POPUP_BLOCKED",
          message: "Allow pop-ups to open this attachment.",
        });
      tab.opener = null;
      const url = await assignmentsApi.attachmentAccess(
        assignment.id,
        attachment.id,
      );
      const target = new URL(url);
      if (target.protocol !== "https:")
        throw new ApiError({
          code: "ATTACHMENT_LINK_UNAVAILABLE",
          message: "The attachment link is unavailable.",
        });
      tab.location.href = target.href;
    } catch (error) {
      tab?.close();
      const message = normalizeApiError(error);
      setAccessError(message);
      onFeedback({ tone: "danger", text: message });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <article className="min-w-0 rounded-xl border border-line bg-surface p-3.5">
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
            {open
              ? t("academic:classContent.hideAssignment")
              : t("academic:classContent.viewAssignment")}
          </span>
        </button>
        <StatusBadge status={current?.status ?? assignment.status} />
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        {current?.skillAreaName ?? assignment.skillAreaName}
        {t("academic:classContent.duePrefix")}{" "}
        {formatDeadline(current?.deadline ?? assignment.deadline)}
        {t("academic:classContent.vietnamShort")}
      </p>
      {assignment.submissionCount != null && !open && (
        <p className="mt-1 text-xs text-ink-muted">
          {t("academic:classContent.records", {
            total: assignment.submissionCount,
            pending: assignment.pendingGradingCount ?? 0,
          })}
        </p>
      )}
      {open && (
        <div
          id={detailsId}
          className="mt-3 space-y-4 border-t border-line pt-3"
        >
          {detail.loading ? (
            <p role="status" className="text-xs text-ink-muted">
              {t("academic:classContent.loadingAssignment")}
            </p>
          ) : detail.error ? (
            <ErrorState error={detail.error} onRetry={detail.reload} />
          ) : !current ? (
            <p className="text-xs text-ink-muted">
              {t("academic:classContent.assignmentMissing")}
            </p>
          ) : (
            <>
              <AssignmentReading assignment={current} />
              <div className="space-y-2">
                <h5 className="flex items-center gap-1.5 text-xs font-semibold text-ink-dark">
                  <Paperclip size={13} />
                  {t("academic:classContent.attachments")}
                </h5>
                {attachments.loading ? (
                  <p role="status" className="text-xs text-ink-muted">
                    {t("academic:classContent.loadingAttachments")}
                  </p>
                ) : attachments.error ? (
                  <ErrorState
                    error={attachments.error}
                    onRetry={attachments.reload}
                  />
                ) : !attachments.data?.length ? (
                  <p className="text-xs text-ink-muted">
                    {t("academic:classContent.noAttachments")}
                  </p>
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
                        {t("academic:classContent.openAttachment")}
                      </Button>
                    </div>
                  ))
                )}
                {accessError && (
                  <p role="alert" className="text-xs text-red-700">
                    {formatAcademicMessage(accessError)}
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
  const { t } = useTranslation();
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
        {t("academic:classContent.loadingAssignments")}
      </p>
    );
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const data = resource.data;
  return (
    <section
      aria-label={
        sessionId
          ? t("academic:classContent.sessionAssignments")
          : t("academic:classContent.classAssignments")
      }
      className="min-w-0 space-y-3"
    >
      <p className="text-xs text-ink-muted">
        {t("academic:classContent.readOnlyCount", {
          count: data?.totalCount ?? 0,
        })}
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
            ? t("academic:classContent.noSessionAssignments")
            : t("academic:classContent.noClassAssignments")}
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
