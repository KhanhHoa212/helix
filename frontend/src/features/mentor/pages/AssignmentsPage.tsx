import { useState } from "react";
import { toDateTimeInput } from "@/shared/utils/dateTimeInput";
import { useNavigate } from "react-router-dom";
import {
  FilePlus2,
  Paperclip,
  Pencil,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import {
  Button,
  DataTable,
  Field,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
  UploadZone,
  filterControlClassName,
  type DataTableColumn,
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
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => assignmentsApi.list(filters, { signal }),
    [filters.status, filters.pageNumber, filters.pageSize],
  );
  const options = useApiResource(
    (signal) => assignmentsApi.options({ signal }),
    [],
  );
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
      busy ||
      !form.classId ||
      !form.skillAreaId ||
      !form.title.trim() ||
      !form.deadline
    )
      return;
    setBusy(true);
    try {
      const input: AssignmentInput = {
        ...form,
        classId: Number(form.classId),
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
      else await assignmentsApi.create(input);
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
      setFeedback({
        tone: "danger",
        text: value.message,
      });
    } finally {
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
        text: value.message,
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
  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: "Assignment",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>{row.title}</strong>
          <small>
            {row.className} · Due {new Date(row.deadline).toLocaleString()}
          </small>
        </div>
      ),
    },
    { key: "skillAreaName", label: "Skill area" },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    { key: "maxScore", label: "Maximum score" },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate(`/mentor/assignments/${row.id}/exercise`)}
          >
            PDF / Word → Online exercise
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Pencil}
            onClick={() => openForm(row)}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Paperclip}
            onClick={() => setAttachmentFor(row)}
          >
            Attachments
          </Button>
          {row.status === "Draft" ? (
            <Button
              size="sm"
              icon={Play}
              onClick={() => setTransition({ item: row, action: "open" })}
            >
              Open assignment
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
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="MENTOR"
        title="Assignments"
        description="Create, open, close, reopen, and maintain assignment attachments."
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
            <DataTable
              columns={columns}
              rows={pageItems(resource.data)}
              emptyTitle="No assignments found"
            />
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
        open={editing !== null}
        onClose={busy ? undefined : () => setEditing(null)}
        size="lg"
        title={
          editing !== "new" && editing?.id
            ? "Edit assignment"
            : "Create assignment"
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={
                busy ||
                !form.classId ||
                !form.skillAreaId ||
                !form.title.trim() ||
                !form.deadline
              }
              onClick={save}
            >
              {busy ? "Saving…" : "Save assignment"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Class" required>
            <select
              value={form.classId}
              disabled={editing !== "new" && Boolean(editing?.id)}
              onChange={(event) =>
                setForm({ ...form, classId: event.target.value })
              }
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
              value={form.skillAreaId}
              onChange={(event) =>
                setForm({ ...form, skillAreaId: event.target.value })
              }
            >
              <option value="">Select a skill area</option>
              {(options.data?.skillAreas || []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title" required>
            <input
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
            />
          </Field>
          <Field label="Deadline" required>
            <input
              type="datetime-local"
              value={form.deadline}
              onChange={(event) =>
                setForm({ ...form, deadline: event.target.value })
              }
            />
          </Field>
          <Field label="Maximum score">
            <input
              type="number"
              min="0.01"
              value={form.maxScore}
              onChange={(event) =>
                setForm({ ...form, maxScore: event.target.value })
              }
            />
          </Field>
          <Field label="Maximum files">
            <input
              type="number"
              min="1"
              max="5"
              value={form.maxSubmissionFiles}
              onChange={(event) =>
                setForm({ ...form, maxSubmissionFiles: event.target.value })
              }
            />
          </Field>
          <Field label="Instructions">
            <textarea
              rows={4}
              value={form.instructions || ""}
              onChange={(event) =>
                setForm({ ...form, instructions: event.target.value })
              }
            />
          </Field>
          <Field label="Submission options">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.allowResubmission}
                onChange={(event) =>
                  setForm({
                    ...form,
                    allowResubmission: event.target.checked,
                    maxResubmissionCount: event.target.checked ? "1" : "0",
                  })
                }
              />
              Allow resubmissions
            </label>
            {form.allowResubmission ? (
              <select
                aria-label="Maximum resubmissions"
                value={form.maxResubmissionCount}
                onChange={(event) =>
                  setForm({ ...form, maxResubmissionCount: event.target.value })
                }
              >
                <option value="1">1 resubmission</option>
                <option value="2">2 resubmissions</option>
              </select>
            ) : null}
          </Field>
        </div>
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
        title={`${transition?.action === "open" ? "Open" : "Close"} assignment?`}
        description="The assignment lifecycle status will change for students."
        confirmLabel={
          transition?.action === "open" ? "Open assignment" : "Close assignment"
        }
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
