import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import NumberFlow from "@number-flow/react";
import { ArrowRight, Check, Compass } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { StreakFlame } from "@/features/student/components/StreakFlame";
import { vnDateKey } from "@/features/student/home/homeTime";
import { placementRoutes } from "@/features/student/placement/paths";
import { CEFR_LEVELS } from "@/features/student/proficiency/proficiencyModel";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function firstNameOf(fullName?: string | null): string | null {
  const trimmed = fullName?.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  // Vietnamese names put the given name last; Western names put it first — pick last token when 2+ words in VI-style names or first if 1 word.
  return parts.length === 1 ? parts[0] : parts[parts.length - 1];
}

function nextBandAfter(level: string | null): string | null {
  if (!level) return null;
  const idx = CEFR_LEVELS.indexOf(level as (typeof CEFR_LEVELS)[number]);
  if (idx < 0 || idx >= CEFR_LEVELS.length - 1) return null;
  return CEFR_LEVELS[idx + 1];
}

export interface HubHeaderStripProps {
  contextState: "ready" | "loading" | "error";
  streakDays: number;
  weeklyActiveDays: number[];
  measuredLevel: string | null;
  levelConfirmed: boolean;
}

/**
 * Clean single-line Learning Hub header: warm personal greeting + strictly two
 * tactile HUD pills (animated StreakFlame with 7-day calendar popover, and the
 * measured level link to the full Proficiency Profile).
 */
export function HubHeaderStrip({
  contextState,
  streakDays,
  weeklyActiveDays,
  measuredLevel,
  levelConfirmed,
}: HubHeaderStripProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const ready = contextState === "ready";
  const name = firstNameOf(user?.fullName);
  const nextLevel = ready ? nextBandAfter(measuredLevel) : null;
  const [todayKey] = useState(() => vnDateKey(Date.now()));
  const activeSet = new Set(weeklyActiveDays);
  // Backend streak and weekly active days use Vietnam calendar days (UTC+7).
  const today =
    (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Mon … 6 = Sun

  useEffect(() => {
    if (!calendarOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node)
      ) {
        setCalendarOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCalendarOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [calendarOpen]);

  return (
    <header className="relative z-40 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[clamp(1.375rem,2.1vw,1.875rem)] font-extrabold leading-tight tracking-tight text-ink">
          {name ? (
            <>
              {t("studentHome:hub.greetingLead")}{" "}
              <span className="text-[var(--hub-brand-ink)]">{name}</span>
              {t("studentHome:hub.greetingTail")}
            </>
          ) : (
            t("studentHome:hub.welcomeHub")
          )}
        </h1>
        <p className="mt-0.5 text-xs font-medium text-ink-muted sm:text-sm">
          {nextLevel
            ? t("studentHome:hub.greetingSubGoal", { level: nextLevel })
            : t("studentHome:hub.greetingSubDefault")}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
        {contextState === "loading" ? (
          <>
            <div
              aria-hidden
              className="h-10 w-24 animate-pulse rounded-full bg-slate-200/80"
            />
            <div
              aria-hidden
              className="h-10 w-36 animate-pulse rounded-full bg-slate-200/80"
            />
          </>
        ) : contextState === "error" ? (
          <span className="hub-tactile-pill inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-semibold text-ink-muted">
            {t("studentHome:hub.levelUnavailable")}
          </span>
        ) : (
          <>
            {/* 1. Animated Streak Flame Pill + 7-Day Popover */}
            <div ref={popoverRef} className="relative">
              <button
                type="button"
                data-hub-streak-trigger
                title={t("studentHome:hub.studyStreakTitle")}
                aria-label={`${t("studentHome:hub.studyStreakTitle")}: ${streakDays} ${t("studentHome:hub.streakUnit", { count: streakDays })}`}
                aria-expanded={calendarOpen}
                aria-haspopup="dialog"
                onClick={() => setCalendarOpen((open) => !open)}
                className="hub-tactile-pill inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-3.5 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <StreakFlame size={22} active={streakDays > 0} />
                <span className="inline-flex items-baseline gap-1 text-sm font-extrabold tabular-nums">
                  <NumberFlow value={streakDays} />
                  <span className="text-xs font-bold text-ink-muted">
                    {t("studentHome:hub.streakUnit", { count: streakDays })}
                  </span>
                </span>
              </button>

              {calendarOpen && (
                <div
                  role="dialog"
                  aria-label={t("studentHome:hub.thisWeek")}
                  className="hub-popover absolute left-0 z-50 mt-2.5 w-64 rounded-2xl border p-3.5 shadow-2xl sm:left-auto sm:right-0"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-ink">
                      {t("studentHome:hub.thisWeek")}
                    </span>
                    <span className="rounded-full bg-[var(--hub-amber-soft)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--hub-amber)]">
                      {t("studentHome:hub.weeklyShort", {
                        active: activeSet.size,
                        target: 5,
                      })}
                    </span>
                  </div>

                  <ol className="grid grid-cols-7 gap-1.5 text-center">
                    {WEEKDAYS.map((day, idx) => {
                      const done = activeSet.has(idx);
                      const isToday = idx === today;
                      return (
                        <li
                          key={day}
                          className="flex flex-col items-center gap-1"
                        >
                          <span className="text-[10px] font-bold text-ink-subtle">
                            {t(`studentHome:hub.weekdays.${day}.short`)}
                          </span>
                          <span
                            className={cn(
                              "grid size-7 place-items-center rounded-full text-[11px] font-bold transition-colors",
                              done
                                ? "bg-emerald-500 text-white shadow-2xs"
                                : isToday
                                  ? "bg-[var(--hub-amber-soft)] text-[var(--hub-amber)] ring-2 ring-amber-400"
                                  : "bg-[var(--hub-surface-2)] text-ink-subtle",
                            )}
                          >
                            {done ? (
                              <Check size={12} strokeWidth={3} aria-hidden />
                            ) : (
                              "·"
                            )}
                            <span className="sr-only">
                              {t(`studentHome:hub.weekdays.${day}.long`)}
                              {done
                                ? `: ${t("studentHome:hub.dayPractised")}`
                                : isToday
                                  ? `: ${t("studentHome:hub.dayToday")}`
                                  : ""}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ol>

                  <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
                    {t("studentHome:hub.streakPopoverHint")}
                  </p>
                </div>
              )}
            </div>

            {/* 2. Measured Level + Proficiency Profile Link Pill */}
            <button
              type="button"
              data-hub-level-pill
              onClick={() => navigate(placementRoutes.proficiency)}
              className="hub-tactile-pill group inline-flex h-10 cursor-pointer items-center gap-2 rounded-full pl-1.5 pr-3.5 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {measuredLevel ? (
                <>
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--hub-brand)] text-[11px] font-extrabold text-white tabular-nums">
                    {measuredLevel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                    <span>
                      {t("assessments:adaptive.levelLabel", {
                        level: measuredLevel,
                      })}
                    </span>
                    {!levelConfirmed && (
                      <span className="rounded-full bg-[var(--hub-brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--hub-brand-ink)]">
                        {t("assessments:adaptive.provisionalShort")}
                      </span>
                    )}
                    <span className="hidden text-ink-subtle sm:inline">·</span>
                    <span className="hidden font-semibold text-ink-muted sm:inline">
                      {t("studentHome:hub.profileLinkShort")}
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--hub-brand-soft)] text-[var(--hub-brand-ink)]">
                    <Compass size={14} aria-hidden />
                  </span>
                  <span className="text-xs font-bold text-ink-muted">
                    {t("studentHome:hub.levelNotMeasured")}
                  </span>
                </>
              )}
              <ArrowRight
                size={14}
                className="shrink-0 text-[var(--hub-brand-ink)] transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
