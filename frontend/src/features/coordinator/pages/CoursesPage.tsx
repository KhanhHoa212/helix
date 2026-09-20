import { useCallback, useEffect, useState } from "react";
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
import ActionMenu from "@/components/common/ActionMenu";
import Pagination from "@/components/common/Pagination";
import { ErrorState } from "@/components/common/AsyncStates";
import { CourseDirectorySkeleton } from "@/features/coordinator/components/CourseWorkspaceSkeletons";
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
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

interface CourseForm {
  programId: string;
  name: string;
  level: CourseLevel;
  goal: string;
  description: string;
  status: CourseStatus;
}
type CourseFormSource = Pick<
  Course,
  "id" | "programId" | "name" | "level" | "goal" | "description" | "status"
>;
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
    pageSize: Math.max(
      1,
      Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE,
    ),
  };
  const setFilters = (updater: (current: CourseFilters) => CourseFilters) => {
    const next = updater(filters);
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.level) params.set("level", next.level);
    if (next.status) params.set("status", next.status);
    if (next.programId) params.set("programId", String(next.programId));
    if (next.pageNumber && next.pageNumber > 1)
      params.set("page", String(next.pageNumber));
    if (next.pageSize && next.pageSize !== DEFAULT_PAGE_SIZE)
      params.set("pageSize", String(next.pageSize));
    setSearchParams(params, { replace: true });
  };
  const [editing, setEditing] = useState<CourseFormSource | "new" | null>(
    searchParams.get("create") === "1" ? "new" : null,
  );
  const [form, setForm] = useState<CourseForm>({
    ...blank,
    programId: initialProgramId,
  });
  const [removing, setRemoving] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const openForm = useCallback(
    (course?: CourseFormSource) => {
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
    },
    [initialProgramId, setEditing, setFeedback, setForm],
  );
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
    {
      queryKey: coordinatorQueryKeys.courses.list([
        filters.search,
        filters.level,
        filters.status,
        filters.programId,
        filters.pageNumber,
        filters.pageSize,
      ]),
    },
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
    void coursesApi
      .get(editId)
      .then((detail) => {
        if (!active) return;
        openForm(detail);
      })
      .catch((error) => {
        if (active)
          setFeedback({
            tone: "danger",
            text: normalizeApiError(error).message,
          });
      });
    return () => {
      active = false;
    };
  }, [openForm, searchParams]);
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
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
      ]);
      const returnTo = searchParams.get("returnTo");
      if (
        (created || searchParams.has("edit")) &&
        returnTo?.startsWith("/coordinator/")
      )
        navigate(returnTo);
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
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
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
        <div className="grid min-w-52 gap-1">
          <strong>
            <Link
              className="text-sm font-extrabold text-ink hover:text-brand-700 hover:underline"
              to={coordinatorRoutes.course(row.id)}
            >
              {row.name}
            </Link>
          </strong>
          <span className="line-clamp-1 text-xs text-ink-subtle">
            {row.level}
            {row.goal ? ` · ${row.goal}` : ""}
          </span>
        </div>
      ),
    },
    {
      key: "programName",
      label: "Program",
      render: (row) => (
        <Link
          className="font-semibold text-ink-muted hover:text-brand-700 hover:underline"
          to={coordinatorRoutes.program(row.programId)}
        >
          {row.programName || "Program unavailable"}
        </Link>
      ),
    },
    {
      key: "classesCount",
      label: "Delivery",
      render: (row) => (
        <div className="grid min-w-40 gap-1">
          <strong className="text-sm text-ink">
            {row.classesCount} {row.classesCount === 1 ? "class" : "classes"}
          </strong>
          <span className="text-xs text-ink-subtle">
            {row.activeEnrollmentsCount}/{row.totalCapacity} enrolled ·{" "}
            {row.sessionsCount} sessions
          </span>
        </div>
      ),
    },
    {
      key: "classesMissingMentorCount",
      label: "Setup & activity",
      render: (row) => {
        const gapCount =
          row.classesMissingMentorCount + row.classesMissingScheduleCount;
        const nextSession =
          row.nextSessionDate && row.nextSessionStartTime
            ? `${formatDate(row.nextSessionDate, "DD MMM")} · ${formatTimeOnly(row.nextSessionStartTime)}`
            : null;
        return (
          <div className="grid min-w-44 gap-1">
            <strong
              className={
                row.classesCount === 0 || row.operationalClassesCount === 0
                  ? "text-ink-muted"
                  : gapCount > 0
                    ? "text-amber-700"
                    : "text-emerald-700"
              }
            >
              {row.classesCount === 0
                ? "Setup not started"
                : row.operationalClassesCount === 0
                  ? "No active delivery"
                  : gapCount > 0
                    ? `${gapCount} setup ${gapCount === 1 ? "gap" : "gaps"}`
                    : "No setup gaps"}
            </strong>
            {row.operationalClassesCount > 0 && gapCount > 0 ? (
              <span className="text-xs text-ink-subtle">
                {`${row.classesMissingMentorCount} mentor · ${row.classesMissingScheduleCount} schedule`}
              </span>
            ) : null}
            <span className="text-xs text-ink-subtle">
              {row.classesCount === 0
                ? "Create a class to begin delivery"
                : row.operationalClassesCount === 0
                  ? "Completed or archived classes only"
                  : nextSession
                    ? `Next ${nextSession}`
                    : row.upcomingSessionsCount > 0
                      ? `${row.upcomingSessionsCount} upcoming sessions`
                      : "No upcoming session"}
            </span>
          </div>
        );
      },
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: <span className="sr-only">Actions</span>,
      render: (row) =>
        row.status !== "Archived" ? (
          <ActionMenu
            label={`Actions for ${row.name}`}
            items={[
              {
                label: "Edit course",
                icon: Pencil,
                onSelect: () => openForm(row),
              },
              {
                label: "Archive course",
                icon: Trash2,
                tone: "danger",
                onSelect: () => setRemoving(row),
              },
            ]}
          />
        ) : null,
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR"
        title="Courses"
        description="Find courses across programs and monitor their delivery setup."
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
              <option key={program.id} value={program.id}>
                {program.name}
              </option>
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
          <CourseDirectorySkeleton />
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
            <Button variant="secondary" disabled={busy} onClick={closeForm}>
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
