import type { ReactNode } from "react";
import {
  BookOpen,
  Clock3,
  CalendarDays,
  Compass,
  GraduationCap,
  Target,
  UserRound,
  Video,
} from "lucide-react";
import { StreakFlame } from "@/features/student/components/StreakFlame";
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

/** Cohesive single-family sea-glass surfaces for Hero & Countdown tiles (no multi-hue AI gradients). */
export const HOME_TILES_CSS = `
.home-hero-surface {
  background: linear-gradient(155deg, #f8fcff 0%, #ebf6fe 100%);
  border: 1px solid var(--blue-100);
  box-shadow: 0 1px 2px rgba(8, 46, 79, 0.04), 0 10px 26px rgba(8, 46, 79, 0.05);
}
[data-theme="paper"] .home-hero-surface {
  background: linear-gradient(155deg, #fcfaf4 0%, #edf6f3 100%);
  border: 1px solid rgba(15, 118, 110, 0.16);
}
[data-theme="dusk"] .home-hero-surface {
  background: linear-gradient(155deg, #10243d 0%, #0d1d33 100%);
  border: 1px solid rgba(56, 189, 248, 0.18);
}
[data-theme="lagoon"] .home-hero-surface {
  background: linear-gradient(155deg, #0d2d30 0%, #0a2225 100%);
  border: 1px solid rgba(45, 212, 191, 0.2);
}
.home-countdown-surface {
  background: linear-gradient(160deg, #f3f9ff 0%, #e6f4fd 100%);
  border: 1px solid var(--blue-100);
  box-shadow: 0 1px 2px rgba(8, 46, 79, 0.04), 0 10px 26px rgba(8, 46, 79, 0.05);
}
[data-theme="paper"] .home-countdown-surface {
  background: linear-gradient(160deg, #f6fbf9 0%, #eaf5f1 100%);
  border: 1px solid rgba(15, 118, 110, 0.16);
}
[data-theme="dusk"] .home-countdown-surface {
  background: linear-gradient(160deg, #112640 0%, #0d1d33 100%);
  border: 1px solid rgba(56, 189, 248, 0.18);
}
[data-theme="lagoon"] .home-countdown-surface {
  background: linear-gradient(160deg, #0d2e32 0%, #0a2326 100%);
  border: 1px solid rgba(45, 212, 191, 0.2);
}
`;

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

/** Greeting tile: today's date, a friendly hello, the next step and today's short route. */
export function HeroTile({
  greeting,
  name,
  eyebrow,
  summary,
  primary,
  onNavigate,
  showRoute = true,
}: {
  greeting: string;
  name?: string;
  eyebrow?: string;
  summary: string;
  primary: HeroAction | null;
  onNavigate: (to: string) => void;
  showRoute?: boolean;
}) {
  const { t } = useTranslation("studentHome");
  const links = [
    {
      label: t("dailyQuest.openHubLink"),
      to: "/student/learning",
      icon: Compass,
    },
    { label: t("openTimetable"), to: "/student/timetable", icon: CalendarDays },
    { label: t("myCourses"), to: "/student/courses", icon: BookOpen },
    {
      label: t("learningProfile"),
      to: "/student/proficiency",
      icon: Target,
    },
  ];
  // Highlight the learner's name inside the translated greeting.
  const at = name ? greeting.lastIndexOf(name) : -1;
  const route = [
    {
      label: t("route.vocab"),
      hint: t("route.vocabTime"),
      to: "/student/vocab",
      color: "var(--blue-600)",
    },
    {
      label: t("route.ai"),
      hint: t("route.aiTime"),
      to: "/student/learning",
      color: "var(--orange-500)",
    },
    {
      label: t("route.pond"),
      hint: t("route.pondTime"),
      to: "/student/pond",
      color: "#16a34a",
    },
  ];
  return (
    <section
      className={cn(
        "home-hero-surface relative flex flex-col overflow-hidden rounded-[22px]",
        showRoute ? "min-h-[236px]" : "min-h-[208px]",
      )}
    >
      {/* Delicate ambient ocean wave accent in bottom-right corner */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-0 right-0 h-24 w-72 opacity-50"
      >
        <path
          d="M40 120 Q 130 68 220 92 T 360 54 L 360 120 Z"
          fill="var(--blue-200)"
          opacity="0.32"
        />
        <path
          d="M110 120 Q 200 84 280 98 T 360 76 L 360 120 Z"
          fill="var(--blue-300)"
          opacity="0.22"
        />
      </svg>
      <div className="relative z-10 flex flex-1 flex-col justify-center p-5 sm:p-6">
        {eyebrow && (
          <p className="m-0 text-xs font-medium text-ink-muted">{eyebrow}</p>
        )}
        <h1 className="m-0 mt-1 text-[clamp(1.6rem,2.3vw,2.2rem)] font-extrabold leading-[1.12] tracking-tight text-[var(--blue-950)]">
          {at >= 0 ? (
            <>
              {greeting.slice(0, at)}
              <span className="text-brand-600">{name}</span>
              {greeting.slice(at + (name?.length ?? 0))}
            </>
          ) : (
            greeting
          )}
        </h1>
        <p className="m-0 mt-1.5 max-w-[34rem] text-sm leading-relaxed text-ink-muted">
          {summary}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {primary && (
            <button
              type="button"
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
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
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink shadow-2xs transition-colors hover:border-brand-200 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <Icon size={14} aria-hidden="true" className="text-ink-subtle" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {showRoute && (
        <nav
          aria-label={t("route.title")}
          className="border-t border-line bg-slate-50/70 px-5 py-3 sm:px-6"
        >
          <p className="m-0 mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
            {t("route.title")}
          </p>
          <ol className="m-0 grid list-none grid-cols-4 items-start p-0">
            {route.map((stop, index) => (
              <li key={stop.to} className="relative flex justify-center">
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 top-[9px] h-[3px] w-full"
                  style={{ background: route[index + 1]?.color ?? stop.color }}
                />
                <button
                  type="button"
                  onClick={() => onNavigate(stop.to)}
                  className="relative flex flex-col items-center gap-1 rounded-md px-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
                >
                  <span
                    className="h-[21px] w-[21px] rounded-full border-[3px] bg-white transition-transform hover:scale-110"
                    style={{ borderColor: stop.color }}
                  />
                  <span className="text-xs font-semibold text-ink">
                    {stop.label}
                  </span>
                  <span className="text-[11px] text-ink-subtle">
                    {stop.hint}
                  </span>
                </button>
              </li>
            ))}
            <li className="relative flex justify-center">
              <span
                aria-hidden="true"
                className="absolute right-1/2 top-[9px] w-full border-t-[3px] border-dashed border-[#16a34a]"
              />
              <span className="relative flex flex-col items-center gap-1 px-1 text-center">
                <span className="h-[21px] w-[21px] rounded-full border-[3px] border-dashed border-[#16a34a] bg-white" />
                <span className="text-xs font-semibold text-ink">
                  {t("route.streak")}
                </span>
                <span className="text-[11px] text-ink-subtle">
                  {t("route.streakHint")}
                </span>
              </span>
            </li>
          </ol>
        </nav>
      )}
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
      <section className="home-countdown-surface flex flex-col justify-center rounded-[22px] p-6">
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
  const hasOnline = Boolean(session.hasMeetingLink || session.meetingLink);
  const canJoin = Boolean(session.meetingLink) && now < end;
  const until = start - now;
  // Round once to whole minutes, then split, so 18:59:30 shows 19:00 and never 18:60.
  const totalMinutes = Math.max(Math.ceil(until / 60_000), 0);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  const lessonTitle = session.classSessionNumber
    ? t("lessonNumber", {
        number: session.classSessionNumber,
        className: session.className,
      })
    : session.className;

  return (
    <section
      data-next-lesson
      className="home-countdown-surface flex min-w-0 flex-col rounded-[22px] p-5 sm:p-6"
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
        {hasOnline && (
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
          className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-line bg-surface px-4 text-[13px] font-semibold text-ink shadow-2xs transition-colors hover:border-brand-300 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
        >
          {t("openLesson")}
        </button>
      </div>
      {hasOnline && !canJoin && (
        <p className="m-0 mt-2 text-xs text-ink-subtle">
          {t("joinOpensAt", { time: vnTime(start - JOIN_LEAD_MS) })}
        </p>
      )}
    </section>
  );
}

export function StreakTile({
  days,
  onOpen,
}: {
  days: number;
  onOpen?: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const shown = useCountUp(days);
  const hot = days > 0;
  const cycleDay = hot ? ((days - 1) % 7) + 1 : 0;
  const content = (
    <>
      <span
        className={cn(
          "grid h-12 w-12 shrink-0 place-items-center overflow-visible rounded-2xl shadow-sm",
          hot
            ? "bg-white/95 ring-1 ring-white/60"
            : "bg-white ring-1 ring-[var(--orange-500)]/25",
        )}
      >
        <StreakFlame size={34} active={hot} />
      </span>
      <div className="min-w-0 flex-1 text-left">
        <p className="m-0 flex items-baseline gap-1.5">
          <span className="text-[30px] font-extrabold leading-none tabular-nums">
            {shown}
          </span>
          <span className="text-[13px] font-semibold">
            {t("hub.studyStreakTitle")}
          </span>
        </p>
        <p
          className={cn(
            "m-0 mt-1 text-xs leading-snug",
            hot ? "text-white/95" : "text-[var(--orange-800)]/90",
          )}
        >
          {hot
            ? t("dailyQuest.studyStreakKeep")
            : t("dailyQuest.studyStreakStart")}
        </p>
        <div aria-hidden="true" className="mt-2 flex items-center gap-1">
          {Array.from({ length: 7 }, (_, i) => {
            const filled = i + 1 <= cycleDay;
            return (
              <span
                key={i}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  hot
                    ? filled
                      ? "bg-[#ffffff]"
                      : "bg-white/30"
                    : "bg-[var(--orange-600)]/20",
                )}
              />
            );
          })}
        </div>
      </div>
    </>
  );
  const tileClasses = cn(
    "flex w-full items-center gap-4 rounded-[22px] p-4 transition-transform",
    hot
      ? "bg-[linear-gradient(135deg,var(--orange-500),var(--orange-700))] text-white shadow-[0_8px_22px_rgba(217,83,36,0.2)]"
      : "border border-[var(--orange-500)]/45 [background:var(--streak-idle-bg)] text-[var(--orange-800)] shadow-[0_6px_18px_rgba(217,83,36,0.08)]",
    onOpen &&
      "cursor-pointer hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--orange-500)]",
  );
  if (onOpen) {
    return (
      <button type="button" onClick={onOpen} className={tileClasses}>
        {content}
      </button>
    );
  }
  return <section className={tileClasses}>{content}</section>;
}

export function LevelTile({
  level,
  courseLevel,
  onOpen,
}: {
  level: string | null;
  courseLevel: string | null;
  onOpen?: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const ladder = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
  const reached = level
    ? ladder.findIndex((step) => step.toUpperCase() === level.toUpperCase())
    : -1;
  const content = (
    <>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-[var(--blue-700)]">
        <GraduationCap size={24} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 text-left">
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
                "flex-1 whitespace-nowrap rounded-full px-0.5 py-0.5 text-center text-[9.5px] font-bold tracking-tight sm:text-[10px]",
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
    </>
  );
  const classes = cn(
    "flex w-full items-center gap-4 rounded-[22px] border border-[var(--blue-100)] bg-[var(--blue-50)] p-4 text-[var(--blue-900)] transition-transform",
    onOpen &&
      "cursor-pointer hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-600)]",
  );
  if (onOpen) {
    return (
      <button type="button" onClick={onOpen} className={classes}>
        {content}
      </button>
    );
  }
  return <section className={classes}>{content}</section>;
}
