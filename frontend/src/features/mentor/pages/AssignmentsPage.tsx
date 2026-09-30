import { useRef, useState } from "react";
import { toDateTimeInput } from "@/shared/utils/dateTimeInput";
import { useNavigate } from "react-router-dom";
import {
  FilePlus2,
  ArrowRight,
  BookOpen,
  Users,
  Target,
  CalendarClock,
  SlidersHorizontal,
  ArrowLeft,
  Paperclip,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Trash2,
  FileText,
} from "lucide-react";
import {
  Button,
  Field,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  UploadZone,
  filterControlClassName,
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
  AssignmentAttachment,
  AssignmentInput,
  AssignmentListParams,
  AssignmentStatus,
} from "@/features/assignments/types";
import type { FeedbackMessage } from "@/shared/types/api";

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
export default function AssignmentsPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<
    AssignmentListParams & {
      status: AssignmentStatus | "";
    }
  >({
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [editing, setEditing] = useState<Assignment | "new" | null>(null);
  const [form, setForm] = useState<AssignmentForm>(blank);
  const [creationMode, setCreationMode] = useState<"online" | "files">(
    "online",
  );
  const [formError, setFormError] = useState("");
  const formElement = useRef<HTMLFormElement>(null);
  const saving = useRef(false);
  const [transition, setTransition] = useState<{
    item: Assignment;
    action: "open" | "close" | "reopen";
  } | null>(null);
  const [newDeadline, setNewDeadline] = useState("");
  const [attachmentFor, setAttachmentFor] = useState<Assignment | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [removingAttachment, setRemovingAttachment] =
    useState<AssignmentAttachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Assignment | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const deletingNow = useRef(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => assignmentsApi.list(filters, { signal }),
    [filters.status, filters.pageNumber, filters.pageSize],
  );
  const options = useApiResource(
    (signal) => assignmentsApi.options({ signal }),
    [],
  );
  const isNew = editing === "new";
  const classId =
    form.classId ||
    (isNew && options.data?.classes.length === 1
      ? String(options.data.classes[0].id)
      : "");
  const optionsBlocked =
    options.loading ||
    options.refreshing ||
    Boolean(options.error) ||
    !options.data ||
    (isNew &&
      (!options.data.classes.length || !options.data.skillAreas.length));
  if (resource.data && (filters.pageNumber ?? 1) > pageCount(resource.data))
    setFilters((current) => ({
      ...current,
      pageNumber: pageCount(resource.data),
    }));
  const attachments = useApiResource(
    (signal) =>
      attachmentFor
        ? assignmentsApi.attachments(attachmentFor.id, { signal })
        : Promise.resolve([]),
    [attachmentFor?.id],
  );
  const openForm = (item?: Assignment) => {
    setCreationMode("online");
    setFormError("");
    setEditing(item ?? "new");
    setForm(
      item
        ? {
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
          }
        : blank,
    );
    setFeedback(null);
  };
  const save = async () => {
    if (
      optionsBlocked ||
      saving.current ||
      !formElement.current?.reportValidity()
    )
      return;
    if (!form.title.trim()) {
      setFormError("Enter a title that is not only spaces.");
      return;
    }
    if (busy || !classId || !form.skillAreaId || !form.deadline) return;
    saving.current = true;
    setBusy(true);
    setFormError("");
    try {
      const input: AssignmentInput = {
        ...form,
        classId: Number(classId),
        skillAreaId: Number(form.skillAreaId),
        maxScore: Number(form.maxScore),
        latePenaltyPercent: Number(form.latePenaltyPercent),
        maxResubmissionCount: Number(form.maxResubmissionCount),
        maxSubmissionFiles: Number(form.maxSubmissionFiles),
        deadline:
          editing &&
          editing !== "new" &&
          form.deadline === toDateTimeInput(editing.deadline)
            ? editing.deadline
            : new Date(form.deadline).toISOString(),
        instructions: form.instructions || null,
      };
      if (editing !== "new" && editing?.id)
        await assignmentsApi.update(editing.id, {
          ...input,
          expectedUpdatedAt: editing.updatedAt,
        });
      else {
        const created = await assignmentsApi.create(input);
        if (creationMode === "online") {
          setEditing(null);
          navigate(`/mentor/assignments/${created.id}/exercise`);
          return;
        }
      }
      setEditing(null);
      setFeedback({
        tone: "success",
        text:
          editing !== "new" && editing?.id
            ? "Assignment updated."
            : "Assignment created as a draft.",
      });
      resource.reload();
    } catch (error) {
      const value = normalizeApiError(error);
      setFormError(
        [value.message, ...Object.values(value.fieldErrors).flat()].join("\n"),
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
            ? "Assignment opened."
            : transition.action === "close"
              ? "Assignment closed."
              : "Assignment reopened.",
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
  const uploadAttachment = async () => {
    if (!attachmentFor || !attachment || busy) return;
    setBusy(true);
    try {
      await assignmentsApi.addAttachment(attachmentFor.id, attachment);
      setAttachment(null);
      setFeedback({ tone: "success", text: "Attachment uploaded." });
      attachments.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const deleteAttachment = async () => {
    if (!attachmentFor || !removingAttachment || busy) return;
    setBusy(true);
    try {
      await assignmentsApi.deleteAttachment(
        attachmentFor.id,
        removingAttachment.id,
      );
      setRemovingAttachment(null);
      setFeedback({ tone: "success", text: "Attachment deleted." });
      attachments.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const assignmentActions = (row: Assignment) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 [&_button]:min-h-10">
      <Button
        size="sm"
        variant="ghost"
        icon={Pencil}
        disabled={row.status !== "Draft" || busy}
        onClick={() => openForm(row)}
      >
        Edit details & deadline
      </Button>
      <Button
        size="sm"
        variant="ghost"
        icon={Paperclip}
        onClick={() => setAttachmentFor(row)}
      >
        Files
      </Button>
      {row.status === "Draft" ? (
        <Button
          size="sm"
          icon={Play}
          onClick={() => setTransition({ item: row, action: "open" })}
        >
          Publish to class
        </Button>
      ) : null}
      {row.status === "Published" || row.status === "PastDue" ? (
        <Button
          size="sm"
          variant="secondary"
          icon={Square}
          onClick={() => setTransition({ item: row, action: "close" })}
        >
          Close
        </Button>
      ) : null}
      {row.status === "Closed" || row.status === "PastDue" ? (
        <Button
          size="sm"
          variant="secondary"
          icon={RotateCcw}
          onClick={() => {
            setTransition({ item: row, action: "reopen" });
            setNewDeadline("");
          }}
        >
          Reopen
        </Button>
      ) : null}
      <span className="sm:ml-auto">
        <Button
          size="sm"
          variant="ghost"
          icon={Trash2}
          className="text-red-700 hover:bg-red-50 hover:text-red-800"
          disabled={busy}
          onClick={() => {
            setDeleteError("");
            setDeleting(row);
          }}
        >
          Delete
        </Button>
      </span>
    </div>
  );
  return (
    <>
      <PageHeader
        title="Assignments"
        actions={
          <Button icon={FilePlus2} onClick={() => openForm()}>
            Create assignment
          </Button>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <select
            className={filterControlClassName}
            aria-label="Filter assignments by status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                status: event.target.value as AssignmentStatus | "",
                pageNumber: 1,
              }))
            }
          >
            <option value="">All statuses</option>
            {["Draft", "Published", "PastDue", "Closed"].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            {pageItems(resource.data).length === 0 ? (
              <div className="grid justify-items-center gap-3 py-12 text-center">
                <FileText
                  size={32}
                  aria-hidden="true"
                  className="text-ink-muted"
                />
                <h2 className="text-lg font-semibold">No assignments found</h2>
                <p className="text-sm text-ink-muted">
                  Create an assignment or change the filter.
                </p>
              </div>
            ) : (
              <ul className="space-y-3" aria-label="Assignments">
                {pageItems(resource.data).map((row) => (
                  <li
                    key={row.id}
                    className="min-w-0 rounded-xl border border-line border-l-4 border-l-brand-600 bg-surface shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-brand-100 hover:shadow-md"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="hidden shrink-0 rounded-lg bg-brand-50 p-2.5 text-brand-700 sm:block">
                          <FileText size={20} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="min-w-0 break-words text-base font-semibold leading-6 text-ink">
                              {row.title}
                            </h2>
                            <StatusBadge status={row.status || "Unknown"} />
                          </div>
                          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                            <span className="inline-flex items-center gap-2">
                              <Users size={16} aria-hidden="true" />
                              {row.className}
                            </span>
                            <span className="inline-flex items-center gap-2">
                              <CalendarClock size={16} aria-hidden="true" />
                              Due{" "}
                              {new Date(row.deadline).toLocaleString(
                                undefined,
                                { dateStyle: "medium", timeStyle: "short" },
                              )}
                            </span>
                            <span className="inline-flex items-center gap-2">
                              <Target size={16} aria-hidden="true" />
                              {row.skillAreaName} · {row.maxScore} points
                            </span>
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="min-h-10 shrink-0 bg-brand-50"
                        icon={row.status === "Draft" ? Pencil : BookOpen}
                        onClick={() =>
                          navigate(`/mentor/assignments/${row.id}/exercise`)
                        }
                      >
                        {row.status === "Draft"
                          ? "Edit questions"
                          : "View questions"}
                      </Button>
                    </div>
                    <div className="rounded-br-xl border-t border-line bg-surface-muted px-2 py-1.5 sm:px-3">
                      {assignmentActions(row)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              totalCount={resource.data?.totalCount}
              pageSize={filters.pageSize}
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
              onPageSizeChange={(pageSize) =>
                setFilters((current) => ({
                  ...current,
                  pageSize,
                  pageNumber: 1,
                }))
              }
            />
          </>
        )}
      </Section>
      <Modal
        open={deleting !== null}
        title="Permanently delete assignment?"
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
                    text: "Assignment deleted. Stored files are being removed.",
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
              {busy ? "Deleting…" : "Delete permanently"}
            </Button>
          </>
        }
      >
        <p className="break-words font-semibold">{deleting?.title}</p>
        <p className="mt-3 text-sm leading-6">
          This permanently deletes the assignment, all student submissions,
          answers, grades and attached files. It cannot be undone.
        </p>
        {deleteError && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {deleteError}
          </p>
        )}
      </Modal>
      <Modal
        open={editing !== null}
        onClose={busy ? undefined : () => setEditing(null)}
        size="lg"
        title={isNew ? "Create assignment" : "Edit assignment"}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-ink-muted">
              {isNew ? "Draft only" : ""}
            </span>
            <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="assignment-details"
                disabled={busy || optionsBlocked}
                icon={isNew && creationMode === "online" ? ArrowRight : null}
              >
                {busy
                  ? "Saving…"
                  : !isNew
                    ? "Save assignment"
                    : creationMode === "online"
                      ? "Next: upload file"
                      : "Create draft"}
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="assignment-details"
          ref={formElement}
          className="space-y-6"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          onInvalidCapture={(event) => {
            const firstInvalid = event.currentTarget.querySelector(
              "input:invalid, select:invalid, textarea:invalid",
            );
            const details = (
              firstInvalid ?? (event.target as HTMLElement)
            ).closest("details");
            if (details) details.open = true;
            else
              event.currentTarget
                .querySelectorAll("details")
                .forEach((item) => {
                  item.open = false;
                });
          }}
        >
          {formError && (
            <p
              role="alert"
              className="whitespace-pre-wrap rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {formError}
            </p>
          )}
          {options.loading || options.refreshing ? (
            <p
              role="status"
              className="rounded-xl border border-line bg-canvas p-5 text-sm"
            >
              Loading your classes and skill areas…
            </p>
          ) : options.error ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-5"
            >
              <h3 className="font-bold">Could not load assignment options</h3>
              <p className="text-sm">
                {options.error.message} Your entries have been kept.
              </p>
              <Button variant="secondary" onClick={options.reload}>
                Retry loading options
              </Button>
            </div>
          ) : isNew && !options.data?.classes.length ? (
            <div
              role="status"
              className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5"
            >
              <BookOpen
                size={28}
                className="text-amber-700"
                aria-hidden="true"
              />
              <h3 className="font-bold">No eligible classes assigned</h3>
              <p className="text-sm leading-6">
                Ask your Coordinator to assign you to a class that is not
                completed or archived. You can create an assignment once that
                class appears here.
              </p>
              <Button variant="secondary" onClick={options.reload}>
                Refresh classes
              </Button>
            </div>
          ) : isNew && !options.data?.skillAreas.length ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5"
            >
              <h3 className="font-bold">No skill areas available</h3>
              <p className="text-sm">
                Ask your administrator to configure skill areas before creating
                an assignment.
              </p>
              <Button variant="secondary" onClick={options.reload}>
                Refresh options
              </Button>
            </div>
          ) : null}
          {!optionsBlocked && (
            <fieldset
              disabled={busy}
              className="group/assignment min-w-0 space-y-4"
            >
              <div className="grid items-start gap-4 sm:grid-cols-2 group-has-[details[open]]/assignment:hidden">
                <Field
                  label={
                    <span className="inline-flex items-center gap-2">
                      <Users size={18} aria-hidden="true" />
                      Class
                    </span>
                  }
                  required
                >
                  <select
                    required
                    value={classId}
                    disabled={!isNew}
                    onChange={(event) =>
                      setForm({ ...form, classId: event.target.value })
                    }
                  >
                    <option value="">Select a class</option>
                    {!isNew &&
                      editing &&
                      !options.data?.classes.some(
                        (item) => String(item.id) === classId,
                      ) && <option value={classId}>{editing.className}</option>}
                    {(options.data?.classes || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label={
                    <span className="inline-flex items-center gap-2">
                      <Target size={18} aria-hidden="true" />
                      Skill area
                    </span>
                  }
                  required
                >
                  <select
                    required
                    value={form.skillAreaId}
                    onChange={(event) =>
                      setForm({ ...form, skillAreaId: event.target.value })
                    }
                  >
                    <option value="">Select a skill area</option>
                    {!isNew &&
                      editing &&
                      !options.data?.skillAreas.some(
                        (item) => String(item.id) === form.skillAreaId,
                      ) && (
                        <option value={form.skillAreaId}>
                          {editing.skillAreaName}
                        </option>
                      )}
                    {(options.data?.skillAreas || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label={
                    <span className="inline-flex items-center gap-2">
                      <Pencil size={18} aria-hidden="true" />
                      Title
                    </span>
                  }
                  required
                >
                  <input
                    required
                    maxLength={255}
                    placeholder="e.g. Grade 4 · Unit 2 practice"
                    value={form.title}
                    onChange={(event) =>
                      setForm({ ...form, title: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label={
                    <span className="inline-flex items-center gap-2">
                      <CalendarClock size={18} aria-hidden="true" />
                      Deadline
                    </span>
                  }
                  required
                >
                  <input
                    required
                    type="datetime-local"
                    value={form.deadline}
                    onChange={(event) =>
                      setForm({ ...form, deadline: event.target.value })
                    }
                  />
                </Field>
              </div>
              <details
                className="group border-t border-line pt-2 open:border-0 open:pt-0"
                key={editing === "new" ? "new" : editing?.id}
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-semibold text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700 [&::-webkit-details-marker]:hidden">
                  <SlidersHorizontal
                    size={18}
                    aria-hidden="true"
                    className="group-open:hidden"
                  />
                  <ArrowLeft
                    size={18}
                    aria-hidden="true"
                    className="hidden group-open:block"
                  />
                  <span className="group-open:hidden">More options</span>
                  <span className="hidden group-open:inline">
                    Back to details
                  </span>
                </summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {isNew && (
                    <fieldset>
                      <legend className="mb-2 text-sm font-bold">
                        Students answer by
                      </legend>
                      <div className="flex flex-wrap gap-4">
                        {(
                          [
                            ["online", "Online exercise"],
                            ["files", "File submission"],
                          ] as const
                        ).map(([value, label]) => (
                          <label
                            key={value}
                            className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"
                          >
                            <input
                              type="radio"
                              name="creation-mode"
                              value={value}
                              checked={creationMode === value}
                              onChange={() => setCreationMode(value)}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <div className="grid items-start gap-4 sm:grid-cols-2">
                    <Field
                      label="Maximum score"
                      hint="Question points must match this total."
                    >
                      <input
                        required
                        type="number"
                        min="0.01"
                        max="9999.99"
                        step="0.01"
                        value={form.maxScore}
                        onChange={(event) =>
                          setForm({ ...form, maxScore: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Maximum files" hint="For student uploads.">
                      <input
                        required
                        type="number"
                        min="1"
                        max="5"
                        step="1"
                        value={form.maxSubmissionFiles}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            maxSubmissionFiles: event.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Instructions">
                    <textarea
                      rows={2}
                      placeholder="What should students focus on?"
                      value={form.instructions || ""}
                      onChange={(event) =>
                        setForm({ ...form, instructions: event.target.value })
                      }
                    />
                  </Field>
                  <div className="space-y-3 border-t border-line pt-4">
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.allowResubmission}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            allowResubmission: event.target.checked,
                            maxResubmissionCount: event.target.checked
                              ? "1"
                              : "0",
                          })
                        }
                      />
                      Allow resubmissions
                    </label>
                    <p className="text-sm text-ink-muted">
                      Before the deadline only.
                    </p>
                    {form.allowResubmission && (
                      <Field label="Maximum resubmissions">
                        <select
                          value={form.maxResubmissionCount}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              maxResubmissionCount: event.target.value,
                            })
                          }
                        >
                          <option value="1">1 resubmission</option>
                          <option value="2">2 resubmissions</option>
                        </select>
                      </Field>
                    )}
                  </div>
                </div>
              </details>
            </fieldset>
          )}
        </form>
      </Modal>
      <Modal
        open={Boolean(attachmentFor)}
        onClose={busy ? undefined : () => setAttachmentFor(null)}
        title="Assignment attachments"
        footer={
          <Button variant="secondary" onClick={() => setAttachmentFor(null)}>
            Close
          </Button>
        }
      >
        <UploadZone maxSizeMb={10} onChange={setAttachment} />
        <Button disabled={!attachment || busy} onClick={uploadAttachment}>
          {busy ? "Uploading…" : "Upload attachment"}
        </Button>
        <div className="grid gap-2">
          {(attachments.data || []).map((item) => (
            <div key={item.id}>
              <span>{item.fileName}</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRemovingAttachment(item)}
              >
                Delete
              </Button>
            </div>
          ))}
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(transition && transition.action !== "reopen")}
        title={`${transition?.action === "open" ? "Publish to class" : "Close"} assignment?`}
        description={
          transition?.action === "open"
            ? "Students will see the saved assignment and questions."
            : "Students will no longer be able to submit work."
        }
        confirmLabel={
          transition?.action === "open" ? "Publish" : "Close assignment"
        }
        helpText=""
        busy={busy}
        onCancel={() => setTransition(null)}
        onConfirm={applyTransition}
      />
      <Modal
        open={transition?.action === "reopen"}
        onClose={busy ? undefined : () => setTransition(null)}
        title="Reopen assignment"
        description="Choose a new deadline before reopening this assignment."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setTransition(null)}
            >
              Cancel
            </Button>
            <Button disabled={busy || !newDeadline} onClick={applyTransition}>
              {busy ? "Reopening…" : "Reopen assignment"}
            </Button>
          </>
        }
      >
        <Field label="New deadline" required>
          <input
            type="datetime-local"
            value={newDeadline}
            onChange={(event) => setNewDeadline(event.target.value)}
          />
        </Field>
      </Modal>
      <ConfirmDialog
        open={Boolean(removingAttachment)}
        title="Delete attachment?"
        description="The attachment will be permanently removed from this assignment."
        confirmLabel="Delete attachment"
        busy={busy}
        onCancel={() => setRemovingAttachment(null)}
        onConfirm={deleteAttachment}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
