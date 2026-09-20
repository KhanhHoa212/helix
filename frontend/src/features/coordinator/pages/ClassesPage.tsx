import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ListFilter, Pencil, Plus, Trash2 } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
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
import ActionMenu, {
  type ActionMenuItem,
} from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { ErrorState } from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import {
  ClassIdentity,
  ClassDeliverySummary,
  EnrollmentMeter,
  MentorIdentity,
} from "@/features/coordinator/components/ClassDirectoryCells";
import ClassOperationalCard from "@/features/coordinator/components/ClassOperationalCard";
import { ClassDirectorySkeleton } from "@/features/coordinator/components/ClassWorkspaceSkeletons";
import ClassScheduleDialog from "@/features/coordinator/components/ClassScheduleDialog";
import type {
  ClassInput,
  ClassRecord,
  ClassScheduleSlot,
  ClassStatus,
} from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";

const classStatuses = [
  { value: "", label: "All classes" },
  { value: "Upcoming", label: "Upcoming" },
  { value: "InProgress", label: "In progress" },
  { value: "Completed", label: "Completed" },
  { value: "Archived", label: "Archived" },
];

interface ClassForm {
  courseId: string;
  name: string;
  capacity: string;
  startDate: string;
  endDate: string;
  schedulePattern: string;
  mentorId: string;
  status: ClassStatus;
  scheduleSlots: ClassScheduleSlot[];
}
const blank: ClassForm = {
  courseId: "",
  name: "",
  capacity: "30",
  startDate: "",
  endDate: "",
  schedulePattern: "",
  mentorId: "",
  status: "Upcoming",
  scheduleSlots: [],
};
export default function ClassesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCourseId = searchParams.get("courseId") || "";
  const [filters, setFilters] = useState<{
    search: string;
    status: ClassStatus | "";
    programId: string;
    courseId: string;
    mentorId: string;
    pageNumber: number;
    pageSize: number;
  }>({
    search: searchParams.get("search") || "",
    status: (searchParams.get("status") as ClassStatus | null) || "",
    programId: searchParams.get("programId") || "",
    courseId: initialCourseId,
    mentorId: searchParams.get("mentorId") || "",
    pageNumber: Math.max(1, Number(searchParams.get("page")) || 1),
    pageSize: Math.max(
      1,
      Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE,
    ),
  });
  const [editing, setEditing] = useState<ClassRecord | "new" | null>(
    searchParams.get("create") === "1" ? "new" : null,
  );
  const [form, setForm] = useState<ClassForm>({
    ...blank,
    courseId: initialCourseId,
  });
  const [removing, setRemoving] = useState<ClassRecord | null>(null);
  const [scheduling, setScheduling] = useState<ClassRecord | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resource = useApiResource(
    (signal) =>
      classesApi.list(
        {
          ...filters,
          status: filters.status || undefined,
          programId: filters.programId ? Number(filters.programId) : undefined,
          courseId: filters.courseId ? Number(filters.courseId) : undefined,
          mentorId: filters.mentorId ? Number(filters.mentorId) : undefined,
        },
        { signal },
      ),
    [
      filters.search,
      filters.status,
      filters.programId,
      filters.courseId,
      filters.mentorId,
      filters.pageNumber,
      filters.pageSize,
    ],
    {
      queryKey: coordinatorQueryKeys.classes.list([
        filters.search,
        filters.status,
        filters.programId,
        filters.courseId,
        filters.mentorId,
        filters.pageNumber,
        filters.pageSize,
      ]),
    },
  );
  const courses = useApiResource(
    (signal) =>
      coursesApi.list(
        { status: "Active", pageNumber: 1, pageSize: 100 },
        { signal },
      ),
    [],
    { queryKey: coordinatorQueryKeys.courses.list(["class-form-options"]) },
  );
  const mentors = useApiResource(
    (signal) => classesApi.availableMentors({ signal }),
    [],
    { queryKey: coordinatorQueryKeys.classes.mentors },
  );
  const programOptions = Array.from(
    new Map(
      pageItems(courses.data)
        .filter((course) => course.programId)
        .map((course) => [
          String(course.programId),
          course.programName || `Program ${course.programId}`,
        ]),
    ),
  );
  const contextualFilterCount = [
    filters.programId,
    filters.courseId,
    filters.mentorId,
  ].filter(Boolean).length;
  const clearContextualFilters = () =>
    setFilters((current) => ({
      ...current,
      programId: "",
      courseId: "",
      mentorId: "",
      pageNumber: 1,
    }));
  const openForm = useCallback(
    (item?: ClassRecord) => {
      setEditing(item ?? "new");
      setForm(
        item
          ? {
              ...blank,
              courseId: String(item.courseId),
              name: item.name,
              capacity: String(item.capacity),
              mentorId: item.mentorId ? String(item.mentorId) : "",
              startDate: item.startDate || "",
              endDate: item.endDate || "",
              schedulePattern: item.schedulePattern || "",
              status: item.status,
              scheduleSlots: item.scheduleSlots || [],
            }
          : { ...blank, courseId: initialCourseId },
      );
      setFeedback(null);
    },
    [initialCourseId, setEditing, setFeedback, setForm],
  );
  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const sync = (key: string, value: string, defaultValue = "") => {
      if (value && value !== defaultValue) next.set(key, value);
      else next.delete(key);
    };
    sync("search", filters.search);
    sync("status", filters.status);
    sync("programId", filters.programId);
    sync("courseId", filters.courseId);
    sync("mentorId", filters.mentorId);
    sync("page", String(filters.pageNumber), "1");
    sync("pageSize", String(filters.pageSize), String(DEFAULT_PAGE_SIZE));
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
    // Persist directory state while preserving contextual action parameters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filters.search,
    filters.status,
    filters.programId,
    filters.courseId,
    filters.mentorId,
    filters.pageNumber,
    filters.pageSize,
  ]);
  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
    const scheduleId = Number(searchParams.get("schedule"));
    const targetId = editId > 0 ? editId : scheduleId > 0 ? scheduleId : 0;
    if (!targetId) return;
    let active = true;
    void classesApi
      .get(targetId)
      .then((detail) => {
        if (!active) return;
        const item: ClassRecord = {
          id: detail.id,
          courseId: detail.courseId,
          courseName: detail.courseName,
          programId: detail.programId,
          programName: detail.programName,
          name: detail.name,
          capacity: detail.capacity,
          status: detail.status,
          mentorId: detail.mentor?.id ?? null,
          mentorName: detail.mentor?.fullName ?? null,
          startDate: detail.startDate,
          endDate: detail.endDate,
          schedulePattern: detail.schedulePattern,
          activeEnrollmentsCount: detail.activeEnrollmentsCount,
          sessionsCount: detail.sessionsCount,
          upcomingSessionsCount: detail.upcomingSessionsCount,
          nextSessionDate: detail.upcomingSessions[0]?.sessionDate ?? null,
          nextSessionStartTime: detail.upcomingSessions[0]?.startTime ?? null,
          createdAt: detail.createdAt,
          updatedAt: detail.updatedAt,
          scheduleSlots: detail.scheduleSlots,
        };
        if (editId > 0) openForm(item);
        if (scheduleId > 0) {
          setScheduling(item);
        }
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
  const clearActionParam = (name: "create" | "edit" | "schedule") => {
    if (!searchParams.has(name)) return;
    const next = new URLSearchParams(searchParams);
    next.delete(name);
    setSearchParams(next, { replace: true });
  };
  const closeContextualAction = (name: "create" | "edit" | "schedule") => {
    if (name === "schedule") setScheduling(null);
    else setEditing(null);
    const returnTo = searchParams.get("returnTo");
    if (returnTo?.startsWith("/coordinator/")) {
      navigate(returnTo);
      return;
    }
    clearActionParam(name);
  };
  const submit = async () => {
    if (busy || !form.courseId || !form.name.trim()) return;
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) {
      setFeedback({
        tone: "danger",
        text: "Capacity must be a whole number between 1 and 200.",
      });
      return;
    }
    setBusy(true);
    try {
      const created = editing === "new";
      const input: ClassInput = {
        ...form,
        courseId: Number(form.courseId),
        mentorId: form.mentorId ? Number(form.mentorId) : null,
        capacity,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        schedulePattern: form.schedulePattern || null,
        scheduleSlots: form.scheduleSlots?.length ? form.scheduleSlots : null,
      };
      if (editing !== "new" && editing?.id)
        await classesApi.update(editing.id, input);
      else await classesApi.create(input);
      setEditing(null);
      clearActionParam(searchParams.has("edit") ? "edit" : "create");
      setFeedback({
        tone: "success",
        text:
          editing !== "new" && editing?.id
            ? "Class updated."
            : "Class created.",
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.classes.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
      ]);
      const returnTo = searchParams.get("returnTo");
      if (
        returnTo?.startsWith("/coordinator/") &&
        (created || searchParams.has("edit"))
      ) {
        navigate(returnTo);
      }
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const archive = async () => {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await classesApi.delete(removing.id);
      setRemoving(null);
      setFeedback({ tone: "success", text: "Class archived." });
      await queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.classes.all,
      });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const handleSessionsGenerated = async (sessionsCount: number) => {
    setScheduling(null);
    clearActionParam("schedule");
    setFeedback({
      tone: "success",
      text: `${sessionsCount} session${sessionsCount === 1 ? "" : "s"} generated from the recurring class schedule.`,
    });
    await queryClient.invalidateQueries({
      queryKey: coordinatorQueryKeys.classes.all,
    });
    const returnTo = searchParams.get("returnTo");
    if (returnTo?.startsWith("/coordinator/")) navigate(returnTo);
  };
  const getClassActions = (row: ClassRecord): ActionMenuItem[] => [
    ...(row.status === "Upcoming" || row.status === "InProgress"
      ? [
          {
            label: "Generate sessions",
            icon: CalendarPlus,
            onSelect: () => setScheduling(row),
          },
        ]
      : []),
    {
      label: "Edit class",
      icon: Pencil,
      onSelect: () => openForm(row),
    },
    {
      label: "Archive class",
      icon: Trash2,
      tone: "danger" as const,
      onSelect: () => setRemoving(row),
    },
  ];
  const columns: DataTableColumn<ClassRecord>[] = [
    {
      key: "name",
      label: "Class",
      render: (row) => (
        <ClassIdentity
          name={row.name}
          courseName={row.courseName}
          programName={row.programName}
          to={coordinatorRoutes.class(row.id)}
        />
      ),
    },
    {
      key: "mentorName",
      label: "Mentor",
      render: (row) => (
        <div>
          <MentorIdentity name={row.mentorName} />
          {!row.mentorId &&
          (row.status === "Upcoming" || row.status === "InProgress") ? (
            <button
              className="ml-[42px] mt-1 border-0 bg-transparent p-0 text-xs font-bold text-amber-800 hover:underline"
              type="button"
              onClick={() => navigate(coordinatorRoutes.classMentor(row.id))}
            >
              Assign mentor
            </button>
          ) : null}
        </div>
      ),
    },
    {
      key: "capacity",
      label: "Enrollment",
      render: (row) => (
        <EnrollmentMeter
          enrolled={row.activeEnrollmentsCount}
          capacity={row.capacity}
        />
      ),
    },
    {
      key: "delivery",
      label: "Delivery",
      render: (row) => (
        <ClassDeliverySummary
          classItem={row}
          scheduleTo={coordinatorRoutes.classSchedule(row.id)}
          sessionsTo={coordinatorRoutes.classSessions(row.id)}
        />
      ),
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
        row.status === "Archived" ? (
          <span className="text-xs font-semibold text-ink-subtle">
            No actions
          </span>
        ) : (
          <ActionMenu
            label={`Actions for ${row.name}`}
            items={getClassActions(row)}
          />
        ),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="COORDINATOR"
        title="Class Management"
        description="Manage classes, mentors, capacity, and recurring schedules."
        actions={
          <Button icon={Plus} onClick={() => openForm()}>
            Create class
          </Button>
        }
      />
      <Section>
        <StatusFilterTabs
          items={classStatuses.map((item) => ({
            ...item,
            count:
              item.value === filters.status && !resource.refreshing
                ? resource.data?.totalCount
                : undefined,
          }))}
          value={filters.status}
          disabled={resource.loading}
          onChange={(status) =>
            setFilters((current) => ({
              ...current,
              status: status as ClassStatus | "",
              pageNumber: 1,
            }))
          }
        />
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line bg-white px-5 py-4 max-md:[&>*]:w-full">
          <SearchField
            value={filters.search}
            onChange={(search) =>
              setFilters((current) => ({
                ...current,
                search,
                pageNumber: 1,
              }))
            }
            placeholder="Search classes…"
          />
          <Button
            className="hidden max-md:inline-flex"
            variant="secondary"
            icon={ListFilter}
            aria-expanded={mobileFiltersOpen}
            aria-controls="class-context-filters"
            onClick={() => setMobileFiltersOpen((current) => !current)}
          >
            Filters{contextualFilterCount ? ` (${contextualFilterCount})` : ""}
          </Button>
          <div
            id="class-context-filters"
            className={`${mobileFiltersOpen ? "max-md:grid" : "max-md:hidden"} contents max-md:gap-2.5 rounded-md max-md:bg-surface-muted max-md:p-3 max-md:[&>*]:w-full`}
          >
            <select
              className={filterControlClassName}
              aria-label="Filter by program"
              value={filters.programId}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  programId: event.target.value,
                  courseId: "",
                  pageNumber: 1,
                }))
              }
            >
              <option value="">All programs</option>
              {programOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className={filterControlClassName}
              aria-label="Filter by course"
              value={filters.courseId}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  courseId: event.target.value,
                  pageNumber: 1,
                }))
              }
            >
              <option value="">All courses</option>
              {pageItems(courses.data)
                .filter(
                  (course) =>
                    !filters.programId ||
                    String(course.programId) === filters.programId,
                )
                .map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
            </select>
            <select
              className={filterControlClassName}
              aria-label="Filter by mentor"
              value={filters.mentorId}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  mentorId: event.target.value,
                  pageNumber: 1,
                }))
              }
            >
              <option value="">All mentors</option>
              {(mentors.data || []).map((mentor) => (
                <option key={mentor.id} value={mentor.id}>
                  {mentor.fullName || mentor.name}
                </option>
              ))}
            </select>
            {contextualFilterCount ? (
              <Button
                className="hidden max-md:inline-flex"
                variant="ghost"
                size="sm"
                onClick={clearContextualFilters}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
        {resource.loading ? (
          <ClassDirectorySkeleton />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            <div className="max-md:hidden">
              <DataTable
                columns={columns}
                rows={pageItems(resource.data)}
                emptyTitle="No classes found"
              />
            </div>
            <div className="hidden gap-3 px-4 py-4 max-md:grid">
              {pageItems(resource.data).length ? (
                pageItems(resource.data).map((row) => (
                  <div
                    className="relative rounded-md border border-line bg-white px-4 shadow-sm [&>article]:pr-12"
                    key={row.id}
                  >
                    {row.status !== "Archived" ? (
                      <div className="absolute right-2 top-2 z-[1]">
                        <ActionMenu
                          label={`Actions for ${row.name}`}
                          items={getClassActions(row)}
                        />
                      </div>
                    ) : null}
                    <ClassOperationalCard
                      classItem={row}
                      to={coordinatorRoutes.class(row.id)}
                      mentorTo={coordinatorRoutes.classMentor(row.id)}
                      scheduleTo={coordinatorRoutes.classSchedule(row.id)}
                    />
                  </div>
                ))
              ) : (
                <div className="py-10 text-center text-sm text-ink-muted">
                  No classes found.
                </div>
              )}
            </div>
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
        onClose={
          busy
            ? undefined
            : () =>
                closeContextualAction(
                  searchParams.has("edit") ? "edit" : "create",
                )
        }
        size="lg"
        title={editing !== "new" && editing?.id ? "Edit class" : "Create class"}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                closeContextualAction(
                  searchParams.has("edit") ? "edit" : "create",
                )
              }
            >
              Cancel
            </Button>
            <Button
              disabled={
                busy ||
                !form.courseId ||
                !form.name.trim() ||
                !Number.isInteger(Number(form.capacity)) ||
                Number(form.capacity) < 1 ||
                Number(form.capacity) > 200
              }
              onClick={submit}
            >
              {busy ? "Saving…" : "Save class"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Course" required>
            <select
              value={form.courseId}
              disabled={editing !== "new" && Boolean(editing?.id)}
              onChange={(event) =>
                setForm({ ...form, courseId: event.target.value })
              }
            >
              <option value="">Select a course</option>
              {pageItems(courses.data).map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Class name" required>
            <input
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />
          </Field>
          <Field label="Mentor">
            <select
              value={form.mentorId}
              onChange={(event) =>
                setForm({ ...form, mentorId: event.target.value })
              }
            >
              <option value="">No mentor assigned</option>
              {(mentors.data || []).map((mentor) => (
                <option key={mentor.id} value={mentor.id}>
                  {mentor.fullName || mentor.name} (
                  {mentor.assignedClassesCount ?? 0} active)
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Capacity"
            required
            hint="Enter a whole number from 1 to 200."
          >
            <input
              type="number"
              min="1"
              max="200"
              value={form.capacity}
              onChange={(event) =>
                setForm({ ...form, capacity: event.target.value })
              }
            />
          </Field>
          <Field label="Start date">
            <input
              type="date"
              value={form.startDate}
              onChange={(event) =>
                setForm({ ...form, startDate: event.target.value })
              }
            />
          </Field>
          <Field label="End date">
            <input
              type="date"
              value={form.endDate}
              onChange={(event) =>
                setForm({ ...form, endDate: event.target.value })
              }
            />
          </Field>
          {editing !== "new" && editing?.id ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({
                    ...form,
                    status: event.target.value as ClassStatus,
                  })
                }
              >
                {["Upcoming", "InProgress", "Completed"].map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
      </Modal>
      {scheduling ? (
        <ClassScheduleDialog
          open
          classId={scheduling.id}
          className={scheduling.name}
          startDate={scheduling.startDate}
          endDate={scheduling.endDate}
          scheduleSlots={scheduling.scheduleSlots}
          onClose={() => closeContextualAction("schedule")}
          onGenerated={handleSessionsGenerated}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(removing)}
        title="Archive class?"
        description="The class will no longer be active. Existing records are retained."
        confirmLabel="Archive class"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={archive}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
