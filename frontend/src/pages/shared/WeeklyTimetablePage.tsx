import React, { useMemo, useState, type CSSProperties } from "react";
import { Plus } from "lucide-react";
import { Button, Field, Modal, Toast } from "../../components/UI";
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

type PortalRole = "Admin" | "Coordinator" | "Mentor" | "Student";
type SessionStatus = "Upcoming" | "Done" | "Cancelled";

interface SessionDto {
  id: number;
  classId: number;
  className: string;
  mentorId: number;
  mentorName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  status: SessionStatus;
  meetingLink?: string | null;
  notes?: string | null;
  updatedAt: string;
}

interface SessionForm {
  classId: string;
  mentorId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink: string;
  notes: string;
}

interface SessionOption {
  id: number;
  name: string;
}

interface SessionOptions {
  classes: SessionOption[];
  mentors: SessionOption[];
}

interface Feedback {
  tone: "success" | "danger";
  text: string;
}

interface CalendarDay {
  key: string;
  short: string;
  long: string;
  date: Date;
  isoDate: string;
  label: string;
}

const slotStarts = [
  "07:00",
  "08:30",
  "10:30",
  "12:30",
  "16:00",
  "17:30",
  "19:00",
  "20:30",
  "21:30",
  "22:30",
];
const slotEnds = [
  "08:15",
  "10:00",
  "12:00",
  "14:45",
  "17:15",
  "19:00",
  "20:30",
  "21:30",
  "22:30",
  "23:30",
];
const dayNames = [
  ["MON", "Monday"],
  ["TUE", "Tuesday"],
  ["WED", "Wednesday"],
  ["THU", "Thursday"],
  ["FRI", "Friday"],
  ["SAT", "Saturday"],
  ["SUN", "Sunday"],
] as const;
const roleContent: Record<PortalRole, { title: string }> = {
  Student: { title: "Your weekly learning activities" },
  Mentor: { title: "Your weekly teaching activities" },
  Coordinator: { title: "Weekly schedule management" },
  Admin: { title: "School-wide weekly timetable" },
};

function localDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function mondayOf(value: Date): Date {
  const result = new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
  );
  const offset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - offset);
  return result;
}

function addDays(value: Date, amount: number): Date {
  const result = new Date(value);
  result.setDate(result.getDate() + amount);
  return result;
}

function weeksInYear(year: number): Date[] {
  const first = mondayOf(new Date(year, 0, 1));
  return Array.from({ length: 53 }, (_, index) => addDays(first, index * 7));
}

function initialCalendar(): { year: number; weekIndex: number } {
  const today = new Date();
  const year = today.getFullYear();
  const monday = localDate(mondayOf(today));
  const weekIndex = Math.max(
    0,
    weeksInYear(year).findIndex((week) => localDate(week) === monday),
  );
  return { year, weekIndex };
}

function displayDate(value: Date): string {
  return `${String(value.getDate()).padStart(2, "0")}/${String(value.getMonth() + 1).padStart(2, "0")}`;
}

function timeMinutes(value: string): number {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function slotFor(startTime: string): number {
  const target = timeMinutes(startTime);
  return slotStarts.reduce(
    (closest, value, index) =>
      Math.abs(timeMinutes(value) - target) <
      Math.abs(timeMinutes(slotStarts[closest]) - target)
        ? index
        : closest,
    0,
  );
}

function blankForm(day?: CalendarDay, slot = 0): SessionForm {
  return {
    classId: "",
    mentorId: "",
    sessionDate: day?.isoDate || "",
    startTime: slotStarts[slot],
    endTime: slotEnds[slot],
    meetingLink: "",
    notes: "",
  };
}

function CalendarGlyph() {
  return (
    <svg
      className="timetable-glyph timetable-glyph--calendar"
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="weekly-calendar-blue" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#119fea" />
          <stop offset="1" stopColor="#0758d0" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="8"
        fill="url(#weekly-calendar-blue)"
      />
      <rect
        x="11"
        y="13"
        width="26"
        height="24"
        rx="3"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
      />
      <path
        d="M11 20h26M17 10v6m14-6v6"
        stroke="#fff"
        strokeLinecap="round"
        strokeWidth="2.4"
      />
      <path
        d="M17 25h3m4 0h3m4 0h1M17 30h3m4 0h3m4 0h1"
        stroke="#a9eaff"
        strokeLinecap="round"
        strokeWidth="2.7"
      />
    </svg>
  );
}

function SessionCard({
  session,
  role,
  onEdit,
}: {
  session: SessionDto;
  role: PortalRole;
  onEdit: (session: SessionDto) => void;
}) {
  const state =
    session.status === "Done"
      ? "completed"
      : session.status === "Cancelled"
        ? "absent"
        : "upcoming";
  const editable = role === "Coordinator";
  const statusLabel =
    session.status === "Done"
      ? "Completed"
      : session.status === "Cancelled"
        ? "Cancelled"
        : "Upcoming";
  const edit = () => editable && onEdit(session);
  return (
    <div className="timetable-session-wrap">
      <article
        className={`timetable-session timetable-session--${state} ${editable ? "is-editable" : ""}`}
        aria-label={`${session.className}, ${session.sessionDate}, ${session.startTime} to ${session.endTime}${editable ? ", open to edit" : ""}`}
        role={editable ? "button" : undefined}
        tabIndex={editable ? 0 : undefined}
        onClick={edit}
        onKeyDown={(event) => {
          if (editable && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            edit();
          }
        }}
      >
        <header>
          <strong>{session.className}</strong>
          {session.meetingLink ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[7px] font-extrabold leading-none whitespace-nowrap text-emerald-700">
              <i
                className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_0_2px_rgba(16,185,129,0.14)]"
                aria-hidden="true"
              />
              Online
            </span>
          ) : null}
        </header>
        <h3>{session.notes || "Learning session"}</h3>
        <p>
          with <b>{session.mentorName}</b>
        </p>
        <footer>
          <span>{statusLabel}</span>
          <time>{`${session.startTime} - ${session.endTime}`}</time>
        </footer>
      </article>
    </div>
  );
}

export default function WeeklyTimetablePage({ role }: { role: PortalRole }) {
  const coordinator = role === "Coordinator";
  const [calendar, setCalendar] = useState(initialCalendar);
  const [pageNumber, setPageNumber] = useState(1);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SessionDto | null>(null);
  const [form, setForm] = useState<SessionForm>(() => blankForm());
  const [cancelling, setCancelling] = useState<SessionDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const weeks = useMemo(() => weeksInYear(calendar.year), [calendar.year]);
  const weekStart = weeks[calendar.weekIndex] || weeks[0];
  const days = useMemo<CalendarDay[]>(
    () =>
      dayNames.map(([short, long], index) => {
        const date = addDays(weekStart, index);
        return {
          key: localDate(date),
          short,
          long,
          date,
          isoDate: localDate(date),
          label: displayDate(date),
        };
      }),
    [weekStart],
  );
  const fromDate = days[0].isoDate;
  const toDate = days[6].isoDate;
  const resource = useApiResource(
    (signal: AbortSignal) =>
      sessionsApi.list(
        { fromDate, toDate, pageNumber, pageSize: 100 },
        { signal },
      ),
    [fromDate, toDate, pageNumber],
  );
  const options = useApiResource(
    (signal: AbortSignal) =>
      coordinator
        ? sessionsApi.options({ signal })
        : Promise.resolve({ classes: [], mentors: [] }),
    [coordinator],
  );
  const sessions = (pageItems(resource.data) as SessionDto[]).filter(
    (session) => session.status !== "Cancelled",
  );
  const sessionOptions = (options.data || {
    classes: [],
    mentors: [],
  }) as SessionOptions;

  const selectYear = (year: number) => {
    const today = new Date();
    const nextWeeks = weeksInYear(year);
    const currentMonday = localDate(mondayOf(today));
    const currentIndex = nextWeeks.findIndex(
      (week) => localDate(week) === currentMonday,
    );
    setCalendar({
      year,
      weekIndex:
        year === today.getFullYear() && currentIndex >= 0 ? currentIndex : 0,
    });
    setPageNumber(1);
  };

  const selectWeek = (weekIndex: number) => {
    setCalendar((current) => ({ ...current, weekIndex }));
    setPageNumber(1);
  };

  const openCreate = (day = days[0], slot = 0) => {
    setEditing(null);
    setForm(blankForm(day, slot));
    setFeedback(null);
    setOpen(true);
  };

  const openEdit = (session: SessionDto) => {
    setEditing(session);
    setForm({
      classId: String(session.classId),
      mentorId: String(session.mentorId),
      sessionDate: session.sessionDate,
      startTime: session.startTime,
      endTime: session.endTime,
      meetingLink: session.meetingLink || "",
      notes: session.notes || "",
    });
    setFeedback(null);
    setOpen(true);
  };

  const submit = async () => {
    if (
      busy ||
      !form.classId ||
      !form.mentorId ||
      !form.sessionDate ||
      !form.startTime ||
      !form.endTime
    )
      return;
    setBusy(true);
    try {
      const input = {
        classId: Number(form.classId),
        mentorId: Number(form.mentorId),
        sessionDate: form.sessionDate,
        startTime: form.startTime,
        endTime: form.endTime,
        meetingLink: form.meetingLink || null,
        notes: form.notes || null,
      };
      if (editing)
        await sessionsApi.updateSchedule(editing.id, {
          mentorId: input.mentorId,
          sessionDate: input.sessionDate,
          startTime: input.startTime,
          endTime: input.endTime,
          meetingLink: input.meetingLink,
          expectedUpdatedAt: editing.updatedAt,
        });
      else await sessionsApi.create(input);
      setOpen(false);
      setFeedback({
        tone: "success",
        text: editing ? "Session updated." : "Session created.",
      });
      resource.reload();
    } catch (error) {
      setFeedback({
        tone: "danger",
        text: normalizeApiError(error).message,
      });
    } finally {
      setBusy(false);
    }
  };

  const cancelSession = async () => {
    if (!cancelling || busy) return;
    setBusy(true);
    try {
      await sessionsApi.cancel(cancelling.id, cancelling.updatedAt);
      setCancelling(null);
      setFeedback({ tone: "success", text: "Session cancelled." });
      resource.reload();
    } catch (error) {
      setFeedback({
        tone: "danger",
        text: normalizeApiError(error).message,
      });
    } finally {
      setBusy(false);
    }
  };

  const years = Array.from(
    { length: 4 },
    (_, index) => new Date().getFullYear() - 1 + index,
  );
  return (
    <div className={`weekly-timetable weekly-timetable--${role.toLowerCase()}`}>
      <header className="weekly-timetable__hero">
        <CalendarGlyph />
        <div>
          <h1>{roleContent[role].title}</h1>
          <div className="weekly-timetable__notes">
            <p>
              <b>i</b>
              <strong>Note:</strong> These activities do not include
              extracurricular activities.
            </p>
            <p>
              <b>i</b>
              <strong>Scope:</strong> The timetable includes official sessions
              for the selected week.
            </p>
          </div>
        </div>
      </header>

      <section className="timetable-toolbar" aria-label="Timetable filters">
        <label>
          <span>YEAR</span>
          <select
            aria-label="Academic year"
            value={calendar.year}
            onChange={(event) => selectYear(Number(event.target.value))}
          >
            {years.map((year) => (
              <option value={year} key={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>WEEK</span>
          <select
            aria-label="Week"
            value={calendar.weekIndex}
            onChange={(event) => selectWeek(Number(event.target.value))}
          >
            {weeks.map((week, index) => (
              <option value={index} key={localDate(week)}>
                {displayDate(week)} To {displayDate(addDays(week, 6))}
              </option>
            ))}
          </select>
        </label>
        {coordinator ? (
          <Button icon={Plus} onClick={() => openCreate()}>
            Create session
          </Button>
        ) : null}
      </section>

      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          <div className="timetable-scroll">
            <section
              className="timetable-grid timetable-grid--ten"
              aria-label={roleContent[role].title}
            >
              <div className="timetable-grid__corner">
                <span>SLOT / WEEK</span>
              </div>
              {days.map((day) => (
                <div className="timetable-grid__day" key={day.key}>
                  <strong>{day.short}</strong>
                  <span>{day.label}</span>
                </div>
              ))}
              {slotStarts.map((start, slotIndex) => {
                const slotSessions = sessions.filter(
                  (session) => slotFor(session.startTime) === slotIndex,
                );
                const largestCell = Math.max(
                  1,
                  ...days.map(
                    (day) =>
                      slotSessions.filter(
                        (session) => session.sessionDate === day.isoDate,
                      ).length,
                  ),
                );
                const rowHeight = slotSessions.length
                  ? Math.max(92, largestCell * 92)
                  : 28;
                const rowStyle = {
                  "--timetable-row-height": `${rowHeight}px`,
                } as CSSProperties;
                return (
                  <React.Fragment key={start}>
                    <div
                      className={`timetable-grid__slot ${slotSessions.length ? "has-session" : ""}`}
                      style={rowStyle}
                    >
                      <strong>Slot {slotIndex + 1}</strong>
                    </div>
                    {days.map((day) => {
                      const cellSessions = slotSessions.filter(
                        (session) => session.sessionDate === day.isoDate,
                      );
                      return (
                        <div
                          className={`timetable-grid__cell ${cellSessions.length ? "has-session" : ""}`}
                          style={rowStyle}
                          key={`${day.key}-${start}`}
                        >
                          {cellSessions.length ? (
                            <div className="grid w-full gap-1">
                              {cellSessions.map((session) => (
                                <SessionCard
                                  session={session}
                                  role={role}
                                  onEdit={openEdit}
                                  key={session.id}
                                />
                              ))}
                            </div>
                          ) : coordinator ? (
                            <button
                              type="button"
                              className="timetable-grid__add"
                              onClick={() => openCreate(day, slotIndex)}
                              aria-label={`Create session on ${day.long}, slot ${slotIndex + 1}`}
                            >
                              <Plus size={15} />
                            </button>
                          ) : (
                            <span>-</span>
                          )}
                        </div>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </section>
          </div>

          <section
            className="timetable-mobile"
            aria-label={`${roleContent[role].title} mobile view`}
          >
            {days.map((day) => {
              const daySessions = sessions
                .filter((session) => session.sessionDate === day.isoDate)
                .sort((left, right) =>
                  left.startTime.localeCompare(right.startTime),
                );
              return (
                <article className="timetable-mobile__day" key={day.key}>
                  <header>
                    <span>
                      <strong>{day.long}</strong>
                      <small>{day.label}</small>
                    </span>
                    {coordinator ? (
                      <button type="button" onClick={() => openCreate(day, 0)}>
                        <Plus size={14} /> Add session
                      </button>
                    ) : null}
                  </header>
                  <div>
                    {daySessions.length ? (
                      daySessions.map((session) => (
                        <SessionCard
                          session={session}
                          role={role}
                          onEdit={openEdit}
                          key={session.id}
                        />
                      ))
                    ) : (
                      <p>No sessions scheduled</p>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          <footer className="timetable-legend">
            <span>
              <i className="is-attended" /> <b>(completed):</b> Session
              completed successfully
            </span>
            <span>
              <i className="is-upcoming" /> <b>(upcoming):</b> Session has not
              taken place yet
            </span>
            <span>
              <i className="is-empty" /> <b>(-):</b> No schedule data available
            </span>
          </footer>
          <Pagination
            page={pageNumber}
            totalPages={pageCount(resource.data)}
            onChange={setPageNumber}
            disabled={resource.refreshing}
          />
        </>
      )}

      <Modal
        open={open}
        onClose={busy ? undefined : () => setOpen(false)}
        title={editing ? "Edit session" : "Create session"}
        description="Configure the timetable information for this learning slot."
        footer={
          <>
            {editing ? (
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setCancelling(editing);
                  setOpen(false);
                }}
              >
                Cancel session
              </Button>
            ) : null}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            <Button
              disabled={
                busy || !form.classId || !form.mentorId || !form.sessionDate
              }
              onClick={submit}
            >
              {busy ? "Saving..." : editing ? "Save changes" : "Create session"}
            </Button>
          </>
        }
      >
        <div className="form-grid timetable-session-form">
          <Field label="Class" required>
            <select
              value={form.classId}
              disabled={Boolean(editing)}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setForm((current) => ({
                  ...current,
                  classId: event.target.value,
                }))
              }
            >
              <option value="">Select class</option>
              {sessionOptions.classes.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Mentor" required>
            <select
              value={form.mentorId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setForm((current) => ({
                  ...current,
                  mentorId: event.target.value,
                }))
              }
            >
              <option value="">Select mentor</option>
              {sessionOptions.mentors.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date" required>
            <input
              type="date"
              value={form.sessionDate}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setForm((current) => ({
                  ...current,
                  sessionDate: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="Start time" required>
            <input
              type="time"
              value={form.startTime}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setForm((current) => ({
                  ...current,
                  startTime: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="End time" required>
            <input
              type="time"
              value={form.endTime}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setForm((current) => ({
                  ...current,
                  endTime: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="Meeting URL">
            <input
              type="url"
              value={form.meetingLink}
              placeholder="https://meet.google.com/..."
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setForm((current) => ({
                  ...current,
                  meetingLink: event.target.value,
                }))
              }
            />
          </Field>
          {!editing ? (
            <Field label="Notes">
              <textarea
                value={form.notes}
                onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setForm((current) => ({
                    ...current,
                    notes: event.target.value,
                  }))
                }
              />
            </Field>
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
        onConfirm={cancelSession}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </div>
  );
}
