import { useRef, useState, useMemo, useEffect } from "react";
import { toDateTimeInput } from "@/shared/utils/dateTimeInput";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  BookOpen,
  SlidersHorizontal,
  Trash2,
  Copy,
  Search,
  X,
  FileText,
  FileDown,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import {
  Button,
  Field,
  Modal,
  Toast,
  UploadZone,
  fieldControlClassName,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  Assignment,
  AssignmentInput,
  AssignmentListParams,
  AssignmentStatus,
} from "@/features/assignments/types";
import type { FeedbackMessage } from "@/shared/types/api";
import ReuseAssignmentModal from "@/features/mentor/components/ReuseAssignmentModal";
import { AssignmentCard } from "@/features/mentor/components/AssignmentCard";
import AssignmentFilesModal from "@/features/mentor/components/AssignmentFilesModal";

interface AssignmentForm {
  classId: string;
  title: string;
  instructions: string;
  skillAreaId: string;
  deadline: string;
  maxScore: string;
  allowLateSubmission: boolean;
  latePenaltyPercent: string;
  allowResubmission: boolean;
  maxResubmissionCount: string;
  maxSubmissionFiles: string;
}

const blank: AssignmentForm = {
  classId: "",
  title: "",
  instructions: "",
  skillAreaId: "",
  deadline: "",
  maxScore: "10",
  allowLateSubmission: false,
  latePenaltyPercent: "0",
  allowResubmission: false,
  maxResubmissionCount: "0",
  maxSubmissionFiles: "1",
};

// Default deadline: 7 days from now at 23:59
function getDefaultDeadline(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(23, 59, 0, 0);
  return toDateTimeInput(d.toISOString());
}

export default function AssignmentsPage() {
  const navigate = useNavigate();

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
  const [form, setForm] = useState<AssignmentForm>(blank);
  const [creationMode, setCreationMode] = useState<"online" | "files">(
    "online",
  );
  const [selectedExerciseFile, setSelectedExerciseFile] = useState<File | null>(
    null,
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [formError, setFormError] = useState("");
  const formElement = useRef<HTMLFormElement>(null);
  const saving = useRef(false);

  interface FileProcessingState {
    status: "idle" | "uploading" | "processing" | "review" | "error";
    progress: number;
    questionCount: number;
    error?: string;
  }

  const [fileProcessing, setFileProcessing] = useState<FileProcessingState>({
    status: "idle",
    progress: 0,
    questionCount: 0,
  });
  const autoCreatedAssignmentRef = useRef<Assignment | null>(null);
  const pollingTimerRef = useRef<number | null>(null);
  const importing = useRef(false);
  const pollGeneration = useRef(0);

  // Clear polling interval when component unmounts
  useEffect(() => {
    return () => {
      // This is a request-generation counter, not a DOM ref captured by the effect.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      pollGeneration.current++;
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current);
      }
    };
  }, []);

  const [transition, setTransition] = useState<{
    item: Assignment;
    action: "open" | "close" | "reopen";
  } | null>(null);
  const [newDeadline, setNewDeadline] = useState("");

  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Assignment | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const deletingNow = useRef(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const resource = useApiResource(
    (signal) => assignmentsApi.list(filters, { signal }),
    [filters.status, filters.search, filters.pageNumber, filters.pageSize],
  );

  const options = useApiResource(
    (signal) => assignmentsApi.options({ signal }),
    [],
  );

  const isNew = editing === "new";

  // Pre-select defaults when creating new
  const classId =
    form.classId ||
    (isNew && options.data?.classes.length
      ? String(options.data.classes[0].id)
      : "");

  const skillAreaId =
    form.skillAreaId ||
    (isNew && options.data?.skillAreas.length
      ? String(options.data.skillAreas[0].id)
      : "");

  const optionsBlocked =
    options.loading ||
    options.refreshing ||
    Boolean(options.error) ||
    !options.data ||
    (isNew &&
      (!options.data.classes.length || !options.data.skillAreas.length));

  if (resource.data && (filters.pageNumber ?? 1) > pageCount(resource.data)) {
    setPageNumber(pageCount(resource.data) || 1);
  }

  const openForm = (item?: Assignment) => {
    setCreationMode("online");
    pollGeneration.current++;
    if (pollingTimerRef.current) {
      window.clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
    autoCreatedAssignmentRef.current = null;
    setFormError("");
    setSelectedExerciseFile(null);
    setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
    setEditing(item ?? "new");
    if (item) {
      setForm({
        classId: String(item.classId),
        title: item.title,
        instructions: item.instructions || "",
        skillAreaId: String(item.skillAreaId),
        deadline: toDateTimeInput(item.deadline),
        maxScore: String(item.maxScore),
        allowLateSubmission: item.allowLateSubmission,
        latePenaltyPercent: String(item.latePenaltyPercent),
        allowResubmission: item.allowResubmission,
        maxResubmissionCount: String(item.maxResubmissionCount),
        maxSubmissionFiles: String(item.maxSubmissionFiles),
      });
      setShowAdvanced(
        Boolean(
          item.instructions ||
            item.allowResubmission ||
            item.maxScore !== 10 ||
            item.maxSubmissionFiles !== 1,
        ),
      );
    } else {
      const firstClass = options.data?.classes[0]
        ? String(options.data.classes[0].id)
        : "";
      const firstSkill = options.data?.skillAreas[0]
        ? String(options.data.skillAreas[0].id)
        : "";
      setForm({
        ...blank,
        classId: firstClass,
        skillAreaId: firstSkill,
        deadline: getDefaultDeadline(),
      });
      setShowAdvanced(false);
    }
    setFeedback(null);
  };

  const closeModal = async () => {
    if (busy || importing.current || saving.current) return;
    pollGeneration.current++;
    if (pollingTimerRef.current) {
      window.clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }

    if (autoCreatedAssignmentRef.current) {
      const draftToDelete = autoCreatedAssignmentRef.current;
      setBusy(true);
      try {
        await assignmentsApi.delete(draftToDelete.id, draftToDelete.updatedAt);
        autoCreatedAssignmentRef.current = null;
      } catch (error) {
        setFormError(
          `The draft could not be removed. Your work is preserved. ${normalizeApiError(error).message}`,
        );
        return;
      } finally {
        setBusy(false);
      }
      resource.reload();
    }

    setEditing(null);
    setSelectedExerciseFile(null);
    setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
  };

  const startBackgroundImport = async (file: File, autoTitle: string) => {
    if (importing.current || saving.current || creationMode !== "online")
      return;
    importing.current = true;
    setBusy(true);
    const generation = ++pollGeneration.current;
    setFileProcessing({ status: "uploading", progress: 10, questionCount: 0 });
    setFormError("");

    try {
      let targetAssignment: Assignment | null = null;

      if (autoCreatedAssignmentRef.current) {
        targetAssignment = autoCreatedAssignmentRef.current;
      } else if (editing && editing !== "new") {
        targetAssignment = editing;
      } else {
        const effectiveClassId =
          classId ||
          (options.data?.classes[0] ? String(options.data.classes[0].id) : "");
        const effectiveSkillAreaId =
          skillAreaId ||
          (options.data?.skillAreas[0]
            ? String(options.data.skillAreas[0].id)
            : "");
        const effectiveDeadline = form.deadline
          ? new Date(form.deadline).toISOString()
          : new Date(Date.now() + 7 * 86400000).toISOString();

        if (!effectiveClassId || !effectiveSkillAreaId) {
          setFileProcessing({
            status: "error",
            progress: 0,
            questionCount: 0,
            error:
              "Please wait for classes to load, or select a class and skill area.",
          });
          return;
        }

        const draftInput: AssignmentInput = {
          ...form,
          title: form.title.trim() || autoTitle || "Untitled Exercise",
          classId: Number(effectiveClassId),
          skillAreaId: Number(effectiveSkillAreaId),
          deadline: effectiveDeadline,
          maxScore: Number(form.maxScore || "10"),
          latePenaltyPercent: 0,
          allowLateSubmission: false,
          allowResubmission: form.allowResubmission,
          maxResubmissionCount: Number(form.maxResubmissionCount || "0"),
          maxSubmissionFiles: Number(form.maxSubmissionFiles || "1"),
          instructions: form.instructions || null,
        };

        const created = await assignmentsApi.create(draftInput);
        autoCreatedAssignmentRef.current = created;
        targetAssignment = created;
      }

      // Replacements require the exercise version, not its parent's timestamp.
      const currentReview = await exercisesApi.review(targetAssignment.id);
      // Immediately upload the file to start conversion
      const uploadResult = await exercisesApi.import(
        targetAssignment.id,
        file,
        (percent) => {
          setFileProcessing((prev) => ({
            ...prev,
            status: percent < 100 ? "uploading" : "processing",
            progress: percent,
          }));
        },
        currentReview.updatedAt ?? undefined,
      );

      // Keep target assignment updated with fresh timestamp returned from import
      if (uploadResult?.updatedAt) {
        if (autoCreatedAssignmentRef.current) {
          autoCreatedAssignmentRef.current = {
            ...autoCreatedAssignmentRef.current,
            updatedAt: uploadResult.updatedAt,
          };
        }
        setEditing((prev) =>
          prev && prev !== "new"
            ? { ...prev, updatedAt: uploadResult.updatedAt }
            : prev,
        );
      }

      // Upload finished, queued/processing in background!
      setFileProcessing({
        status: "processing",
        progress: 100,
        questionCount: 0,
      });

      // Poll review endpoint every 1.5s until questions ready
      const targetId = targetAssignment.id;
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current);
      }

      let attempts = 0;
      const poll = async () => {
        if (generation !== pollGeneration.current) return;
        attempts++;
        if (attempts > 40) {
          pollingTimerRef.current = null;
          setFileProcessing({
            status: "error",
            progress: 100,
            questionCount: 0,
            error:
              "Conversion is taking longer than expected. Save the draft to continue monitoring it in the editor.",
          });
          return;
        }

        try {
          const review = await exercisesApi.review(targetId);
          if (generation !== pollGeneration.current) return;
          if (review.status === "review" || review.status === "approved") {
            if (pollingTimerRef.current) {
              window.clearInterval(pollingTimerRef.current);
              pollingTimerRef.current = null;
            }
            const count = review.draft?.questions?.length ?? 0;
            setFileProcessing({
              status: "review",
              progress: 100,
              questionCount: count,
            });
            return;
          } else if (review.status === "failed") {
            if (pollingTimerRef.current) {
              window.clearInterval(pollingTimerRef.current);
              pollingTimerRef.current = null;
            }
            setFileProcessing({
              status: "error",
              progress: 100,
              questionCount: 0,
              error: review.failure || "Processing failed.",
            });
            return;
          }
        } catch {
          // Retry transient errors serially; the bounded timeout above remains visible.
        }
        if (generation === pollGeneration.current)
          pollingTimerRef.current = window.setTimeout(() => void poll(), 1500);
      };
      pollingTimerRef.current = window.setTimeout(() => void poll(), 1500);
    } catch (err) {
      setFileProcessing({
        status: "error",
        progress: 0,
        questionCount: 0,
        error: normalizeApiError(err).message,
      });
    } finally {
      importing.current = false;
      setBusy(false);
    }
  };

  const handleFileSelect = (file: File | null) => {
    if (importing.current || saving.current || busy) return;
    if (!file) {
      // Removing the selection must also remove its automatically created server draft.
      if (autoCreatedAssignmentRef.current) {
        const draft = autoCreatedAssignmentRef.current;
        setBusy(true);
        void assignmentsApi
          .delete(draft.id, draft.updatedAt)
          .then(() => {
            autoCreatedAssignmentRef.current = null;
            pollGeneration.current++;
            if (pollingTimerRef.current)
              window.clearTimeout(pollingTimerRef.current);
            setSelectedExerciseFile(null);
            setFileProcessing({
              status: "idle",
              progress: 0,
              questionCount: 0,
            });
            resource.reload();
          })
          .catch((error: unknown) => {
            setFormError(
              `The file could not be removed. ${normalizeApiError(error).message}`,
            );
          })
          .finally(() => setBusy(false));
        return;
      }
      pollGeneration.current++;
      if (pollingTimerRef.current) {
        window.clearInterval(pollingTimerRef.current);
        pollingTimerRef.current = null;
      }
      setSelectedExerciseFile(null);
      setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
      return;
    }

    if (
      !/\.(docx|doc|pdf)$/i.test(file.name) ||
      file.size > 50 * 1024 * 1024 ||
      file.size === 0
    ) {
      setFormError(
        "Choose a nonempty Word (.docx, .doc) or PDF file up to 50 MB.",
      );
      return;
    }

    setSelectedExerciseFile(file);
    const nameWithoutExt = file.name.replace(/\.[^/.]+$/, "");
    if (!form.title.trim()) {
      setForm((prev) => ({ ...prev, title: nameWithoutExt }));
    }

    void startBackgroundImport(file, nameWithoutExt);
  };

  const save = async () => {
    if (
      optionsBlocked ||
      importing.current ||
      saving.current ||
      !formElement.current?.reportValidity()
    )
      return;

    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      setFormError("Please enter an assignment title.");
      return;
    }

    const effectiveClassId = classId;
    const effectiveSkillAreaId = skillAreaId;

    if (!effectiveClassId) {
      setFormError("Please select a class for this assignment.");
      return;
    }

    if (!effectiveSkillAreaId) {
      setFormError("Please select a skill area.");
      return;
    }

    if (!form.deadline) {
      setFormError("Please select a deadline.");
      return;
    }

    saving.current = true;
    setBusy(true);
    setFormError("");

    try {
      const input: AssignmentInput = {
        ...form,
        title: trimmedTitle,
        classId: Number(effectiveClassId),
        skillAreaId: Number(effectiveSkillAreaId),
        maxScore: Number(form.maxScore || "10"),
        latePenaltyPercent: Number(form.latePenaltyPercent || "0"),
        maxResubmissionCount: Number(form.maxResubmissionCount || "0"),
        maxSubmissionFiles: Number(form.maxSubmissionFiles || "1"),
        deadline:
          editing &&
          editing !== "new" &&
          form.deadline === toDateTimeInput(editing.deadline)
            ? editing.deadline
            : new Date(form.deadline).toISOString(),
        instructions: form.instructions || null,
      };

      if (autoCreatedAssignmentRef.current) {
        const draft = autoCreatedAssignmentRef.current;
        await assignmentsApi.update(draft.id, {
          ...input,
          expectedUpdatedAt: draft.updatedAt,
        });
        autoCreatedAssignmentRef.current = null;
        pollGeneration.current++;
        if (pollingTimerRef.current)
          window.clearTimeout(pollingTimerRef.current);

        setEditing(null);
        setSelectedExerciseFile(null);
        setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
        resource.reload();
        navigate(`/mentor/assignments/${draft.id}/exercise`);
        return;
      } else if (editing !== "new" && editing?.id) {
        await assignmentsApi.update(editing.id, {
          ...input,
          expectedUpdatedAt: editing.updatedAt,
        });
        setEditing(null);
        setSelectedExerciseFile(null);
        setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
        setFeedback({
          tone: "success",
          text: "Assignment details updated.",
        });
        resource.reload();
      } else {
        const created = await assignmentsApi.create(input);
        setEditing(null);
        setSelectedExerciseFile(null);
        setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
        resource.reload();
        if (creationMode === "online") {
          navigate(`/mentor/assignments/${created.id}/exercise`);
        } else {
          setFeedback({ tone: "success", text: "Assignment draft created." });
        }
        return;
      }
    } catch (error) {
      const value = normalizeApiError(error);
      setFormError(
        [value.message, ...Object.values(value.fieldErrors).flat()]
          .filter(Boolean)
          .join("\n"),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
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
            ? "Assignment published to class."
            : transition.action === "close"
              ? "Assignment closed."
              : "Assignment reopened with new deadline.",
      });
      setTransition(null);
      resource.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: [value.message, ...Object.values(value.fieldErrors).flat()]
          .filter(Boolean)
          .join("\n"),
      });
    } finally {
      setBusy(false);
    }
  };

  const assignmentsList: Assignment[] = pageItems(resource.data);
  const totalCount = resource.data?.totalCount ?? assignmentsList.length;

  return (
    <div className="space-y-5">
      {/* 1. Header with Class-Like Brand Blue Styling */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-1 border-b border-line/60">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-ink">
              Assignments
            </h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-brand-50 text-brand-800 border border-brand-200/70">
              {totalCount} {totalCount === 1 ? "Assignment" : "Assignments"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Create, manage quizzes, homework tasks, and interactive exercises
            for your classes.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setReuse("pick")}
            className="inline-flex min-h-8 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-brand-800 bg-brand-50 hover:bg-brand-100 hover:border-brand-300 border border-brand-200/80 rounded-xl shadow-2xs transition-all"
          >
            <Copy className="h-3.5 w-3.5 text-brand-700" />
            <span>Reuse assignment</span>
          </button>
          <button
            type="button"
            onClick={() => openForm()}
            className="group/btn inline-flex min-h-8 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 rounded-xl shadow-xs transition-all"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create assignment</span>
          </button>
        </div>
      </header>

      {/* 2. Control Bar: Filter Tabs + Search Box */}
      <div className="flex min-w-0 flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        {/* Status Filter Tabs */}
        <div className="inline-flex max-w-full items-center overflow-x-auto p-1 rounded-xl border border-line bg-surface-muted self-start shadow-2xs">
          {[
            { id: "", label: "All" },
            { id: "Draft", label: "Drafts" },
            { id: "Published", label: "Published" },
            { id: "PastDue", label: "Past Due" },
            { id: "Closed", label: "Closed" },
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
                    : "text-ink-muted hover:text-ink hover:bg-white/60"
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
            placeholder="Search by title..."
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
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* 3. Main Content: Full-Width Cards List */}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : assignmentsList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white p-12 text-center shadow-2xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 mb-3">
            <BookOpen className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-ink">No assignments found</h3>
          <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
            {search || statusFilter
              ? "No assignments match your current search query or filter selection."
              : "No assignments have been created yet. Click below to create your first assignment."}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {search || statusFilter ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("");
                  setPageNumber(1);
                }}
              >
                Reset filters
              </Button>
            ) : (
              <button
                type="button"
                onClick={() => openForm()}
                className="inline-flex min-h-8 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 rounded-xl shadow-xs transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create assignment</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Class-like Compact Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assignmentsList.map((assignment) => (
            <AssignmentCard
              key={assignment.id}
              assignment={assignment}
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
                navigate(`/mentor/assignments/${id}/exercise`)
              }
              onPractice={(item) =>
                navigate(
                  `/mentor/assignments/${item.id}/exercise?mode=practice`,
                )
              }
            />
          ))}
        </div>
      )}

      {/* 4. Pagination */}
      {resource.data && resource.data.totalCount > 0 && (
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
            navigate(`/mentor/assignments/${assignment.id}/exercise`);
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleting !== null}
        title="Delete assignment permanently?"
        onClose={busy ? undefined : () => setDeleting(null)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              Cancel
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
                  await assignmentsApi.delete(deleting.id, deleting.updatedAt);
                  setDeleting(null);
                  setFeedback({
                    tone: "success",
                    text: "Assignment deleted successfully.",
                  });
                  resource.reload();
                } catch (error) {
                  setDeleteError(normalizeApiError(error).message);
                } finally {
                  deletingNow.current = false;
                  setBusy(false);
                }
              }}
            >
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </>
        }
      >
        <p className="font-semibold text-ink break-words">{deleting?.title}</p>
        <p className="mt-2 text-xs leading-5 text-ink-muted">
          This will permanently delete this assignment, all student submissions,
          scores, and uploaded attachments. This action cannot be undone.
        </p>
        {deleteError && (
          <p role="alert" className="mt-3 text-xs text-red-700 font-medium">
            {deleteError}
          </p>
        )}
      </Modal>

      {/* Professional Direct-Upload Create / Edit Modal */}
      <Modal
        open={editing !== null}
        onClose={busy ? undefined : () => void closeModal()}
        size="lg"
        title={isNew ? "Create assignment" : "Edit assignment details"}
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-xs text-ink-muted font-medium">
              {isNew && creationMode === "files"
                ? "Create a draft for students to submit their files."
                : isNew || selectedExerciseFile
                  ? "Click 'Save & Ready' to review questions and publish"
                  : "Updates assignment settings"}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void closeModal()}
              >
                Cancel
              </Button>
              <button
                type="submit"
                form="assignment-details"
                disabled={
                  busy ||
                  optionsBlocked ||
                  fileProcessing.status === "uploading"
                }
                className="group/btn inline-flex min-h-8 items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {busy
                    ? "Saving…"
                    : isNew && creationMode === "files"
                      ? "Create draft"
                      : isNew || selectedExerciseFile
                        ? "Save & Ready"
                        : "Save changes"}
                </span>
              </button>
            </div>
          </div>
        }
      >
        <form
          id="assignment-details"
          ref={formElement}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 font-medium whitespace-pre-wrap"
            >
              {formError}
            </p>
          )}

          {options.loading || options.refreshing ? (
            <p className="rounded-xl border border-line bg-surface-muted p-4 text-xs text-ink-muted">
              Loading your classes and skill areas…
            </p>
          ) : options.error ? (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4">
              <h4 className="text-xs font-bold text-red-900">
                Could not load options
              </h4>
              <p className="text-xs text-red-700">{options.error.message}</p>
              <Button size="sm" variant="secondary" onClick={options.reload}>
                Retry
              </Button>
            </div>
          ) : isNew && !options.data?.classes.length ? (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h4 className="text-xs font-bold text-amber-900">
                No eligible classes assigned
              </h4>
              <p className="text-xs text-amber-800">
                You need an active assigned class to create assignments.
              </p>
            </div>
          ) : null}

          {!optionsBlocked && (
            <fieldset disabled={busy} className="space-y-4">
              {isNew && (
                <fieldset
                  className="space-y-1"
                  disabled={Boolean(selectedExerciseFile)}
                >
                  <legend className="text-xs font-bold text-ink">
                    Submission format
                  </legend>
                  <div className="flex flex-col gap-1 sm:flex-row sm:gap-6">
                    {(
                      [
                        ["online", "Online exercise"],
                        ["files", "File submission"],
                      ] as const
                    ).map(([value, label]) => (
                      <label
                        key={value}
                        className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm"
                      >
                        <input
                          type="radio"
                          name="creation-mode"
                          value={value}
                          checked={creationMode === value}
                          onChange={() => setCreationMode(value)}
                          className="h-5 w-5 shrink-0 cursor-pointer appearance-none rounded-full border-[1.5px] border-line bg-surface transition-colors checked:border-[6px] checked:border-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  {selectedExerciseFile && (
                    <p className="text-xs text-ink-muted">
                      Remove the imported document before changing the
                      submission format.
                    </p>
                  )}
                </fieldset>
              )}
              {/* Direct File Upload Area on Form (Eliminates awkward separate page upload!) */}
              {isNew && creationMode === "online" && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-ink">
                    Exercise document (Word .docx, .doc or PDF)
                  </label>

                  {!selectedExerciseFile ? (
                    <div className="space-y-3">
                      <UploadZone
                        title="Drop a file here"
                        description="Or choose a Word (.docx) or PDF file from your device"
                        accept=".docx,.doc,.pdf"
                        maxSizeMb={50}
                        disabled={busy || fileProcessing.status === "uploading"}
                        onChange={handleFileSelect}
                      />

                      <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
                        <a
                          href="/templates/helix-exercise-template.docx"
                          download
                          className="inline-flex items-center gap-1.5 font-bold text-brand-700 hover:text-brand-800 underline transition-colors"
                        >
                          <FileDown className="h-4 w-4 shrink-0" />
                          <span>Download sample Word template (.docx)</span>
                        </a>

                        <span className="text-[11px] text-ink-subtle">
                          Supports single or multiple answers (e.g. Answer: A,
                          C)
                        </span>
                      </div>

                      <details className="rounded-xl border border-line bg-surface-muted/60 p-3 text-xs text-ink-muted">
                        <summary className="cursor-pointer font-bold text-ink hover:text-brand-700">
                          Template format & multi-answer guide
                        </summary>
                        <div className="mt-2 space-y-1 text-xs leading-relaxed text-ink-muted">
                          <p>
                            • <strong>Single choice:</strong> Write{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Answer: B
                            </code>{" "}
                            after the choices.
                          </p>
                          <p>
                            • <strong>Multiple correct answers:</strong> Write{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Answer: A and C
                            </code>{" "}
                            or{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Answer: A, C
                            </code>
                            .
                          </p>
                          <p>
                            • <strong>Explanations:</strong> Optional private
                            mentor notes with{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Explanation: ...
                            </code>
                            .
                          </p>
                        </div>
                      </details>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3.5 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white border border-brand-200 text-brand-700 shrink-0 shadow-2xs">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-ink truncate">
                              {selectedExerciseFile.name}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {(
                                selectedExerciseFile.size /
                                (1024 * 1024)
                              ).toFixed(2)}{" "}
                              MB
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleFileSelect(null)}
                            className="p-1.5 rounded-lg hover:bg-white text-ink-muted hover:text-red-700 transition-colors cursor-pointer"
                            title="Remove file"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Real-time Status - Clean, calm and subtle */}
                      {fileProcessing.status === "uploading" && (
                        <div className="space-y-1.5 pt-1 border-t border-brand-100">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-brand-900">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="h-3 w-3 animate-spin text-brand-700" />
                              Uploading document...
                            </span>
                            <span>{fileProcessing.progress}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-brand-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-brand-700 transition-all duration-200 rounded-full"
                              style={{ width: `${fileProcessing.progress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {fileProcessing.status === "processing" && (
                        <div className="flex items-center gap-2 pt-1 border-t border-brand-100 text-[11px] font-medium text-brand-800">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-700 shrink-0" />
                          <span>
                            Document attached · Extracting questions in
                            background...
                          </span>
                        </div>
                      )}

                      {fileProcessing.status === "review" && (
                        <div className="flex items-center justify-between pt-1 border-t border-brand-100 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            Document attached · Questions ready for review upon
                            saving
                          </span>
                        </div>
                      )}

                      {fileProcessing.status === "error" && (
                        <div className="flex items-center justify-between pt-1 border-t border-red-200 text-xs text-red-700">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                            {fileProcessing.error || "Could not parse file."}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void startBackgroundImport(
                                selectedExerciseFile,
                                form.title,
                              )
                            }
                            className="font-bold underline hover:text-red-900 text-[11px] cursor-pointer"
                          >
                            Retry
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Assignment Title */}
              <Field
                label="Assignment title"
                required
                hint="Auto-filled from file name, or customize freely."
              >
                <input
                  required
                  autoFocus={!selectedExerciseFile}
                  maxLength={255}
                  placeholder="Enter a descriptive title..."
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className={fieldControlClassName}
                />
              </Field>

              {/* Class & Skill Area Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label="Class" required>
                  <select
                    required
                    value={classId}
                    disabled={!isNew || Boolean(selectedExerciseFile)}
                    onChange={(e) =>
                      setForm({ ...form, classId: e.target.value })
                    }
                    className={fieldControlClassName}
                  >
                    <option value="">Select a class</option>
                    {(options.data?.classes || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Skill area" required>
                  <select
                    required
                    value={skillAreaId}
                    onChange={(e) =>
                      setForm({ ...form, skillAreaId: e.target.value })
                    }
                    className={fieldControlClassName}
                  >
                    <option value="">Select a skill</option>
                    {(options.data?.skillAreas || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {/* Due Date & Time */}
              <Field
                label="Due date & time (Deadline)"
                required
                hint="Students must submit their work before this deadline."
              >
                <input
                  required
                  type="datetime-local"
                  value={form.deadline}
                  onChange={(e) =>
                    setForm({ ...form, deadline: e.target.value })
                  }
                  className={fieldControlClassName}
                />
              </Field>

              {/* Progressive Disclosure: Additional Settings */}
              <div className="pt-2 border-t border-line/60">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>
                    {showAdvanced
                      ? "Hide additional options"
                      : "Additional options (Max score, instructions, resubmissions)"}
                  </span>
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3.5 p-3.5 rounded-xl border border-line bg-surface-muted animate-in fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field
                        label="Maximum score"
                        hint="Question points will scale to this total."
                      >
                        <input
                          required
                          type="number"
                          min="0.01"
                          max="9999.99"
                          step="0.01"
                          value={form.maxScore}
                          onChange={(e) =>
                            setForm({ ...form, maxScore: e.target.value })
                          }
                          className={fieldControlClassName}
                        />
                      </Field>

                      <Field
                        label="Max submission files"
                        hint="Limit files students can upload (1-5)."
                      >
                        <input
                          required
                          type="number"
                          min="1"
                          max="5"
                          step="1"
                          value={form.maxSubmissionFiles}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              maxSubmissionFiles: e.target.value,
                            })
                          }
                          className={fieldControlClassName}
                        />
                      </Field>
                    </div>

                    <Field
                      label="Instructions (Optional)"
                      hint="General guidance or notes for students."
                    >
                      <textarea
                        rows={2}
                        placeholder="What should students focus on?"
                        value={form.instructions || ""}
                        onChange={(e) =>
                          setForm({ ...form, instructions: e.target.value })
                        }
                        className={fieldControlClassName}
                      />
                    </Field>

                    <div className="space-y-2 pt-2 border-t border-line/60">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                        <input
                          type="checkbox"
                          checked={form.allowResubmission}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              allowResubmission: e.target.checked,
                              maxResubmissionCount: e.target.checked
                                ? "1"
                                : "0",
                            })
                          }
                          className="rounded border-line text-brand-600 focus:ring-brand-500"
                        />
                        <span>Allow resubmission before deadline</span>
                      </label>

                      {form.allowResubmission && (
                        <Field label="Maximum resubmissions">
                          <select
                            value={form.maxResubmissionCount}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                maxResubmissionCount: e.target.value,
                              })
                            }
                            className={fieldControlClassName}
                          >
                            <option value="1">1 resubmission</option>
                            <option value="2">2 resubmissions</option>
                          </select>
                        </Field>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </fieldset>
          )}
        </form>
      </Modal>

      {/* Publish & Close Confirmation */}
      <ConfirmDialog
        open={Boolean(transition && transition.action !== "reopen")}
        title={`${
          transition?.action === "open" ? "Publish to class" : "Close"
        } assignment?`}
        description={
          transition?.action === "open"
            ? "Students in this class will immediately see this assignment and can begin working on it."
            : "Students will no longer be able to submit their work for this assignment."
        }
        confirmLabel={
          transition?.action === "open" ? "Publish" : "Close assignment"
        }
        busy={busy}
        onCancel={() => setTransition(null)}
        onConfirm={applyTransition}
      />

      {/* Reopen Modal */}
      <Modal
        open={transition?.action === "reopen"}
        onClose={busy ? undefined : () => setTransition(null)}
        title="Reopen assignment"
        description="Choose a new deadline before reopening this assignment for students."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setTransition(null)}
            >
              Cancel
            </Button>
            <button
              type="button"
              disabled={busy || !newDeadline}
              onClick={applyTransition}
              className="inline-flex min-h-8 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 rounded-xl shadow-xs transition-all disabled:opacity-50"
            >
              {busy ? "Reopening…" : "Reopen assignment"}
            </button>
          </>
        }
      >
        <Field label="New deadline" required>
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
          {feedback.text}
        </Toast>
      ) : null}
    </div>
  );
}
