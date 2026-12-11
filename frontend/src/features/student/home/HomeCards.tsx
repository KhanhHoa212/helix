import type { ReactNode } from "react";
import {
  BookOpen,
  CalendarDays,
  Clock3,
  MessageCircle,
  Video,
  type LucideIcon,
} from "lucide-react";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import {
  DAY_MS,
  JOIN_LEAD_MS,
  addDays,
  daysBetween,
  sessionInstant,
  shortDayMonth,
  vnDateKey,
  vnTime,
  weekdayLabel,
} from "@/features/student/home/homeTime";

const orangeAction =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--orange-500)] px-4 text-[13px] font-semibold text-white shadow-[0_3px_0_var(--orange-700)] transition-transform hover:bg-[var(--orange-600)] active:translate-y-px active:shadow-[0_2px_0_var(--orange-700)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-900)] disabled:cursor-not-allowed disabled:opacity-60";
const quietAction =
  "inline-flex min-h-9 items-center justify-center rounded-xl px-3 text-[13px] font-semibold text-[var(--blue-700)] transition-colors hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]";

export function useCountdown() {
  const { t } = useTranslation("studentHome");
  return (until: number) => {
    if (until > DAY_MS)
      return t("startsIn", {
        time: t("days", { count: Math.floor(until / DAY_MS) }),
      });
    const hours = Math.floor(until / 3_600_000);
    const minutes = Math.max(Math.ceil((until % 3_600_000) / 60_000), 0);
    return t("startsIn", {
      time:
        hours > 0
          ? t("hoursMinutes", { h: hours, m: minutes })
          : t("minutes", { m: minutes }),
    });
  };
}

export type UpNext =
  | { kind: "lesson"; session: Session }
  | { kind: "task"; assignment: Assignment }
  | { kind: "practice" };

/** The one thing to do next, in the hero. */
export function UpNextCard({
  item,
  now,
  today,
  onOpenSession,
  onOpenTask,
  onPractice,
}: {
  item: UpNext;
  now: number;
  today: string;
  onOpenSession: (session: Session) => void;
  onOpenTask: (assignment: Assignment) => void;
  onPractice: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const countdown = useCountdown();

  let icon: LucideIcon = MessageCircle;
  let eyebrow = t("upNext");
  let title: string = t("aiCardTitle");
  let meta: ReactNode = t("aiCardBody");
  let actions: ReactNode = (
    <button type="button" className={orangeAction} onClick={onPractice}>
      {t("aiCardStart")}
    </button>
  );

  if (item.kind === "lesson") {
    const session = item.session;
    const start = sessionInstant(session, "start");
    const end = sessionInstant(session, "end");
    const live = now >= start && now < end;
    const hasOnline = Boolean(session.hasMeetingLink || session.meetingLink);
    const canJoin = Boolean(session.meetingLink) && now < end;
    icon = live || canJoin || hasOnline ? Video : CalendarDays;
    eyebrow = live ? t("liveNow") : countdown(start - now);
    title = session.classSessionNumber
      ? t("lessonNumber", {
          number: session.classSessionNumber,
          className: session.className,
        })
      : session.title || session.className;
    meta = (
      <>
        <span className="capitalize">
          {session.sessionDate === today
            ? t("todayLabel")
            : `${weekdayLabel(session.sessionDate, "long")} ${shortDayMonth(session.sessionDate)}`}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock3 size={14} aria-hidden="true" />
          {session.startTime.slice(0, 5)}–{session.endTime.slice(0, 5)}
        </span>
        <span>{t("withMentor", { name: session.mentorName })}</span>
      </>
    );
    actions = (
      <>
        {hasOnline && (
          <button
            type="button"
            className={orangeAction}
            disabled={!canJoin}
            onClick={() =>
              window.open(session.meetingLink ?? "", "_blank", "noopener")
            }
          >
            <Video size={15} aria-hidden="true" />
            {t("joinLesson")}
          </button>
        )}
        <button
          type="button"
          className={quietAction}
          onClick={() => onOpenSession(session)}
        >
          {t("openLesson")}
        </button>
        {hasOnline && !canJoin && (
          <span className="text-xs text-ink-muted">
            {t("joinOpensAt", { time: vnTime(start - JOIN_LEAD_MS) })}
          </span>
        )}
      </>
    );
  } else if (item.kind === "task") {
    const assignment = item.assignment;
    icon = BookOpen;
    eyebrow = dueText(t, assignment, today);
    title = assignment.title;
    meta = (
      <>
        <span>{assignment.className}</span>
        <span className="inline-flex items-center gap-1">
          <Clock3 size={14} aria-hidden="true" />
          {vnTime(assignment.deadline)}{" "}
          {shortDayMonth(vnDateKey(Date.parse(assignment.deadline)))}
        </span>
      </>
    );
    actions = (
      <button
        type="button"
        className={orangeAction}
        onClick={() => onOpenTask(assignment)}
      >
        {t("doIt")}
      </button>
    );
  }

  const Icon = icon;
  return (
    <article className="rounded-[20px] border border-white bg-white/90 p-4 text-ink shadow-[0_10px_30px_rgb(13,121,199,0.14)] backdrop-blur-md">
      <div className="flex gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--orange-100)] text-[var(--orange-600)]">
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="m-0 text-xs font-semibold text-[var(--orange-700)]">
            {eyebrow}
          </p>
          <h2 className="m-0 mt-0.5 line-clamp-2 text-base font-bold leading-snug">
            {title}
          </h2>
          <p className="m-0 mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-ink-muted">
            {meta}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 pl-14">
        {actions}
      </div>
    </article>
  );
}

type Translate = ReturnType<typeof useTranslation>["t"];

function dueText(t: Translate, assignment: Assignment, today: string) {
  if (assignment.isPastDue) return t("overdue");
  const day = vnDateKey(Date.parse(assignment.deadline));
  if (day === today) return t("dueToday");
  if (day === addDays(today, 1)) return t("dueTomorrow");
  return t("dueInDays", { count: daysBetween(today, day) });
}

export function WeekTide({
  today,
  sessions,
  tasks,
  onOpenSession,
  onOpenTask,
}: {
  today: string;
  sessions: Session[];
  tasks: Assignment[];
  onOpenSession: (session: Session) => void;
  onOpenTask: (assignment: Assignment) => void;
}) {
  const { t } = useTranslation("studentHome");
  // A rolling week from today, so upcoming lessons and deadlines are always in view.
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));

  return (
    <section
      aria-labelledby="week-title"
      className="rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] p-5 text-[var(--blue-950)]"
    >
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="week-title" className="m-0 text-base font-bold">
          {t("thisWeek")}
        </h2>
        <span className="text-[13px] text-ink-muted">
          {t("weekRange", {
            from: shortDayMonth(days[0]),
            to: shortDayMonth(days[6]),
          })}
        </span>
      </header>
      <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <ol className="m-0 grid min-w-[38rem] list-none grid-cols-7 gap-1.5 p-0">
          {days.map((day) => {
            const isToday = day === today;
            const daySessions = sessions.filter((s) => s.sessionDate === day);
            const dayTasks = tasks.filter(
              (a) => vnDateKey(Date.parse(a.deadline)) === day,
            );
            return (
              <li
                key={day}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex min-h-28 flex-col gap-1.5 rounded-xl p-2",
                  isToday
                    ? "bg-[var(--blue-600)] text-white shadow-[0_6px_16px_rgb(13,121,199,0.28)]"
                    : "bg-white/70 ring-1 ring-inset ring-[var(--blue-50)]",
                )}
              >
                <div className="flex items-baseline justify-between px-0.5">
                  <span
                    className={cn(
                      "text-xs font-semibold capitalize",
                      isToday ? "text-white" : "text-ink-muted",
                    )}
                  >
                    {isToday ? t("todayLabel") : weekdayLabel(day, "short")}
                  </span>
                  <span
                    className={cn(
                      "text-base font-bold tabular-nums",
                      isToday ? "text-white" : "text-[var(--blue-950)]",
                    )}
                  >
                    {day.slice(8, 10)}
                  </span>
                </div>
                {daySessions.map((s) => (
                  <button
                    key={`s${s.id}`}
                    type="button"
                    onClick={() => onOpenSession(s)}
                    className="rounded-lg bg-[var(--blue-50)] px-2 py-1 text-left text-[var(--blue-800)] ring-1 ring-inset ring-[var(--blue-100)] transition-colors hover:bg-[var(--blue-100)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-700)]"
                  >
                    <span className="flex items-center justify-between gap-1 text-xs font-semibold">
                      <span className="truncate">
                        {t("lessonAt", { time: s.startTime.slice(0, 5) })}
                      </span>
                      {(s.hasMeetingLink || s.meetingLink) && (
                        <Video
                          size={11}
                          className="shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--blue-700)]">
                      {s.className}
                    </span>
                  </button>
                ))}
                {dayTasks.map((a) => (
                  <button
                    key={`a${a.id}`}
                    type="button"
                    onClick={() => onOpenTask(a)}
                    className="rounded-lg bg-[var(--orange-100)] px-2 py-1 text-left text-[var(--orange-700)] ring-1 ring-inset ring-[var(--orange-shadow)] transition-colors hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--orange-600)]"
                  >
                    <span className="block text-xs font-semibold">
                      {t("dueAt", { time: vnTime(a.deadline) })}
                    </span>
                    <span className="block truncate text-[11px]">
                      {a.title}
                    </span>
                  </button>
                ))}
                {!daySessions.length && !dayTasks.length && (
                  <span className="mt-auto px-0.5 text-[11px] opacity-60">
                    {t("nothingThisDay")}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

export function TaskList({
  tasks,
  today,
  onOpen,
  onViewAll,
}: {
  tasks: Assignment[];
  today: string;
  onOpen: (assignment: Assignment) => void;
  onViewAll: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const tone = (assignment: Assignment) => {
    if (assignment.isPastDue) return "bg-red-50 text-red-700";
    const day = vnDateKey(Date.parse(assignment.deadline));
    return day === today || day === addDays(today, 1)
      ? "bg-[var(--orange-100)] text-[var(--orange-700)]"
      : "bg-surface-muted text-ink-muted";
  };

  return (
    <section
      aria-labelledby="todo-title"
      className="rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] flex flex-col p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="todo-title" className="m-0 text-base font-bold text-ink">
          {t("toDo")}
          {tasks.length > 0 && (
            <span className="ml-2 rounded-full bg-[var(--orange-500)] px-2 py-0.5 align-middle text-xs font-bold text-white tabular-nums">
              {tasks.length}
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={onViewAll}
          className="min-h-8 text-[13px] font-medium text-[var(--blue-700)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
        >
          {t("viewAllTasks")}
        </button>
      </div>
      {tasks.length === 0 ? (
        <div className="mt-3 flex flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-[var(--blue-50)]/70 px-4 py-4 text-center">
          <p className="m-0 text-[13px] text-ink-muted">{t("noTasks")}</p>
        </div>
      ) : (
        <ul className="m-0 mt-3 grid list-none gap-1 p-0">
          {tasks.slice(0, 4).map((assignment) => (
            <li key={assignment.id}>
              <button
                type="button"
                onClick={() => onOpen(assignment)}
                className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--blue-50)] text-[var(--blue-700)]">
                  <BookOpen size={16} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {assignment.title}
                  </span>
                  <span className="block truncate text-xs text-ink-muted">
                    {assignment.className} · {vnTime(assignment.deadline)}{" "}
                    {shortDayMonth(vnDateKey(Date.parse(assignment.deadline)))}
                  </span>
                </span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-xs font-semibold",
                    tone(assignment),
                  )}
                >
                  {dueText(t, assignment, today)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WelcomeSteps({
  onNavigate,
}: {
  onNavigate: (to: string) => void;
}) {
  const { t } = useTranslation("studentHome");
  const steps = [
    {
      title: t("stepProfile"),
      hint: t("stepProfileHint"),
      to: "/student/proficiency",
    },
    {
      title: t("stepPlacement"),
      hint: t("stepPlacementHint"),
      to: "/student/learning",
    },
    { title: t("stepWait"), hint: t("stepWaitHint"), to: null },
  ];
  return (
    <section className="rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] p-6">
      <h2 className="m-0 text-lg font-bold text-ink">{t("welcomeTitle")}</h2>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">
        {t("welcomeBody")}
      </p>
      <ol className="m-0 mt-6 grid list-none gap-3 p-0 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title}>
            <button
              type="button"
              disabled={!step.to}
              onClick={() => step.to && onNavigate(step.to)}
              className="flex h-full w-full gap-3 rounded-2xl bg-[var(--blue-50)]/70 p-4 text-left transition-colors enabled:hover:bg-[var(--blue-50)] disabled:cursor-default focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--orange-500)] text-sm font-bold text-white">
                {index + 1}
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">
                  {step.title}
                </span>
                <span className="mt-1 block text-xs text-ink-muted">
                  {step.hint}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
