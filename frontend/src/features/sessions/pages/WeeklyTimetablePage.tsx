import GoogleCalendarConnection from "@/features/sessions/components/GoogleCalendarConnection";
import { getLanguage } from "@/shared/i18n";
import {
  formatUiMessage,
  type UiError,
  type UiMessage,
} from "@/shared/i18n/message";
import { formatNumber } from "@/shared/i18n/formatting";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
} from "lucide-react";
import {
  Button,
  Badge,
  Field,
  formatStatusLabel,
  InlineNotice,
  Modal,
  StatusBadge,
  statusTone,
  Toast,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import CancelSessionDialog from "@/features/sessions/components/CancelSessionDialog";
import TimetableConfigurationDialog from "@/features/sessions/components/TimetableConfigurationDialog";
import TimetableSlotSelect from "@/features/sessions/components/TimetableSlotSelect";
import {
  matchesSlot,
  slotTime,
  useTimetableConfiguration,
  type TimetableSlot,
} from "@/features/sessions/api/timetableApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session, SessionInput } from "@/features/sessions/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { dayjs } from "@/shared/utils/date";
import {
  buildTimetableRows,
  findSessionTimetableRow,
  hasOnlineMeeting,
} from "@/features/sessions/timetableModel";

type PortalRole = "Admin" | "Coordinator" | "Mentor" | "Student";
type Form = {
  classId: string;
  mentorId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink: string;
  notes: string;
};
const emptyForm: Form = {
  classId: "",
  mentorId: "",
  sessionDate: "",
  startTime: "",
  endTime: "",
  meetingLink: "",
  notes: "",
};
function vietnamToday() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function accessibleDate(value: string) {
  return getLanguage() === "en"
    ? value
    : dayjs(value).locale(getLanguage()).format("D MMMM YYYY");
}
const titles = {
  Coordinator: "schoolTitle",
  Mentor: "mentorTitle",
  Student: "studentTitle",
  Admin: "schoolTitle",
} as const;

function SessionCard({
  session,
  onSelect,
}: {
  session: Session;
  onSelect: (session: Session) => void;
}) {
  const { t } = useTranslation();
  const slotNumber = session.classSessionNumber ?? null;
  const slotLabel =
    slotNumber !== null
      ? t("timetable:classSession", { number: formatNumber(slotNumber) })
      : null;
  const online = hasOnlineMeeting(session.meetingLink);
  const description = t("timetable:cardLabel", {
    className: session.className,
    session: slotLabel ?? t("timetable:session"),
    date: accessibleDate(session.sessionDate),
    start: slotTime(session.startTime),
    end: slotTime(session.endTime),
  });
  return (
    <button
      type="button"
      onClick={() => onSelect(session)}
      aria-label={
        online
          ? t("timetable:cardOnline", { description: description })
          : description
      }
      className="grid w-full min-w-0 content-start gap-1 rounded-xl border border-line bg-brand-50 p-2.5 text-left transition-colors hover:bg-surface-muted"
    >
      {slotLabel || online ? (
        <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs leading-4">
          {slotLabel ? (
            <span className="font-semibold text-brand-800">{slotLabel}</span>
          ) : null}
          {online ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-medium text-[var(--green-700)]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[var(--green-700)]"
              />
              {t("timetable:online")}
            </span>
          ) : null}
        </span>
      ) : null}
      <span className="grid min-w-0 gap-0.5">
        <strong className="min-w-0 whitespace-normal break-words text-[13px] font-semibold leading-[18px] text-ink [overflow-wrap:anywhere]">
          {session.className}
        </strong>
        {session.title ? (
          <span className="min-w-0 break-words text-xs leading-4 text-ink-muted [overflow-wrap:anywhere]">
            {session.title}
          </span>
        ) : null}
        <span className="min-w-0 break-words text-xs leading-4 text-ink-muted [overflow-wrap:anywhere]">
          {session.mentorName}
        </span>
      </span>
      <span className="mt-0.5 flex min-w-0 flex-wrap items-center justify-between gap-x-1 gap-y-1">
        <time className="text-xs font-medium leading-4 tabular-nums text-brand-800">
          {slotTime(session.startTime)}–{slotTime(session.endTime)}
        </time>
        <Badge
          tone={statusTone(session.status)}
          className="min-h-5 px-1 py-0.5 text-[10px] font-semibold"
        >
          {formatStatusLabel(session.status)}
        </Badge>
      </span>
    </button>
  );
}

export default function WeeklyTimetablePage({ role }: { role: PortalRole }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const coordinator = role === "Coordinator";
  const configuration = useTimetableConfiguration();
  const slots = useMemo(
    () => configuration.data?.slots ?? [],
    [configuration.data],
  );
  const [settingsOpen, setSettingsOpen] = useState(
    search.get("configureSlots") === "true",
  );
  const [view, setView] = useState<"grid" | "table">("grid");
  const [selected, setSelected] = useState<Session | null>(null);
  const [editor, setEditor] = useState<{
    session: Session | null;
    form: Form;
  } | null>(null);
  const [cancelling, setCancelling] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<UiError>(null);
  const [feedback, setFeedback] = useState<UiMessage | null>(null);
  const [today, setToday] = useState(vietnamToday);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(vietnamToday()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const requested = search.get("week");
  const date =
    requested &&
    dayjs(requested).isValid() &&
    dayjs(requested).format("YYYY-MM-DD") === requested
      ? dayjs(requested).locale(getLanguage())
      : dayjs(today).locale(getLanguage());
  const monday = date.subtract((date.day() + 6) % 7, "day");
  const weekKey = monday.format("YYYY-MM-DD");
  const days = Array.from({ length: 7 }, (_, index) =>
    monday.add(index, "day"),
  );
  const filter = (name: string) =>
    coordinator && Number(search.get(name)) > 0
      ? Number(search.get(name))
      : undefined;
  const classId = filter("classId"),
    courseId = filter("courseId"),
    programId = filter("programId"),
    mentorId = filter("mentorId");
  const sessions = useApiResource(
    (signal) =>
      sessionsApi.listAll(
        {
          classId,
          courseId,
          programId,
          mentorId,
          fromDate: weekKey,
          toDate: monday.add(6, "day").format("YYYY-MM-DD"),
          excludeCancelled: true,
        },
        { signal },
      ),
    [weekKey, classId, courseId, programId, mentorId],
    {
      queryKey: [
        "sessions",
        "timetable",
        role,
        weekKey,
        classId,
        courseId,
        programId,
        mentorId,
      ],
    },
  );
  const options = useApiResource(
    (signal) => sessionsApi.options({ signal }),
    [],
    {
      queryKey: ["sessions", "options", role],
      enabled: coordinator,
    },
  );
  const all = useMemo(
    () =>
      (sessions.data ?? [])
        .filter((session) => session.status !== "Cancelled")
        .sort(
          (left, right) =>
            left.sessionDate.localeCompare(right.sessionDate) ||
            left.startTime.localeCompare(right.startTime) ||
            left.id - right.id,
        ),
    [sessions.data],
  );
  const rows = useMemo(() => buildTimetableRows(slots, all), [slots, all]);
  const rowBySession = useMemo(
    () =>
      new Map(
        all.map((session) => [
          session.id,
          findSessionTimetableRow(session, rows)?.key,
        ]),
      ),
    [all, rows],
  );
  const outsideHours = all.filter((session) => !rowBySession.get(session.id));
  const changeWeek = (value: string) => {
    const nextSearch = new URLSearchParams(search);
    nextSearch.set("week", value);
    setSearch(nextSearch);
  };
  const changeFilter = (name: string, value: string) => {
    const nextSearch = new URLSearchParams(search);
    if (value) nextSearch.set(name, value);
    else nextSearch.delete(name);
    const children =
      name === "programId"
        ? ["courseId", "classId"]
        : name === "courseId"
          ? ["classId"]
          : [];
    [...children, "programName", "courseName", "className", "returnTo"].forEach(
      (key) => nextSearch.delete(key),
    );
    setSearch(nextSearch);
  };
  const openSession = (session: Session) => {
    if (role === "Mentor")
      navigate(
        "/mentor/classes/" +
          session.classId +
          "/sessions/" +
          session.id +
          "?view=session&tab=overview",
      );
    else if (role === "Student")
      navigate(
        "/student/classes/" + session.classId + "/sessions/" + session.id,
      );
    else setSelected(session);
  };
  const openCreate = (sessionDate = weekKey, slot?: TimetableSlot) => {
    setError(null);
    setEditor({
      session: null,
      form: {
        ...emptyForm,
        classId: classId ? String(classId) : "",
        sessionDate,
        startTime: slot ? slotTime(slot.startTime) : "",
        endTime: slot ? slotTime(slot.endTime) : "",
      },
    });
  };
  const openEdit = (session: Session) => {
    setSelected(null);
    setError(null);
    setEditor({
      session,
      form: {
        classId: String(session.classId),
        mentorId: String(session.mentorId),
        sessionDate: session.sessionDate,
        startTime: slotTime(session.startTime),
        endTime: slotTime(session.endTime),
        meetingLink: session.meetingLink ?? "",
        notes: session.notes ?? "",
      },
    });
  };
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    await queryClient.invalidateQueries({ queryKey: ["classes"] });
    await queryClient.invalidateQueries({ queryKey: ["coordinator"] });
  };
  const save = async () => {
    if (!editor || pending.current) return;
    const form = editor.form;
    if (!slots.some((slot) => matchesSlot(slot, form.startTime, form.endTime)))
      return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const input: SessionInput = {
        classId: Number(form.classId),
        mentorId: Number(form.mentorId),
        sessionDate: form.sessionDate,
        startTime: form.startTime,
        endTime: form.endTime,
        meetingLink: form.meetingLink.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editor.session)
        await sessionsApi.updateSchedule(editor.session.id, {
          ...input,
          expectedUpdatedAt: editor.session.updatedAt,
        });
      else await sessionsApi.create(input);
      const assignedClass = classes.find((item) => item.id === input.classId);
      const outsideFilters =
        (classId && input.classId !== classId) ||
        (mentorId && input.mentorId !== mentorId) ||
        (courseId && assignedClass?.courseId !== courseId) ||
        (programId && assignedClass?.programId !== programId);
      const outsideWeek =
        form.sessionDate < weekKey ||
        form.sessionDate > monday.add(6, "day").format("YYYY-MM-DD");
      if (outsideFilters || outsideWeek) {
        const nextSearch = new URLSearchParams(search);
        if (outsideFilters)
          [
            "classId",
            "courseId",
            "programId",
            "mentorId",
            "className",
            "courseName",
            "programName",
            "returnTo",
          ].forEach((key) => nextSearch.delete(key));
        nextSearch.set("week", form.sessionDate);
        setSearch(nextSearch);
      }
      setEditor(null);
      setFeedback({
        key: editor.session ? "timetable:updated" : "timetable:created",
      });
      await refresh();
    } catch (failure) {
      setError(normalizeApiError(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const cancelSession = async (reason: string) => {
    if (!cancelling || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await sessionsApi.cancel(cancelling.id, cancelling.updatedAt, reason);
      setCancelling(null);
      setFeedback({ key: "timetable:cancelled" });
      await refresh();
    } catch (failure) {
      setError(normalizeApiError(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const closeSettings = () => {
    setSettingsOpen(false);
    if (search.has("configureSlots")) {
      const nextSearch = new URLSearchParams(search);
      nextSearch.delete("configureSlots");
      setSearch(nextSearch, { replace: true });
    }
  };
  const classes = options.data?.classes ?? [];
  const programs = Array.from(
    new Map(
      classes.map((item) => [item.programId, item.programName]),
    ).entries(),
  );
  const courses = Array.from(
    new Map(
      classes
        .filter((item) => !programId || item.programId === programId)
        .map((item) => [item.courseId, item.courseName]),
    ).entries(),
  );
  const filteredClasses = classes.filter(
    (item) =>
      (!programId || item.programId === programId) &&
      (!courseId || item.courseId === courseId),
  );
  const schedulable = classes.filter((item) => item.canSchedule);
  const canSchedule =
    coordinator &&
    slots.length > 0 &&
    !configuration.error &&
    !configuration.loading;
  const editable = (session: Session) =>
    coordinator &&
    session.status === "Upcoming" &&
    dayjs(session.sessionDate + "T" + session.startTime + "+07:00").isAfter(
      dayjs(),
    );
  const updateForm = (input: Partial<Form>) =>
    setEditor((current) =>
      current ? { ...current, form: { ...current.form, ...input } } : current,
    );

  return (
    <div className="w-full min-w-0 space-y-5 text-ink">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {coordinator && classId ? (
            <Link
              to={"/coordinator/classes/" + classId + "/sessions"}
              className="mb-3 inline-flex items-center gap-1 text-sm text-brand-700"
            >
              <ChevronLeft size={16} /> {t("timetable:backClass")}
            </Link>
          ) : null}
          <h1 className="m-0 text-xl font-bold">
            {t(`timetable:${titles[role]}`)}
          </h1>
          <p className="mb-0 mt-2 text-sm text-ink-muted">
            {coordinator
              ? t("timetable:manageDescription")
              : t("timetable:ownDescription")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GoogleCalendarConnection />
          {coordinator ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                icon={Settings2}
                disabled={configuration.loading || Boolean(configuration.error)}
                onClick={() => setSettingsOpen(true)}
              >
                {t("timetable:configure")}
              </Button>
              <Button
                icon={Plus}
                disabled={
                  !canSchedule || options.loading || Boolean(options.error)
                }
                onClick={() => openCreate()}
              >
                {t("timetable:create")}
              </Button>
            </div>
          ) : null}
        </div>
      </header>

      {configuration.error ? (
        <InlineNotice tone="warning" title={t("timetable:slotsFailed")}>
          {t("timetable:slotsFailedHelp")}{" "}
          <Button variant="outline" size="sm" onClick={configuration.reload}>
            {t("common:actions.retry")}
          </Button>
        </InlineNotice>
      ) : coordinator && !configuration.loading && !slots.length ? (
        <InlineNotice tone="info" title={t("timetable:configureTitle")}>
          {t("timetable:configureHelp")}
        </InlineNotice>
      ) : null}

      {coordinator ? (
        <section
          className="grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 xl:grid-cols-4"
          aria-label={t("timetable:filters")}
        >
          <Field label={t("timetable:program")}>
            <select
              value={programId ?? ""}
              disabled={options.loading || Boolean(options.error)}
              onChange={(event) =>
                changeFilter("programId", event.target.value)
              }
            >
              <option value="">{t("timetable:allPrograms")}</option>
              {programs.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("timetable:course")}>
            <select
              value={courseId ?? ""}
              disabled={options.loading || Boolean(options.error)}
              onChange={(event) => changeFilter("courseId", event.target.value)}
            >
              <option value="">{t("timetable:allCourses")}</option>
              {courses.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("timetable:class")}>
            <select
              value={classId ?? ""}
              disabled={options.loading || Boolean(options.error)}
              onChange={(event) => changeFilter("classId", event.target.value)}
            >
              <option value="">{t("timetable:allClasses")}</option>
              {filteredClasses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("timetable:mentor")}>
            <select
              value={mentorId ?? ""}
              disabled={options.loading || Boolean(options.error)}
              onChange={(event) => changeFilter("mentorId", event.target.value)}
            >
              <option value="">{t("timetable:allMentors")}</option>
              {options.data?.mentors.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          {options.error ? (
            <div className="sm:col-span-2 xl:col-span-4">
              <InlineNotice tone="warning" title={t("timetable:optionsFailed")}>
                <Button variant="outline" size="sm" onClick={options.reload}>
                  {t("common:actions.retry")}
                </Button>
              </InlineNotice>
            </div>
          ) : null}
        </section>
      ) : null}

      <section
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-4"
        aria-label={t("timetable:navigation")}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <Button
            variant="outline"
            aria-label={t("timetable:previousWeek")}
            onClick={() =>
              changeWeek(monday.subtract(7, "day").format("YYYY-MM-DD"))
            }
          >
            <ChevronLeft size={16} />
          </Button>
          <strong className="text-sm font-semibold tabular-nums sm:text-base">
            {monday.format("D MMM")} –{" "}
            {monday.add(6, "day").format("D MMM YYYY")}
          </strong>
          <Button
            variant="outline"
            aria-label={t("timetable:nextWeek")}
            onClick={() =>
              changeWeek(monday.add(7, "day").format("YYYY-MM-DD"))
            }
          >
            <ChevronRight size={16} />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => changeWeek(today)}>
            {t("timetable:today")}
          </Button>
          <label className="sr-only" htmlFor="timetable-week">
            {t("timetable:chooseWeek")}
          </label>
          <input
            id="timetable-week"
            className="hidden w-36 min-w-0 text-sm sm:block"
            type="date"
            value={weekKey}
            onChange={(event) => {
              if (event.target.value) changeWeek(event.target.value);
            }}
          />
          <div className="flex gap-1 rounded-xl border border-line p-1">
            <Button
              variant={view === "grid" ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={view === "grid"}
              aria-label={t("timetable:gridView")}
              onClick={() => setView("grid")}
            >
              {t("timetable:week")}
            </Button>
            <Button
              variant={view === "table" ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={view === "table"}
              aria-label={t("timetable:tableView")}
              onClick={() => setView("table")}
            >
              {t("timetable:list")}
            </Button>
          </div>
        </div>
      </section>

      {sessions.loading ? (
        <SkeletonState />
      ) : sessions.error ? (
        <ErrorState error={sessions.error} onRetry={sessions.reload} />
      ) : !all.length && (!slots.length || view === "table") ? (
        <div className="rounded-2xl border border-line bg-white px-5 py-16 text-center">
          <CalendarDays size={28} className="mx-auto mb-4 text-brand-700" />
          <h2 className="text-base font-semibold">{t("timetable:empty")}</h2>
          <p className="text-sm text-ink-muted">{t("timetable:emptyHelp")}</p>
        </div>
      ) : view === "table" ? (
        <section
          className="overflow-hidden rounded-2xl border border-line bg-white"
          aria-label={t("timetable:weeklySessions")}
        >
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="border-b border-line bg-surface-muted text-ink-muted">
                <tr>
                  {[
                    t("timetable:date"),
                    t("timetable:slotTime"),
                    t("timetable:class"),
                    t("timetable:mentor"),
                    t("timetable:status"),
                    "",
                  ].map((text, index) => (
                    <th
                      className={
                        "px-4 py-3 font-medium " + (index === 5 ? "w-24" : "")
                      }
                      key={index}
                    >
                      {text}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {all.map((session) => (
                  <tr
                    key={session.id}
                    className="border-b border-line last:border-0"
                  >
                    <td className="px-4 py-4 tabular-nums">
                      {dayjs(session.sessionDate)
                        .locale(getLanguage())
                        .format("ddd, D MMM")}
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-xs text-ink-muted">
                        {session.classSessionNumber != null
                          ? t("timetable:classSession", {
                              number: formatNumber(session.classSessionNumber),
                            })
                          : null}
                      </div>
                      <span className="tabular-nums">
                        {slotTime(session.startTime)}–
                        {slotTime(session.endTime)}
                      </span>
                    </td>
                    <td className="break-words px-4 py-4 font-semibold [overflow-wrap:anywhere]">
                      {session.className}
                    </td>
                    <td className="break-words px-4 py-4 [overflow-wrap:anywhere]">
                      {session.mentorName}
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={session.status} />
                    </td>
                    <td className="px-3 py-4">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openSession(session)}
                      >
                        {t("timetable:open")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 p-3 md:hidden">
            {all.map((session) => (
              <div key={session.id}>
                <p className="mb-2 mt-0 text-xs font-semibold">
                  {dayjs(session.sessionDate)
                    .locale(getLanguage())
                    .format("ddd, D MMM")}
                </p>
                <SessionCard session={session} onSelect={openSession} />
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div
            className="hidden overflow-hidden rounded-2xl border border-line bg-white min-[1100px]:block"
            data-testid="timetable-desktop"
          >
            <section
              className="grid grid-cols-[116px_repeat(7,minmax(0,1fr))]"
              aria-label={t(`timetable:${titles[role]}`)}
            >
              <div className="grid content-center border-b border-line bg-surface-muted px-3 py-4 text-xs text-ink-muted">
                {t("timetable:schoolSlots")}
              </div>
              {days.map((day, index) => (
                <header
                  key={index}
                  className={
                    "border-b border-line px-2 py-4 text-center " +
                    (day.format("YYYY-MM-DD") === today
                      ? "bg-brand-50"
                      : "bg-surface-muted")
                  }
                >
                  <span className="block text-xs text-ink-muted">
                    {day.format("ddd")}
                  </span>
                  <strong
                    className={
                      "mt-1 block text-lg font-semibold tabular-nums " +
                      (day.format("YYYY-MM-DD") === today
                        ? "text-brand-700"
                        : "")
                    }
                  >
                    {day.format("D MMM")}
                  </strong>
                </header>
              ))}
              {rows.map((row) => (
                <div className="contents" key={row.key}>
                  <div className="grid content-start gap-1 border-b border-line px-3 py-5 text-xs text-ink-muted">
                    <strong className="whitespace-nowrap font-semibold">
                      {t("timetable:schoolSlot", {
                        number: formatNumber(row.number),
                      })}
                    </strong>
                    <span className="whitespace-nowrap tabular-nums">
                      {slotTime(row.startTime)}
                    </span>
                    <span className="whitespace-nowrap tabular-nums">
                      {slotTime(row.endTime)}
                    </span>
                  </div>
                  {days.map((day) => {
                    const cell = all.filter(
                      (session) =>
                        session.sessionDate === day.format("YYYY-MM-DD") &&
                        rowBySession.get(session.id) === row.key,
                    );
                    return (
                      <div
                        key={day.format("YYYY-MM-DD")}
                        className={
                          "grid min-w-0 content-start gap-2 border-b border-l border-line p-2 " +
                          (canSchedule ? "cursor-pointer" : "")
                        }
                        onClick={
                          canSchedule
                            ? (event) => {
                                if (event.target === event.currentTarget)
                                  openCreate(day.format("YYYY-MM-DD"), row);
                              }
                            : undefined
                        }
                      >
                        {cell.length ? (
                          cell.map((session) => (
                            <SessionCard
                              key={session.id}
                              session={session}
                              onSelect={openSession}
                            />
                          ))
                        ) : !canSchedule ? (
                          <span
                            aria-hidden="true"
                            className="grid min-h-20 place-content-center text-xs text-ink-subtle"
                          >
                            —
                          </span>
                        ) : null}
                        {canSchedule ? (
                          <Button
                            className={
                              cell.length
                                ? "w-full min-w-0 text-xs"
                                : "min-h-20 w-full text-xs"
                            }
                            variant="ghost"
                            size="sm"
                            aria-label={t("timetable:assignLabel", {
                              date: accessibleDate(day.format("YYYY-MM-DD")),
                              slot: t("timetable:schoolSlot", {
                                number: formatNumber(row.number),
                              }),
                            })}
                            onClick={() =>
                              openCreate(day.format("YYYY-MM-DD"), row)
                            }
                          >
                            <Plus size={16} />
                            <span>{t("timetable:assign")}</span>
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </section>
          </div>
          {outsideHours.length ? (
            <section
              className="hidden rounded-2xl border border-line bg-white p-4 min-[1100px]:block"
              aria-label={t("timetable:outside")}
            >
              <h2 className="mb-1 mt-0 text-sm font-semibold">
                {t("timetable:outside")}
              </h2>
              <p className="mb-4 mt-0 text-sm text-ink-muted">
                {t("timetable:outsideHelp")}
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {outsideHours.map((session) => (
                  <div key={session.id}>
                    <p className="mb-2 mt-0 text-xs text-ink-muted">
                      {dayjs(session.sessionDate)
                        .locale(getLanguage())
                        .format("ddd, D MMM")}
                    </p>
                    <SessionCard session={session} onSelect={openSession} />
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          <section
            className="grid gap-3 min-[1100px]:hidden"
            aria-label={t("timetable:mobileView", {
              title: t(`timetable:${titles[role]}`),
            })}
            data-testid="timetable-mobile"
          >
            {days.map((day) => {
              const daily = all.filter(
                (session) => session.sessionDate === day.format("YYYY-MM-DD"),
              );
              return (
                <article
                  className="rounded-2xl border border-line bg-white p-4"
                  key={day.format("YYYY-MM-DD")}
                >
                  <header className="mb-3 flex items-center justify-between gap-3">
                    <h2 className="m-0 text-sm font-semibold">
                      {day.format("dddd, D MMM")}
                    </h2>
                    {canSchedule ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("timetable:createOnDate", {
                          date: accessibleDate(day.format("YYYY-MM-DD")),
                        })}
                        onClick={() => openCreate(day.format("YYYY-MM-DD"))}
                      >
                        <Plus size={16} />
                      </Button>
                    ) : null}
                  </header>
                  <div className="grid gap-3">
                    {daily.length ? (
                      daily.map((session) => (
                        <SessionCard
                          key={session.id}
                          session={session}
                          onSelect={openSession}
                        />
                      ))
                    ) : (
                      <p className="m-0 text-sm text-ink-muted">
                        {t("timetable:noScheduled")}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}
      <p className="m-0 text-xs text-ink-muted">{t("timetable:slotHelp")}</p>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.className ?? t("timetable:details")}
        footer={
          <>
            {selected && canSchedule ? (
              <Button
                variant="outline"
                icon={Plus}
                onClick={() => {
                  const day = selected.sessionDate;
                  const row = findSessionTimetableRow(selected, rows);
                  setSelected(null);
                  openCreate(day, row);
                }}
              >
                {t("timetable:assignAnother")}
              </Button>
            ) : null}
            {selected && editable(selected) ? (
              <Button
                variant="outline"
                disabled={!canSchedule}
                onClick={() => openEdit(selected)}
              >
                {t("timetable:edit")}
              </Button>
            ) : null}
            {selected ? (
              <Link
                className="inline-flex min-h-10 items-center rounded-xl border border-line px-4 text-sm font-semibold text-brand-700"
                to={
                  (role === "Admin" ? "/admin/academic" : "/coordinator") +
                  "/classes/" +
                  selected.classId +
                  "/sessions"
                }
              >
                {t("timetable:openClass")}
              </Link>
            ) : null}
            <Button variant="outline" onClick={() => setSelected(null)}>
              {t("common:actions.close")}
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="grid min-w-0 gap-4 text-sm">
            <p className="m-0 font-semibold">
              {dayjs(selected.sessionDate)
                .locale(getLanguage())
                .format("dddd, D MMMM YYYY")}{" "}
              · {slotTime(selected.startTime)}–{slotTime(selected.endTime)}
            </p>
            <StatusBadge status={selected.status} />
            <p className="m-0 break-words text-ink-muted">
              {t("timetable:mentorName", { name: selected.mentorName })}
            </p>
            {selected.title ? (
              <p className="m-0 break-words font-semibold">{selected.title}</p>
            ) : null}
            {selected.notes ? (
              <p className="m-0 whitespace-pre-wrap break-words text-ink-muted [overflow-wrap:anywhere]">
                {selected.notes}
              </p>
            ) : null}
            {selected.meetingLink &&
            /^https?:\/\//i.test(selected.meetingLink) ? (
              <a
                className="break-all text-brand-700 underline"
                href={selected.meetingLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("timetable:meeting")}
              </a>
            ) : null}
            {editable(selected) ? (
              <Button
                className="justify-self-start"
                variant="danger"
                onClick={() => {
                  setCancelling(selected);
                  setSelected(null);
                }}
              >
                {t("timetable:cancelSession")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(editor)}
        onClose={busy ? undefined : () => setEditor(null)}
        title={editor?.session ? t("timetable:edit") : t("timetable:create")}
        description={t("timetable:editorDescription")}
        footer={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setEditor(null)}
            >
              {t("common:actions.cancel")}
            </Button>
            <Button
              isLoading={busy}
              disabled={
                busy ||
                !editor?.form.classId ||
                !editor.form.mentorId ||
                !editor.form.sessionDate ||
                !slots.some((slot) =>
                  matchesSlot(slot, editor.form.startTime, editor.form.endTime),
                ) ||
                Boolean(options.error) ||
                options.loading
              }
              onClick={save}
            >
              {editor?.session
                ? t("common:actions.saveChanges")
                : t("timetable:create")}
            </Button>
          </>
        }
      >
        {error ? (
          <div className="mb-4">
            <InlineNotice tone="danger" title={t("timetable:saveFailed")}>
              {formatUiMessage(error)}
            </InlineNotice>
          </div>
        ) : null}
        {editor ? (
          <fieldset
            disabled={busy}
            className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2"
          >
            <legend className="sr-only">{t("timetable:schedule")}</legend>
            <Field label={t("timetable:class")} required>
              <select
                value={editor.form.classId}
                disabled={Boolean(editor.session)}
                onChange={(event) =>
                  updateForm({ classId: event.target.value })
                }
              >
                <option value="">{t("timetable:selectClass")}</option>
                {schedulable.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
                {editor.session &&
                !schedulable.some(
                  (item) => item.id === editor.session?.classId,
                ) ? (
                  <option value={editor.session.classId}>
                    {editor.session.className}
                  </option>
                ) : null}
              </select>
            </Field>
            <Field label={t("timetable:mentor")} required>
              <select
                value={editor.form.mentorId}
                onChange={(event) =>
                  updateForm({ mentorId: event.target.value })
                }
              >
                <option value="">{t("timetable:selectMentor")}</option>
                {options.data?.mentors.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("timetable:date")} required>
              <input
                type="date"
                value={editor.form.sessionDate}
                onChange={(event) =>
                  updateForm({ sessionDate: event.target.value })
                }
              />
            </Field>
            <Field label={t("timetable:schoolTimeSlot")} required>
              <TimetableSlotSelect
                disabled={busy}
                startTime={editor.form.startTime}
                endTime={editor.form.endTime}
                onChange={(startTime, endTime) =>
                  updateForm({ startTime, endTime })
                }
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("timetable:meetingUrl")}>
                <input
                  type="url"
                  value={editor.form.meetingLink}
                  onChange={(event) =>
                    updateForm({ meetingLink: event.target.value })
                  }
                />
              </Field>
            </div>
            {!editor.session ? (
              <div className="sm:col-span-2">
                <Field label={t("timetable:notes")}>
                  <textarea
                    rows={3}
                    value={editor.form.notes}
                    onChange={(event) =>
                      updateForm({ notes: event.target.value })
                    }
                  />
                </Field>
              </div>
            ) : null}
          </fieldset>
        ) : null}
      </Modal>
      {coordinator && settingsOpen && configuration.data ? (
        <TimetableConfigurationDialog
          configuration={configuration.data}
          onClose={closeSettings}
          onSaved={() => setFeedback({ key: "timetable:slotsSaved" })}
        />
      ) : null}
      {cancelling ? (
        <CancelSessionDialog
          key={cancelling.id}
          open
          busy={busy}
          error={formatUiMessage(error)}
          onCancel={() => {
            setCancelling(null);
            setError(null);
          }}
          onConfirm={cancelSession}
        />
      ) : null}
      {feedback ? (
        <Toast tone="success" onClose={() => setFeedback(null)}>
          {formatUiMessage(feedback)}
        </Toast>
      ) : null}
    </div>
  );
}
