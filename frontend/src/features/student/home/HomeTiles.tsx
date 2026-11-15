import type { ReactNode } from "react";
import {
  BookOpen,
  Clock3,
  Flame,
  CalendarDays,
  GraduationCap,
  Target,
  UserRound,
  Video,
} from "lucide-react";
import type { Session } from "@/features/sessions/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import {
  DAY_MS,
  JOIN_LEAD_MS,
  sessionInstant,
  shortDayMonth,
  useCountUp,
  vnTime,
  weekdayLabel,
} from "@/features/student/home/homeTime";

/** White bento tile used across the overview. */
export const tile =
  "rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]";

const orangeButton =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--orange-500)] px-4 text-[13px] font-semibold text-white shadow-[0_3px_0_var(--orange-700)] transition-transform hover:bg-[var(--orange-600)] active:translate-y-px active:shadow-[0_2px_0_var(--orange-700)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60";

export interface HeroAction {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
}

/** Greeting tile: a quiet sunset over the sea, today's summary and the next step. */
export function HeroTile({
  greeting,
  summary,
  primary,
  onNavigate,
}: {
  greeting: string;
  summary: string;
  primary: HeroAction | null;
  onNavigate: (to: string) => void;
}) {
  const { t } = useTranslation("studentHome");
  const links = [
    { label: t("openTimetable"), to: "/student/timetable", icon: CalendarDays },
    { label: t("myCourses"), to: "/student/courses", icon: BookOpen },
    {
      label: t("learningProfile"),
      to: "/student/learning-profile",
      icon: Target,
    },
  ];
  return (
    <section className="hero relative isolate flex min-h-[236px] flex-col justify-between overflow-hidden rounded-[22px] p-5 text-white sm:p-7">
      <style>{`
        .hero{background:linear-gradient(105deg,var(--blue-900) 0%,var(--blue-800) 46%,#3a78ad 66%,#e9a487 88%,#ffd2b3 100%)}
        @media (prefers-reduced-motion:no-preference){
          .hero .sea-a{animation:hero-drift 12s linear infinite}
          .hero .sea-b{animation:hero-drift 8s linear infinite reverse}
          .hero .glint{animation:hero-glint 3s ease-in-out infinite}
          .hero .glint:nth-child(2){animation-delay:-1s}
          .hero .glint:nth-child(3){animation-delay:-2s}
          .hero .gull{animation:hero-gull 9s ease-in-out infinite}
        }
        @keyframes hero-drift{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        @keyframes hero-glint{0%,100%{opacity:.3}50%{opacity:.9}}
        @keyframes hero-gull{0%,100%{transform:translate(0,0)}50%{transform:translate(-26px,-8px)}}
      `}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <span className="absolute bottom-[22%] right-[12%] h-32 w-32 rounded-full bg-[radial-gradient(circle,#fff3e6,#ffc49f_55%,transparent_72%)] opacity-90" />
        <svg
          className="gull absolute right-[26%] top-[20%] h-4 w-10 max-sm:hidden"
          viewBox="0 0 40 16"
        >
          <path
            d="M2 12q7-9 13-2 5-7 11 0M24 6q5-5 9-1 3-4 6 0"
            fill="none"
            stroke="#fff"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity=".75"
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 h-[26%] overflow-hidden [mask-image:linear-gradient(90deg,transparent_30%,black_70%)]">
          <svg
            className="sea-a absolute bottom-0 h-full w-[200%]"
            viewBox="0 0 800 60"
            preserveAspectRatio="none"
          >
            <path
              d="M0 14c50-10 100-10 150 0s100 10 150 0 100-10 150 0 100 10 150 0 100-10 150 0 50 5 50 5V60H0z"
              fill="var(--blue-500)"
              opacity=".75"
            />
          </svg>
          <svg
            className="sea-b absolute bottom-0 h-[70%] w-[200%]"
            viewBox="0 0 800 40"
            preserveAspectRatio="none"
          >
            <path
              d="M0 10c40-8 80-8 120 0s80 8 120 0 80-8 120 0 80 8 120 0 80-8 120 0 80 8 120 0 40-4 40-4V40H0z"
              fill="var(--blue-600)"
            />
          </svg>
          <div className="absolute bottom-[38%] right-[10%] grid justify-items-center gap-1.5">
            <span className="glint block h-1 w-20 rounded-full bg-[#ffd9c2]" />
            <span className="glint block h-1 w-12 rounded-full bg-[#ffd9c2]" />
            <span className="glint block h-1 w-6 rounded-full bg-[#ffd9c2]" />
          </div>
        </div>
      </div>
      <div className="max-w-[28rem]">
        <h1 className="m-0 text-[clamp(1.6rem,2.3vw,2.25rem)] font-extrabold leading-[1.1] tracking-tight">
          {greeting}
        </h1>
        <p className="m-0 mt-1.5 text-sm text-[var(--blue-100)]">{summary}</p>
      </div>
      <div className="mt-6 flex max-w-[34rem] flex-wrap items-center gap-2">
        {primary && (
          <button
            type="button"
            className={orangeButton}
            onClick={primary.onClick}
          >
            {primary.icon}
            <span className="max-w-[16rem] truncate">{primary.label}</span>
          </button>
        )}
        {links.map(({ label, to, icon: Icon }) => (
          <button
            key={to}
            type="button"
            onClick={() => onNavigate(to)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[13px] font-medium text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

export function CountdownTile({
  session,
  now,
  onOpen,
}: {
  session: Session | null;
  now: number;
  onOpen: (session: Session) => void;
}) {
  const { t } = useTranslation("studentHome");
  const daysAway = session
    ? Math.max(Math.floor((sessionInstant(session, "start") - now) / DAY_MS), 0)
    : 0;
  const shownDays = useCountUp(daysAway);
  if (!session) {
    return (
      <section className={cn(tile, "flex flex-col justify-center p-6")}>
        <p className="m-0 text-[13px] font-medium text-ink-muted">
          {t("nextLesson")}
        </p>
        <p className="m-0 mt-2 text-sm text-ink-muted">{t("noNextLesson")}</p>
      </section>
    );
  }
  const start = sessionInstant(session, "start");
  const end = sessionInstant(session, "end");
  const live = now >= start && now < end;
  const canJoin = Boolean(session.meetingLink) && now >= start - JOIN_LEAD_MS;
  const until = start - now;
  const days = Math.floor(until / DAY_MS);
  const hours = Math.floor((until % DAY_MS) / 3_600_000);
  const minutes = Math.max(Math.ceil((until % 3_600_000) / 60_000), 0);
  const lessonTitle = session.classSessionNumber
    ? t("lessonNumber", {
        number: session.classSessionNumber,
        className: session.className,
      })
    : session.className;

  return (
    <section
      data-next-lesson
      className={cn(tile, "flex min-w-0 flex-col p-5 sm:p-6")}
    >
      <p className="m-0 flex items-center gap-2 text-[13px] font-medium text-ink-muted">
        {live && (
          <span className="h-2 w-2 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
        )}
        {live ? t("liveNow") : t("nextLesson")}
      </p>
      {!live && (
        <p className="m-0 mt-1 flex items-baseline gap-2 text-[var(--blue-950)]">
          <span className="text-[44px] font-extrabold leading-none tabular-nums tracking-tight">
            {days >= 1
              ? shownDays
              : hours > 0
                ? `${hours}:${String(minutes).padStart(2, "0")}`
                : minutes}
          </span>
          <span className="text-sm font-medium text-ink-muted">
            {days >= 1
              ? t("countdownDays", { count: days })
              : hours > 0
                ? t("countdownHours")
                : t("countdownMinutes")}
          </span>
        </p>
      )}
      <dl className="m-0 mt-4 grid min-w-0 grid-cols-1 gap-1.5 text-[13px]">
        <div className="flex min-w-0 items-start gap-2 font-semibold text-ink">
          <BookOpen
            size={14}
            className="mt-0.5 shrink-0 text-[var(--blue-500)]"
            aria-hidden="true"
          />
          <dt className="sr-only">{t("nextLesson")}</dt>
          <dd
            data-lesson-title
            className="m-0 min-w-0 flex-1 line-clamp-2 break-words"
            title={lessonTitle}
          >
            {lessonTitle}
          </dd>
        </div>
        <div className="flex min-w-0 items-start gap-2 text-ink-muted">
          <Clock3
            size={14}
            className="mt-0.5 shrink-0 text-[var(--blue-500)]"
            aria-hidden="true"
          />
          <dt className="sr-only">{t("countdownWhen")}</dt>
          <dd className="m-0 min-w-0 flex-1 capitalize">
            {weekdayLabel(session.sessionDate, "long")}{" "}
            {shortDayMonth(session.sessionDate)},{" "}
            {session.startTime.slice(0, 5)}–{session.endTime.slice(0, 5)}
          </dd>
        </div>
        <div className="flex min-w-0 items-center gap-2 text-ink-muted">
          <UserRound
            size={14}
            className="shrink-0 text-[var(--blue-500)]"
            aria-hidden="true"
          />
          <dt className="sr-only">{t("countdownMentor")}</dt>
          <dd
            className="m-0 min-w-0 flex-1 truncate"
            title={session.mentorName ?? undefined}
          >
            {session.mentorName}
          </dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        {session.meetingLink && (
          <button
            type="button"
            disabled={!canJoin}
            onClick={() =>
              window.open(session.meetingLink ?? "", "_blank", "noopener")
            }
            className={cn(
              orangeButton,
              "focus-visible:outline-[var(--blue-700)]",
            )}
          >
            <Video size={15} aria-hidden="true" />
            {t("joinLesson")}
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpen(session)}
          className="inline-flex min-h-10 items-center rounded-xl bg-[var(--blue-50)] px-4 text-[13px] font-semibold text-[var(--blue-800)] hover:bg-[var(--blue-100)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
        >
          {t("openLesson")}
        </button>
      </div>
      {session.meetingLink && !canJoin && (
        <p className="m-0 mt-2 text-xs text-ink-subtle">
          {t("joinOpensAt", { time: vnTime(start - JOIN_LEAD_MS) })}
        </p>
      )}
    </section>
  );
}

export function StreakTile({ days }: { days: number }) {
  const { t } = useTranslation("studentHome");
  const shown = useCountUp(days);
  const hot = days > 0;
  return (
    <section
      className={cn(
        "flex items-center gap-4 rounded-[22px] p-4",
        hot
          ? "bg-[linear-gradient(135deg,#ff9f74,var(--orange-600))] text-white"
          : "border border-[#ffe0d0] bg-[var(--orange-100)] text-[var(--orange-700)]",
      )}
    >
      <span
        className={cn(
          "streak-flame grid h-12 w-12 shrink-0 place-items-center rounded-2xl",
          hot ? "bg-white/20" : "bg-white",
        )}
      >
        <Flame size={24} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="m-0 flex items-baseline gap-1.5">
          <span className="text-[30px] font-extrabold leading-none tabular-nums">
            {shown}
          </span>
          <span className="text-[13px] font-semibold">{t("statStreak")}</span>
        </p>
        <p
          className={cn(
            "m-0 mt-1 text-xs leading-snug",
            hot ? "text-white/90" : "text-[var(--orange-700)]/85",
          )}
        >
          {hot ? t("streakKeep") : t("streakStart")}
        </p>
      </div>
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .streak-flame svg{animation:streak-flicker 1.6s ease-in-out infinite;transform-origin:50% 90%}
        }
        @keyframes streak-flicker{0%,100%{transform:scale(1) rotate(-3deg)}50%{transform:scale(1.12) rotate(4deg)}}
      `}</style>
    </section>
  );
}

export function LevelTile({
  level,
  courseLevel,
}: {
  level: string | null;
  courseLevel: string | null;
}) {
  const { t } = useTranslation("studentHome");
  const ladder = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const reached = level ? ladder.indexOf(level.toUpperCase()) : -1;
  return (
    <section className="flex items-center gap-4 rounded-[22px] border border-[var(--blue-100)] bg-[var(--blue-50)] p-4 text-[var(--blue-900)]">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-[var(--blue-700)]">
        <GraduationCap size={24} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 flex items-baseline gap-1.5">
          <span className="text-[30px] font-extrabold leading-none tracking-tight">
            {level ?? "—"}
          </span>
          <span className="text-[13px] font-semibold">{t("statLevel")}</span>
          {courseLevel && (
            <span className="truncate text-xs text-[var(--blue-700)]">
              {t(`courseLevels.${courseLevel.toLowerCase()}`, {
                defaultValue: courseLevel,
              })}
            </span>
          )}
        </p>
        <ol
          className="m-0 mt-2 flex list-none gap-1 p-0"
          aria-label={t("levelLadder")}
        >
          {ladder.map((step, index) => (
            <li
              key={step}
              className={cn(
                "flex-1 rounded-full py-0.5 text-center text-[10px] font-bold",
                index <= reached && reached >= 0
                  ? "bg-[var(--blue-500)] text-white"
                  : "bg-white text-[var(--blue-300)]",
              )}
            >
              {step}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
