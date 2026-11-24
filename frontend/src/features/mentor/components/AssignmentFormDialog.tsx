import {
  MentorNotice,
  mentorMessage,
  formatMentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { getErrorMessage } from "@/shared/i18n/errorMessages";

import type { UiError } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  SlidersHorizontal,
  X,
  FileText,
  CheckCircle2,
  FileDown,
  AlertCircle,
  Sparkles,
  Minus,
  Plus,
} from "lucide-react";
import {
  Button,
  Field,
  Modal,
  UploadZone,
  fieldControlClassName,
} from "@/components/ui";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import Pagination from "@/components/common/Pagination";
import { ErrorState } from "@/components/common/AsyncStates";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import {
  EXERCISE_IMPORT_ACCEPT,
  MAX_EXERCISE_IMPORT_MB,
  isValidExerciseImportFile,
} from "@/features/exercises/importFile";
import {
  extractionPercent,
  runExerciseExtraction,
} from "@/features/exercises/extraction";
import type { ExerciseExtractionProgress } from "@/features/exercises/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { toDateTimeInput } from "@/shared/utils/dateTimeInput";
import { toast } from "@/shared/utils/toast";
import { getDefaultDeadline } from "@/features/assignments/utils/defaultDeadline";
import { cn } from "@/shared/utils/cn";
import type { Assignment, AssignmentInput } from "@/features/assignments/types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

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
  showScoreImmediately: boolean;
  showFeedbackImmediately: boolean;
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
  showScoreImmediately: true,
  showFeedbackImmediately: true,
};

const assignmentControlClassName = cn(
  fieldControlClassName,
  "rounded-xl py-2 text-base md:min-h-10 md:text-sm",
);

const MIN_RESUBMISSIONS = 1;
const MAX_RESUBMISSIONS = 99;

function clampResubmissionCount(value: number): number {
  if (!Number.isFinite(value)) return MIN_RESUBMISSIONS;
  return Math.min(
    MAX_RESUBMISSIONS,
    Math.max(MIN_RESUBMISSIONS, Math.trunc(value)),
  );
}

interface SettingSwitchRowProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}

function SettingSwitchRow({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
  children,
}: SettingSwitchRowProps) {
  const labelId = `${id}-label`;
  return (
    <div className="px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <label
          id={labelId}
          htmlFor={id}
          className="min-w-0 flex-1 cursor-pointer select-none"
        >
          <span className="block text-xs font-semibold text-ink">{label}</span>
          {description && (
            <span className="mt-0.5 block text-[11px] leading-4 text-ink-muted">
              {description}
            </span>
          )}
        </label>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={labelId}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
            checked ? "bg-brand-600" : "bg-slate-300",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ease-in-out",
              checked ? "translate-x-5" : "translate-x-0",
            )}
          />
        </button>
      </div>
      {children}
    </div>
  );
}

interface AssignmentFormDialogProps {
  assignment?: Assignment;
  initialClassId?: number;
  initialSessionId?: number | null;
  sessionTitle?: string | null;
  onClose: () => void;
  onSaved: () => void;
  onRefresh?: () => void;
}

// One create/edit dialog for Assignments, Class and Session entry points.
export default function AssignmentFormDialog({
  assignment,
  initialClassId,
  initialSessionId,
  sessionTitle,
  onClose,
  onSaved,
  onRefresh,
}: AssignmentFormDialogProps) {
  useTranslation("mentor");
  const navigate = useNavigate();
  const location = useLocation();
  const [editing, setEditing] = useState<Assignment | "new">(
    assignment ?? "new",
  );
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<AssignmentForm>(() =>
    assignment
      ? {
          classId: String(assignment.classId),
          title: assignment.title,
          instructions: assignment.instructions || "",
          skillAreaId: String(assignment.skillAreaId),
          deadline: toDateTimeInput(assignment.deadline),
          maxScore: String(assignment.maxScore),
          allowLateSubmission: assignment.allowLateSubmission,
          latePenaltyPercent: String(assignment.latePenaltyPercent),
          allowResubmission: assignment.allowResubmission,
          maxResubmissionCount: String(assignment.maxResubmissionCount),
          maxSubmissionFiles: String(assignment.maxSubmissionFiles),
          showScoreImmediately: assignment.showScoreImmediately ?? true,
          showFeedbackImmediately: assignment.showFeedbackImmediately ?? true,
        }
      : {
          ...blank,
          classId: initialClassId ? String(initialClassId) : "",
          instructions: sessionTitle
            ? mentorText("sessionAssignmentTitle", { title: sessionTitle })
            : "",
          deadline: getDefaultDeadline(),
        },
  );
  const [creationMode, setCreationMode] = useState<"online" | "files">(
    "online",
  );
  const [selectedExerciseFile, setSelectedExerciseFile] = useState<File | null>(
    null,
  );
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      assignment &&
        (assignment.instructions ||
          assignment.maxScore !== 10 ||
          assignment.maxSubmissionFiles !== 1),
    ),
  );
  const [formError, setFormError] = useState<UiError | string>("");
  const formElement = useRef<HTMLFormElement>(null);
  const saving = useRef(false);

  interface FileProcessingState {
    status: "idle" | "uploading" | "reading" | "review" | "error";
    progress: number;
    questionCount: number;
    needsReviewCount?: number;
    reading?: ExerciseExtractionProgress;
    error?: UiError | string;
  }

  const [fileProcessing, setFileProcessing] = useState<FileProcessingState>({
    status: "idle",
    progress: 0,
    questionCount: 0,
  });
  const autoCreatedAssignmentRef = useRef<Assignment | null>(null);
  const lastResubmissionCountRef = useRef<string>(
    assignment?.allowResubmission &&
      assignment.maxResubmissionCount >= MIN_RESUBMISSIONS
      ? String(assignment.maxResubmissionCount)
      : String(MIN_RESUBMISSIONS),
  );
  const importing = useRef(false);
  const pollGeneration = useRef(0);
  // AI reading runs after the upload; the form stays usable and Save continues the reading in the editor.
  const readingAbort = useRef<AbortController | null>(null);
  const readingTask = useRef<Promise<void> | null>(null);

  const stopReading = async () => {
    pollGeneration.current++;
    readingAbort.current?.abort();
    readingAbort.current = null;
    await readingTask.current?.catch(() => undefined);
    readingTask.current = null;
  };

  useEffect(() => {
    return () => {
      // This is a request-generation counter, not a DOM ref captured by the effect.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      pollGeneration.current++;
      readingAbort.current?.abort();
    };
  }, []);

  const options = useApiResource(
    (signal) => assignmentsApi.options({ signal }),
    [],
  );

  const isNew = editing === "new";
  const [selectedSessionId, setSelectedSessionId] = useState(
    initialSessionId ? String(initialSessionId) : "",
  );
  const [sessionPage, setSessionPage] = useState(1);
  const publishedEditing = editing !== "new" && editing.status !== "Draft";

  // Pre-select defaults when creating new
  const classId =
    (initialClassId ? String(initialClassId) : "") ||
    form.classId ||
    (isNew && options.data?.classes.length
      ? String(options.data.classes[0].id)
      : "");

  const skillAreaId =
    form.skillAreaId ||
    (isNew && options.data?.skillAreas.length
      ? String(options.data.skillAreas[0].id)
      : "");

  const slotOptions = useApiResource(
    (signal) =>
      sessionsApi.list(
        { classId: Number(classId), pageNumber: sessionPage, pageSize: 20 },
        { signal },
      ),
    [classId, sessionPage],
    { enabled: isNew && Boolean(classId) && !initialSessionId },
  );
  const effectiveSessionId =
    initialSessionId ?? (selectedSessionId ? Number(selectedSessionId) : null);
  const slotBlocked =
    isNew &&
    !initialSessionId &&
    (slotOptions.loading ||
      slotOptions.refreshing ||
      Boolean(slotOptions.error) ||
      !effectiveSessionId);

  const unavailableContext =
    isNew &&
    initialClassId !== undefined &&
    options.data !== null &&
    !options.data.classes.some((item) => item.id === initialClassId);

  const optionsBlocked =
    options.loading ||
    options.refreshing ||
    Boolean(options.error) ||
    !options.data ||
    (isNew &&
      (!options.data.classes.length ||
        !options.data.skillAreas.length ||
        unavailableContext));

  const closeModal = async () => {
    if (busy || importing.current || saving.current) return;
    await stopReading();

    if (autoCreatedAssignmentRef.current) {
      const draftToDelete = autoCreatedAssignmentRef.current;
      setBusy(true);
      try {
        await assignmentsApi.delete(draftToDelete.id, draftToDelete.updatedAt);
        autoCreatedAssignmentRef.current = null;
      } catch (error) {
        setFormError(
          mentorMessage("draftRemovalFailed", {
            reason: getErrorMessage(normalizeApiError(error)),
          }),
        );
        return;
      } finally {
        setBusy(false);
      }
      onRefresh?.();
    }

    onClose();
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
          : // Same default as a new form: seven days ahead, end of day.
            new Date(getDefaultDeadline()).toISOString();

        if (!effectiveClassId || !effectiveSkillAreaId || !effectiveSessionId) {
          setFileProcessing({
            status: "error",
            progress: 0,
            questionCount: 0,
            error: mentorMessage(
              "selectAClassSlotAndSkillAreaBeforeImportingAFile",
            ),
          });
          return;
        }

        const draftInput: AssignmentInput = {
          ...form,
          title:
            form.title.trim() || autoTitle || mentorText("untitledExercise"),
          classId: Number(effectiveClassId),
          sessionId: effectiveSessionId,
          skillAreaId: Number(effectiveSkillAreaId),
          deadline: effectiveDeadline,
          maxScore: Number(form.maxScore || "10"),
          latePenaltyPercent: 0,
          allowLateSubmission: false,
          allowResubmission: form.allowResubmission,
          maxResubmissionCount: form.allowResubmission
            ? clampResubmissionCount(
                Number(form.maxResubmissionCount || MIN_RESUBMISSIONS),
              )
            : 0,
          maxSubmissionFiles: Number(form.maxSubmissionFiles || "1"),
          showScoreImmediately: form.showScoreImmediately,
          showFeedbackImmediately: form.showFeedbackImmediately,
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
            status: "uploading",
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

      // Upload finished: AI reads the file in bounded batches while the mentor keeps editing the form.
      setFileProcessing({ status: "reading", progress: 0, questionCount: 0 });
      startReading(targetAssignment.id, generation, {
        status: "processing",
        completedBatches: 0,
        totalBatches: uploadResult.totalBatches,
        questionCount: 0,
        needsReviewCount: 0,
        updatedAt: uploadResult.updatedAt,
      });
    } catch (err) {
      setFileProcessing({
        status: "error",
        progress: 0,
        questionCount: 0,
        error: normalizeApiError(err),
      });
    } finally {
      importing.current = false;
      setBusy(false);
    }
  };

  const startReading = (
    assignmentId: number,
    generation: number,
    start: ExerciseExtractionProgress,
  ) => {
    const controller = new AbortController();
    readingAbort.current = controller;
    const show = (reading: ExerciseExtractionProgress) => {
      if (generation !== pollGeneration.current) return;
      setFileProcessing({
        status: reading.status === "processing" ? "reading" : "review",
        progress: extractionPercent(reading),
        questionCount: reading.questionCount,
        needsReviewCount: reading.needsReviewCount,
        reading,
      });
    };
    readingTask.current = runExerciseExtraction(
      assignmentId,
      start,
      show,
      controller.signal,
    )
      .then(show)
      .catch((error: unknown) => {
        const apiError = normalizeApiError(error);
        if (
          apiError.code === "CANCELLED" ||
          generation !== pollGeneration.current
        )
          return;
        setFileProcessing((previous) => ({
          ...previous,
          status: "error",
          error: apiError,
        }));
      })
      .finally(() => {
        if (readingAbort.current === controller) readingAbort.current = null;
      });
  };

  const resumeReading = () => {
    const target =
      autoCreatedAssignmentRef.current ??
      (editing && editing !== "new" ? editing : null);
    const reading = fileProcessing.reading;
    if (!target || !reading || reading.status !== "processing") {
      if (selectedExerciseFile)
        void startBackgroundImport(selectedExerciseFile, form.title);
      return;
    }
    const generation = ++pollGeneration.current;
    setFileProcessing((previous) => ({
      ...previous,
      status: "reading",
      error: undefined,
    }));
    startReading(target.id, generation, reading);
  };

  const handleFileSelect = (file: File | null) => {
    if (importing.current || saving.current || busy) return;
    if (file && isNew && !effectiveSessionId) {
      setFormError(
        mentorMessage("chooseTheClassAndSlotBeforeUploadingAnExercise"),
      );
      return;
    }
    if (!file) {
      // Removing the selection must also remove its automatically created server draft.
      if (autoCreatedAssignmentRef.current) {
        const draft = autoCreatedAssignmentRef.current;
        setBusy(true);
        void stopReading()
          .then(() => assignmentsApi.delete(draft.id, draft.updatedAt))
          .then(() => {
            autoCreatedAssignmentRef.current = null;
            setSelectedExerciseFile(null);
            setFileProcessing({
              status: "idle",
              progress: 0,
              questionCount: 0,
            });
            onRefresh?.();
          })
          .catch((error: unknown) => {
            setFormError(
              mentorMessage("fileRemovalFailed", {
                reason: getErrorMessage(normalizeApiError(error)),
              }),
            );
          })
          .finally(() => setBusy(false));
        return;
      }
      void stopReading();
      setSelectedExerciseFile(null);
      setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
      return;
    }

    if (!isValidExerciseImportFile(file)) {
      setFormError(
        mentorMessage("exerciseImportFileRule", {
          size: MAX_EXERCISE_IMPORT_MB,
        }),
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
      slotBlocked ||
      importing.current ||
      saving.current ||
      !formElement.current?.reportValidity()
    )
      return;

    const trimmedTitle = form.title.trim();
    if (isNew && !effectiveSessionId) {
      setFormError(mentorMessage("chooseASlotForThisAssignment"));
      return;
    }
    if (!trimmedTitle) {
      setFormError(mentorMessage("pleaseEnterAnAssignmentTitle"));
      return;
    }

    const effectiveClassId = classId;
    const effectiveSkillAreaId = skillAreaId;

    if (!effectiveClassId) {
      setFormError(mentorMessage("pleaseSelectAClassForThisAssignment"));
      return;
    }

    if (!effectiveSkillAreaId) {
      setFormError(mentorMessage("pleaseSelectASkillArea"));
      return;
    }

    if (!form.deadline) {
      setFormError(mentorMessage("pleaseSelectADeadline"));
      return;
    }

    // File-submission work needs written instructions; online exercises carry their own.
    if (isNew && creationMode === "files" && !form.instructions?.trim()) {
      setFormError(mentorMessage("pleaseEnterAssignmentInstructions"));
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
        sessionId:
          editing !== "new"
            ? (editing.sessionId ?? initialSessionId ?? null)
            : effectiveSessionId,
        skillAreaId: Number(effectiveSkillAreaId),
        maxScore: Number(form.maxScore || "10"),
        latePenaltyPercent: Number(form.latePenaltyPercent || "0"),
        maxResubmissionCount: form.allowResubmission
          ? clampResubmissionCount(
              Number(form.maxResubmissionCount || MIN_RESUBMISSIONS),
            )
          : 0,
        maxSubmissionFiles: Number(form.maxSubmissionFiles || "1"),
        showScoreImmediately: form.showScoreImmediately,
        showFeedbackImmediately: form.showFeedbackImmediately,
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
        // The editor resumes any unfinished reading from the saved position.
        pollGeneration.current++;
        readingAbort.current?.abort();

        onClose();
        setSelectedExerciseFile(null);
        setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
        onSaved();
        navigate(`/mentor/assignments/${draft.id}/exercise`, {
          state: { returnTo: location.pathname + location.search },
        });
        return;
      } else if (editing !== "new" && editing?.id) {
        await assignmentsApi.update(editing.id, {
          ...input,
          expectedUpdatedAt: editing.updatedAt,
        });
        onClose();
        setSelectedExerciseFile(null);
        setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
        toast.success(
          <MentorNotice message={mentorMessage("assignmentDetailsUpdated")} />,
        );
        onSaved();
      } else {
        const created = await assignmentsApi.create(input);
        onClose();
        setSelectedExerciseFile(null);
        setFileProcessing({ status: "idle", progress: 0, questionCount: 0 });
        onSaved();
        if (creationMode === "online") {
          navigate(`/mentor/assignments/${created.id}/exercise`, {
            state: { returnTo: location.pathname + location.search },
          });
        } else {
          toast.success(
            <MentorNotice message={mentorMessage("assignmentDraftCreated")} />,
          );
        }
        return;
      }
    } catch (error) {
      const value = normalizeApiError(error);
      setFormError(value);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : () => void closeModal()}
      size="md"
      compact
      description={
        sessionTitle
          ? mentorText("sessionNamed", { title: sessionTitle })
          : undefined
      }
      closeOnBackdrop={false}
      contentClassName="p-4 sm:px-5"
      title={
        isNew
          ? mentorText("createAssignment")
          : mentorText("editAssignmentDetails")
      }
      footer={
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="hidden max-w-[220px] text-xs leading-5 text-ink-muted sm:block">
            {isNew && creationMode === "files"
              ? mentorText("studentsWillSubmitTheirFiles")
              : isNew || selectedExerciseFile
                ? mentorText("reviewQuestionsBeforePublishing")
                : mentorText("updatesAssignmentSettings")}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void closeModal()}
            >
              {mentorText("cancel")}{" "}
            </Button>
            <Button
              type="submit"
              form="assignment-details"
              disabled={
                busy ||
                optionsBlocked ||
                slotBlocked ||
                fileProcessing.status === "uploading"
              }
              isLoading={busy}
            >
              <span>
                {busy
                  ? mentorText("saving")
                  : isNew && creationMode === "files"
                    ? mentorText("createDraft")
                    : isNew || selectedExerciseFile
                      ? mentorText("saveContinue")
                      : mentorText("saveChanges")}
              </span>
            </Button>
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
            {formatMentorMessage(formError)}
          </p>
        )}

        {options.loading || options.refreshing ? (
          <p className="rounded-xl border border-line bg-surface-muted p-4 text-xs text-ink-muted">
            {mentorText("loadingYourClassesAndSkillAreas")}{" "}
          </p>
        ) : options.error ? (
          <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4">
            <h4 className="text-xs font-bold text-red-900">
              {mentorText("couldNotLoadOptions")}{" "}
            </h4>
            <p className="text-xs text-red-700">
              {formatMentorMessage(options.error)}
            </p>
            <Button size="sm" variant="secondary" onClick={options.reload}>
              {mentorText("retry")}{" "}
            </Button>
          </div>
        ) : isNew && (!options.data?.classes.length || unavailableContext) ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h4 className="text-xs font-bold text-amber-900">
              {mentorText("noEligibleClassesAssigned")}{" "}
            </h4>
            <p className="text-xs text-amber-800">
              {mentorText(
                "youNeedAnActiveAssignedClassToCreateAssignments",
              )}{" "}
            </p>
          </div>
        ) : isNew && !options.data?.skillAreas.length ? (
          <p
            role="alert"
            className="rounded-xl border border-line bg-surface-muted p-3 text-sm text-ink-muted"
          >
            {mentorText(
              "noSkillAreasAreAvailableReloadTheOptionsOrContactYourCoordinator",
            )}{" "}
            <Button size="sm" variant="secondary" onClick={options.reload}>
              {mentorText("reloadOptions")}{" "}
            </Button>
          </p>
        ) : null}

        {!optionsBlocked && (
          <fieldset disabled={busy} className="space-y-3">
            {/* Class & Skill Area Selection */}
            {!publishedEditing && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={mentorText("class")} required>
                  <select
                    required
                    value={classId}
                    disabled={
                      !isNew ||
                      Boolean(selectedExerciseFile) ||
                      Boolean(initialClassId)
                    }
                    onChange={(e) => {
                      setForm({ ...form, classId: e.target.value });
                      setSelectedSessionId("");
                      setSessionPage(1);
                    }}
                    className={assignmentControlClassName}
                  >
                    <option value="">{mentorText("selectAClass")}</option>
                    {(options.data?.classes || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label={mentorText("skillArea")} required>
                  <select
                    required
                    value={skillAreaId}
                    onChange={(e) =>
                      setForm({ ...form, skillAreaId: e.target.value })
                    }
                    className={assignmentControlClassName}
                  >
                    <option value="">{mentorText("selectASkill")}</option>
                    {(options.data?.skillAreas || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
            {isNew && !initialSessionId && (
              <div className="space-y-2">
                <Field label={mentorText("slot")} required>
                  <select
                    required
                    aria-label={mentorText("slot")}
                    value={selectedSessionId}
                    disabled={
                      slotOptions.loading ||
                      Boolean(selectedExerciseFile) ||
                      !classId
                    }
                    className={assignmentControlClassName}
                    onChange={(event) => {
                      setSelectedSessionId(event.target.value);
                      if (event.target.value) setFormError("");
                    }}
                  >
                    <option value="">
                      {slotOptions.loading
                        ? mentorText("loadingSlots")
                        : mentorText("selectASlot")}
                    </option>
                    {selectedSessionId &&
                      !slotOptions.data?.items.some(
                        (item) => String(item.id) === selectedSessionId,
                      ) && (
                        <option value={selectedSessionId}>
                          {mentorText("selectedSession")}
                          {selectedSessionId}
                        </option>
                      )}
                    {slotOptions.data?.items
                      .filter((item) => item.status !== "Cancelled")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {formatDate(item.sessionDate)} ·{" "}
                          {item.startTime.slice(0, 5)}–
                          {item.endTime.slice(0, 5)}
                          {item.title ? ` · ${item.title}` : ""}
                        </option>
                      ))}
                  </select>
                </Field>
                {slotOptions.error ? (
                  <ErrorState
                    error={slotOptions.error}
                    onRetry={slotOptions.reload}
                  />
                ) : slotOptions.data?.items.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    {mentorText(
                      "noSlotsScheduledForThisClassScheduleASessionBeforeCreatingAn",
                    )}{" "}
                  </p>
                ) : null}
                {(slotOptions.data?.totalPages ?? 0) > 1 && (
                  <Pagination
                    page={sessionPage}
                    totalPages={slotOptions.data?.totalPages}
                    totalCount={slotOptions.data?.totalCount}
                    pageSize={20}
                    onChange={setSessionPage}
                    disabled={
                      Boolean(selectedExerciseFile) || slotOptions.loading
                    }
                  />
                )}
              </div>
            )}
            {isNew && (
              <fieldset
                className="space-y-1"
                disabled={Boolean(selectedExerciseFile)}
              >
                <legend className="text-xs font-bold text-ink">
                  {mentorText("submissionFormat")}{" "}
                </legend>
                <div className="flex flex-col gap-1 sm:flex-row sm:gap-6">
                  {(
                    [
                      ["online", mentorText("onlineExercise")],
                      ["files", mentorText("fileSubmission2")],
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
                    {mentorText(
                      "removeTheImportedDocumentBeforeChangingTheSubmissionFormat",
                    )}{" "}
                  </p>
                )}
              </fieldset>
            )}
            {isNew && creationMode === "online" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-ink">
                  {mentorText("exerciseImportLabel")}{" "}
                </label>

                {!selectedExerciseFile ? (
                  <div className="space-y-3">
                    <UploadZone
                      compact
                      title={mentorText("dropAFileHere")}
                      description={
                        effectiveSessionId
                          ? mentorText("exerciseImportDropHelp")
                          : mentorText(
                              "chooseTheClassAndSlotBeforeUploadingAnExercise",
                            )
                      }
                      accept={EXERCISE_IMPORT_ACCEPT}
                      maxSizeMb={MAX_EXERCISE_IMPORT_MB}
                      disabled={
                        busy ||
                        fileProcessing.status === "uploading" ||
                        !effectiveSessionId
                      }
                      onChange={handleFileSelect}
                    />

                    <p className="flex items-start gap-1.5 text-xs leading-5 text-ink-muted">
                      <Sparkles
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700"
                        aria-hidden="true"
                      />
                      <span>{mentorText("exerciseImportHint")}</span>
                    </p>
                    <a
                      href="/templates/helix-exercise-template.docx"
                      download
                      className="inline-flex min-h-8 items-center gap-1.5 text-xs font-bold text-brand-700 underline underline-offset-2 hover:text-brand-800"
                    >
                      <FileDown
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{mentorText("exerciseTemplateDownload")}</span>
                      <span className="font-normal text-ink-muted no-underline">
                        · {mentorText("exerciseTemplateHelp")}
                      </span>
                    </a>
                  </div>
                ) : (
                  <div className="min-h-[110px] rounded-xl border border-line bg-surface-muted p-3 space-y-2.5">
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
                            {selectedExerciseFile.size < 1024 * 1024
                              ? `${Math.max(1, Math.ceil(selectedExerciseFile.size / 1024))} KB`
                              : `${(selectedExerciseFile.size / (1024 * 1024)).toFixed(2)} MB`}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleFileSelect(null)}
                          className="p-1.5 rounded-lg hover:bg-white text-ink-muted hover:text-red-700 transition-colors cursor-pointer"
                          title={mentorText("removeFile")}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {(fileProcessing.status === "uploading" ||
                      fileProcessing.status === "reading") && (
                      <div
                        className="space-y-2 border-t border-brand-100 pt-2"
                        role="status"
                        aria-live="polite"
                      >
                        <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium">
                          {(
                            [
                              [
                                "uploading",
                                mentorText("exerciseImportStepUpload"),
                              ],
                              ["reading", mentorText("exerciseImportStepRead")],
                              [
                                "review",
                                mentorText("exerciseImportStepReview"),
                              ],
                            ] as const
                          ).map(([step, label], index) => {
                            const order = {
                              uploading: 0,
                              reading: 1,
                              review: 2,
                            };
                            const current =
                              order[
                                fileProcessing.status as "uploading" | "reading"
                              ];
                            const done = index < current;
                            const active = index === current;
                            return (
                              <li
                                key={step}
                                className={cn(
                                  "inline-flex items-center gap-1",
                                  done && "text-emerald-700",
                                  active && "text-brand-900",
                                  !done && !active && "text-ink-subtle",
                                )}
                              >
                                {done ? (
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                ) : active ? (
                                  <DolphinSpinner className="h-3.5 w-3.5 text-brand-700" />
                                ) : (
                                  <span
                                    className="inline-block h-3.5 w-3.5 rounded-full border border-line"
                                    aria-hidden="true"
                                  />
                                )}
                                {label}
                              </li>
                            );
                          })}
                        </ol>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-brand-100">
                          <div
                            className="h-full rounded-full bg-brand-700 transition-all duration-300"
                            style={{
                              width: `${fileProcessing.status === "uploading" ? Math.min(fileProcessing.progress, 100) / 3 : 33 + (fileProcessing.progress * 2) / 3}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          {fileProcessing.status === "uploading"
                            ? mentorText("exerciseImportUploading", {
                                percent: fileProcessing.progress,
                              })
                            : fileProcessing.reading &&
                                fileProcessing.reading.totalBatches > 1
                              ? mentorText("exerciseImportReadingPart", {
                                  part: Math.min(
                                    fileProcessing.reading.completedBatches + 1,
                                    fileProcessing.reading.totalBatches,
                                  ),
                                  total: fileProcessing.reading.totalBatches,
                                  count: fileProcessing.questionCount,
                                })
                              : mentorText("exerciseImportReading", {
                                  count: fileProcessing.questionCount,
                                })}
                        </p>
                        {fileProcessing.status === "reading" && (
                          <p className="text-[11px] text-ink-muted">
                            {mentorText("exerciseImportKeepEditing")}
                          </p>
                        )}
                      </div>
                    )}

                    {fileProcessing.status === "review" && (
                      <div
                        className="space-y-1 border-t border-brand-100 pt-2 text-[11px]"
                        role="status"
                      >
                        <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                            aria-hidden="true"
                          />
                          {fileProcessing.questionCount > 0
                            ? mentorText("exerciseImportFound", {
                                count: fileProcessing.questionCount,
                              })
                            : mentorText("exerciseImportNoneFound")}
                        </p>
                        {(fileProcessing.needsReviewCount ?? 0) > 0 && (
                          <p className="text-amber-800">
                            {mentorText("exerciseImportNeedsReview", {
                              count: fileProcessing.needsReviewCount ?? 0,
                            })}
                          </p>
                        )}
                        <p className="text-ink-muted">
                          {mentorText("exerciseImportSaveToReview")}
                        </p>
                      </div>
                    )}

                    {fileProcessing.status === "error" && (
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-red-200 pt-2 text-xs text-red-700"
                        role="alert"
                      >
                        <span className="inline-flex items-start gap-1.5 font-medium">
                          <AlertCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                            aria-hidden="true"
                          />
                          <span>
                            {formatMentorMessage(fileProcessing.error) ||
                              mentorText("couldNotParseFile")}
                            {fileProcessing.questionCount > 0 && (
                              <span className="block font-normal text-ink-muted">
                                {mentorText("exerciseImportKeptSoFar", {
                                  count: fileProcessing.questionCount,
                                })}
                              </span>
                            )}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={resumeReading}
                          className="min-h-8 cursor-pointer text-[11px] font-bold underline hover:text-red-900"
                        >
                          {fileProcessing.reading?.status === "processing"
                            ? mentorText("exerciseImportContinue")
                            : mentorText("retry")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Assignment Title */}
            <Field label={mentorText("assignmentTitle")} required>
              <input
                required
                autoFocus={!selectedExerciseFile}
                maxLength={255}
                placeholder={mentorText("enterADescriptiveTitle")}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={assignmentControlClassName}
              />
            </Field>

            {/* Due Date & Time */}
            <Field label={mentorText("dueDateTimeDeadline")} required>
              <input
                required
                type="datetime-local"
                value={form.deadline}
                onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                className={assignmentControlClassName}
              />
            </Field>

            {publishedEditing && (
              <>
                <Field
                  label={mentorText("instructionsOptional")}
                  hint={mentorText("generalGuidanceOrNotesForStudents")}
                >
                  <textarea
                    rows={3}
                    value={form.instructions || ""}
                    onChange={(e) =>
                      setForm({ ...form, instructions: e.target.value })
                    }
                    className={assignmentControlClassName}
                  />
                </Field>
                <p className="text-xs text-ink-muted">
                  {mentorText(
                    "questionsMaximumScoreAndSubmissionSettingsStayUnchangedAChangedDeadlineMust",
                  )}{" "}
                </p>
              </>
            )}
            {/* Progressive Disclosure: Submission & Visibility Switches + Additional Settings */}
            {!publishedEditing && (
              <>
                <div className="pt-2 border-t border-line/60">
                  <div className="rounded-xl border border-line bg-surface-2/70 divide-y divide-line/70">
                    <SettingSwitchRow
                      id="assignment-allow-resubmission"
                      label={mentorText("allowResubmissionBeforeDeadline")}
                      description={mentorText("allowResubmissionDescription")}
                      checked={form.allowResubmission}
                      onChange={(checked) =>
                        setForm({
                          ...form,
                          allowResubmission: checked,
                          maxResubmissionCount: checked
                            ? lastResubmissionCountRef.current
                            : "0",
                        })
                      }
                    >
                      {form.allowResubmission && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2">
                          <label
                            htmlFor="assignment-max-resubmissions"
                            className="text-xs font-medium text-ink"
                          >
                            {mentorText("maximumResubmissions")}
                            <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                              ({MIN_RESUBMISSIONS}–{MAX_RESUBMISSIONS})
                            </span>
                          </label>
                          <div className="inline-flex items-center overflow-hidden rounded-lg border border-line-dark bg-white shadow-2xs">
                            <button
                              type="button"
                              aria-label={mentorText(
                                "decreaseMaximumResubmissions",
                              )}
                              disabled={
                                Number(
                                  form.maxResubmissionCount ||
                                    MIN_RESUBMISSIONS,
                                ) <= MIN_RESUBMISSIONS
                              }
                              onClick={() => {
                                const next = String(
                                  clampResubmissionCount(
                                    Number(
                                      form.maxResubmissionCount ||
                                        MIN_RESUBMISSIONS,
                                    ) - 1,
                                  ),
                                );
                                lastResubmissionCountRef.current = next;
                                setForm({
                                  ...form,
                                  maxResubmissionCount: next,
                                });
                              }}
                              className="flex h-8 w-8 cursor-pointer items-center justify-center text-ink-2 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Minus
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                            <input
                              id="assignment-max-resubmissions"
                              aria-label={mentorText("maximumResubmissions")}
                              required
                              type="number"
                              min={MIN_RESUBMISSIONS}
                              max={MAX_RESUBMISSIONS}
                              step={1}
                              value={form.maxResubmissionCount}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === "") {
                                  setForm({
                                    ...form,
                                    maxResubmissionCount: "",
                                  });
                                  return;
                                }
                                const parsed = Number.parseInt(raw, 10);
                                if (Number.isNaN(parsed)) return;
                                const next = String(
                                  Math.min(
                                    MAX_RESUBMISSIONS,
                                    Math.max(0, parsed),
                                  ),
                                );
                                if (parsed >= MIN_RESUBMISSIONS) {
                                  lastResubmissionCountRef.current = String(
                                    clampResubmissionCount(parsed),
                                  );
                                }
                                setForm({
                                  ...form,
                                  maxResubmissionCount: next,
                                });
                              }}
                              onBlur={() => {
                                const clamped = String(
                                  clampResubmissionCount(
                                    Number.parseInt(
                                      form.maxResubmissionCount,
                                      10,
                                    ),
                                  ),
                                );
                                lastResubmissionCountRef.current = clamped;
                                setForm((prev) => ({
                                  ...prev,
                                  maxResubmissionCount: clamped,
                                }));
                              }}
                              className="h-8 w-12 border-x border-line bg-transparent text-center text-sm font-semibold text-ink focus:bg-brand-50/40 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <button
                              type="button"
                              aria-label={mentorText(
                                "increaseMaximumResubmissions",
                              )}
                              disabled={
                                Number(
                                  form.maxResubmissionCount ||
                                    MIN_RESUBMISSIONS,
                                ) >= MAX_RESUBMISSIONS
                              }
                              onClick={() => {
                                const next = String(
                                  clampResubmissionCount(
                                    Number(
                                      form.maxResubmissionCount ||
                                        MIN_RESUBMISSIONS,
                                    ) + 1,
                                  ),
                                );
                                lastResubmissionCountRef.current = next;
                                setForm({
                                  ...form,
                                  maxResubmissionCount: next,
                                });
                              }}
                              className="flex h-8 w-8 cursor-pointer items-center justify-center text-ink-2 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Plus
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>
                      )}
                    </SettingSwitchRow>

                    <SettingSwitchRow
                      id="assignment-show-score-immediately"
                      label={mentorText("showScoreImmediately")}
                      description={mentorText(
                        "showScoreImmediatelyDescription",
                      )}
                      checked={form.showScoreImmediately}
                      onChange={(checked) =>
                        setForm({ ...form, showScoreImmediately: checked })
                      }
                    />

                    <SettingSwitchRow
                      id="assignment-show-feedback-immediately"
                      label={mentorText("showFeedbackImmediately")}
                      description={mentorText(
                        "showFeedbackImmediatelyDescription",
                      )}
                      checked={form.showFeedbackImmediately}
                      onChange={(checked) =>
                        setForm({ ...form, showFeedbackImmediately: checked })
                      }
                    >
                      {!form.showScoreImmediately &&
                        form.showFeedbackImmediately && (
                          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-800">
                            {mentorText("perQuestionExplanationsWait")}
                          </p>
                        )}
                    </SettingSwitchRow>
                  </div>
                </div>

                <div className="pt-2 border-t border-line/60">
                  <button
                    type="button"
                    aria-expanded={showAdvanced}
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>
                      {showAdvanced
                        ? mentorText("hideAdditionalOptions")
                        : mentorText("additionalOptions")}
                    </span>
                  </button>

                  {showAdvanced && (
                    <div className="mt-3 space-y-3.5 p-3.5 rounded-xl border border-line bg-surface-muted animate-in fade-in">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Field
                          label={mentorText("maximumScore")}
                          hint={mentorText(
                            "questionPointsWillScaleToThisTotal",
                          )}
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
                            className={assignmentControlClassName}
                          />
                        </Field>

                        <Field
                          label={mentorText("maxSubmissionFiles")}
                          hint={mentorText("limitFilesStudentsCanUpload15")}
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
                            className={assignmentControlClassName}
                          />
                        </Field>
                      </div>

                      <Field
                        label={
                          creationMode === "files"
                            ? mentorText("instructionsRequired")
                            : mentorText("instructionsOptional")
                        }
                        required={creationMode === "files"}
                        hint={mentorText("generalGuidanceOrNotesForStudents")}
                      >
                        <textarea
                          rows={2}
                          placeholder={mentorText("whatShouldStudentsFocusOn")}
                          value={form.instructions || ""}
                          onChange={(e) =>
                            setForm({ ...form, instructions: e.target.value })
                          }
                          className={assignmentControlClassName}
                        />
                      </Field>
                    </div>
                  )}
                </div>
              </>
            )}
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
