import React, { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ArrowLeft, Clock, List, Plus, Video, X } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Field, InlineNotice, Modal, Toast } from "@/components/ui";
import Breadcrumbs, {
  type BreadcrumbItem,
} from "@/components/common/Breadcrumbs";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session, SessionOptions } from "@/features/sessions/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useQueryClient } from "@tanstack/react-query";
import { normalizeApiError } from "@/shared/api/apiError";

type PortalRole = "Admin" | "Coordinator" | "Mentor" | "Student";

interface SessionForm {
  classId: string;
  mentorId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink: string;
  notes: string;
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

function calendarFromWeek(value: string | null): {
  year: number;
  weekIndex: number;
} {
  if (!value) return initialCalendar();
  const selected = new Date(`${value}T00:00:00`);
  if (Number.isNaN(selected.getTime())) return initialCalendar();
  const year = selected.getFullYear();
  const monday = localDate(mondayOf(selected));
  const weekIndex = weeksInYear(year).findIndex(
    (week) => localDate(week) === monday,
  );
  return weekIndex >= 0 ? { year, weekIndex } : initialCalendar();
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
      className="h-14 w-14 drop-shadow-[0_7px_10px_rgba(8,102,193,0.18)] max-sm:h-[46px] max-sm:w-[46px]"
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
  onSelect,
}: {
  session: Session;
  role: PortalRole;
  onEdit: (session: Session) => void;
  onSelect?: (session: Session) => void;
}) {
  const state =
    session.status === "Done"
      ? "completed"
      : session.status === "Cancelled"
        ? "absent"
        : "upcoming";
  const editable = role === "Coordinator" && session.status === "Upcoming";
  const clickable = editable || Boolean(onSelect);
  const statusLabel =
    session.status === "Done"
      ? "Completed"
      : session.status === "Cancelled"
        ? "Cancelled"
        : "Upcoming";
  const handleClick = () => {
    if (editable) {
      onEdit(session);
    } else if (onSelect) {
      onSelect(session);
    }
  };
  return (
    <div className="w-full min-w-0">
      <article
        className={`relative grid min-w-0 content-start gap-[3px] rounded-[5px] border border-l-[3px] border-[#d7e4ec] bg-white px-[7px] pb-1.5 pt-[7px] text-brand-950 shadow-[0_3px_9px_rgba(24,79,112,0.07)] outline-none focus-visible:ring-2 focus-visible:ring-brand-500/20 ${state === "upcoming" ? "border-l-[#ff9d42]" : state === "absent" ? "border-l-[#f05c64]" : "border-l-[#21b96d]"} ${clickable ? "cursor-pointer hover:border-brand-500 hover:shadow-md transition-shadow" : ""}`}
        aria-label={`${session.className}, ${session.sessionDate}, ${session.startTime} to ${session.endTime}${editable ? ", open to edit" : ", open details"}`}
        role={clickable ? "button" : undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={handleClick}
        onKeyDown={(event) => {
          if (clickable && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            handleClick();
          }
        }}
      >
        <header className="flex items-center justify-between gap-1">
          <strong className="overflow-hidden text-ellipsis text-[9px] text-brand-700">
            {session.className}
          </strong>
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
        <h3 className="m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[9px] leading-tight">
          {session.notes || "Learning session"}
        </h3>
        <p className="m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[7px] text-ink-muted">
          with <b>{session.mentorName}</b>
        </p>
        <footer className="mt-px flex items-center justify-between gap-1">
          <span
            className={`rounded-[3px] px-1 py-0.5 text-[6px] font-extrabold ${state === "upcoming" ? "bg-[#fff1df] text-[#c86d18]" : state === "absent" ? "bg-[#ffe8e8] text-[#c84048]" : "bg-[#e6faed] text-[#178948]"}`}
          >
            {statusLabel}
          </span>
          <time className="rounded-[3px] bg-[#f0f5f8] px-1 py-0.5 text-[6px] text-[#5d7483]">{`${session.startTime} - ${session.endTime}`}</time>
        </footer>
      </article>
    </div>
  );
}

export default function WeeklyTimetablePage({ role }: { role: PortalRole }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const coordinator = role === "Coordinator";
  const [searchParams, setSearchParams] = useSearchParams();
  const classId = coordinator
    ? Number(searchParams.get("classId")) || undefined
    : undefined;
  const programId = coordinator
    ? Number(searchParams.get("programId")) || undefined
    : undefined;
  const courseId = coordinator
    ? Number(searchParams.get("courseId")) || undefined
    : undefined;
  const mentorId = coordinator
    ? Number(searchParams.get("mentorId")) || undefined
    : undefined;
  const contextProgramName = searchParams.get("programName") || undefined;
  const contextCourseName = searchParams.get("courseName") || undefined;
  const contextClassName = searchParams.get("className") || undefined;
  const requestedReturnTo = searchParams.get("returnTo");
  const contextualReturnTo =
    requestedReturnTo?.startsWith("/coordinator/classes/") &&
    requestedReturnTo.endsWith("/sessions")
      ? requestedReturnTo
      : classId
        ? `/coordinator/classes/${classId}/sessions`
        : "/coordinator/classes";
  const [calendar, setCalendar] = useState(() =>
    coordinator
      ? calendarFromWeek(searchParams.get("week"))
      : initialCalendar(),
  );
  const [open, setOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [editing, setEditing] = useState<Session | null>(null);
  const [form, setForm] = useState<SessionForm>(() => blankForm());
  const [cancelling, setCancelling] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const weeks = useMemo(() => weeksInYear(calendar.year), [calendar.year]);
  const weekStart = weeks[calendar.weekIndex] || weeks[0];
  useEffect(() => {
    if (!coordinator || !weekStart) return;
    const week = localDate(weekStart);
    if (searchParams.get("week") === week) return;
    const next = new URLSearchParams(searchParams);
    next.set("week", week);
    setSearchParams(next, { replace: true });
  }, [coordinator, searchParams, setSearchParams, weekStart]);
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
      sessionsApi.listAll(
        { classId, courseId, programId, mentorId, fromDate, toDate },
        { signal },
      ),
    [classId, courseId, programId, mentorId, fromDate, toDate],
    {
      queryKey: [
        "sessions",
        "timetable",
        role,
        classId,
        courseId,
        programId,
        mentorId,
        fromDate,
        toDate,
      ],
    },
  );
  const options = useApiResource(
    (signal: AbortSignal) =>
      coordinator
        ? sessionsApi.options({ signal })
        : Promise.resolve({ classes: [], mentors: [] }),
    [coordinator],
    { queryKey: ["sessions", "options", role] },
  );
  const sessions = resource.data || [];
  const sessionOptions = (options.data || {
    classes: [],
    mentors: [],
  }) as SessionOptions;
  const contextualClass = classId
    ? sessionOptions.classes.find((item) => item.id === classId)
    : undefined;
  const programOptions = useMemo(
    () =>
      Array.from(
        new Map(
          sessionOptions.classes.map((item) => [
            item.programId,
            { id: item.programId, name: item.programName },
          ]),
        ).values(),
      ).sort((left, right) => left.name.localeCompare(right.name)),
    [sessionOptions.classes],
  );
  const courseOptions = useMemo(
    () =>
      Array.from(
        new Map(
          sessionOptions.classes
            .filter((item) => !programId || item.programId === programId)
            .map((item) => [
              item.courseId,
              { id: item.courseId, name: item.courseName },
            ]),
        ).values(),
      ).sort((left, right) => left.name.localeCompare(right.name)),
    [programId, sessionOptions.classes],
  );
  const classOptions = useMemo(
    () =>
      sessionOptions.classes.filter(
        (item) =>
          (!programId || item.programId === programId) &&
          (!courseId || item.courseId === courseId),
      ),
    [courseId, programId, sessionOptions.classes],
  );
  const schedulableClasses = sessionOptions.classes.filter(
    (item) => item.canSchedule,
  );
  const contextual = Boolean(classId && requestedReturnTo);
  const contextualBreadcrumbs: BreadcrumbItem[] = classId
    ? [
        ...(programId && contextProgramName
          ? [
              {
                label: contextProgramName,
                to: `/coordinator/programs/${programId}`,
              },
            ]
          : []),
        ...(courseId && contextCourseName
          ? [
              {
                label: contextCourseName,
                to: `/coordinator/courses/${courseId}`,
              },
            ]
          : []),
        {
          label:
            contextClassName || contextualClass?.name || `Class ${classId}`,
          to: contextualReturnTo,
        },
        { label: "Weekly timetable" },
      ]
    : [];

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
  };

  const selectWeek = (weekIndex: number) => {
    setCalendar((current) => ({ ...current, weekIndex }));
  };

  const updateAcademicFilter = (
    key: "programId" | "courseId" | "classId" | "mentorId",
    value: string,
  ) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "programId") {
      next.delete("courseId");
      next.delete("classId");
    }
    if (key === "courseId") next.delete("classId");
    if (key !== "mentorId") {
      ["className", "courseName", "programName", "returnTo"].forEach((item) =>
        next.delete(item),
      );
    }
    setSearchParams(next);
  };

  const openCreate = (day = days[0], slot = 0) => {
    setEditing(null);
    setForm({
      ...blankForm(day, slot),
      classId: contextualClass?.canSchedule ? String(classId) : "",
    });
    setFeedback(null);
    setOpen(true);
  };

  const openEdit = (session: Session) => {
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sessions"] }),
        queryClient.invalidateQueries({ queryKey: ["coordinator"] }),
      ]);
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sessions"] }),
        queryClient.invalidateQueries({ queryKey: ["coordinator"] }),
      ]);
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
  const clearClassContext = () => {
    const next = new URLSearchParams(searchParams);
    [
      "classId",
      "className",
      "courseId",
      "courseName",
      "programId",
      "programName",
      "mentorId",
      "returnTo",
    ].forEach((key) => next.delete(key));
    setSearchParams(next);
  };
  return (
    <div className="w-full text-brand-950">
      <header className="grid min-h-[108px] grid-cols-[auto_1fr_auto] items-center gap-4 rounded-[7px] border-b border-t-[3px] border-b-brand-700/15 border-t-brand-600 bg-[linear-gradient(105deg,rgba(255,255,255,0.96),rgba(237,248,255,0.92)_62%,rgba(255,244,235,0.86))] px-5 py-[17px] shadow-[0_7px_22px_rgba(15,72,106,0.06)] max-sm:grid-cols-[auto_1fr] max-sm:gap-2.5 max-sm:p-3.5">
        <CalendarGlyph />
        <div>
          <h1 className="mb-[3px] mt-1 text-[clamp(24px,2.2vw,34px)] font-extrabold tracking-[-0.035em] max-sm:text-2xl">
            {roleContent[role].title}
          </h1>
          <div className="grid gap-1 text-[10px] text-ink-subtle">
            <p className="m-0 flex items-start gap-1.5 text-xs max-sm:text-[11px]">
              <b className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand-100 text-[9px] text-brand-800">
                i
              </b>
              <strong>Note:</strong> These activities do not include
              extracurricular activities.
            </p>
            <p className="m-0 flex items-start gap-1.5 text-xs max-sm:text-[11px]">
              <b className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand-100 text-[9px] text-brand-800">
                i
              </b>
              <strong>Scope:</strong> The timetable includes official sessions
              for the selected week.
            </p>
          </div>
        </div>
        {role === "Student" && (
          <div className="flex items-center gap-2 max-sm:col-span-2">
            <Button
              variant="secondary"
              icon={List}
              onClick={() => navigate("/student/sessions")}
            >
              Session list
            </Button>
          </div>
        )}
      </header>

      {coordinator && contextual ? (
        <section
          className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-md border border-line bg-white px-4 py-3 text-sm shadow-sm"
          aria-label="Academic context"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-brand-700">
              Contextual class timetable
            </div>
            <div className="mt-1.5 text-xs">
              <Breadcrumbs items={contextualBreadcrumbs} />
            </div>
            <p className="mb-0 mt-1 text-xs text-ink-subtle">
              Only sessions for this class are shown in the selected week.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
            <Link
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-sm border border-line-dark px-3 font-bold text-brand-800 hover:bg-brand-50"
              to={contextualReturnTo}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to class sessions
            </Link>
            <Button
              variant="ghost"
              size="sm"
              icon={X}
              onClick={clearClassContext}
            >
              Show all classes
            </Button>
          </div>
        </section>
      ) : null}

      {coordinator && options.error ? (
        <div className="mt-3">
          <InlineNotice tone="warning" title="Academic filters are unavailable">
            {options.error.message} Session data is still shown for the selected
            week.
          </InlineNotice>
        </div>
      ) : null}

      <section
        className="mt-3 flex flex-wrap items-end gap-3 rounded-[7px] border border-brand-800/15 bg-white/95 px-3.5 py-3 shadow-[0_6px_16px_rgba(15,72,106,0.05)] max-sm:grid max-sm:grid-cols-1 max-sm:p-2.5"
        aria-label="Timetable filters"
      >
        <label className="grid gap-[5px]">
          <span className="text-[9px] font-extrabold tracking-[0.08em] text-ink-subtle">
            YEAR
          </span>
          <select
            className="min-h-[38px] w-[108px] rounded-[5px] bg-white text-xs max-sm:w-full"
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
        <label className="grid gap-[5px]">
          <span className="text-[9px] font-extrabold tracking-[0.08em] text-ink-subtle">
            WEEK
          </span>
          <select
            className="min-h-[38px] w-auto min-w-[210px] rounded-[5px] bg-white text-xs max-sm:w-full max-sm:min-w-0"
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
          <>
            <label className="grid min-w-[180px] flex-1 gap-[5px]">
              <span className="text-[9px] font-extrabold tracking-[0.08em] text-ink-subtle">
                PROGRAM
              </span>
              <select
                className="min-h-[38px] w-full rounded-[5px] bg-white text-xs"
                aria-label="Filter by program"
                value={programId || ""}
                disabled={options.loading || contextual}
                onChange={(event) =>
                  updateAcademicFilter("programId", event.target.value)
                }
              >
                <option value="">All programs</option>
                {programOptions.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-[180px] flex-1 gap-[5px]">
              <span className="text-[9px] font-extrabold tracking-[0.08em] text-ink-subtle">
                COURSE
              </span>
              <select
                className="min-h-[38px] w-full rounded-[5px] bg-white text-xs"
                aria-label="Filter by course"
                value={courseId || ""}
                disabled={options.loading || contextual}
                onChange={(event) =>
                  updateAcademicFilter("courseId", event.target.value)
                }
              >
                <option value="">All courses</option>
                {courseOptions.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-[180px] flex-1 gap-[5px]">
              <span className="text-[9px] font-extrabold tracking-[0.08em] text-ink-subtle">
                CLASS
              </span>
              <select
                className="min-h-[38px] w-full rounded-[5px] bg-white text-xs"
                aria-label="Filter by class"
                value={classId || ""}
                disabled={options.loading || contextual}
                onChange={(event) =>
                  updateAcademicFilter("classId", event.target.value)
                }
              >
                <option value="">All classes</option>
                {classOptions.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-[180px] flex-1 gap-[5px]">
              <span className="text-[9px] font-extrabold tracking-[0.08em] text-ink-subtle">
                MENTOR
              </span>
              <select
                className="min-h-[38px] w-full rounded-[5px] bg-white text-xs"
                aria-label="Filter by mentor"
                value={mentorId || ""}
                disabled={options.loading}
                onChange={(event) =>
                  updateAcademicFilter("mentorId", event.target.value)
                }
              >
                <option value="">All mentors</option>
                {sessionOptions.mentors.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        {coordinator ? (
          <Button
            className="ml-auto max-sm:ml-0 max-sm:w-full"
            icon={Plus}
            disabled={!schedulableClasses.length}
            onClick={() => openCreate()}
          >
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
          <div
            className="mt-2.5 overflow-auto rounded-t-[7px] border border-brand-800/15 bg-white/80 shadow-[0_9px_24px_rgba(15,72,106,0.07)] max-[900px]:hidden"
            data-testid="timetable-desktop"
          >
            <section
              className="grid min-w-[1260px] grid-cols-[96px_repeat(7,minmax(158px,1fr))]"
              aria-label={roleContent[role].title}
            >
              <div className="sticky left-0 top-0 z-[5] grid min-h-[52px] place-content-center border-r border-white/25 bg-gradient-to-b from-[#118ee4] to-[#0665cf] text-center text-[9px] text-white">
                <span>SLOT / WEEK</span>
              </div>
              {days.map((day) => (
                <div
                  className="sticky top-0 z-[3] grid min-h-[52px] place-content-center border-l border-white/20 bg-gradient-to-b from-[#118ee4] to-[#0665cf] text-center text-white"
                  key={day.key}
                >
                  <strong className="text-[10px] tracking-[0.04em]">
                    {day.short}
                  </strong>
                  <span className="mt-0.5 text-[9px] text-[#d8efff]">
                    {day.label}
                  </span>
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
                      className="sticky left-0 z-[2] grid min-h-[var(--timetable-row-height)] content-center gap-[3px] border-b border-r border-[#d9e7ef] bg-[#f7fbfe] px-3 py-2.5"
                      style={rowStyle}
                    >
                      <strong className="text-[10px] text-brand-900">
                        Slot {slotIndex + 1}
                      </strong>
                    </div>
                    {days.map((day) => {
                      const cellSessions = slotSessions.filter(
                        (session) => session.sessionDate === day.isoDate,
                      );
                      return (
                        <div
                          className={`group relative grid min-h-[var(--timetable-row-height)] place-items-center border-b border-r border-[#dce8ef] p-[5px] text-[10px] text-[#9bb0bd] ${cellSessions.length ? "items-stretch bg-gradient-to-br from-[#f9fcff] to-white p-1" : "bg-white/70"}`}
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
                                  onSelect={setSelectedSession}
                                  key={session.id}
                                />
                              ))}
                            </div>
                          ) : coordinator ? (
                            <button
                              type="button"
                              className="grid h-7 w-7 place-items-center rounded-[5px] border border-dashed border-[#9fc8df] bg-[#f5fbff] text-brand-600 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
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
            className="hidden gap-3 max-[900px]:grid"
            aria-label={`${roleContent[role].title} mobile view`}
            data-testid="timetable-mobile"
          >
            {days.map((day) => {
              const daySessions = sessions
                .filter((session) => session.sessionDate === day.isoDate)
                .sort((left, right) =>
                  left.startTime.localeCompare(right.startTime),
                );
              return (
                <article
                  className="overflow-hidden rounded-[7px] border border-line bg-white"
                  key={day.key}
                >
                  <header className="flex items-center justify-between gap-3 border-b border-line bg-brand-50 px-4 py-3">
                    <span className="grid gap-0.5">
                      <strong className="text-sm text-brand-900">
                        {day.long}
                      </strong>
                      <small className="text-[10px] text-ink-subtle">
                        {day.label}
                      </small>
                    </span>
                    {coordinator ? (
                      <button
                        className="inline-flex min-h-9 items-center gap-1 rounded border border-brand-600 bg-white px-2.5 text-xs font-bold text-brand-800"
                        type="button"
                        onClick={() => openCreate(day, 0)}
                      >
                        <Plus size={14} /> Add session
                      </button>
                    ) : null}
                  </header>
                  <div className="grid gap-2 p-3">
                    {daySessions.length ? (
                      daySessions.map((session) => (
                        <SessionCard
                          session={session}
                          role={role}
                          onEdit={openEdit}
                          onSelect={setSelectedSession}
                          key={session.id}
                        />
                      ))
                    ) : (
                      <p className="m-0 py-3 text-center text-xs text-ink-subtle">
                        No sessions scheduled
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          <footer className="grid grid-cols-3 gap-3 rounded-b-[7px] border border-t-0 border-brand-800/15 bg-white/90 px-4 py-[13px] max-sm:grid-cols-1">
            <span className="flex items-center gap-[7px] text-[9px] text-ink-subtle">
              <i className="h-[9px] w-[9px] rounded-full bg-[#26b96b]" />{" "}
              <b>(completed):</b> Session completed successfully
            </span>
            <span className="flex items-center gap-[7px] text-[9px] text-ink-subtle">
              <i className="h-[9px] w-[9px] rounded-full bg-[#ff9d42]" />{" "}
              <b>(upcoming):</b> Session has not taken place yet
            </span>
            <span className="flex items-center gap-[7px] text-[9px] text-ink-subtle">
              <i className="h-[9px] w-[9px] rounded-full border border-[#bdcbd4] bg-[#e9eff3]" />{" "}
              <b>(-):</b> No schedule data available
            </span>
          </footer>
        </>
      )}

      {/* Read-only session details for non-editable session states and non-coordinators. */}
      <Modal
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        title="Session details"
        description="Review class information, schedule, and live meeting access."
        footer={
          <>
            {role === "Student" && (
              <Button
                variant="secondary"
                icon={List}
                onClick={() => {
                  setSelectedSession(null);
                  navigate("/student/sessions");
                }}
              >
                Go to sessions list
              </Button>
            )}
            {role === "Mentor" && selectedSession && (
              <Button
                variant="primary"
                onClick={() => {
                  const s = selectedSession;
                  setSelectedSession(null);
                  navigate(`/mentor/classes/${s.classId}/sessions/${s.id}`);
                }}
              >
                Open Teaching Workspace
              </Button>
            )}
            <Button variant="light" onClick={() => setSelectedSession(null)}>
              Close
            </Button>
          </>
        }
      >
        {selectedSession && (
          <div className="grid gap-4 py-1 text-sm text-ink">
            <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-accent-700">
                  Class
                </span>
                <h3 className="text-lg font-extrabold text-ink m-0">
                  {selectedSession.className}
                </h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  selectedSession.status === "Done"
                    ? "bg-emerald-100 text-emerald-800"
                    : selectedSession.status === "Cancelled"
                      ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {selectedSession.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
              <div className="rounded-lg bg-surface-muted p-3">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                  Date & Time
                </span>
                <strong className="text-sm">
                  {selectedSession.sessionDate} · {selectedSession.startTime} –{" "}
                  {selectedSession.endTime}
                </strong>
              </div>

              <div className="rounded-lg bg-surface-muted p-3">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                  Assigned Mentor
                </span>
                <strong className="text-sm">
                  {selectedSession.mentorName}
                </strong>
              </div>
            </div>

            {selectedSession.notes && (
              <div className="rounded-lg border border-line p-3 text-xs">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block mb-1">
                  Lesson Notes & Outline
                </span>
                <p className="m-0 text-ink-muted leading-relaxed">
                  {selectedSession.notes}
                </p>
              </div>
            )}

            {selectedSession.meetingLink ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="space-y-0.5 text-left">
                  <strong className="text-xs font-bold text-emerald-950 block">
                    Online Room Link
                  </strong>
                  <span className="text-[11px] text-emerald-800 truncate max-w-xs block">
                    {selectedSession.meetingLink}
                  </span>
                </div>
                <Button
                  onClick={() =>
                    window.open(
                      selectedSession.meetingLink || undefined,
                      "_blank",
                      "noopener,noreferrer",
                    )
                  }
                  icon={Video}
                >
                  Join meeting
                </Button>
              </div>
            ) : (
              <div className="rounded-lg bg-surface-muted p-3 text-xs text-ink-muted flex items-center gap-2">
                <Clock size={15} className="shrink-0 text-ink-subtle" />
                <span>
                  No online meeting link has been attached to this session yet.
                </span>
              </div>
            )}
          </div>
        )}
      </Modal>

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
        {feedback?.tone === "danger" && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {feedback.text}
          </p>
        )}
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Class" required>
            <select
              value={form.classId}
              disabled={Boolean(editing || classId)}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setForm((current) => ({
                  ...current,
                  classId: event.target.value,
                }))
              }
            >
              <option value="">Select class</option>
              {schedulableClasses.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.programName} / {item.courseName} / {item.name}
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
        error={feedback?.tone === "danger" ? feedback.text : null}
        onCancel={() => setCancelling(null)}
        onConfirm={cancelSession}
      />
      {feedback && !open && !cancelling ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </div>
  );
}
