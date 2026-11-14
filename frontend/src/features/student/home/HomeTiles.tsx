import { useState, type ReactNode } from "react";
import {
  BookOpen,
  Clock3,
  Flame,
  GraduationCap,
  Lightbulb,
  UserRound,
  Video,
} from "lucide-react";
import type { Session } from "@/features/sessions/types";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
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

/** Little drops that burst out of the water when Phin lands. */
const SPLASH = [
  { dx: -34, dy: -26 },
  { dx: -18, dy: -40 },
  { dx: 0, dy: -46 },
  { dx: 18, dy: -40 },
  { dx: 34, dy: -26 },
];

export interface PhinLine {
  text: string;
  action?: { label: string; icon?: ReactNode; onClick: () => void };
}

/**
 * Greeting tile and Phin's home. Phin's face follows the learner's day, he
 * says what to do next, and tapping him makes him flip and share a study tip.
 */
export function HeroTile({
  greeting,
  summary,
  mood,
  line,
  tips,
}: {
  greeting: string;
  summary: string;
  mood: PhinMood;
  line: PhinLine;
  tips: string[];
}) {
  const { t } = useTranslation("studentHome");
  const [tip, setTip] = useState(-1);
  const [taps, setTaps] = useState(0);
  const showingTip = tip >= 0;
  const text = showingTip ? tips[tip % tips.length] : line.text;
  const nextTip = () => {
    setTip((value) => value + 1);
    setTaps((value) => value + 1);
  };

  return (
    <section className="hero relative isolate grid min-h-[248px] overflow-hidden rounded-[22px] text-white sm:grid-cols-[minmax(0,1fr)_200px] lg:grid-cols-[minmax(0,1fr)_230px]">
      <style>{`
        .hero{background:linear-gradient(105deg,var(--blue-900) 0%,var(--blue-800) 46%,#3a78ad 64%,#e9a487 86%,#ffd2b3 100%)}
        .hero .tap-flip{transform-origin:50% 60%}
        .hero .tap-drop{opacity:0}
        @media (prefers-reduced-motion:no-preference){
          .hero .sea-a{animation:hero-drift 12s linear infinite}
          .hero .sea-b{animation:hero-drift 8s linear infinite reverse}
          .hero .ring{animation:hero-ring 3s ease-out infinite}
          .hero .ring:nth-of-type(2){animation-delay:1.5s}
          .hero .float{animation:hero-float 3.2s ease-in-out infinite}
          .hero .tap-flip.go{animation:hero-dive 1.8s cubic-bezier(.45,0,.4,1)}
          .hero .tap-drop.go{animation:hero-drop .7s ease-out .55s,hero-drop .7s ease-out 1.35s}
          .hero .say{animation:hero-say .35s cubic-bezier(.2,1.3,.4,1)}
        }
        @keyframes hero-drift{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        @keyframes hero-ring{0%{opacity:.8;transform:scale(.5)}100%{opacity:0;transform:scale(1.5)}}
        @keyframes hero-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
        @keyframes hero-dive{0%{transform:translateY(0) rotate(0)}18%{transform:translateY(-14px) rotate(-6deg)}42%{transform:translateY(150px) rotate(14deg)}62%{transform:translateY(150px) rotate(0)}84%{transform:translateY(-10px) rotate(-4deg)}93%{transform:translateY(4px) rotate(1deg)}100%{transform:translateY(0) rotate(0)}}
        @keyframes hero-drop{0%{opacity:0;transform:translate(0,0)}15%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy))}}
        @keyframes hero-say{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
      `}</style>

      {/* sun and sea behind Phin */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <span className="absolute bottom-[18%] right-[6%] h-28 w-28 rounded-full bg-[radial-gradient(circle,#fff3e6,#ffc49f_55%,transparent_72%)] opacity-90 max-sm:hidden" />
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
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-between gap-5 p-5 sm:p-7">
        <div>
          <h1 className="m-0 text-[clamp(1.6rem,2.3vw,2.25rem)] font-extrabold leading-[1.1] tracking-tight">
            {greeting}
          </h1>
          <p className="m-0 mt-1.5 text-sm text-[var(--blue-100)]">{summary}</p>
        </div>

        <div className="relative max-w-[30rem] rounded-2xl bg-white p-3.5 text-ink shadow-[0_12px_30px_rgb(4,24,44,0.3)] sm:mr-2">
          <span
            aria-hidden="true"
            className="absolute -right-1.5 top-1/2 hidden h-3.5 w-3.5 -translate-y-1/2 rotate-45 bg-white sm:block"
          />
          <p className="m-0 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--blue-700)]">
            <span className={cn("h-1.5 w-1.5 rounded-full", MOOD_DOT[mood])} />
            {showingTip ? t("phinTipLabel") : t("phinSaysLabel")}
          </p>
          <p
            key={text}
            className="say m-0 mt-1 text-[13px] leading-snug"
            role="status"
          >
            {text}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {line.action && !showingTip && (
              <button
                type="button"
                className={cn(
                  orangeButton,
                  "min-h-9 focus-visible:outline-[var(--blue-700)]",
                )}
                onClick={line.action.onClick}
              >
                {line.action.icon}
                <span className="max-w-[14rem] truncate">
                  {line.action.label}
                </span>
              </button>
            )}
            {showingTip && (
              <button
                type="button"
                onClick={() => setTip(-1)}
                className="inline-flex min-h-9 items-center rounded-xl px-3 text-[13px] font-semibold text-[var(--blue-700)] hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
              >
                {t("phinBack")}
              </button>
            )}
            <button
              type="button"
              onClick={nextTip}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--blue-50)] px-3 text-[13px] font-semibold text-[var(--blue-800)] hover:bg-[var(--blue-100)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
            >
              <Lightbulb size={14} aria-hidden="true" />
              {showingTip ? t("phinAnotherTip") : t("phinTip")}
            </button>
          </div>
        </div>
      </div>

      <div className="relative hidden items-end justify-center pb-6 sm:flex">
        <span
          aria-hidden="true"
          className="ring absolute bottom-5 h-6 w-36 rounded-[50%] border-2 border-white/70"
        />
        <span
          aria-hidden="true"
          className="ring absolute bottom-5 h-6 w-36 rounded-[50%] border-2 border-white/70"
        />
        <button
          type="button"
          onClick={nextTip}
          aria-label={t("phinTapLabel")}
          className="float relative mb-3 cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          {/* the clip's lower edge is the water line, so the dive looks like going under */}
          <span className="relative -mx-6 -mt-20 block overflow-hidden px-6 pt-20">
            <span key={taps} className={cn("tap-flip block", taps > 0 && "go")}>
              <DolphinMascot swim pop mood={mood} size={170} />
            </span>
          </span>
          {SPLASH.map((drop) => (
            <span
              key={`${taps}-${drop.dx}`}
              aria-hidden="true"
              className={cn(
                "tap-drop absolute bottom-2 left-1/2 h-2.5 w-2 rounded-full bg-white",
                taps > 0 && "go",
              )}
              style={{
                ["--dx" as string]: `${drop.dx}px`,
                ["--dy" as string]: `${drop.dy}px`,
              }}
            />
          ))}
        </button>
      </div>
    </section>
  );
}

const MOOD_DOT: Record<PhinMood, string> = {
  happy: "bg-emerald-500",
  excited: "bg-[var(--orange-500)]",
  worried: "bg-red-500",
  sleepy: "bg-[var(--blue-300)]",
};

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

  return (
    <section className={cn(tile, "flex flex-col p-5 sm:p-6")}>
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
      <dl className="m-0 mt-4 grid gap-1.5 text-[13px]">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <BookOpen
            size={14}
            className="text-[var(--blue-500)]"
            aria-hidden="true"
          />
          <dt className="sr-only">{t("nextLesson")}</dt>
          <dd className="m-0 truncate">
            {session.classSessionNumber
              ? t("lessonNumber", {
                  number: session.classSessionNumber,
                  className: session.className,
                })
              : session.className}
          </dd>
        </div>
        <div className="flex items-center gap-2 text-ink-muted">
          <Clock3
            size={14}
            className="text-[var(--blue-500)]"
            aria-hidden="true"
          />
          <dt className="sr-only">{t("countdownWhen")}</dt>
          <dd className="m-0 capitalize">
            {weekdayLabel(session.sessionDate, "long")}{" "}
            {shortDayMonth(session.sessionDate)},{" "}
            {session.startTime.slice(0, 5)}–{session.endTime.slice(0, 5)}
          </dd>
        </div>
        <div className="flex items-center gap-2 text-ink-muted">
          <UserRound
            size={14}
            className="text-[var(--blue-500)]"
            aria-hidden="true"
          />
          <dt className="sr-only">{t("countdownMentor")}</dt>
          <dd className="m-0 truncate">{session.mentorName}</dd>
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
