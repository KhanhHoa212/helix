import React, { useState } from "react";
import { CalendarPlus, Pencil, Plus, Trash2 } from "lucide-react";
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
} from "../../components/UI";
import ConfirmDialog from "../../components/ConfirmDialog";
import Pagination from "../../components/Pagination";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { classesApi } from "../../features/coordinator/api/classesApi";
import { coursesApi } from "../../features/coordinator/api/coursesApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "../../shared/hooks/useApiResource";
import { normalizeApiError } from "../../shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "../../shared/constants/pagination";

const blank = {
  courseId: "",
  name: "",
  capacity: 30,
  startDate: "",
  endDate: "",
  schedulePattern: "",
  mentorId: "",
  status: "Upcoming",
  scheduleSlots: [],
};
const blankSchedule = {
  startDate: "",
  endDate: "",
  daysOfWeek: ["Monday"],
  startTime: "19:00",
  endTime: "20:00",
  meetingLink: "",
  notes: "",
};
export default function ClassesPage() {
  const [filters, setFilters] = useState({
    search: "",
    status: "",
    pageNumber: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [removing, setRemoving] = useState(null);
  const [scheduling, setScheduling] = useState(null);
  const [schedule, setSchedule] = useState(blankSchedule);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const resource = useApiResource(
    (signal) => classesApi.list(filters, { signal }),
    [filters.search, filters.status, filters.pageNumber, filters.pageSize],
  );
  const courses = useApiResource(
    (signal) =>
      coursesApi.list(
        { status: "Active", pageNumber: 1, pageSize: 100 },
        { signal },
      ),
    [],
  );
  const mentors = useApiResource(
    (signal) => classesApi.availableMentors({ signal }),
    [],
  );
  const openForm = (item = null) => {
    setEditing(item || {});
    setForm(
      item
        ? {
            ...blank,
            ...item,
            courseId: item.courseId || "",
            mentorId: item.mentorId || "",
            startDate: item.startDate || "",
            endDate: item.endDate || "",
          }
        : blank,
    );
    setFeedback(null);
  };
  const submit = async () => {
    if (busy || !form.courseId || !form.name.trim()) return;
    setBusy(true);
    try {
      const input = {
        ...form,
        courseId: Number(form.courseId),
        mentorId: form.mentorId ? Number(form.mentorId) : null,
        capacity: Number(form.capacity),
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        schedulePattern: form.schedulePattern || null,
        scheduleSlots: form.scheduleSlots?.length ? form.scheduleSlots : null,
      };
      if (editing?.id) await classesApi.update(editing.id, input);
      else await classesApi.create(input);
      setEditing(null);
      setFeedback({
        tone: "success",
        text: editing?.id ? "Class updated." : "Class created.",
      });
      resource.reload();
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
      resource.reload();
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
      await classesApi.generateSessions(scheduling.id, {
        ...schedule,
        meetingLink: schedule.meetingLink || null,
        notes: schedule.notes || null,
      });
      setScheduling(null);
      setFeedback({
        tone: "success",
        text: "Sessions generated from the recurring class schedule.",
      });
      resource.reload();
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  const toggleDay = (day) =>
    setSchedule((current) => ({
      ...current,
      daysOfWeek: current.daysOfWeek.includes(day)
        ? current.daysOfWeek.filter((value) => value !== day)
        : [...current.daysOfWeek, day],
    }));
  const columns = [
    {
      key: "name",
      label: "Class",
      render: (row) => (
        <div className="cell-primary">
          <strong>{row.name}</strong>
          <small>{row.courseName}</small>
        </div>
      ),
    },
    {
      key: "mentorName",
      label: "Mentor",
      render: (row) => row.mentorName || "Not assigned",
    },
    {
      key: "capacity",
      label: "Enrollment",
      render: (row) => `${row.activeEnrollmentsCount}/${row.capacity}`,
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="inline-actions">
          <Button
            size="sm"
            variant="ghost"
            icon={CalendarPlus}
            onClick={() => {
              setScheduling(row);
              setSchedule({
                ...blankSchedule,
                startDate: row.startDate || "",
                endDate: row.endDate || "",
              });
            }}
          >
            Schedule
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
        title="Class management"
        description="Manage classes, mentors, capacity, and recurring schedules."
        actions={
          <Button icon={Plus} onClick={() => openForm()}>
            Create class
          </Button>
        }
      />
      <Section>
        <div className="toolbar">
          <SearchField
            value={filters.search}
            onChange={(search) =>
              setFilters((current) => ({ ...current, search, pageNumber: 1 }))
            }
            placeholder="Search classes…"
          />
          <select
            aria-label="Filter by status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                status: event.target.value,
                pageNumber: 1,
              }))
            }
          >
            <option value="">All statuses</option>
            {["Upcoming", "InProgress", "Completed", "Archived"].map(
              (status) => (
                <option key={status}>{status}</option>
              ),
            )}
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
        open={Boolean(editing)}
        onClose={busy ? undefined : () => setEditing(null)}
        size="lg"
        title={editing?.id ? "Edit class" : "Create class"}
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
              disabled={busy || !form.courseId || !form.name.trim()}
              onClick={submit}
            >
              {busy ? "Saving…" : "Save class"}
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="Course" required>
            <select
              value={form.courseId}
              disabled={Boolean(editing?.id)}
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
          {editing?.id ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value })
                }
              >
                {["Upcoming", "InProgress", "Completed", "Archived"].map(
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
        onClose={busy ? undefined : () => setScheduling(null)}
        size="lg"
        title="Configure recurring class schedule"
        description="Generate concrete sessions for this class. This does not create a separate scheduling system."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setScheduling(null)}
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
        <div className="weekday-picker">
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
              className={schedule.daysOfWeek.includes(day) ? "is-active" : ""}
              aria-pressed={schedule.daysOfWeek.includes(day)}
              onClick={() => toggleDay(day)}
            >
              {day.slice(0, 3)}
            </button>
          ))}
        </div>
        <div className="form-grid">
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
