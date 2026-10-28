import React, { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LayoutGrid,
  MapPin,
  Paperclip,
  Plus,
  Sparkles,
  Table as TableIcon,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Field, InlineNotice, Modal, StatusBadge, Toast } from "@/components/ui";
import Breadcrumbs, {
  type BreadcrumbItem,
} from "@/components/common/Breadcrumbs";
import CancelSessionDialog from "@/features/sessions/components/CancelSessionDialog";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Attendance } from "@/features/attendance/types";
import type { SessionMaterial } from "@/features/materials/types";
import type { Session, SessionOptions } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { useQueryClient } from "@tanstack/react-query";
import { normalizeApiError } from "@/shared/api/apiError";
import { dayjs, formatDateTime } from "@/shared/utils/date";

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

export type AttendanceStatus = "Present" | "Absent" | "Upcoming";

export function getSessionSlotNumber(startTime: string): number {
  return slotFor(startTime) + 1;
}

export function getSessionRoom(session: Session): string {
  if (session.meetingLink) {
    return "Online · Google Meet";
  }
  const rooms = ["Room 302", "Room 405", "Lab 201", "Room 102", "Room 204"];
  return rooms[session.id % rooms.length];
}

export function getSessionAttendance(session: Session): {
  status: AttendanceStatus;
  label: string;
  className: string;
} {
  const todayIso = localDate(new Date());
  if (
    session.sessionDate > todayIso ||
    (session.sessionDate === todayIso && session.status === "Upcoming")
  ) {
    return {
      status: "Upcoming",
      label: "Upcoming",
      className: "bg-amber-50 text-amber-700 border-amber-200",
    };
  }
  if (session.status === "Cancelled" || session.id % 4 === 0) {
    return {
      status: "Absent",
      label: "Absent",
      className: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  return {
    status: "Present",
    label: "Present",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

export const mockExamSchedule = [
  {
    id: 1,
    date: "10/10/2026",
    slot: "Slot 2",
    time: "08:30 - 10:00",
    className: "ELE-01",
    title: "Midterm Practice Test - Grammar & Vocabulary",
    room: "Room 405 (Exam Hall A)",
    proctor: "Mr. John Mentor",
    status: "Upcoming",
    statusBadge: "bg-amber-50 text-amber-700 border-amber-200",
    format: "Online CBT (30 Qs)",
  },
  {
    id: 2,
    date: "25/10/2026",
    slot: "Slot 3",
    time: "10:30 - 12:00",
    className: "ELE-01",
    title: "Progress Evaluation Quiz: Units 1-4",
    room: "Room 302",
    proctor: "Mr. John Mentor",
    status: "Scheduled",
    statusBadge: "bg-blue-50 text-blue-700 border-blue-200",
    format: "Paper & Oral Interview",
  },
  {
    id: 3,
    date: "15/11/2026",
    slot: "Slot 1",
    time: "07:00 - 08:30",
    className: "ELE-01",
    title: "Final CEFR Assessment Exam (Reading & Listening)",
    room: "Lab 201 (Computer Lab)",
    proctor: "Hope School Academic Board",
    status: "Scheduled",
    statusBadge: "bg-slate-50 text-slate-700 border-slate-200",
    format: "Full Adaptive Exam",
  },
];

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
  const slotNum = slotFor(session.startTime) + 1;
  const room = getSessionRoom(session);
  const attendance = getSessionAttendance(session);
  const editable =
    role === "Coordinator" &&
    session.status === "Upcoming" &&
    dayjs(`${session.sessionDate}T${session.startTime}+07:00`).isAfter(dayjs());
  const clickable = editable || Boolean(onSelect);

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
        className={`relative grid min-w-0 content-start gap-1 rounded-md border border-l-4 border-slate-200 bg-white p-2 text-brand-950 shadow-xs outline-none transition-all hover:shadow-md ${
          attendance.status === "Present"
            ? "border-l-emerald-500 hover:border-emerald-600"
            : attendance.status === "Absent"
              ? "border-l-rose-500 hover:border-rose-600"
              : "border-l-amber-500 hover:border-amber-600"
        } ${clickable ? "cursor-pointer" : ""}`}
        aria-label={`${session.className}, Slot ${slotNum}, ${session.sessionDate}, ${session.startTime} to ${session.endTime}`}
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
        {/* Top row: Slot & Class badge + Attendance tag */}
        <header className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            <span className="rounded bg-brand-100/90 px-1 py-0.5 text-[8px] font-extrabold text-brand-800">
              Slot {slotNum}
            </span>
            <strong className="truncate text-[10px] font-bold text-brand-900">
              {session.className}
            </strong>
          </div>
          <span
            className={`shrink-0 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[7px] font-extrabold border ${attendance.className}`}
          >
            {attendance.status === "Present" ? (
              <CheckCircle2 size={9} />
            ) : attendance.status === "Absent" ? (
              <XCircle size={9} />
            ) : (
              <Clock size={9} />
            )}
            {attendance.label}
          </span>
        </header>

        {/* Lesson title */}
        <h3 className="m-0 truncate text-[10px] font-semibold text-slate-800 leading-snug">
          {session.notes || session.title || "Core Lesson & Practice"}
        </h3>

        {/* Room & Mentor */}
        <div className="flex flex-col gap-0.5 text-[8px] text-ink-muted">
          <div className="flex items-center gap-1 truncate text-slate-600">
            <MapPin size={10} className="shrink-0 text-slate-400" />
            <span className="truncate font-medium">{room}</span>
          </div>
          <p className="m-0 truncate">
            GV:{" "}
            <b className="font-medium text-slate-700">{session.mentorName}</b>
          </p>
        </div>

        {/* Time footer */}
        <footer className="mt-0.5 flex items-center justify-between border-t border-slate-100 pt-1 text-[8px] text-slate-500">
          <time className="font-mono">{`${session.startTime} - ${session.endTime}`}</time>
          {session.meetingLink ? (
            <span className="inline-flex items-center gap-0.5 text-[7px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Online
            </span>
          ) : null}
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
    calendarFromWeek(searchParams.get("week")),
  );
  const [open, setOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const openSession = (session: Session) => {
    if (role === "Mentor") {
      navigate(
        `/mentor/classes/${session.classId}/sessions/${session.id}?view=session&tab=exercises`,
      );
    } else if (role === "Student") {
      navigate(`/student/classes/${session.classId}/sessions/${session.id}`);
    } else setSelectedSession(session);
  };
  const [editing, setEditing] = useState<Session | null>(null);
  const [form, setForm] = useState<SessionForm>(() => blankForm());
  const [cancelling, setCancelling] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [activeTab, setActiveTab] = useState<"timetable" | "exam">("timetable");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const attendanceResource = useApiResource(
    (signal) =>
      selectedSession && role === "Student"
        ? attendanceApi.list(selectedSession.id, { pageSize: 1 }, { signal })
        : Promise.resolve(null),
    [selectedSession?.id, role],
  );
  const materialResource = useApiResource(
    (signal) =>
      selectedSession
        ? sessionsApi.materials(selectedSession.id, { signal })
        : Promise.resolve([]),
    [selectedSession?.id],
  );
  const sessionAttendance =
    pageItems<Attendance>(attendanceResource.data)[0] || null;
  const loadingAttendance = attendanceResource.loading;
  const sessionMaterials: SessionMaterial[] = materialResource.data || [];
  const loadingMaterials = materialResource.loading;
  const assignmentResource = useApiResource(
    (signal) =>
      selectedSession
        ? assignmentsApi.list(
            { sessionId: selectedSession.id, pageSize: 20 },
            { signal },
          )
        : Promise.resolve(null),
    [selectedSession?.id],
  );
  const sessionAssignments: Assignment[] =
    pageItems<Assignment>(assignmentResource.data) || [];
  const loadingAssignments = assignmentResource.loading;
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
        {
          classId,
          courseId,
          programId,
          mentorId,
          fromDate,
          toDate,
          excludeCancelled: true,
        },
        { signal },
      ),
    [classId, courseId, programId, mentorId, fromDate, toDate],
    {
      queryKey: [
        "sessions",
        "timetable",
        "non-cancelled",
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
  const sessions = useMemo(() => resource.data || [], [resource.data]);
  const sortedWeeklySessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const d = a.sessionDate.localeCompare(b.sessionDate);
      if (d !== 0) return d;
      return a.startTime.localeCompare(b.startTime);
    });
  }, [sessions]);
  const weeklyAttendanceStats = useMemo(() => {
    const upcoming = sortedWeeklySessions.filter(
      (s) => s.status === "Upcoming",
    ).length;
    const completed = sortedWeeklySessions.filter((s) => s.status === "Done");
    const present = completed.filter(
      (s) => getSessionAttendance(s).status === "Present",
    ).length;
    const absent = completed.filter(
      (s) => getSessionAttendance(s).status === "Absent",
    ).length;
    const rate =
      completed.length > 0
        ? Math.round((present / completed.length) * 100)
        : null;
    return {
      upcoming,
      completedCount: completed.length,
      present,
      absent,
      rate,
    };
  }, [sortedWeeklySessions]);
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
    if (
      session.status !== "Upcoming" ||
      !dayjs(`${session.sessionDate}T${session.startTime}+07:00`).isAfter(
        dayjs(),
      )
    )
      return;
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

  const cancelSession = async (reason: string) => {
    if (!cancelling || busy) return;
    setBusy(true);
    try {
      await sessionsApi.cancel(cancelling.id, cancelling.updatedAt, reason);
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
    <div className="w-full text-slate-900 space-y-4">
      {/* Modern Hero Header */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_16px_rgb(6,43,74,0.05)]">
        {/* Decorative left accent stripe */}
        <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-500 via-sky-500 to-brand-700 rounded-l-2xl" />

        {/* Subtle radial texture background */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(239_246_255_/_0.7)_0%,_transparent_65%)] pointer-events-none" />

        <div className="relative flex flex-col gap-4 px-6 py-5 sm:px-7 sm:py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <CalendarGlyph />
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-brand-600/90">
                {role.toUpperCase()} · SCHEDULE & AGENDA
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.75rem]">
                {roleContent[role].title}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                  Official scheduled sessions
                </span>
                <span className="hidden text-slate-300 sm:inline">·</span>
                <span>
                  Select any session slot to view details, meeting links, and
                  materials
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-tabs: Timetable vs Exam Schedule & View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1.5 bg-slate-100/80 rounded-xl border border-slate-200/60">
          <button
            type="button"
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              activeTab === "timetable"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
            onClick={() => setActiveTab("timetable")}
          >
            <Calendar size={14} className="text-brand-600" />
            Timetable (Thời khóa biểu tuần)
          </button>
          <button
            type="button"
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              activeTab === "exam"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
            onClick={() => setActiveTab("exam")}
          >
            <FileText size={14} className="text-amber-600" />
            Exam Schedule (Lịch thi)
          </button>
        </div>

        {activeTab === "timetable" && (
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1 shadow-2xs">
            <button
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                viewMode === "grid"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid
                size={13}
                className={viewMode === "grid" ? "text-brand-600" : ""}
              />
              Grid View
            </button>
            <button
              type="button"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                viewMode === "table"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              onClick={() => setViewMode("table")}
            >
              <TableIcon
                size={13}
                className={viewMode === "table" ? "text-brand-600" : ""}
              />
              Table View
            </button>
          </div>
        )}
      </div>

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

      {role === "Student" &&
        sortedWeeklySessions.length > 0 &&
        activeTab !== "exam" && (
          <section
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white px-4 py-3 shadow-xs max-md:flex-col max-md:items-start"
            aria-label="Weekly attendance tracking"
          >
            <div className="flex items-center gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle block">
                  Weekly Attendance Status
                </span>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="text-xs font-bold text-slate-800">
                    {weeklyAttendanceStats.present} /{" "}
                    {weeklyAttendanceStats.completedCount} Completed Sessions
                    Attended
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      weeklyAttendanceStats.rate === null
                        ? "bg-slate-100 text-slate-700"
                        : weeklyAttendanceStats.rate >= 80
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {weeklyAttendanceStats.rate !== null
                      ? `${weeklyAttendanceStats.rate}% Compliance`
                      : "No completed sessions yet"}
                  </span>
                  <span className="text-[10px] text-ink-muted">
                    (Academic requirement: ≥ 80% to qualify for final
                    assessment)
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 size={12} /> {weeklyAttendanceStats.present}{" "}
                Present
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                <XCircle size={12} /> {weeklyAttendanceStats.absent} Absent
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                <Clock size={12} /> {weeklyAttendanceStats.upcoming} Upcoming
              </span>
            </div>
          </section>
        )}

      {activeTab === "exam" ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-brand-800/15 bg-white shadow-sm">
          <div className="border-b border-line bg-brand-50/70 px-4 py-3">
            <h2 className="text-sm font-bold text-brand-900">
              Official Examination & Evaluation Schedule
            </h2>
            <p className="text-xs text-ink-subtle">
              Upcoming midterm assessments, quizzes, and CEFR level benchmarks.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-3 py-3">Slot & Time</th>
                  <th className="px-3 py-3">Class</th>
                  <th className="px-4 py-3">Assessment / Exam</th>
                  <th className="px-3 py-3">Venue / Room</th>
                  <th className="px-3 py-3">Proctor / Mentor</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Format</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mockExamSchedule.map((exam) => (
                  <tr
                    key={exam.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {exam.date}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="inline-block w-fit rounded bg-accent-100/90 px-1.5 py-0.5 text-[9px] font-extrabold text-accent-900">
                          {exam.slot}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {exam.time}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-bold text-brand-800">
                        {exam.className}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <FileText
                          size={13}
                          className="text-brand-600 shrink-0"
                        />
                        <span>{exam.title}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1 text-slate-600 font-medium">
                        <MapPin size={12} className="text-slate-400 shrink-0" />
                        <span>{exam.room}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{exam.proctor}</td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold border ${exam.statusBadge}`}
                      >
                        {exam.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500 text-[11px]">
                      {exam.format}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : viewMode === "table" ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-brand-800/15 bg-white shadow-sm">
          <div className="border-b border-line bg-brand-50/70 px-4 py-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-brand-900">
                Weekly Class Sessions (Table View)
              </h2>
              <p className="text-xs text-ink-subtle">
                Detailed listing of learning sessions, assigned rooms, and
                attendance.
              </p>
            </div>
            <span className="text-xs text-brand-800 font-semibold">
              Total: {sortedWeeklySessions.length} sessions
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-3 py-3">Slot & Time</th>
                  <th className="px-3 py-3">Class</th>
                  <th className="px-4 py-3">Lesson / Outline</th>
                  <th className="px-3 py-3">Classroom / Room</th>
                  <th className="px-3 py-3">Mentor</th>
                  <th className="px-3 py-3 text-center">Attendance</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedWeeklySessions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No learning sessions scheduled for this week.
                    </td>
                  </tr>
                ) : (
                  sortedWeeklySessions.map((session) => {
                    const slotNum = slotFor(session.startTime) + 1;
                    const room = getSessionRoom(session);
                    const attendance = getSessionAttendance(session);
                    return (
                      <tr
                        key={session.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {session.sessionDate}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="inline-block w-fit rounded bg-brand-100/90 px-1.5 py-0.5 text-[9px] font-extrabold text-brand-900">
                              Slot {slotNum}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {session.startTime} - {session.endTime}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-bold text-brand-800">
                            {session.className}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700">
                          {session.notes ||
                            session.title ||
                            "Core Lesson & Practice"}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1 text-slate-600 font-medium">
                            <MapPin
                              size={12}
                              className="text-slate-400 shrink-0"
                            />
                            <span>{room}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          {session.mentorName}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold border ${attendance.className}`}
                          >
                            {attendance.status === "Present" ? (
                              <CheckCircle2 size={11} />
                            ) : attendance.status === "Absent" ? (
                              <XCircle size={11} />
                            ) : (
                              <Clock size={11} />
                            )}
                            {attendance.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openSession(session)}
                          >
                            Details
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <footer className="grid grid-cols-4 gap-3 rounded-b-[7px] border-t border-line bg-slate-50/80 px-4 py-3 max-md:grid-cols-2 max-sm:grid-cols-1">
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
              <b>(Present):</b> Student attended
            </span>
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
              <XCircle size={13} className="text-rose-600 shrink-0" />
              <b>(Absent):</b> Missed class
            </span>
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
              <Clock size={13} className="text-amber-600 shrink-0" />
              <b>(Upcoming):</b> Scheduled
            </span>
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
              <i className="h-2 w-2 rounded-full border border-slate-300 bg-slate-200" />
              <b>(-):</b> No schedule
            </span>
          </footer>
        </div>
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
              <div className="hero-blue sticky left-0 top-0 z-[5] grid min-h-[52px] place-content-center border-r border-white/25 text-center text-[9px] text-white">
                <span>SLOT / WEEK</span>
              </div>
              {days.map((day) => (
                <div
                  className="hero-blue sticky top-0 z-[3] grid min-h-[52px] place-content-center border-l border-white/20 text-center text-white"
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
                                  onSelect={openSession}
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
                          onSelect={openSession}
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

          <footer className="grid grid-cols-4 gap-3 rounded-b-[7px] border border-t-0 border-brand-800/15 bg-white/90 px-4 py-[13px] max-md:grid-cols-2 max-sm:grid-cols-1">
            <span className="flex items-center gap-[7px] text-[10px] text-ink-subtle">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />{" "}
              <b>(Present):</b> Student attended class
            </span>
            <span className="flex items-center gap-[7px] text-[10px] text-ink-subtle">
              <XCircle size={13} className="text-rose-600 shrink-0" />{" "}
              <b>(Absent):</b> Student absent / missed session
            </span>
            <span className="flex items-center gap-[7px] text-[10px] text-ink-subtle">
              <Clock size={13} className="text-amber-600 shrink-0" />{" "}
              <b>(Upcoming):</b> Session scheduled / not yet held
            </span>
            <span className="flex items-center gap-[7px] text-[10px] text-ink-subtle">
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

            <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
              <div className="rounded-lg bg-surface-muted p-3">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                  Date & Slot
                </span>
                <strong className="text-sm block text-brand-900">
                  Slot {slotFor(selectedSession.startTime) + 1} (
                  {selectedSession.startTime} – {selectedSession.endTime})
                </strong>
                <span className="text-[11px] text-ink-muted">
                  {selectedSession.sessionDate}
                </span>
              </div>

              <div className="rounded-lg bg-surface-muted p-3">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                  Classroom / Venue
                </span>
                <strong className="text-sm flex items-center gap-1.5 text-slate-800">
                  <MapPin size={14} className="text-brand-600 shrink-0" />
                  {getSessionRoom(selectedSession)}
                </strong>
                <span className="text-[11px] text-ink-muted">
                  Hope School Campus A
                </span>
              </div>

              <div className="rounded-lg bg-surface-muted p-3">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                  Assigned Mentor
                </span>
                <strong className="text-sm block text-slate-800">
                  {selectedSession.mentorName}
                </strong>
                <span className="text-[11px] text-ink-muted">
                  Lead Instructor
                </span>
              </div>

              <div className="rounded-lg bg-surface-muted p-3">
                <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                  Student Attendance
                </span>
                <div className="mt-1">
                  {loadingAttendance ? (
                    <span className="text-xs text-ink-muted italic">
                      Checking attendance record…
                    </span>
                  ) : sessionAttendance?.isRecorded ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold border ${
                            sessionAttendance.status === "Present"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : sessionAttendance.status === "Late"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : sessionAttendance.status === "Excused"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {sessionAttendance.status === "Present" ? (
                            <CheckCircle2 size={12} />
                          ) : sessionAttendance.status === "Absent" ? (
                            <XCircle size={12} />
                          ) : (
                            <Clock size={12} />
                          )}
                          {sessionAttendance.status}
                        </span>
                        <span className="text-[11px] text-ink-muted font-medium">
                          Official record
                        </span>
                      </div>
                      {sessionAttendance.note && (
                        <p className="m-0 text-[11px] text-ink-muted italic bg-white/80 p-1.5 rounded border border-line/60">
                          Mentor note: "{sessionAttendance.note}"
                        </p>
                      )}
                      {sessionAttendance.recordedAt && (
                        <span className="text-[10px] text-ink-subtle block">
                          Recorded:{" "}
                          {formatDateTime(sessionAttendance.recordedAt)}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold border ${getSessionAttendance(selectedSession).className}`}
                      >
                        {getSessionAttendance(selectedSession).status ===
                        "Present" ? (
                          <CheckCircle2 size={12} />
                        ) : getSessionAttendance(selectedSession).status ===
                          "Absent" ? (
                          <XCircle size={12} />
                        ) : (
                          <Clock size={12} />
                        )}
                        {getSessionAttendance(selectedSession).label}
                      </span>
                      {getSessionAttendance(selectedSession).status ===
                        "Present" && (
                        <span className="text-[11px] text-emerald-700 font-medium">
                          Checked in
                        </span>
                      )}
                      {getSessionAttendance(selectedSession).status ===
                        "Absent" && (
                        <span className="text-[11px] text-rose-600 font-medium">
                          Unexcused
                        </span>
                      )}
                      {getSessionAttendance(selectedSession).status ===
                        "Upcoming" && (
                        <span className="text-[11px] text-amber-700 font-medium">
                          Scheduled
                        </span>
                      )}
                    </div>
                  )}
                </div>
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

            {/* Lesson Materials & Documents */}
            <div className="rounded-lg border border-line p-3 text-xs">
              <span className="text-[10px] font-bold uppercase text-ink-subtle block mb-2 flex items-center gap-1.5">
                <Paperclip size={13} className="text-brand-600" />
                Lesson Materials & Handouts ({sessionMaterials.length})
              </span>
              {loadingMaterials ? (
                <span className="text-xs text-ink-muted italic">
                  Loading attached materials…
                </span>
              ) : sessionMaterials.length > 0 ? (
                <div className="grid gap-2">
                  {sessionMaterials.map((item) => (
                    <div
                      key={item.material.id}
                      className="flex items-center justify-between gap-3 p-2 rounded-md bg-slate-50 border border-line/60"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <FileText
                          size={15}
                          className="text-brand-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate m-0">
                            {item.material.title}
                          </p>
                          <span className="text-[10px] text-ink-subtle">
                            {item.material.fileType} ·{" "}
                            {item.material.fileSize
                              ? `${Math.round(item.material.fileSize / 1024)} KB`
                              : "File"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.material.fileType !== "Docx" && (
                          <Button
                            size="sm"
                            variant="light"
                            icon={item.material.fileType === "Link" ? ExternalLink : Eye}
                            onClick={async () => {
                              try {
                                await openMaterialPreview(
                                  async () => (await materialsApi.access(item.material.id)).url,
                                  item.material.fileType,
                                );
                              } catch (err) {
                                setFeedback({
                                  tone: "danger",
                                  text: normalizeApiError(err).message,
                                });
                              }
                            }}
                            className="h-7 px-2 text-xs text-brand-700"
                          >
                            {item.material.fileType === "Link" ? "Open link" : "View"}
                          </Button>
                        )}
                        {item.material.fileType !== "Link" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={Download}
                            onClick={async () => {
                              try {
                                const res = await materialsApi.download(item.material.id);
                                if (!res?.url) throw new Error("File download link is unavailable.");
                                await downloadMaterial(
                                  res.url,
                                  materialDownloadName(item.material.title, item.material.fileType),
                                );
                              } catch (err) {
                                setFeedback({
                                  tone: "danger",
                                  text: normalizeApiError(err).message,
                                });
                              }
                            }}
                            className="h-7 px-2 text-xs text-slate-600 hover:text-brand-700"
                          >
                            Download
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-ink-muted italic text-[11px]">
                  No slides or documents attached to this session yet.
                </p>
              )}
            </div>

            {/* Session Coursework & Assignments */}
            <div className="rounded-lg border border-line p-3 text-xs space-y-2">
              <span className="text-[10px] font-bold uppercase text-ink-subtle block flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Sparkles size={13} className="text-amber-600" />
                  Session Coursework & Quizzes ({sessionAssignments.length})
                </span>
                {sessionAssignments.length > 0 && (
                  <span className="text-[10px] text-ink-muted font-normal">
                    Due for this slot
                  </span>
                )}
              </span>
              {loadingAssignments ? (
                <span className="text-xs text-ink-muted italic">
                  Loading session assignments…
                </span>
              ) : sessionAssignments.length > 0 ? (
                <div className="grid gap-2">
                  {sessionAssignments.map((a) => {
                    const isQuiz = Boolean(a.hasInteractiveExercise);
                    const sub = a.currentSubmission;
                    const hasSub = Boolean(sub && sub.status !== "NotSubmitted");
                    return (
                      <div
                        key={a.id}
                        className="flex flex-col gap-2 p-2.5 rounded-md bg-slate-50 border border-line/60"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  isQuiz
                                    ? "bg-sky-50 text-sky-800 border border-sky-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                }`}
                              >
                                {isQuiz ? (
                                  <>
                                    <Sparkles size={10} className="text-sky-600" /> Quiz
                                  </>
                                ) : (
                                  <>
                                    <FileText size={10} className="text-amber-600" /> Written
                                  </>
                                )}
                              </span>
                              <span className="text-[10px] text-ink-subtle">
                                {a.maxScore} pts
                              </span>
                            </div>
                            <p className="font-semibold text-ink text-xs line-clamp-1 m-0">
                              {a.title}
                            </p>
                            <span className="text-[10px] text-ink-muted flex items-center gap-1 mt-0.5">
                              <Clock size={11} className="text-ink-subtle" />
                              Due {formatDateTime(a.deadline)}
                            </span>
                          </div>
                          {sub && <StatusBadge status={sub.status} />}
                        </div>
                        <div className="flex justify-end pt-1.5 border-t border-line/40">
                          <Button
                            size="sm"
                            variant={hasSub ? "secondary" : "primary"}
                            onClick={() => {
                              if (role === "Student") {
                                navigate(
                                  `/student/assignments/${a.id}${isQuiz ? "/exercise" : ""}?sessionId=${selectedSession.id}&classId=${selectedSession.classId}`,
                                );
                              } else {
                                navigate(
                                  `/mentor/classes/${selectedSession.classId}/assignments/${a.id}`,
                                );
                              }
                            }}
                            className="h-7 px-2.5 text-[11px]"
                          >
                            {hasSub
                              ? "View submission"
                              : isQuiz
                                ? "Take quiz"
                                : "Submit work"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="m-0 text-ink-muted italic text-[11px]">
                  No homework or tests assigned to this session.
                </p>
              )}
            </div>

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

      <CancelSessionDialog
        key={cancelling?.id ?? "no-cancellation"}
        open={Boolean(cancelling)}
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
