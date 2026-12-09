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
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  List,
  Plus,
  RotateCcw,
  Settings2,
  Video,
} from "lucide-react";
import {
  Button,
  Field,
  formatStatusLabel,
  InlineNotice,
  Modal,
  StatusBadge,
  Toast,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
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
import { cn } from "@/shared/utils/cn";
import { dayjs } from "@/shared/utils/date";
import {
  buildTimetableRows,
  findSessionTimetableRow,
  isOnlineSession,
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

function vietnamClock() {
  const vn = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString();
  return { date: vn.slice(0, 10), time: vn.slice(11, 16) };
}

function accessibleDate(value: string) {
  return getLanguage() === "en"
    ? value
    : dayjs(value).locale(getLanguage()).format("D MMMM YYYY");
}

function displayHostPath(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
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
  clock,
}: {
  session: Session;
  onSelect: (session: Session) => void;
  clock: { date: string; time: string };
}) {
  const { t } = useTranslation();
  const slotNumber = session.classSessionNumber ?? null;
  const slotLabel =
    slotNumber !== null
      ? t("timetable:classSession", { number: formatNumber(slotNumber) })
      : null;
  const online = isOnlineSession(session);
  const start = slotTime(session.startTime);
  const end = slotTime(session.endTime);
  const isDone = session.status === "Done";
  const isLive =
    session.status === "Upcoming" &&
    session.sessionDate === clock.date &&
    start <= clock.time &&
    clock.time < end;

  const description = t("timetable:cardLabel", {
    className: session.className,
    session: slotLabel ?? t("timetable:session"),
    date: accessibleDate(session.sessionDate),
    start,
    end,
  });

  return (
    <button
      type="button"
      onClick={() => onSelect(session)}
      aria-label={
        online ? t("timetable:cardOnline", { description }) : description
      }
      className={cn(
        "group/card grid w-full min-w-0 content-start gap-1 rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
        isLive
          ? "border-emerald-300 bg-emerald-50/75 hover:border-emerald-400 hover:bg-emerald-50"
          : isDone
            ? "border-line bg-surface-muted/55 hover:border-line-dark hover:bg-surface-muted/90"
            : "border-brand-200/80 bg-brand-50/55 hover:border-brand-300 hover:bg-brand-50/90",
      )}
    >
      {slotLabel || online ? (
        <span className="flex min-w-0 items-center justify-between gap-1.5 text-[11px] leading-4">
          {slotLabel ? (
            <span
              className={cn(
                "truncate font-semibold tabular-nums",
                isLive
                  ? "text-emerald-700"
                  : isDone
                    ? "text-ink-muted"
                    : "text-brand-700",
              )}
            >
              {slotLabel}
            </span>
          ) : null}
          {online ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-700">
              <Video size={11} aria-hidden="true" className="shrink-0" />
              {t("timetable:online")}
            </span>
          ) : null}
        </span>
      ) : null}

      <span className="grid min-w-0">
        <strong className="min-w-0 truncate text-[13px] font-bold leading-[18px] text-ink transition-colors group-hover/card:text-brand-700">
          {session.className}
        </strong>
        {session.title ? (
          <span className="min-w-0 truncate text-[11px] leading-4 text-ink-muted">
            {session.title}
          </span>
        ) : null}
        <span className="min-w-0 truncate text-[11px] leading-4 text-ink-muted">
          {session.mentorName}
        </span>
      </span>

      <span className="mt-0.5 flex min-w-0 flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10px] leading-4">
        <time className="font-semibold tabular-nums text-ink-muted">
          {start}–{end}
        </time>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 font-semibold",
            isLive || isDone ? "text-emerald-700" : "text-amber-700",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              isLive || isDone ? "bg-emerald-500" : "bg-amber-500",
            )}
          />
          {formatStatusLabel(session.status)}
        </span>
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
  const [clock, setClock] = useState(vietnamClock);
  const today = clock.date;

  useEffect(() => {
    const timer = window.setInterval(() => setClock(vietnamClock()), 60_000);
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
  const sunday = monday.add(6, "day");
  const weekKey = monday.format("YYYY-MM-DD");
  const todayMondayKey = dayjs(today)
    .subtract((dayjs(today).day() + 6) % 7, "day")
    .format("YYYY-MM-DD");
  const isCurrentWeek = weekKey === todayMondayKey;
  const days = Array.from({ length: 7 }, (_, index) =>
    monday.add(index, "day"),
  );

  const weekRangeLabel =
    monday.month() === sunday.month() && monday.year() === sunday.year()
      ? `${monday.format("D")} – ${sunday.format("D MMM, YYYY")}`
      : `${monday.format("D MMM")} – ${sunday.format("D MMM, YYYY")}`;

  const filter = (name: string) =>
    coordinator && Number(search.get(name)) > 0
      ? Number(search.get(name))
      : undefined;
  const classId = filter("classId"),
    courseId = filter("courseId"),
    programId = filter("programId"),
    mentorId = filter("mentorId");
  const hasActiveFilters = Boolean(
    programId || courseId || classId || mentorId,
  );

  const sessions = useApiResource(
    (signal) =>
      sessionsApi.listAll(
        {
          classId,
          courseId,
          programId,
          mentorId,
          fromDate: weekKey,
          toDate: sunday.format("YYYY-MM-DD"),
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
  const onlineCount = useMemo(
    () => all.filter((session) => isOnlineSession(session)).length,
    [all],
  );
  const countByDay = useMemo(() => {
    const map = new Map<string, number>();
    all.forEach((session) => {
      map.set(session.sessionDate, (map.get(session.sessionDate) ?? 0) + 1);
    });
    return map;
  }, [all]);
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
  const activeRowKeys = useMemo(() => {
    const set = new Set<string>();
    rowBySession.forEach((rowKey) => {
      if (rowKey) set.add(rowKey);
    });
    return set;
  }, [rowBySession]);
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
  const clearAllFilters = () => {
    const nextSearch = new URLSearchParams(search);
    [
      "programId",
      "courseId",
      "classId",
      "mentorId",
      "programName",
      "courseName",
      "className",
      "returnTo",
    ].forEach((key) => nextSearch.delete(key));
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
        form.sessionDate > sunday.format("YYYY-MM-DD");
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
    <div className="w-full min-w-0 space-y-4 text-ink">
      <WorkspacePageHeader
        backLink={
          coordinator && classId ? (
            <Link
              to={"/coordinator/classes/" + classId + "/sessions"}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-brand-700"
            >
              <ChevronLeft size={15} /> {t("timetable:backClass")}
            </Link>
          ) : undefined
        }
        title={t(`timetable:${titles[role]}`)}
        count={
          !sessions.loading && all.length > 0
            ? t("timetable:summarySessions", {
                count: formatNumber(all.length),
              })
            : null
        }
        badge={
          !sessions.loading && onlineCount > 0 ? (
            <span className="inline-flex h-6 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold tabular-nums text-emerald-700">
              <Video size={12} aria-hidden="true" />
              {t("timetable:summaryOnline", {
                count: formatNumber(onlineCount),
              })}
            </span>
          ) : undefined
        }
        actions={
          <>
            <GoogleCalendarConnection />
            {coordinator ? (
              <>
                <Button
                  variant="secondary"
                  icon={Settings2}
                  disabled={
                    configuration.loading || Boolean(configuration.error)
                  }
                  onClick={() => setSettingsOpen(true)}
                  className="h-10 rounded-xl px-3.5"
                >
                  {t("timetable:configure")}
                </Button>
                <Button
                  icon={Plus}
                  disabled={
                    !canSchedule || options.loading || Boolean(options.error)
                  }
                  onClick={() => openCreate()}
                  className="h-10 rounded-xl px-4"
                >
                  {t("timetable:create")}
                </Button>
              </>
            ) : null}
          </>
        }
      />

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
          className="rounded-2xl border border-line bg-surface p-3.5 shadow-xs sm:px-4"
          aria-label={t("timetable:filters")}
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
                onChange={(event) =>
                  changeFilter("courseId", event.target.value)
                }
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
                onChange={(event) =>
                  changeFilter("classId", event.target.value)
                }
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
                onChange={(event) =>
                  changeFilter("mentorId", event.target.value)
                }
              >
                <option value="">{t("timetable:allMentors")}</option>
                {options.data?.mentors.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {hasActiveFilters ? (
            <div className="mt-2.5 flex justify-end border-t border-line/60 pt-2.5">
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-brand-700"
              >
                <RotateCcw size={13} aria-hidden="true" />
                {t("timetable:clearFilters")}
              </button>
            </div>
          ) : null}
          {options.error ? (
            <div className="mt-3">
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
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 shadow-xs"
        aria-label={t("timetable:navigation")}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-line bg-surface-muted/45 p-0.5">
            <button
              type="button"
              aria-label={t("timetable:previousWeek")}
              onClick={() =>
                changeWeek(monday.subtract(7, "day").format("YYYY-MM-DD"))
              }
              className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <strong className="px-3 text-sm font-bold tracking-tight tabular-nums text-ink sm:text-[15px]">
              {weekRangeLabel}
            </strong>
            <button
              type="button"
              aria-label={t("timetable:nextWeek")}
              onClick={() =>
                changeWeek(monday.add(7, "day").format("YYYY-MM-DD"))
              }
              className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => changeWeek(today)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600",
              isCurrentWeek
                ? "border-brand-200 bg-brand-50 text-brand-700"
                : "border-line bg-surface text-ink hover:border-brand-300 hover:text-brand-700",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                isCurrentWeek ? "bg-brand-600" : "bg-ink-subtle",
              )}
            />
            {t("timetable:today")}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="timetable-week">
            {t("timetable:chooseWeek")}
          </label>
          <input
            id="timetable-week"
            className="hidden h-9 w-[142px] min-w-0 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium tabular-nums text-ink transition-colors hover:border-line-dark sm:block"
            type="date"
            value={weekKey}
            onChange={(event) => {
              if (event.target.value) changeWeek(event.target.value);
            }}
          />
          <div className="inline-flex items-center gap-0.5 rounded-xl border border-line bg-surface-muted/70 p-0.5">
            <button
              type="button"
              aria-pressed={view === "grid"}
              aria-label={t("timetable:gridView")}
              onClick={() => setView("grid")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all",
                view === "grid"
                  ? "bg-surface text-brand-700 shadow-xs"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <CalendarDays size={14} aria-hidden="true" />
              {t("timetable:week")}
            </button>
            <button
              type="button"
              aria-pressed={view === "table"}
              aria-label={t("timetable:tableView")}
              onClick={() => setView("table")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all",
                view === "table"
                  ? "bg-surface text-brand-700 shadow-xs"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <List size={14} aria-hidden="true" />
              {t("timetable:list")}
            </button>
          </div>
        </div>
      </section>

      {sessions.loading ? (
        <SkeletonState />
      ) : sessions.error ? (
        <ErrorState error={sessions.error} onRetry={sessions.reload} />
      ) : !all.length && (!slots.length || view === "table") ? (
        <div className="rounded-2xl border border-line bg-surface px-5 py-14 text-center shadow-xs">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <CalendarDays size={22} aria-hidden="true" />
          </div>
          <h2 className="m-0 text-base font-bold text-ink">
            {t("timetable:empty")}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t("timetable:emptyHelp")}
          </p>
        </div>
      ) : view === "table" ? (
        <section
          className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs"
          aria-label={t("timetable:weeklySessions")}
        >
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="border-b border-line bg-surface-muted/65 text-xs font-semibold uppercase tracking-wider text-ink-muted">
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
                      className={cn(
                        "px-4 py-3 font-semibold",
                        index === 5 ? "w-28 text-right" : "",
                      )}
                      key={index}
                    >
                      {text}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {all.map((session) => {
                  const online = isOnlineSession(session);
                  const isTodayRow = session.sessionDate === today;
                  return (
                    <tr
                      key={session.id}
                      className={cn(
                        "transition-colors hover:bg-surface-hover",
                        isTodayRow ? "bg-brand-50/25" : "",
                      )}
                    >
                      <td className="px-4 py-3.5 tabular-nums">
                        <span className="font-semibold text-ink">
                          {dayjs(session.sessionDate)
                            .locale(getLanguage())
                            .format("ddd, D MMM")}
                        </span>
                        {isTodayRow ? (
                          <span className="ml-2 inline-flex rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            {t("timetable:today")}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {session.classSessionNumber != null ? (
                            <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-bold text-brand-700 tabular-nums">
                              {t("timetable:classSession", {
                                number: formatNumber(
                                  session.classSessionNumber,
                                ),
                              })}
                            </span>
                          ) : null}
                          {online ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <Video size={11} aria-hidden="true" />
                              {t("timetable:online")}
                            </span>
                          ) : null}
                        </div>
                        <span className="mt-1 block text-xs font-medium tabular-nums text-ink-muted">
                          {slotTime(session.startTime)}–
                          {slotTime(session.endTime)}
                        </span>
                      </td>
                      <td className="break-words px-4 py-3.5 [overflow-wrap:anywhere]">
                        <span className="block font-bold text-ink">
                          {session.className}
                        </span>
                        {session.title ? (
                          <span className="mt-0.5 block text-xs text-ink-muted">
                            {session.title}
                          </span>
                        ) : null}
                      </td>
                      <td className="break-words px-4 py-3.5 text-ink-muted [overflow-wrap:anywhere]">
                        {session.mentorName}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={session.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openSession(session)}
                        >
                          {t("timetable:open")}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 p-3 md:hidden">
            {all.map((session) => (
              <div key={session.id}>
                <p className="mb-1.5 mt-0 text-xs font-bold text-ink-muted">
                  {dayjs(session.sessionDate)
                    .locale(getLanguage())
                    .format("ddd, D MMM")}
                </p>
                <SessionCard
                  session={session}
                  onSelect={openSession}
                  clock={clock}
                />
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          <div
            className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-xs min-[1100px]:block"
            data-testid="timetable-desktop"
          >
            <section
              className="grid grid-cols-[120px_repeat(7,minmax(0,1fr))]"
              aria-label={t(`timetable:${titles[role]}`)}
            >
              <div className="flex flex-col justify-center gap-0.5 border-b border-line bg-surface-muted/65 px-3.5 py-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("timetable:schoolSlots")}
                </span>
              </div>
              {days.map((day, index) => {
                const dayKey = day.format("YYYY-MM-DD");
                const isToday = dayKey === today;
                const dayCount = countByDay.get(dayKey) ?? 0;
                return (
                  <header
                    key={index}
                    className={cn(
                      "border-b border-l border-line px-2 py-2.5 text-center transition-colors",
                      isToday ? "bg-brand-50/70" : "bg-surface-muted/65",
                    )}
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <span
                        className={cn(
                          "text-[11px] font-bold uppercase tracking-wider",
                          isToday ? "text-brand-700" : "text-ink-muted",
                        )}
                      >
                        {day.format("ddd")}
                      </span>
                      {dayCount > 0 ? (
                        <span
                          className={cn(
                            "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                            isToday
                              ? "bg-brand-600/15 text-brand-800"
                              : "bg-surface text-ink-muted ring-1 ring-line",
                          )}
                        >
                          {formatNumber(dayCount)}
                        </span>
                      ) : null}
                    </div>
                    <strong
                      className={cn(
                        "mt-1.5 inline-flex items-center justify-center text-[15px] font-bold tabular-nums leading-6",
                        isToday
                          ? "rounded-full bg-brand-600 px-2.5 py-0.5 text-sm text-white shadow-xs"
                          : "text-ink",
                      )}
                    >
                      {day.format("D MMM")}
                    </strong>
                  </header>
                );
              })}

              {rows.map((row, rowIndex) => {
                const rowHasSessions = activeRowKeys.has(row.key);
                const isLastRow = rowIndex === rows.length - 1;
                return (
                  <div className="contents" key={row.key}>
                    <div
                      className={cn(
                        "flex flex-col px-3.5 transition-colors",
                        !isLastRow && "border-b border-line",
                        rowHasSessions
                          ? "justify-start gap-1 bg-surface py-2.5"
                          : "justify-center gap-0.5 bg-surface-muted/30 py-1.5",
                      )}
                    >
                      <strong
                        className={cn(
                          "whitespace-nowrap leading-tight",
                          rowHasSessions
                            ? "text-xs font-bold text-ink"
                            : "text-[11px] font-semibold text-ink-muted/85",
                        )}
                      >
                        {t("timetable:schoolSlot", {
                          number: formatNumber(row.number),
                        })}
                      </strong>
                      <span
                        className={cn(
                          "whitespace-nowrap tabular-nums",
                          rowHasSessions
                            ? "inline-flex w-fit items-center rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted"
                            : "text-[11px] text-ink-subtle",
                        )}
                      >
                        {slotTime(row.startTime)}–{slotTime(row.endTime)}
                      </span>
                    </div>

                    {days.map((day) => {
                      const dayKey = day.format("YYYY-MM-DD");
                      const isToday = dayKey === today;
                      const cell = all.filter(
                        (session) =>
                          session.sessionDate === dayKey &&
                          rowBySession.get(session.id) === row.key,
                      );
                      return (
                        <div
                          key={dayKey}
                          className={cn(
                            "group/cell grid min-w-0 border-l border-line transition-colors",
                            !isLastRow && "border-b border-line",
                            rowHasSessions
                              ? "min-h-[84px] content-start gap-1.5 p-1.5"
                              : "min-h-[40px] content-center p-1",
                            isToday
                              ? rowHasSessions
                                ? "bg-brand-50/25"
                                : "bg-brand-50/15"
                              : rowHasSessions
                                ? "bg-surface"
                                : "bg-surface-muted/20",
                            canSchedule && "cursor-pointer",
                          )}
                          onClick={
                            canSchedule
                              ? (event) => {
                                  if (event.target === event.currentTarget)
                                    openCreate(dayKey, row);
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
                                clock={clock}
                              />
                            ))
                          ) : !canSchedule ? (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "grid place-content-center",
                                rowHasSessions
                                  ? "min-h-[70px]"
                                  : "min-h-[30px]",
                              )}
                            >
                              <span
                                className={cn(
                                  "rounded-full bg-line-dark",
                                  rowHasSessions
                                    ? "h-1 w-1 opacity-60"
                                    : "h-1 w-1 opacity-40",
                                )}
                              />
                            </span>
                          ) : null}

                          {canSchedule ? (
                            <button
                              type="button"
                              aria-label={t("timetable:assignLabel", {
                                date: accessibleDate(dayKey),
                                slot: t("timetable:schoolSlot", {
                                  number: formatNumber(row.number),
                                }),
                              })}
                              onClick={() => openCreate(dayKey, row)}
                              className={cn(
                                "inline-flex w-full min-w-0 items-center justify-center gap-1 rounded-xl border border-dashed border-transparent text-xs font-medium transition-all hover:border-brand-300 hover:bg-brand-50/70 hover:text-brand-700 focus-visible:border-brand-400 focus-visible:bg-brand-50/70 focus-visible:text-brand-700 focus-visible:outline-none",
                                cell.length
                                  ? "h-6 text-[11px] text-ink-subtle"
                                  : rowHasSessions
                                    ? "min-h-[70px] text-ink-subtle/75"
                                    : "min-h-[30px] text-[11px] text-ink-subtle/55",
                              )}
                            >
                              <Plus size={14} aria-hidden="true" />
                              <span
                                className={cn(
                                  !cell.length &&
                                    "hidden group-hover/cell:inline group-focus-within/cell:inline",
                                )}
                              >
                                {t("timetable:assign")}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          </div>

          {outsideHours.length ? (
            <section
              className="hidden rounded-2xl border border-line bg-surface p-4 shadow-xs min-[1100px]:block"
              aria-label={t("timetable:outside")}
            >
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-sm font-bold text-ink">
                  {t("timetable:outside")}
                </h2>
                <p className="m-0 text-xs text-ink-muted">
                  {t("timetable:outsideHelp")}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {outsideHours.map((session) => (
                  <div key={session.id}>
                    <p className="mb-1.5 mt-0 text-xs font-semibold text-ink-muted">
                      {dayjs(session.sessionDate)
                        .locale(getLanguage())
                        .format("ddd, D MMM")}
                    </p>
                    <SessionCard
                      session={session}
                      onSelect={openSession}
                      clock={clock}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section
            className="grid gap-2.5 min-[1100px]:hidden"
            aria-label={t("timetable:mobileView", {
              title: t(`timetable:${titles[role]}`),
            })}
            data-testid="timetable-mobile"
          >
            {days.map((day) => {
              const dayKey = day.format("YYYY-MM-DD");
              const isToday = dayKey === today;
              const daily = all.filter(
                (session) => session.sessionDate === dayKey,
              );
              const hasDaily = daily.length > 0;
              return (
                <article
                  key={dayKey}
                  className={cn(
                    "border transition-colors",
                    hasDaily
                      ? "rounded-2xl bg-surface p-3.5 shadow-xs"
                      : "rounded-xl bg-surface-muted/35 px-3.5 py-2.5",
                    isToday ? "border-brand-300" : "border-line",
                  )}
                >
                  <header
                    className={cn(
                      "flex items-center justify-between gap-3",
                      hasDaily ? "mb-3" : "",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <h2
                        className={cn(
                          "m-0 truncate capitalize",
                          hasDaily
                            ? "text-sm font-bold text-ink"
                            : "text-xs font-semibold text-ink-muted",
                        )}
                      >
                        {day.format("dddd, D MMM")}
                      </h2>
                      {isToday ? (
                        <span className="inline-flex shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          {t("timetable:today")}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {!hasDaily ? (
                        <span className="text-xs text-ink-subtle">
                          {t("timetable:noScheduled")}
                        </span>
                      ) : null}
                      {canSchedule ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t("timetable:createOnDate", {
                            date: accessibleDate(dayKey),
                          })}
                          onClick={() => openCreate(dayKey)}
                        >
                          <Plus size={16} />
                        </Button>
                      ) : null}
                    </div>
                  </header>
                  {hasDaily ? (
                    <div className="grid gap-2.5">
                      {daily.map((session) => (
                        <SessionCard
                          key={session.id}
                          session={session}
                          onSelect={openSession}
                          clock={clock}
                        />
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </section>
        </>
      )}

      {!sessions.loading && !sessions.error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-amber-500"
              />
              {formatStatusLabel("Upcoming")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-emerald-500"
              />
              {formatStatusLabel("Done")}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <Video size={13} aria-hidden="true" />
              {t("timetable:online")}
            </span>
          </div>
          <span className="text-ink-subtle">
            {t("timetable:slotLegendHint")}
          </span>
        </div>
      ) : null}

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
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
                to={
                  (role === "Admin" ? "/admin/academic" : "/coordinator") +
                  "/classes/" +
                  selected.classId +
                  "/sessions"
                }
              >
                {t("timetable:openClass")}
                <ArrowUpRight size={15} aria-hidden="true" />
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
            <div className="flex flex-wrap items-center gap-2">
              {selected.classSessionNumber != null ? (
                <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700 tabular-nums">
                  {t("timetable:classSession", {
                    number: formatNumber(selected.classSessionNumber),
                  })}
                </span>
              ) : null}
              <StatusBadge status={selected.status} />
              {isOnlineSession(selected) ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <Video size={12} aria-hidden="true" />
                  {t("timetable:online")}
                </span>
              ) : null}
            </div>

            <div className="grid gap-2.5 rounded-xl border border-line bg-surface-muted/45 p-3.5 sm:grid-cols-3">
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                  {t("timetable:date")}
                </span>
                <p className="m-0 mt-0.5 text-sm font-semibold text-ink">
                  {dayjs(selected.sessionDate)
                    .locale(getLanguage())
                    .format("ddd, D MMM YYYY")}
                </p>
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                  {t("timetable:schoolSlots")}
                </span>
                <p className="m-0 mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {slotTime(selected.startTime)}–{slotTime(selected.endTime)}
                </p>
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                  {t("timetable:mentor")}
                </span>
                <p className="m-0 mt-0.5 truncate text-sm font-semibold text-ink">
                  {selected.mentorName}
                </p>
              </div>
            </div>

            {selected.title || selected.notes ? (
              <div className="space-y-1.5 rounded-xl border border-line bg-surface p-3.5">
                {selected.title ? (
                  <p className="m-0 break-words font-semibold text-ink">
                    {selected.title}
                  </p>
                ) : null}
                {selected.notes ? (
                  <p className="m-0 whitespace-pre-wrap break-words text-sm text-ink-muted [overflow-wrap:anywhere]">
                    {selected.notes}
                  </p>
                ) : null}
              </div>
            ) : null}

            {selected.meetingLink &&
            /^https?:\/\//i.test(selected.meetingLink) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/45 p-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white">
                    <Video size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="m-0 text-xs font-bold text-ink">
                      {t("timetable:meetingReady")}
                    </p>
                    <p className="m-0 truncate text-xs text-ink-muted">
                      {displayHostPath(selected.meetingLink)}
                    </p>
                  </div>
                </div>
                <a
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                  href={selected.meetingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("timetable:meeting")}
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              </div>
            ) : null}

            {editable(selected) ? (
              <div className="border-t border-line pt-3">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setCancelling(selected);
                    setSelected(null);
                  }}
                >
                  {t("timetable:cancelSession")}
                </Button>
              </div>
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
