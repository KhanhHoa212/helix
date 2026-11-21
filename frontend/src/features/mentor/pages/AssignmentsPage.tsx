import {
  isSubmissionCountChanged,
  submittedStudents,
} from "@/features/mentor/assignmentDeletion";
import { DeleteSubmissionsNotice } from "@/features/mentor/components/DeleteSubmissionsNotice";
import { AssignmentScheduleDialog } from "@/features/assignments/components/AssignmentScheduleDialog";
import {
  MentorNotice,
  mentorText,
  mentorMessage,
  formatMentorMessage,
} from "@/features/mentor/i18n";
import type { UiError } from "@/shared/i18n/message";

import { useTranslation } from "@/shared/i18n";

import { useRef, useState, useMemo, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Plus, BookOpen, Trash2, Copy, Search, X } from "lucide-react";
import {
  Button,
  Field,
  Modal,
  Toast,
  fieldControlClassName,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  Assignment,
  AssignmentListParams,
  AssignmentStatus,
} from "@/features/assignments/types";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";
import ReuseAssignmentModal from "@/features/mentor/components/ReuseAssignmentModal";
import { AssignmentCard } from "@/features/mentor/components/AssignmentCard";
import AssignmentFilesModal from "@/features/mentor/components/AssignmentFilesModal";
import AssignmentFormDialog from "@/features/mentor/components/AssignmentFormDialog";
import { getDefaultDeadline } from "@/features/assignments/utils/defaultDeadline";

export default function AssignmentsPage() {
  useTranslation("mentor");
  const [scheduling, setScheduling] = useState<Assignment | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AssignmentStatus | "">("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo<AssignmentListParams>(
    () => ({
      search: debouncedSearch.trim() || undefined,
      status: statusFilter || undefined,
      pageNumber,
      pageSize,
    }),
    [debouncedSearch, statusFilter, pageNumber, pageSize],
  );

  const [editing, setEditing] = useState<Assignment | "new" | null>(null);
  const [reuse, setReuse] = useState<Assignment | "pick" | null>(null);
  const [attachmentFor, setAttachmentFor] = useState<Assignment | null>(null);
  const [transition, setTransition] = useState<{
    item: Assignment;
    action: "open" | "close" | "reopen";
  } | null>(null);
  const [newDeadline, setNewDeadline] = useState("");

  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Assignment | null>(null);
  const [deleteError, setDeleteError] = useState<UiError | string>("");
  const deletingNow = useRef(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const resource = useApiResource(
    (signal) => assignmentsApi.list(filters, { signal }),
    [filters.status, filters.search, filters.pageNumber, filters.pageSize],
  );

  if (resource.data && (filters.pageNumber ?? 1) > pageCount(resource.data)) {
    setPageNumber(pageCount(resource.data) || 1);
  }

  const openForm = (item?: Assignment) => {
    setEditing(item ?? "new");
    setFeedback(null);
  };

  const applyTransition = async () => {
    if (!transition || busy || (transition.action === "reopen" && !newDeadline))
      return;

    setBusy(true);
    try {
      if (transition.action === "open")
        await assignmentsApi.open(
          transition.item.id,
          transition.item.updatedAt,
        );
      if (transition.action === "close")
        await assignmentsApi.close(
          transition.item.id,
          transition.item.updatedAt,
        );
      if (transition.action === "reopen")
        await assignmentsApi.reopen(
          transition.item.id,
          new Date(newDeadline).toISOString(),
          transition.item.updatedAt,
        );

      setFeedback({
        tone: "success",
        text:
          transition.action === "open"
            ? mentorMessage("assignmentPublishedToClass")
            : transition.action === "close"
              ? mentorMessage("assignmentClosed")
              : mentorMessage("assignmentReopenedWithNewDeadline"),
      });
      setTransition(null);
      resource.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: value,
      });
    } finally {
      setBusy(false);
    }
  };

  const assignmentsList: Assignment[] = pageItems(resource.data);
  const totalCount = resource.data?.totalCount ?? assignmentsList.length;

  return (
    <div className="flex min-h-[calc(100dvh-170px)] flex-col gap-5">
      {/* 1. Header with Class-Like Brand Blue Styling */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-1 border-b border-line/60">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-ink">
              {mentorText("assignments")}{" "}
            </h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-brand-50 text-brand-800 border border-brand-200/70">
              {totalCount}{" "}
              {totalCount === 1
                ? mentorText("assignment")
                : mentorText("assignments")}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {mentorText(
              "createManageQuizzesHomeworkTasksAndInteractiveExercisesForYourClasses",
            )}{" "}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={Copy}
            onClick={() => setReuse("pick")}
          >
            {mentorText("reuseAssignment")}{" "}
          </Button>
          <Button
            type="button"
            size="sm"
            icon={Plus}
            onClick={() => openForm()}
          >
            {mentorText("createAssignment")}{" "}
          </Button>
        </div>
      </header>

      {/* 2. Control Bar: Filter Tabs + Search Box */}
      <div className="flex min-w-0 flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        {/* Status Filter Tabs */}
        <div className="inline-flex max-w-full items-center overflow-x-auto p-1 rounded-xl border border-line bg-surface-muted self-start shadow-2xs">
          {[
            { id: "", label: mentorText("all") },
            { id: "Draft", label: mentorText("drafts") },
            { id: "Published", label: mentorText("published") },
            { id: "PastDue", label: mentorText("pastDue2") },
            { id: "Closed", label: mentorText("closed") },
          ].map((tab) => {
            const isSelected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id as AssignmentStatus | "");
                  setPageNumber(1);
                }}
                className={`min-h-8 shrink-0 whitespace-nowrap px-3 py-1 rounded-lg text-xs font-bold transition-all duration-150 ${
                  isSelected
                    ? "bg-white text-brand-900 shadow-xs border border-line/60"
                    : "text-ink-muted hover:text-ink hover:bg-slate-200/70"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative min-w-0 sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPageNumber(1);
            }}
            placeholder={mentorText("searchByTitle2")}
            className="h-9 w-full pl-8 pr-8 text-xs rounded-xl border border-line bg-white text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 transition-all shadow-2xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setPageNumber(1);
              }}
              className="absolute inset-y-0 right-1 my-auto inline-flex h-7 w-7 items-center justify-center text-ink-muted hover:text-ink"
              aria-label={mentorText("clearSearch")}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* 3. Main Content: Full-Width Cards List */}
      <div className="min-w-0 flex-1">
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : assignmentsList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white p-12 text-center shadow-2xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 mb-3">
              <BookOpen className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-ink">
              {mentorText("noAssignmentsFound")}{" "}
            </h3>
            <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
              {search || statusFilter
                ? mentorText(
                    "noAssignmentsMatchYourCurrentSearchQueryOrFilterSelection",
                  )
                : mentorText(
                    "createAnAssignmentOrReuseAnExistingExerciseToGetStarted",
                  )}
            </p>
            {(search || statusFilter) && (
              <div className="mt-4 flex items-center justify-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("");
                    setPageNumber(1);
                  }}
                >
                  {mentorText("resetFilters")}{" "}
                </Button>
              </div>
            )}
          </div>
        ) : (
          /* Class-like Compact Cards Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {assignmentsList.map((assignment) => (
              <AssignmentCard
                key={assignment.id}
                assignment={assignment}
                onSchedule={setScheduling}
                busy={busy}
                onEdit={openForm}
                onFiles={setAttachmentFor}
                onReuse={setReuse}
                onPublish={(item) => setTransition({ item, action: "open" })}
                onClose={(item) => setTransition({ item, action: "close" })}
                onReopen={(item) => {
                  setTransition({ item, action: "reopen" });
                  setNewDeadline(getDefaultDeadline());
                }}
                onDelete={(item) => {
                  setDeleteError("");
                  setDeleting(item);
                }}
                onNavigateQuestions={(id) =>
                  navigate(`/mentor/assignments/${id}/exercise`, {
                    state: { returnTo: location.pathname + location.search },
                  })
                }
                onPractice={(item) =>
                  navigate(
                    `/mentor/assignments/${item.id}/exercise?mode=practice`,
                    {
                      state: { returnTo: location.pathname + location.search },
                    },
                  )
                }
              />
            ))}
          </div>
        )}
      </div>
      {/* Footer follows the list and stays at the bottom on short pages. */}
      {resource.data && resource.data.totalCount > 10 && (
        <Pagination
          page={pageNumber}
          totalPages={pageCount(resource.data)}
          totalCount={resource.data?.totalCount}
          pageSize={pageSize}
          onChange={(newPage) => setPageNumber(newPage)}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPageNumber(1);
          }}
        />
      )}

      {attachmentFor && (
        <AssignmentFilesModal
          key={attachmentFor.id}
          assignment={attachmentFor}
          onClose={() => setAttachmentFor(null)}
        />
      )}
      {/* Reuse Modal */}
      {reuse && (
        <ReuseAssignmentModal
          sourceAssignment={reuse === "pick" ? null : reuse}
          onClose={() => setReuse(null)}
          onSuccess={(assignment) => {
            setReuse(null);
            resource.reload();
            navigate(`/mentor/assignments/${assignment.id}/exercise`, {
              state: { returnTo: location.pathname + location.search },
            });
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleting !== null}
        title={mentorText("deleteAssignmentPermanently")}
        onClose={busy ? undefined : () => setDeleting(null)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              {mentorText("cancel")}{" "}
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              disabled={busy}
              onClick={async () => {
                if (!deleting || deletingNow.current) return;
                deletingNow.current = true;
                setBusy(true);
                setDeleteError("");
                try {
                  const confirmed = submittedStudents(deleting);
                  await assignmentsApi.delete(
                    deleting.id,
                    deleting.updatedAt,
                    confirmed > 0 ? confirmed : undefined,
                  );
                  setDeleting(null);
                  setFeedback({
                    tone: "success",
                    text: mentorMessage("assignmentDeletedSuccessfully"),
                  });
                  resource.reload();
                } catch (error) {
                  if (isSubmissionCountChanged(error)) {
                    // Someone submitted meanwhile: refresh so the next confirmation
                    // shows the current number of students.
                    setDeleting(null);
                    setFeedback({
                      tone: "danger",
                      text: mentorText("deleteSubmissionsChanged"),
                    });
                    resource.reload();
                  } else setDeleteError(normalizeApiError(error));
                } finally {
                  deletingNow.current = false;
                  setBusy(false);
                }
              }}
            >
              {busy
                ? mentorText("deleting")
                : deleting && submittedStudents(deleting) > 0
                  ? mentorText("deleteAnyway")
                  : mentorText("delete")}
            </Button>
          </>
        }
      >
        <p className="font-semibold text-ink break-words">{deleting?.title}</p>
        <p className="mt-2 text-xs leading-5 text-ink-muted">
          {mentorText(
            "thisWillPermanentlyDeleteThisAssignmentAllStudentSubmissionsScoresAndUploaded",
          )}{" "}
        </p>
        {deleting ? <DeleteSubmissionsNotice assignment={deleting} /> : null}
        {deleteError && (
          <p role="alert" className="mt-3 text-xs text-red-700 font-medium">
            {formatMentorMessage(deleteError)}
          </p>
        )}
      </Modal>

      {editing && (
        <AssignmentFormDialog
          assignment={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={resource.reload}
          onRefresh={resource.reload}
        />
      )}

      {/* Publish & Close Confirmation */}
      <ConfirmDialog
        open={Boolean(transition && transition.action !== "reopen")}
        title={
          transition?.action === "open"
            ? mentorText("publishAssignmentToClass")
            : mentorText("closeAssignmentQuestion")
        }
        description={
          transition?.action === "open"
            ? mentorText(
                "studentsInThisClassWillImmediatelySeeThisAssignmentAndCanBegin",
              )
            : mentorText("studentsWillNoLongerBeAbleToSubmitTheirWorkForThis")
        }
        confirmLabel={
          transition?.action === "open"
            ? mentorText("publish")
            : mentorText("closeAssignment")
        }
        busy={busy}
        onCancel={() => setTransition(null)}
        onConfirm={applyTransition}
      />

      {/* Reopen Modal */}
      <Modal
        open={transition?.action === "reopen"}
        onClose={busy ? undefined : () => setTransition(null)}
        title={mentorText("reopenAssignment")}
        description={mentorText(
          "chooseANewDeadlineBeforeReopeningThisAssignmentForStudents",
        )}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setTransition(null)}
            >
              {mentorText("cancel")}{" "}
            </Button>
            <button
              type="button"
              disabled={busy || !newDeadline}
              onClick={applyTransition}
              className="inline-flex min-h-8 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 rounded-xl shadow-xs transition-all disabled:opacity-50"
            >
              {busy ? mentorText("reopening") : mentorText("reopenAssignment")}
            </button>
          </>
        }
      >
        <Field label={mentorText("newDeadline")} required>
          <input
            type="datetime-local"
            value={newDeadline}
            onChange={(event) => setNewDeadline(event.target.value)}
            className={fieldControlClassName}
          />
        </Field>
      </Modal>

      {/* Toast Feedback */}
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <MentorNotice message={feedback.text} />
        </Toast>
      ) : null}
      {scheduling && (
        <AssignmentScheduleDialog
          key={scheduling.id}
          assignment={scheduling}
          onClose={() => setScheduling(null)}
          onChanged={resource.reload}
        />
      )}
    </div>
  );
}
