import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Button,
  DataTable,
  Field,
  Modal,
  PageHeader,
  SearchField,
  Section,
  StatusBadge,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  Course,
  CourseInput,
  CourseLevel,
  CourseListParams,
  CourseStatus,
} from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";

interface CourseForm {
  programId: string;
  name: string;
  level: CourseLevel;
  goal: string;
  description: string;
  status: CourseStatus;
}
const blank: CourseForm = {
  programId: "",
  name: "",
  level: "Beginner",
  goal: "",
  description: "",
  status: "Active",
};
export default function CoursesPage() {
  const [filters, setFilters] = useState<
    CourseListParams & {
      search: string;
      level: CourseLevel | "";
      status: CourseStatus | "";
    }
  >({
    search: "",
    level: "",
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [editing, setEditing] = useState<Course | "new" | null>(null);
  const [form, setForm] = useState<CourseForm>(blank);
  const [removing, setRemoving] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => coursesApi.list(filters, { signal }),
    [
      filters.search,
      filters.level,
      filters.status,
      filters.pageNumber,
      filters.pageSize,
    ],
  );
  const programResource = useApiResource(
    (signal) => programsApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
  );
  const openForm = (course?: Course) => {
    setEditing(course ?? "new");
    setForm(
      course
        ? {
            programId: String(course.programId),
            name: course.name,
            level: course.level,
            goal: course.goal || "",
            description: course.description || "",
            status: course.status,
          }
        : blank,
    );
    setFeedback(null);
  };
  const submit = async () => {
    if (busy || !form.name.trim() || !form.programId) return;
    setBusy(true);
    try {
      const input: CourseInput = {
        ...form,
        programId: Number(form.programId),
        goal: form.goal || null,
        description: form.description || null,
      };
      if (editing !== "new" && editing?.id)
        await coursesApi.update(editing.id, input);
      else await coursesApi.create(input);
      setEditing(null);
      setFeedback({
        tone: "success",
        text:
          editing !== "new" && editing?.id
            ? "Course updated."
            : "Course created.",
      });
      resource.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await coursesApi.delete(removing.id);
      setRemoving(null);
      setFeedback({ tone: "success", text: "Course archived." });
      resource.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const columns: DataTableColumn<Course>[] = [
    {
      key: "name",
      label: "Course",
      render: (row) => (
        <div className="grid gap-1 [&>small]:text-[11px] [&>small]:text-ink-subtle [&>strong]:text-[13px] [&>strong]:text-ink">
          <strong>{row.name}</strong>
          <small>{row.programName || "Program unavailable"}</small>
        </div>
      ),
    },
    { key: "level", label: "Level" },
    { key: "classesCount", label: "Classes" },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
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
            icon={Trash2}
            onClick={() => setRemoving(row)}
          >
            Archive
          </Button>
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR"
        title="Course management"
        description="Manage course goals, levels, and lifecycle."
        actions={
          <Button icon={Plus} onClick={() => openForm()}>
            Create course
          </Button>
        }
      />
      <Section>
        <div className="mb-[18px] flex flex-wrap items-center gap-2.5 max-sm:[&>*]:w-full">
          <SearchField
            value={filters.search}
            onChange={(search) =>
              setFilters((current) => ({
                ...current,
                search,
                pageNumber: 1,
              }))
            }
            placeholder="Search courses…"
          />
          <select
            className={filterControlClassName}
            aria-label="Filter by level"
            value={filters.level}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                level: event.target.value as CourseLevel | "",
                pageNumber: 1,
              }))
            }
          >
            <option value="">All levels</option>
            {["Beginner", "Elementary", "Intermediate"].map((level) => (
              <option key={level}>{level}</option>
            ))}
          </select>
          <select
            className={filterControlClassName}
            aria-label="Filter by status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                status: event.target.value as CourseStatus | "",
                pageNumber: 1,
              }))
            }
          >
            <option value="">All statuses</option>
            <option>Active</option>
            <option>Archived</option>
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
              emptyTitle="No courses found"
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
        title={
          editing !== "new" && editing?.id ? "Edit course" : "Create course"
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
              disabled={busy || !form.name.trim() || !form.programId}
              onClick={submit}
            >
              {busy ? "Saving…" : "Save course"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Program" required>
            <select
              value={form.programId}
              disabled={editing !== "new" && Boolean(editing?.id)}
              onChange={(event) =>
                setForm({ ...form, programId: event.target.value })
              }
            >
              <option value="">Select a program</option>
              {pageItems(programResource.data).map((program) => (
                <option key={program.id} value={program.id}>
                  {program.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Course name" required>
            <input
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />
          </Field>
          <Field label="Level" required>
            <select
              value={form.level}
              onChange={(event) =>
                setForm({ ...form, level: event.target.value as CourseLevel })
              }
            >
              {["Beginner", "Elementary", "Intermediate"].map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </Field>
          {editing !== "new" && editing?.id ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({
                    ...form,
                    status: event.target.value as CourseStatus,
                  })
                }
              >
                <option>Active</option>
                <option>Archived</option>
              </select>
            </Field>
          ) : null}
          <Field label="Learning goal">
            <textarea
              value={form.goal || ""}
              onChange={(event) =>
                setForm({ ...form, goal: event.target.value })
              }
            />
          </Field>
          <Field label="Description">
            <textarea
              value={form.description || ""}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />
          </Field>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(removing)}
        title="Archive course?"
        description="The course will no longer be active. Existing records are retained."
        confirmLabel="Archive course"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
