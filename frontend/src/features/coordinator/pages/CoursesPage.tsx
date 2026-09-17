import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";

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
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialProgramId = searchParams.get("programId") || "";
  type CourseFilters = CourseListParams & {
    search: string;
    level: CourseLevel | "";
    status: CourseStatus | "";
  };
  const filters: CourseFilters = {
    search: searchParams.get("search") || "",
    level: (searchParams.get("level") as CourseLevel | null) || "",
    status: (searchParams.get("status") as CourseStatus | null) || "",
    programId: initialProgramId ? Number(initialProgramId) : undefined,
    pageNumber: Math.max(1, Number(searchParams.get("page")) || 1),
    pageSize: Math.max(1, Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE),
  };
  const setFilters = (updater: (current: CourseFilters) => CourseFilters) => {
    const next = updater(filters);
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.level) params.set("level", next.level);
    if (next.status) params.set("status", next.status);
    if (next.programId) params.set("programId", String(next.programId));
    if (next.pageNumber && next.pageNumber > 1) params.set("page", String(next.pageNumber));
    if (next.pageSize && next.pageSize !== DEFAULT_PAGE_SIZE) params.set("pageSize", String(next.pageSize));
    setSearchParams(params, { replace: true });
  };
  const [editing, setEditing] = useState<Course | "new" | null>(
    searchParams.get("create") === "1" ? "new" : null,
  );
  const [form, setForm] = useState<CourseForm>({
    ...blank,
    programId: initialProgramId,
  });
  const [removing, setRemoving] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) => coursesApi.list(filters, { signal }),
    [
      filters.search,
      filters.level,
      filters.status,
      filters.programId,
      filters.pageNumber,
      filters.pageSize,
    ],
    { queryKey: coordinatorQueryKeys.courses.list([filters.search, filters.level, filters.status, filters.programId, filters.pageNumber, filters.pageSize]) },
  );
  const programResource = useApiResource(
    (signal) => programsApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
    { queryKey: coordinatorQueryKeys.programs.list(["course-form-options"]) },
  );
  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
    if (!editId) return;
    let active = true;
    void coursesApi.get(editId).then((detail) => {
      if (!active) return;
      openForm({ ...detail, classesCount: detail.classes.length });
    }).catch((error) => {
      if (active) setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    });
    return () => { active = false; };
    // The URL opens one contextual edit action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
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
        : { ...blank, programId: initialProgramId },
    );
    setFeedback(null);
  };
  const closeForm = () => {
    setEditing(null);
    const returnTo = searchParams.get("returnTo");
    if (returnTo?.startsWith("/coordinator/")) {
      navigate(returnTo);
      return;
    }
    if (searchParams.has("create") || searchParams.has("edit")) {
      const next = new URLSearchParams(searchParams);
      next.delete("create");
      next.delete("edit");
      next.delete("returnTo");
      setSearchParams(next, { replace: true });
    }
  };
  const submit = async () => {
    if (busy || !form.name.trim() || !form.programId) return;
    setBusy(true);
    try {
      const created = editing === "new";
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
      if (searchParams.has("create")) {
        const next = new URLSearchParams(searchParams);
        next.delete("create");
        setSearchParams(next, { replace: true });
      }
      setFeedback({
        tone: "success",
        text:
          editing !== "new" && editing?.id
            ? "Course updated."
            : "Course created.",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.courses.all }),
        queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.programs.all }),
      ]);
      const returnTo = searchParams.get("returnTo");
      if ((created || searchParams.has("edit")) && returnTo?.startsWith("/coordinator/")) navigate(returnTo);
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.courses.all }),
        queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.programs.all }),
      ]);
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
          <strong>
            <Link className="hover:text-brand-700 hover:underline" to={coordinatorRoutes.course(row.id)}>
              {row.name}
            </Link>
          </strong>
          <small>
            <Link className="hover:text-brand-700 hover:underline" to={coordinatorRoutes.program(row.programId)}>
              {row.programName || "Program unavailable"}
            </Link>
          </small>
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
          {row.status !== "Archived" ? (
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openForm(row)}>
              Edit
            </Button>
          ) : null}
          {row.status !== "Archived" ? (
            <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(row)}>
              Archive
            </Button>
          ) : null}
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
            aria-label="Filter by program"
            value={filters.programId || ""}
            onChange={(event) => {
              const value = event.target.value;
              setFilters((current) => ({
                ...current,
                programId: value ? Number(value) : undefined,
                pageNumber: 1,
              }));
            }}
          >
            <option value="">All programs</option>
            {pageItems(programResource.data).map((program) => (
              <option key={program.id} value={program.id}>{program.name}</option>
            ))}
          </select>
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
        onClose={busy ? undefined : closeForm}
        title={
          editing !== "new" && editing?.id ? "Edit course" : "Create course"
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={closeForm}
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
