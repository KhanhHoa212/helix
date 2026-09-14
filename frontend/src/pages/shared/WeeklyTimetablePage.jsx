import React, { useState } from "react";
import { Pencil, Plus, XCircle } from "lucide-react";
import {
  Button,
  ConflictNotice,
  DataTable,
  Field,
  InlineNotice,
  Modal,
  PageHeader,
  Section,
  StatusBadge,
  Toast,
} from "../../components/UI";
import ConfirmDialog from "../../components/ConfirmDialog";
import Pagination from "../../components/Pagination";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { sessionsApi } from "../../features/sessions/api/sessionsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "../../shared/hooks/useApiResource";
import { normalizeApiError } from "../../shared/api/apiError";

const blank = {
  classId: "",
  mentorId: "",
  sessionDate: "",
  startTime: "19:00",
  endTime: "20:00",
  meetingLink: "",
  notes: "",
};
export default function WeeklyTimetablePage({ role }) {
  const coordinator = role === "Coordinator";
  const [filters, setFilters] = useState({
    fromDate: "",
    toDate: "",
    status: "",
    pageNumber: 1,
    pageSize: 20,
  });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const resource = useApiResource(
    (signal) => sessionsApi.list(filters, { signal }),
    [filters.fromDate, filters.toDate, filters.status, filters.pageNumber],
  );
  const options = useApiResource(
    (signal) =>
      coordinator
        ? sessionsApi.options({ signal })
        : Promise.resolve({ classes: [], mentors: [] }),
    [coordinator],
  );
  const openForm = (session = null) => {
    setEditing(session || {});
    setForm(
      session
        ? {
            classId: session.classId,
            mentorId: session.mentorId,
            sessionDate: session.sessionDate,
            startTime: session.startTime,
            endTime: session.endTime,
            meetingLink: session.meetingLink || "",
            notes: session.notes || "",
          }
        : blank,
    );
    setFeedback(null);
  };
  const submit = async () => {
    if (busy || !form.classId || !form.mentorId || !form.sessionDate) return;
    setBusy(true);
    try {
      const input = {
        ...form,
        classId: Number(form.classId),
        mentorId: Number(form.mentorId),
        meetingLink: form.meetingLink || null,
        notes: form.notes || null,
      };
      if (editing?.id)
        await sessionsApi.updateSchedule(editing.id, {
          mentorId: input.mentorId,
          sessionDate: input.sessionDate,
          startTime: input.startTime,
          endTime: input.endTime,
          meetingLink: input.meetingLink,
          expectedUpdatedAt: editing.updatedAt,
        });
      else await sessionsApi.create(input);
      setEditing(null);
      setFeedback({
        tone: "success",
        text: editing?.id ? "Session updated." : "Session created.",
      });
      resource.reload();
    } catch (error) {
      const normalized = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: normalized.message,
        conflict: normalized.status === 409,
      });
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!cancelling || busy) return;
    setBusy(true);
    try {
      await sessionsApi.cancel(cancelling.id, cancelling.updatedAt);
      setCancelling(null);
      setFeedback({ tone: "success", text: "Session cancelled." });
      resource.reload();
    } catch (error) {
      const normalized = normalizeApiError(error);
      setFeedback({
        tone: "danger",
        text: normalized.message,
        conflict: normalized.status === 409,
      });
    } finally {
      setBusy(false);
    }
  };
  const rows = pageItems(resource.data);
  const columns = [
    { key: "sessionDate", label: "Date" },
    { key: "className", label: "Class" },
    { key: "mentorName", label: "Mentor" },
    {
      key: "time",
      label: "Time",
      render: (row) => `${row.startTime} – ${row.endTime}`,
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "meetingLink",
      label: "Meeting",
      render: (row) =>
        row.meetingLink ? (
          <a href={row.meetingLink} target="_blank" rel="noreferrer">
            Open meeting
          </a>
        ) : (
          "Not provided"
        ),
    },
  ];
  if (coordinator)
    columns.push({
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="inline-actions">
          <Button
            size="sm"
            variant="ghost"
            icon={Pencil}
            onClick={() => openForm(row)}
          >
            Reschedule
          </Button>
          {row.status === "Upcoming" ? (
            <Button
              size="sm"
              variant="ghost"
              icon={XCircle}
              onClick={() => setCancelling(row)}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      ),
    });
  return (
    <>
      <PageHeader
        eyebrow={`${role.toUpperCase()} · SESSIONS`}
        title={coordinator ? "Session Management" : "Weekly schedule"}
        description={
          coordinator
            ? "Create and manage concrete learning sessions."
            : "Sessions are grouped from the live session schedule."
        }
        actions={
          coordinator ? (
            <Button icon={Plus} onClick={() => openForm()}>
              Create session
            </Button>
          ) : null
        }
      />
      <Section>
        <div className="toolbar">
          <Field label="From">
            <input
              type="date"
              value={filters.fromDate}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  fromDate: event.target.value,
                  pageNumber: 1,
                }))
              }
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={filters.toDate}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  toDate: event.target.value,
                  pageNumber: 1,
                }))
              }
            />
          </Field>
          <select
            aria-label="Filter sessions by status"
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
            <option>Upcoming</option>
            <option>Done</option>
            <option>Cancelled</option>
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
              rows={rows}
              pageSize={1000}
              emptyTitle="No sessions found"
              emptyText="No sessions match the current date range and status."
            />
            <Pagination
              page={filters.pageNumber}
              totalPages={pageCount(resource.data)}
              onChange={(pageNumber) =>
                setFilters((current) => ({ ...current, pageNumber }))
              }
            />
          </>
        )}
      </Section>
      <Modal
        open={Boolean(editing)}
        onClose={busy ? undefined : () => setEditing(null)}
        title={editing?.id ? "Reschedule session" : "Create session"}
        description="Class and mentor are selected separately from server-provided options."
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
                busy || !form.classId || !form.mentorId || !form.sessionDate
              }
              onClick={submit}
            >
              {busy
                ? "Saving…"
                : editing?.id
                  ? "Save schedule"
                  : "Create session"}
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="Class" required>
            <select
              value={form.classId}
              disabled={Boolean(editing?.id)}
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
          <Field label="Mentor" required>
            <select
              value={form.mentorId}
              onChange={(event) =>
                setForm({ ...form, mentorId: event.target.value })
              }
            >
              <option value="">Select a mentor</option>
              {(options.data?.mentors || []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date" required>
            <input
              type="date"
              value={form.sessionDate}
              onChange={(event) =>
                setForm({ ...form, sessionDate: event.target.value })
              }
            />
          </Field>
          <Field label="Start time" required>
            <input
              type="time"
              value={form.startTime}
              onChange={(event) =>
                setForm({ ...form, startTime: event.target.value })
              }
            />
          </Field>
          <Field label="End time" required>
            <input
              type="time"
              value={form.endTime}
              onChange={(event) =>
                setForm({ ...form, endTime: event.target.value })
              }
            />
          </Field>
          <Field label="Meeting link">
            <input
              type="url"
              value={form.meetingLink}
              onChange={(event) =>
                setForm({ ...form, meetingLink: event.target.value })
              }
            />
          </Field>
          {!editing?.id ? (
            <Field label="Notes">
              <textarea
                value={form.notes}
                onChange={(event) =>
                  setForm({ ...form, notes: event.target.value })
                }
              />
            </Field>
          ) : null}
          {feedback?.tone === "danger" ? (
            <div className="form-grid__full">
              <InlineNotice
                tone="danger"
                title={feedback.conflict ? "Session changed" : "Unable to save"}
              >
                {feedback.text}
              </InlineNotice>
            </div>
          ) : null}
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(cancelling)}
        title="Cancel session?"
        description="The session will remain in history with a cancelled status."
        confirmLabel="Cancel session"
        busy={busy}
        onCancel={() => setCancelling(null)}
        onConfirm={cancel}
      />
      {feedback?.conflict ? (
        <ConflictNotice
          message={feedback.text}
          onReload={() => {
            resource.reload();
            setFeedback(null);
          }}
        />
      ) : null}
      {feedback && !feedback.conflict ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
