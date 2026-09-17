import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Pencil, Plus, Trash2 } from "lucide-react";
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
import ActionMenu from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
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
  EnrollmentMeter,
  MentorIdentity,
  ScheduleSummary,
} from "@/features/coordinator/components/ClassDirectoryCells";
import type {
  ClassInput,
  ClassRecord,
  ClassScheduleSlot,
  ClassStatus,
  RecurringScheduleInput,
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
interface ScheduleForm {
  startDate: string;
  endDate: string;
  daysOfWeek: string[];
  startTime: string;
  endTime: string;
  meetingLink: string;
  notes: string;
}
const blankSchedule: ScheduleForm = {
  startDate: "",
  endDate: "",
  daysOfWeek: ["Monday"],
  startTime: "19:00",
  endTime: "20:00",
  meetingLink: "",
  notes: "",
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
    pageSize: Math.max(1, Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE),
  });
  const [editing, setEditing] = useState<ClassRecord | "new" | null>(null);
  const [form, setForm] = useState<ClassForm>({ ...blank, courseId: initialCourseId });
  const [removing, setRemoving] = useState<ClassRecord | null>(null);
  const [scheduling, setScheduling] = useState<ClassRecord | null>(null);
  const [schedule, setSchedule] = useState<ScheduleForm>(blankSchedule);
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
    { queryKey: coordinatorQueryKeys.classes.list([filters.search, filters.status, filters.programId, filters.courseId, filters.mentorId, filters.pageNumber, filters.pageSize]) },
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
    const create = searchParams.get("create") === "1";
    const editId = Number(searchParams.get("edit"));
    const scheduleId = Number(searchParams.get("schedule"));
    if (create && editing === null) {
      setEditing("new");
      setForm({ ...blank, courseId: initialCourseId });
      return;
    }
    const targetId = editId > 0 ? editId : scheduleId > 0 ? scheduleId : 0;
    if (!targetId) return;
    let active = true;
    void classesApi.get(targetId).then((detail) => {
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
        sessionsCount: detail.sessions.length,
        createdAt: detail.createdAt,
        updatedAt: detail.updatedAt,
        scheduleSlots: detail.scheduleSlots,
      };
      if (editId > 0) openForm(item);
      if (scheduleId > 0) {
        setScheduling(item);
        setSchedule({
          ...blankSchedule,
          startDate: item.startDate || "",
          endDate: item.endDate || "",
        });
      }
    }).catch((error) => {
      if (active) setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    });
    return () => { active = false; };
    // Query parameters intentionally drive a one-time contextual action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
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
  const openForm = (item?: ClassRecord) => {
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
  };
  const submit = async () => {
    if (busy || !form.courseId || !form.name.trim()) return;
    setBusy(true);
    try {
      const created = editing === "new";
      const input: ClassInput = {
        ...form,
        courseId: Number(form.courseId),
        mentorId: form.mentorId ? Number(form.mentorId) : null,
        capacity: Number(form.capacity),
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
        queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.classes.all }),
        queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.courses.all }),
      ]);
      const returnTo = searchParams.get("returnTo");
      if (returnTo?.startsWith("/coordinator/") && (created || searchParams.has("edit"))) {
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
      await queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.classes.all });
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const generate = async () => {
    if (!scheduling || busy) return;
    setBusy(true);
    try {
      const input: RecurringScheduleInput = {
        ...schedule,
        meetingLink: schedule.meetingLink || null,
        notes: schedule.notes || null,
      };
      await classesApi.generateSessions(scheduling.id, input);
      setScheduling(null);
      clearActionParam("schedule");
      setFeedback({
        tone: "success",
        text: "Sessions generated from the recurring class schedule.",
      });
      await queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.classes.all });
      const returnTo = searchParams.get("returnTo");
      if (returnTo?.startsWith("/coordinator/")) navigate(returnTo);
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const toggleDay = (day: string) =>
    setSchedule((current) => ({
      ...current,
      daysOfWeek: current.daysOfWeek.includes(day)
        ? current.daysOfWeek.filter((value) => value !== day)
        : [...current.daysOfWeek, day],
    }));
  const columns: DataTableColumn<ClassRecord>[] = [
    {
      key: "name",
      label: "Class",
      render: (row) => (
        <ClassIdentity
          name={row.name}
          courseName={row.courseName}
          to={coordinatorRoutes.class(row.id)}
        />
      ),
    },
    {
      key: "mentorName",
      label: "Mentor",
      render: (row) => <MentorIdentity name={row.mentorName} />,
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
      key: "schedulePattern",
      label: "Weekly schedule",
      render: (row) => (
        <ScheduleSummary
          pattern={row.schedulePattern}
          slots={row.scheduleSlots}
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
      render: (row) => row.status === "Archived" ? (
        <span className="text-xs font-semibold text-ink-subtle">No actions</span>
      ) : (
        <ActionMenu
          label={`Actions for ${row.name}`}
          items={[
            ...(row.status === "Upcoming" || row.status === "InProgress"
              ? [{
                  label: "Configure schedule",
                  icon: CalendarPlus,
                  onSelect: () => {
                    setScheduling(row);
                    setSchedule({
                      ...blankSchedule,
                      startDate: row.startDate || "",
                      endDate: row.endDate || "",
                    });
                  },
                }]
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
          ]}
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
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line bg-white px-5 py-4 max-sm:[&>*]:w-full">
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
              .filter((course) => !filters.programId || String(course.programId) === filters.programId)
              .map((course) => (
                <option key={course.id} value={course.id}>{course.name}</option>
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
              emptyTitle="No classes found"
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
        onClose={busy ? undefined : () => closeContextualAction(searchParams.has("edit") ? "edit" : "create")}
        size="lg"
        title={editing !== "new" && editing?.id ? "Edit class" : "Create class"}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => closeContextualAction(searchParams.has("edit") ? "edit" : "create")}
            >
              Cancel
            </Button>
            <Button
              disabled={busy || !form.courseId || !form.name.trim()}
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
          <Field label="Capacity" required>
            <input
              type="number"
              min="1"
              max="32767"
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
                {["Upcoming", "InProgress", "Completed"].map(
                  (status) => (
                    <option key={status}>{status}</option>
                  ),
                )}
              </select>
            </Field>
          ) : null}
        </div>
      </Modal>
      <Modal
        open={Boolean(scheduling)}
        onClose={busy ? undefined : () => closeContextualAction("schedule")}
        size="lg"
        title="Configure recurring class schedule"
        description="Generate concrete sessions for this class. This does not create a separate scheduling system."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => closeContextualAction("schedule")}
            >
              Cancel
            </Button>
            <Button
              disabled={
                busy ||
                !schedule.startDate ||
                !schedule.endDate ||
                !schedule.daysOfWeek.length
              }
              onClick={generate}
            >
              {busy ? "Generating…" : "Generate sessions"}
            </Button>
          </>
        }
      >
        <div className="mb-5 grid grid-cols-7 gap-2 max-sm:grid-cols-4">
          {[
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ].map((day) => (
            <button
              type="button"
              key={day}
              className={`min-h-10 rounded border px-2 text-xs font-bold ${schedule.daysOfWeek.includes(day) ? "border-brand-700 bg-brand-700 text-white" : "border-line bg-white text-ink-muted hover:bg-brand-50"}`}
              aria-pressed={schedule.daysOfWeek.includes(day)}
              onClick={() => toggleDay(day)}
            >
              {day.slice(0, 3)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Start date" required>
            <input
              type="date"
              value={schedule.startDate}
              onChange={(event) =>
                setSchedule({ ...schedule, startDate: event.target.value })
              }
            />
          </Field>
          <Field label="End date" required>
            <input
              type="date"
              value={schedule.endDate}
              onChange={(event) =>
                setSchedule({ ...schedule, endDate: event.target.value })
              }
            />
          </Field>
          <Field label="Start time" required>
            <input
              type="time"
              value={schedule.startTime}
              onChange={(event) =>
                setSchedule({ ...schedule, startTime: event.target.value })
              }
            />
          </Field>
          <Field label="End time" required>
            <input
              type="time"
              value={schedule.endTime}
              onChange={(event) =>
                setSchedule({ ...schedule, endTime: event.target.value })
              }
            />
          </Field>
          <Field label="Meeting link">
            <input
              type="url"
              value={schedule.meetingLink}
              onChange={(event) =>
                setSchedule({ ...schedule, meetingLink: event.target.value })
              }
            />
          </Field>
          <Field label="Notes">
            <textarea
              value={schedule.notes}
              onChange={(event) =>
                setSchedule({ ...schedule, notes: event.target.value })
              }
            />
          </Field>
        </div>
      </Modal>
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
