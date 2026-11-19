import {
  mentorStatus,
  formatMentorMessage,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import type { UiError } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { Button, Field, Modal } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { exerciseTemplatesApi } from "@/features/exercises/api/exerciseTemplatesApi";
import type { Assignment } from "@/features/assignments/types";
import type { ExerciseTemplate } from "@/features/exercises/types/template";
import { normalizeApiError } from "@/shared/api/apiError";
import type { PagedResponse } from "@/shared/types/api";
import type { ExerciseDraft } from "@/features/exercises/types";

interface ReuseAssignmentModalProps {
  classId?: number;
  sessionId?: number | null;
  sourceAssignment?: Assignment | null;
  onClose: () => void;
  onSuccess: (assignment: Assignment) => void;
}

// Existing templates remain accessible, but authoring lives only in Assignments.
export default function ReuseAssignmentModal({
  classId,
  sessionId,
  sourceAssignment,
  onClose,
  onSuccess,
}: ReuseAssignmentModalProps) {
  useTranslation("mentor");
  const cache = useQueryClient();
  const [source, setSource] = useState<Assignment | ExerciseTemplate | null>(
    sourceAssignment ?? null,
  );
  const [sourceKind, setSourceKind] = useState<"assignments" | "saved">(
    "assignments",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [targetClass, setTargetClass] = useState(
    classId ? String(classId) : "",
  );
  const [title, setTitle] = useState(sourceAssignment?.title ?? "");
  const [targetSlot, setTargetSlot] = useState("");
  const [slotPage, setSlotPage] = useState(1);
  const selectedSessionId =
    sessionId ?? (targetSlot ? Number(targetSlot) : null);
  const slots = useQuery({
    queryKey: ["reuse-assignment-slots", targetClass, slotPage],
    queryFn: ({ signal }) =>
      sessionsApi.list(
        { classId: Number(targetClass), pageNumber: slotPage, pageSize: 20 },
        { signal },
      ),
    enabled: Boolean(source && targetClass && !sessionId),
  });
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [assignmentStarted, setAssignmentStarted] = useState(false);
  const [createdId, setCreatedId] = useState<number | null>(null);
  const [error, setError] = useState<UiError | string>("");
  const form = useRef<HTMLFormElement>(null);
  const lock = useRef(false);
  // Retain completed stages on retry; do not create another snapshot or draft.
  const snapshot = useRef<ExerciseTemplate | null>(null);
  const created = useRef<Assignment | null>(null);
  const key = useRef(crypto.randomUUID());
  const savedScore = useRef<number | null>(null);
  const options = useQuery({
    queryKey: ["reuse-assignment-options"],
    queryFn: ({ signal }) => assignmentsApi.options({ signal }),
  });
  const list = useQuery<PagedResponse<Assignment | ExerciseTemplate>>({
    queryKey: ["reuse-assignment-sources", sourceKind, search, page],
    queryFn: ({ signal }) =>
      sourceKind === "assignments"
        ? assignmentsApi.list(
            {
              search: search.trim() || undefined,
              pageNumber: page,
              pageSize: 20,
            },
            { signal },
          )
        : exerciseTemplatesApi.list(
            {
              search: search.trim() || undefined,
              pageNumber: page,
              pageSize: 20,
            },
            { signal },
          ),
    enabled: !source,
  });
  const choose = (item: Assignment | ExerciseTemplate) => {
    setSource(item);
    setTitle(item.title);
    setError("");
    snapshot.current = null;
    created.current = null;
    savedScore.current = null;
    key.current = crypto.randomUUID();
  };
  const copy = async () => {
    if (
      lock.current ||
      !source ||
      !form.current?.reportValidity() ||
      !options.data
    )
      return;
    const date = new Date(deadline);
    if (
      !title.trim() ||
      !targetClass ||
      !selectedSessionId ||
      !Number.isFinite(date.getTime()) ||
      date <= new Date()
    ) {
      setError(mentorMessage("enterATitleChooseAClassAndSlotAndSetAFuture"));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const original = "classId" in source ? source : null;
      if (!snapshot.current)
        snapshot.current = original
          ? await exerciseTemplatesApi.fromAssignment(
              original.id,
              original.title,
            )
          : (source as ExerciseTemplate);
      if (!original && savedScore.current === null) {
        const detail = await exerciseTemplatesApi.get(snapshot.current.id);
        const draft = JSON.parse(
          detail.draftJson || "{}",
        ) as Partial<ExerciseDraft>;
        const total = draft.questions?.reduce(
          (sum, question) => sum + question.points,
          0,
        );
        if (!total || !Number.isFinite(total) || total <= 0 || total > 9999.99)
          throw new Error(
            mentorText(
              "thisSavedExerciseHasNoValidQuestionScoreChooseAnAssignmentWith",
            ),
          );
        savedScore.current = Math.round(total * 100) / 100;
      }
      if (!created.current) {
        setAssignmentStarted(true);
        created.current = await exerciseTemplatesApi.assign(
          snapshot.current.id,
          {
            classId: Number(targetClass),
            sessionId: selectedSessionId,
            title: title.trim(),
            deadline: date.toISOString(),
            idempotencyKey: key.current,
          },
        );
        setCreatedId(created.current.id);
      }
      let result = created.current;
      if (original || savedScore.current !== null) {
        result = await assignmentsApi.update(result.id, {
          classId: result.classId,
          sessionId: result.sessionId,
          title: title.trim(),
          deadline: date.toISOString(),
          instructions: original?.instructions ?? null,
          skillAreaId: original?.skillAreaId ?? source.skillAreaId,
          maxScore: original?.maxScore ?? savedScore.current!,
          maxSubmissionFiles:
            original?.maxSubmissionFiles ?? result.maxSubmissionFiles,
          allowLateSubmission:
            original?.allowLateSubmission ?? result.allowLateSubmission,
          latePenaltyPercent:
            original?.latePenaltyPercent ?? result.latePenaltyPercent,
          allowResubmission:
            original?.allowResubmission ?? result.allowResubmission,
          maxResubmissionCount:
            original?.maxResubmissionCount ?? result.maxResubmissionCount,
          showScoreImmediately:
            original?.showScoreImmediately ?? result.showScoreImmediately ?? true,
          showFeedbackImmediately:
            original?.showFeedbackImmediately ??
            result.showFeedbackImmediately ??
            true,
          expectedUpdatedAt: result.updatedAt,
        });
      }
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["assignments"] }),
        cache.invalidateQueries({ queryKey: ["class-assignments"] }),
        cache.invalidateQueries({ queryKey: ["class-assignment-count"] }),
      ]);
      onSuccess(result);
    } catch (failure) {
      const value = normalizeApiError(failure);
      setError(value);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={mentorText("reuseAssignment")}
      size="lg"
      closeOnBackdrop={false}
      onClose={busy ? undefined : onClose}
      description={mentorText(
        "copyAnExistingExerciseToANewDraftTheOriginalStudentSubmissions",
      )}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {mentorText("cancel")}{" "}
          </Button>
          {source && (
            <Button
              form="reuse-assignment-form"
              type="submit"
              disabled={
                busy ||
                !options.data?.classes.length ||
                options.isError ||
                !selectedSessionId ||
                (!sessionId && slots.isError)
              }
              isLoading={busy}
            >
              {mentorText("createDraftCopy")}{" "}
            </Button>
          )}
        </>
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-4 whitespace-pre-wrap rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {createdId
            ? mentorText(
                "aDraftWasCreatedButCopyingItsSettingsFailedRetryToFinish",
              )
            : ""}
          {formatMentorMessage(error)}
        </p>
      )}
      {source ? (
        <form
          id="reuse-assignment-form"
          ref={form}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void copy();
          }}
        >
          <div className="rounded-lg border border-line bg-surface-muted p-4">
            <p className="text-xs text-ink-muted">
              {mentorText("copyingFrom")}
            </p>
            <p className="mt-1 break-words text-sm font-semibold [overflow-wrap:anywhere]">
              {source.title}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {source.skillAreaName}
              {"className" in source
                ? ` · ${source.className}`
                : mentorText("previouslySavedExercise")}
            </p>
          </div>
          <p className="text-sm text-ink-muted">
            {mentorText(
              "questionsAndTheirSourceDocumentAreCopiedStudentWorkGradesAndExtra",
            )}{" "}
          </p>
          {options.isPending ? (
            <p role="status">{mentorText("loadingYourClasses")}</p>
          ) : options.isError ? (
            <ErrorState
              error={normalizeApiError(options.error)}
              onRetry={() => void options.refetch()}
            />
          ) : !options.data.classes.length ? (
            <p role="status" className="text-sm">
              {mentorText(
                "noEligibleClassesAvailableAskYourCoordinatorToAssignYouToAn",
              )}{" "}
            </p>
          ) : null}
          <fieldset
            disabled={
              busy || assignmentStarted || options.isPending || options.isError
            }
            className="min-w-0 space-y-4"
          >
            <Field label={mentorText("class")} required>
              <select
                aria-label={mentorText("class")}
                required
                value={targetClass}
                disabled={Boolean(classId)}
                onChange={(event) => {
                  setTargetClass(event.target.value);
                  setTargetSlot("");
                  setSlotPage(1);
                }}
              >
                <option value="">{mentorText("selectAClass")}</option>
                {options.data?.classes.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            {!sessionId && (
              <div className="space-y-2">
                <Field label={mentorText("slot")} required>
                  <select
                    required
                    aria-label={mentorText("slot")}
                    value={targetSlot}
                    disabled={!targetClass || slots.isFetching}
                    onChange={(event) => setTargetSlot(event.target.value)}
                  >
                    <option value="">
                      {slots.isFetching
                        ? mentorText("loadingSlots")
                        : mentorText("selectASlot")}
                    </option>
                    {targetSlot &&
                      !slots.data?.items.some(
                        (item) => String(item.id) === targetSlot,
                      ) && (
                        <option value={targetSlot}>
                          {mentorText("selectedSession")}
                          {targetSlot}
                        </option>
                      )}
                    {slots.data?.items
                      .filter((item) => item.status !== "Cancelled")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.sessionDate} · {item.startTime.slice(0, 5)}–
                          {item.endTime.slice(0, 5)}
                        </option>
                      ))}
                  </select>
                </Field>
                {slots.isError && (
                  <ErrorState
                    error={normalizeApiError(slots.error)}
                    onRetry={() => void slots.refetch()}
                  />
                )}
                {(slots.data?.totalPages ?? 0) > 1 && (
                  <Pagination
                    page={slotPage}
                    totalPages={slots.data?.totalPages}
                    totalCount={slots.data?.totalCount}
                    pageSize={20}
                    onChange={setSlotPage}
                  />
                )}
              </div>
            )}
            <Field label={mentorText("assignmentTitle")} required>
              <input
                aria-label={mentorText("assignmentTitle")}
                required
                maxLength={255}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <Field
              label={mentorText("newDeadline")}
              hint={mentorText("yourLocalDateAndTimeTheCopyStartsAsADraftNot")}
              required
            >
              <input
                aria-label={mentorText("newDeadline")}
                required
                type="datetime-local"
                value={deadline}
                onChange={(event) => setDeadline(event.target.value)}
              />
            </Field>
          </fieldset>
          {createdId && (
            <p className="text-sm text-ink-muted">
              {mentorText("draft")}
              {createdId}{" "}
              {mentorText(
                "alreadyExistsRetryingWillFinishThisDraftNotCreateAnother",
              )}{" "}
            </p>
          )}
          {!sourceAssignment && !assignmentStarted && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setSource(null);
                snapshot.current = null;
                setError("");
              }}
            >
              {mentorText("chooseAnotherExercise")}{" "}
            </Button>
          )}
        </form>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={mentorText("findAnExercise")}>
              <input
                type="search"
                aria-label={mentorText("findAnExercise")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder={mentorText("searchByTitle")}
              />
            </Field>
            <Field label={mentorText("source")}>
              <select
                aria-label={mentorText("source")}
                value={sourceKind}
                onChange={(event) => {
                  setSourceKind(event.target.value as "assignments" | "saved");
                  setPage(1);
                }}
              >
                <option value="assignments">
                  {mentorText("existingAssignments")}
                </option>
                <option value="saved">
                  {mentorText("previouslySavedExercises")}
                </option>
              </select>
            </Field>
          </div>
          {list.isPending ? (
            <SkeletonState />
          ) : list.isError ? (
            <ErrorState
              error={normalizeApiError(list.error)}
              onRetry={() => void list.refetch()}
            />
          ) : (
            <>
              <p className="text-sm text-ink-muted">
                {mentorText(
                  "chooseAnOnlineExerciseWithSavedQuestionsFileSubmissionOnlyAssignmentsCannot",
                )}{" "}
              </p>
              {!list.data?.items.length ? (
                <p
                  role="status"
                  className="py-6 text-center text-sm text-ink-muted"
                >
                  {mentorText("noExercisesFoundTryAnotherSearchOrSource")}{" "}
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {list.data.items.map((item) => {
                    const available =
                      "hasInteractiveExercise" in item
                        ? item.hasInteractiveExercise
                        : "questionCount" in item && item.status === "ready";
                    return (
                      <li
                        key={item.id}
                        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">
                            {item.title}
                          </p>
                          <p className="mt-1 text-xs text-ink-muted">
                            {item.skillAreaName}
                            {"className" in item
                              ? ` · ${item.className}`
                              : mentorText("statusSuffix", {
                                  status: mentorStatus(item.status),
                                })}
                          </p>
                          {!available && (
                            <p className="mt-1 text-xs text-ink-muted">
                              {mentorText(
                                "noSavedOnlineExerciseAvailable",
                              )}{" "}
                            </p>
                          )}
                        </div>
                        <Button
                          variant="secondary"
                          icon={Copy}
                          disabled={!available}
                          onClick={() => choose(item)}
                        >
                          {mentorText("useExercise")}{" "}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Pagination
                page={page}
                totalPages={list.data?.totalPages}
                totalCount={list.data?.totalCount}
                pageSize={20}
                onChange={setPage}
                hideOnSinglePage
              />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
