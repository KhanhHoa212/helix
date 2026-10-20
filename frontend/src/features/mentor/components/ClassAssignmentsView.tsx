import { useState, useEffect, useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Calendar,
  Clock,
  Edit,
  Trash2,
  Lock,
  RotateCcw,
  Copy,
  Plus,
  Search,
  MoreVertical,
  Eye,
  FileCheck,
  Tv,
} from "lucide-react";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type {
  Assignment,
  AssignmentStatus,
} from "@/features/assignments/types";
import type { ClassRecord } from "@/features/coordinator/types";
import { CreateExerciseModal } from "./CreateExerciseModal";
import { EditDeadlineModal } from "./EditDeadlineModal";
import ReuseAssignmentModal from "@/features/mentor/components/ReuseAssignmentModal";
import { ExercisePreviewModal } from "./ExercisePreviewModal";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { StatusBadge, Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { toast } from "@/shared/utils/toast";
import { normalizeApiError } from "@/shared/api/apiError";

interface ClassAssignmentsViewProps {
  currentClass: ClassRecord;
}

export function ClassAssignmentsView({
  currentClass,
}: ClassAssignmentsViewProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // 1. Sync Filters & Pagination directly with URL
  const search = searchParams.get("search") || "";
  const statusFilter =
    (searchParams.get("status") as AssignmentStatus | "") || "";
  const rawSession = searchParams.get("session");
  const selectedSessionFilter: number | "" = rawSession
    ? Number(rawSession)
    : "";
  const page = searchParams.get("page") ? Number(searchParams.get("page")) : 1;

  const updateFilters = useCallback(
    (updates: {
      search?: string;
      status?: string;
      session?: number | "";
      page?: number;
    }) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if ("search" in updates) {
          if (updates.search) next.set("search", updates.search);
          else next.delete("search");
        }
        if ("status" in updates) {
          if (updates.status) next.set("status", updates.status);
          else next.delete("status");
        }
        if ("session" in updates) {
          if (updates.session) next.set("session", String(updates.session));
          else next.delete("session");
        }
        if ("page" in updates) {
          if (updates.page && updates.page > 1)
            next.set("page", String(updates.page));
          else next.delete("page");
        }
        return next;
      });
    },
    [setSearchParams],
  );

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [reuseSource, setReuseSource] = useState<Assignment | null>(null);
  const [previewAssignment, setPreviewAssignment] = useState<Assignment | null>(
    null,
  );
  const [deadlineModalAssignment, setDeadlineModalAssignment] =
    useState<Assignment | null>(null);
  const [closingAssignment, setClosingAssignment] = useState<Assignment | null>(
    null,
  );
  const [reopeningAssignment, setReopeningAssignment] =
    useState<Assignment | null>(null);
  const [deletingAssignment, setDeletingAssignment] =
    useState<Assignment | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<number | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  // 1. Fetch Class Sessions for filtering
  const [sessionOptionsPage, setSessionOptionsPage] = useState(1);
  const [sessionOptionsClass, setSessionOptionsClass] = useState(
    currentClass.id,
  );
  if (sessionOptionsClass !== currentClass.id) {
    setSessionOptionsClass(currentClass.id);
    setSessionOptionsPage(1);
  }
  const sessionOptions = useQuery({
    queryKey: ["class-session-options", currentClass.id, sessionOptionsPage],
    queryFn: ({ signal }) =>
      sessionsApi.list(
        {
          classId: currentClass.id,
          pageNumber: sessionOptionsPage,
          pageSize: 20,
        },
        { signal },
      ),
    enabled: !!currentClass.id,
  });
  const sessionsData = sessionOptions.data;
  const validSessionId =
    Number.isInteger(selectedSessionFilter) &&
    Number(selectedSessionFilter) > 0;
  const selectedSession = useQuery({
    queryKey: [
      "class-assignment-selected-session",
      currentClass.id,
      selectedSessionFilter,
    ],
    queryFn: ({ signal }) =>
      sessionsApi.get(Number(selectedSessionFilter), { signal }),
    enabled: validSessionId,
  });

  // Verify that if a session filter is present in URL, it belongs to this class
  useEffect(() => {
    if (rawSession) {
      const status = selectedSession.error
        ? normalizeApiError(selectedSession.error).status
        : undefined;
      if (
        !validSessionId ||
        (selectedSession.data &&
          selectedSession.data.classId !== currentClass.id) ||
        status === 404 ||
        status === 403
      ) {
        updateFilters({ session: "", page: 1 });
      }
    }
  }, [
    rawSession,
    validSessionId,
    selectedSession.data,
    selectedSession.error,
    currentClass.id,
    updateFilters,
  ]);

  // 2. Fetch Assignments for this class
  const {
    data: assignmentsPage,
    isLoading,
    isError,
    error: assignmentsError,
    refetch,
  } = useQuery({
    queryKey: [
      "class-assignments",
      currentClass.id,
      statusFilter,
      selectedSessionFilter,
      search,
      page,
    ],
    queryFn: () =>
      assignmentsApi.list({
        classId: currentClass.id,
        status: statusFilter || undefined,
        sessionId: selectedSessionFilter
          ? Number(selectedSessionFilter)
          : undefined,
        search: search.trim() || undefined,
        pageNumber: page,
        pageSize: 20,
      }),
    enabled: !!currentClass.id,
  });

  const assignments = assignmentsPage?.items || [];
  const totalPages = assignmentsPage?.totalPages || 1;

  // Actions
  const handlePublish = async (assignment: Assignment) => {
    setActionLoadingId(assignment.id);
    try {
      await assignmentsApi.open(assignment.id, assignment.updatedAt);
      toast.success("Assignment published successfully.");
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ["class-assignments"] });
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Failed to publish assignment.").message,
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleClose = async () => {
    if (!closingAssignment) return;
    setActionLoadingId(closingAssignment.id);
    try {
      await assignmentsApi.close(
        closingAssignment.id,
        closingAssignment.updatedAt,
      );
      toast.success("Assignment closed.");
      setClosingAssignment(null);
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ["class-assignments"] });
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Failed to close assignment.").message,
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deletingAssignment) return;
    setActionLoadingId(deletingAssignment.id);
    try {
      await assignmentsApi.delete(
        deletingAssignment.id,
        deletingAssignment.updatedAt,
      );
      toast.success("Assignment deleted.");
      setDeletingAssignment(null);
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ["class-assignments"] });
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Failed to delete assignment.").message,
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="flex-1 flex min-w-0 flex-col h-full overflow-y-auto bg-transparent p-4 sm:p-6">
      {/* 1. Header & Actions Bar */}
      <div className="flex min-w-0 flex-col gap-4 pb-4 xl:flex-row xl:items-start xl:justify-between border-b border-line">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-words rounded-lg bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 [overflow-wrap:anywhere]">
              {currentClass.name}
            </span>
            <span className="text-slate-300">•</span>
            <span className="text-xs font-bold text-ink-muted">
              {assignmentsPage?.totalCount ?? assignments.length}{" "}
              {(assignmentsPage?.totalCount ?? assignments.length) === 1
                ? "assignment"
                : "assignments"}
            </span>
          </div>
          <h1 className="mt-2 text-xl font-semibold text-ink">
            Class Assignments
          </h1>
          <p className="mt-1 text-sm leading-5 text-ink-muted text-pretty">
            Manage assignments, track student submissions, and grade answers for
            this class.
          </p>
        </div>

        <div className="flex flex-col gap-2 min-[400px]:flex-row xl:shrink-0">
          <Button
            size="sm"
            variant="secondary"
            icon={BookOpen}
            onClick={() => setLibraryModalOpen(true)}
          >
            Reuse assignment
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={Plus}
            onClick={() => setCreateModalOpen(true)}
          >
            Create assignment
          </Button>
        </div>
      </div>

      {/* 2. Filter & Search Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 py-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl border border-line bg-surface-2/60 overflow-x-auto">
          {[
            { id: "", label: "All" },
            { id: "Draft", label: "Drafts" },
            { id: "Published", label: "Published" },
            { id: "Closed", label: "Closed" },
          ].map((tab) => {
            const isSelected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => updateFilters({ status: tab.id, page: 1 })}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  isSelected
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink hover:bg-surface/50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right Search & Session Filter */}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) =>
                updateFilters({ search: e.target.value, page: 1 })
              }
              placeholder="Search assignments…"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-line bg-surface text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
            />
          </div>

          <select
            aria-label="Filter by session"
            value={selectedSessionFilter}
            onChange={(e) => {
              updateFilters({
                session: e.target.value ? Number(e.target.value) : "",
                page: 1,
              });
            }}
            className="text-xs rounded-xl border border-line bg-surface py-1.5 px-3 text-ink-muted focus:outline-none focus:ring-1 focus:ring-brand-600 truncate max-w-[160px]"
          >
            <option value="">All Sessions</option>
            {selectedSession.data?.classId === currentClass.id &&
              !sessionsData?.items.some(
                (s) => s.id === selectedSession.data?.id,
              ) && (
                <option value={selectedSession.data.id}>
                  Session #{selectedSession.data.id}:{" "}
                  {selectedSession.data.title ||
                    selectedSession.data.sessionDate}
                </option>
              )}
            {sessionsData?.items.map((s, idx) => (
              <option key={s.id} value={s.id}>
                Session #{(sessionOptionsPage - 1) * 20 + idx + 1}:{" "}
                {s.title || s.sessionDate}
              </option>
            ))}
          </select>
          {(sessionsData?.totalPages ?? 1) > 1 && (
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Button
                size="sm"
                variant="outline"
                aria-label="Previous session options"
                disabled={sessionOptionsPage <= 1 || sessionOptions.isFetching}
                onClick={() => setSessionOptionsPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span>
                {sessionOptionsPage}/{sessionsData?.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                aria-label="Next session options"
                disabled={
                  sessionOptionsPage >= (sessionsData?.totalPages ?? 1) ||
                  sessionOptions.isFetching
                }
                onClick={() => setSessionOptionsPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
          {sessionOptions.isError && (
            <ErrorState
              error={normalizeApiError(sessionOptions.error)}
              onRetry={() => void sessionOptions.refetch()}
            />
          )}
          {selectedSession.isError &&
            normalizeApiError(selectedSession.error).status !== 403 &&
            normalizeApiError(selectedSession.error).status !== 404 && (
              <ErrorState
                error={normalizeApiError(selectedSession.error)}
                onRetry={() => void selectedSession.refetch()}
              />
            )}
        </div>
      </div>

      {/* 3. Main Assignments List */}
      <div className="flex-1 space-y-3">
        {isLoading ? (
          <SkeletonState />
        ) : isError ? (
          <ErrorState
            error={normalizeApiError(assignmentsError)}
            onRetry={() => void refetch()}
          />
        ) : assignments.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-line rounded-2xl bg-surface-2/30 my-4">
            <BookOpen className="h-10 w-10 text-ink-muted mx-auto mb-3" />
            <h3 className="text-base font-bold text-ink">
              No assignments found
            </h3>
            <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
              {search || statusFilter || selectedSessionFilter
                ? "Try adjusting your search query or selecting a different filter."
                : "Create an assignment or reuse an existing exercise to get started."}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setLibraryModalOpen(true)}
              >
                Reuse assignment
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => setCreateModalOpen(true)}
              >
                Create assignment
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {assignments.map((assignment) => {
              const pendingCount = assignment.pendingGradingCount ?? 0;
              const submissionCount = assignment.submissionCount ?? 0;
              const needsGrading =
                assignment.status === "Published" && pendingCount > 0;
              const isPastDue = assignment.isPastDue;

              return (
                <div
                  key={assignment.id}
                  className="p-4 sm:p-5 rounded-xl border border-line/90 bg-white hover:border-brand-300 hover:shadow-xs transition-all flex flex-col md:flex-row md:items-center justify-between gap-3.5"
                >
                  {/* Left info */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-brand-50 text-brand-800 border border-brand-100">
                        {assignment.skillAreaName || "General"}
                      </span>
                      <StatusBadge status={assignment.status} />
                      {assignment.sessionId && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-ink-muted bg-surface-2 px-2 py-0.5 rounded border border-line">
                          <Calendar className="h-3 w-3 text-ink-muted" />
                          {assignment.sessionTitle ||
                            `Session #${assignment.sessionId}`}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-ink truncate hover:text-brand-700">
                      {assignment.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                      <span className="flex items-center gap-1">
                        <Clock
                          className={`h-3.5 w-3.5 ${isPastDue ? "text-red-600" : "text-ink-muted"}`}
                        />
                        <span
                          className={
                            isPastDue ? "text-red-700 font-semibold" : ""
                          }
                        >
                          Deadline:{" "}
                          {new Date(assignment.deadline).toLocaleDateString()} ·{" "}
                          {new Date(assignment.deadline).toLocaleTimeString(
                            [],
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </span>
                      </span>

                      <span className="flex items-center gap-1 font-medium">
                        <FileCheck className="h-3.5 w-3.5 text-ink-muted" />
                        Max score: {assignment.maxScore} pts
                      </span>

                      {submissionCount > 0 && (
                        <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded border border-brand-100">
                          {submissionCount} Submissions
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Primary Contextual Action Button */}
                    {assignment.status === "Draft" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={Edit}
                        onClick={() =>
                          navigate(
                            `/mentor/assignments/${assignment.id}/exercise`,
                            {
                              state: {
                                returnTo: location.pathname + location.search,
                              },
                            },
                          )
                        }
                      >
                        Continue Editing
                      </Button>
                    ) : needsGrading ? (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={FileCheck}
                        onClick={() =>
                          navigate(
                            `/mentor/grading?assignmentId=${assignment.id}`,
                          )
                        }
                      >
                        Grade Submissions ({pendingCount} new)
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={FileCheck}
                        onClick={() =>
                          navigate(
                            `/mentor/grading?assignmentId=${assignment.id}`,
                          )
                        }
                      >
                        View Submissions{" "}
                        {submissionCount > 0 ? `(${submissionCount})` : ""}
                      </Button>
                    )}

                    {/* Student Preview Button (Opens Mentor-authorized Preview Modal) */}
                    <button
                      type="button"
                      title="Preview as Student"
                      aria-label={`Preview ${assignment.title} as Student`}
                      onClick={() => setPreviewAssignment(assignment)}
                      className="p-2 rounded-lg border border-line bg-surface hover:bg-surface-2 text-ink-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 cursor-pointer"
                    >
                      <Eye className="h-4 w-4" />
                    </button>

                    {/* Practice Mode Button */}
                    {assignment.hasInteractiveExercise && (
                      <button
                        type="button"
                        title="Practice together in class"
                        aria-label={`Practice ${assignment.title} in class`}
                        onClick={() =>
                          navigate(
                            `/mentor/assignments/${assignment.id}/exercise?mode=practice`,
                            {
                              state: {
                                returnTo: location.pathname + location.search,
                              },
                            },
                          )
                        }
                        className="p-2 rounded-lg border border-brand-200/80 bg-brand-50 hover:bg-brand-100 text-brand-700 hover:text-brand-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 cursor-pointer"
                      >
                        <Tv className="h-4 w-4" />
                      </button>
                    )}

                    {/* Secondary Actions Dropdown (···) */}
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="More options"
                        onClick={() =>
                          setActiveMenuId(
                            activeMenuId === assignment.id
                              ? null
                              : assignment.id,
                          )
                        }
                        className="p-2 rounded-lg border border-line bg-surface hover:bg-surface-2 text-ink-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {activeMenuId === assignment.id && (
                        <div
                          className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-line bg-surface p-1 shadow-lg text-xs animate-in fade-in"
                          onMouseLeave={() => setActiveMenuId(null)}
                        >
                          {assignment.status === "Draft" && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                void handlePublish(assignment);
                              }}
                              disabled={actionLoadingId === assignment.id}
                              className="w-full text-left px-3 py-2 rounded-md hover:bg-surface-2 flex items-center gap-2 text-ink"
                            >
                              <BookOpen className="h-3.5 w-3.5 text-brand-600" />
                              Publish Now
                            </button>
                          )}

                          {assignment.status === "Published" && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuId(null);
                                  setDeadlineModalAssignment(assignment);
                                }}
                                className="w-full text-left px-3 py-2 rounded-md hover:bg-surface-2 flex items-center gap-2 text-ink"
                              >
                                <Clock className="h-3.5 w-3.5 text-ink-muted" />
                                Edit Deadline
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuId(null);
                                  setClosingAssignment(assignment);
                                }}
                                className="w-full text-left px-3 py-2 rounded-md hover:bg-surface-2 flex items-center gap-2 text-ink"
                              >
                                <Lock className="h-3.5 w-3.5 text-ink-muted" />
                                Close Assignment
                              </button>
                            </>
                          )}

                          {assignment.status === "Closed" && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                setReopeningAssignment(assignment);
                              }}
                              className="w-full text-left px-3 py-2 rounded-md hover:bg-surface-2 flex items-center gap-2 text-ink"
                            >
                              <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
                              Reopen
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setActiveMenuId(null);
                              setReuseSource(assignment);
                              setLibraryModalOpen(true);
                            }}
                            disabled={
                              actionLoadingId === assignment.id ||
                              !assignment.hasInteractiveExercise
                            }
                            className="w-full text-left px-3 py-2 rounded-md hover:bg-surface-2 flex items-center gap-2 text-ink"
                          >
                            <Copy className="h-3.5 w-3.5 text-ink-muted" />
                            Reuse assignment
                          </button>

                          <div className="my-1 border-t border-line" />

                          <button
                            type="button"
                            onClick={() => {
                              setActiveMenuId(null);
                              setDeletingAssignment(assignment);
                            }}
                            className="w-full text-left px-3 py-2 rounded-md hover:bg-red-50 flex items-center gap-2 text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="pt-4">
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={assignmentsPage?.totalCount}
              pageSize={20}
              onChange={(newPage) => updateFilters({ page: newPage })}
            />
          </div>
        )}
      </div>

      {/* 4. Modals */}
      {createModalOpen && (
        <CreateExerciseModal
          isOpen={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          classId={currentClass.id}
          sessionId={
            selectedSessionFilter ? Number(selectedSessionFilter) : null
          }
          onCreated={() => {
            setCreateModalOpen(false);
            void refetch();
          }}
        />
      )}

      {libraryModalOpen && (
        <ReuseAssignmentModal
          sourceAssignment={reuseSource}
          onClose={() => {
            setLibraryModalOpen(false);
            setReuseSource(null);
          }}
          classId={currentClass.id}
          sessionId={
            selectedSessionFilter ? Number(selectedSessionFilter) : null
          }
          onSuccess={() => {
            setLibraryModalOpen(false);
            setReuseSource(null);
            void refetch();
          }}
        />
      )}

      {/* Mentor Student Preview Modal */}
      {previewAssignment && (
        <ExercisePreviewModal
          isOpen={!!previewAssignment}
          assignmentId={previewAssignment.id}
          title={previewAssignment.title}
          onClose={() => setPreviewAssignment(null)}
        />
      )}

      {deadlineModalAssignment && (
        <EditDeadlineModal
          assignment={deadlineModalAssignment}
          onClose={() => setDeadlineModalAssignment(null)}
          onSuccess={() => {
            setDeadlineModalAssignment(null);
            void refetch();
          }}
        />
      )}

      {/* Close Confirm */}
      <ConfirmDialog
        open={!!closingAssignment}
        title="Close Assignment"
        description={`Are you sure you want to close "${closingAssignment?.title}"? Students will no longer be able to submit their answers.`}
        confirmLabel="Close Assignment"
        tone="danger"
        busy={actionLoadingId === closingAssignment?.id}
        onConfirm={handleClose}
        onCancel={() => setClosingAssignment(null)}
      />

      {/* Reopen Modal */}
      {reopeningAssignment && (
        <EditDeadlineModal
          assignment={reopeningAssignment}
          isReopen={true}
          onClose={() => setReopeningAssignment(null)}
          onSuccess={() => {
            setReopeningAssignment(null);
            void refetch();
          }}
        />
      )}

      {/* Delete Confirm */}
      <ConfirmDialog
        open={!!deletingAssignment}
        title="Delete Assignment"
        description={`Are you sure you want to permanently delete "${deletingAssignment?.title}"? All questions, files, and submissions will be deleted.`}
        confirmLabel="Delete"
        tone="danger"
        busy={actionLoadingId === deletingAssignment?.id}
        onConfirm={handleDelete}
        onCancel={() => setDeletingAssignment(null)}
      />
    </div>
  );
}
