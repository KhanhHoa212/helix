import {
  MentorNotice,
  mentorMessage,
  formatMentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { getErrorMessage } from "@/shared/i18n/errorMessages";

import type { UiError } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  SlidersHorizontal,
  X,
  FileText,
  FileDown,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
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
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { toDateTimeInput } from "@/shared/utils/dateTimeInput";
import { toast } from "@/shared/utils/toast";
import { getDefaultDeadline } from "@/features/assignments/utils/defaultDeadline";
import { cn } from "@/shared/utils/cn";
import type { Assignment, AssignmentInput } from "@/features/assignments/types";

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

const assignmentControlClassName = cn(
  fieldControlClassName,
  "rounded-xl py-2 text-base md:min-h-10 md:text-sm",
);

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
  const [showTemplateGuide, setShowTemplateGuide] = useState(false);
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
          assignment.allowResubmission ||
          assignment.maxScore !== 10 ||
          assignment.maxSubmissionFiles !== 1),
    ),
  );
  const [formError, setFormError] = useState<UiError | string>("");
  const formElement = useRef<HTMLFormElement>(null);
  const saving = useRef(false);

  interface FileProcessingState {
    status: "idle" | "uploading" | "processing" | "review" | "error";
    progress: number;
    questionCount: number;
    error?: UiError | string;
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
          : new Date(Date.now() + 7 * 86400000).toISOString();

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
            error: mentorMessage(
              "conversionIsTakingLongerThanExpectedSaveTheDraftToContinueMonitoring",
            ),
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
              error: review.failure || mentorText("processingFailed"),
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
        error: normalizeApiError(err),
      });
    } finally {
      importing.current = false;
      setBusy(false);
    }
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
      setFormError(mentorMessage("chooseANonemptyWordDocxDocOrPdfFileUpTo50"));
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
                    onChange={(event) =>
                      setSelectedSessionId(event.target.value)
                    }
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
                          {item.sessionDate} · {item.startTime.slice(0, 5)}–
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
            {/* Direct File Upload Area on Form (Eliminates awkward separate page upload!) */}
            {isNew && creationMode === "online" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-ink">
                  {mentorText("exerciseDocumentWordDocxDocOrPdf")}{" "}
                </label>

                {!selectedExerciseFile ? (
                  <div className="space-y-3">
                    <UploadZone
                      compact
                      title={mentorText("dropAFileHere")}
                      description={mentorText(
                        "chooseAWordPdfFileOrContinueToWriteQuestionsManually",
                      )}
                      accept=".docx,.doc,.pdf"
                      maxSizeMb={50}
                      disabled={busy || fileProcessing.status === "uploading"}
                      onChange={handleFileSelect}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      <a
                        href="/templates/helix-exercise-template.docx"
                        download
                        className="inline-flex min-h-8 items-center gap-1.5 font-bold text-brand-700 hover:text-brand-800 underline transition-colors"
                      >
                        <FileDown className="h-4 w-4 shrink-0" />
                        <span>{mentorText("downloadWordTemplate")}</span>
                      </a>

                      <button
                        type="button"
                        aria-expanded={showTemplateGuide}
                        onClick={() => setShowTemplateGuide((value) => !value)}
                        className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800"
                      >
                        {mentorText("templateGuide")}{" "}
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                    </div>

                    {showTemplateGuide && (
                      <div className="rounded-xl border border-line bg-surface-muted p-3 text-xs text-ink-muted">
                        <div className="mt-2 space-y-1 text-xs leading-relaxed text-ink-muted">
                          <p>
                            • <strong>{mentorText("singleChoice")}</strong>{" "}
                            {mentorText("write")}{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Answer: B
                            </code>{" "}
                            {mentorText("afterTheChoices")}{" "}
                          </p>
                          <p>
                            •{" "}
                            <strong>
                              {mentorText("multipleCorrectAnswers")}
                            </strong>{" "}
                            {mentorText("write")}{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Answer: A and C
                            </code>{" "}
                            {mentorText("or")}{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Answer: A, C
                            </code>
                            .
                          </p>
                          <p>
                            • <strong>{mentorText("explanations")}</strong>{" "}
                            {mentorText("optionalPrivateMentorNotesWith")}{" "}
                            <code className="bg-white px-1.5 py-0.5 rounded border border-line font-mono text-[11px]">
                              Explanation: ...
                            </code>
                            .
                          </p>
                        </div>
                      </div>
                    )}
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

                    {/* Real-time Status - Clean, calm and subtle */}
                    {fileProcessing.status === "uploading" && (
                      <div className="space-y-1.5 pt-1 border-t border-brand-100">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-brand-900">
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="h-3 w-3 animate-spin text-brand-700" />
                            {mentorText("uploadingDocument")}{" "}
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
                          {mentorText(
                            "documentAttachedExtractingQuestionsInBackground",
                          )}{" "}
                        </span>
                      </div>
                    )}

                    {fileProcessing.status === "review" && (
                      <div className="flex items-center justify-between pt-1 border-t border-brand-100 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          {mentorText(
                            "documentAttachedQuestionsReadyForReviewUponSaving",
                          )}{" "}
                        </span>
                      </div>
                    )}

                    {fileProcessing.status === "error" && (
                      <div className="flex items-center justify-between pt-1 border-t border-red-200 text-xs text-red-700">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                          {formatMentorMessage(fileProcessing.error) ||
                            mentorText("couldNotParseFile")}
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
                          {mentorText("retry")}{" "}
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
            {/* Progressive Disclosure: Additional Settings */}
            {!publishedEditing && (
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
                        hint={mentorText("questionPointsWillScaleToThisTotal")}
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
                      label={mentorText("instructionsOptional")}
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
                        <span>
                          {mentorText("allowResubmissionBeforeDeadline")}
                        </span>
                      </label>

                      {form.allowResubmission && (
                        <Field label={mentorText("maximumResubmissions")}>
                          <select
                            value={form.maxResubmissionCount}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                maxResubmissionCount: e.target.value,
                              })
                            }
                            className={assignmentControlClassName}
                          >
                            <option value="1">
                              {mentorText("1Resubmission")}
                            </option>
                            <option value="2">
                              {mentorText("2Resubmissions")}
                            </option>
                          </select>
                        </Field>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
