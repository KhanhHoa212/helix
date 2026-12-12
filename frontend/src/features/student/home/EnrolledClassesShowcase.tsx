import { memo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Coins,
  UserRound,
  UtensilsCrossed,
} from "lucide-react";
import type { Assignment } from "@/features/assignments/types";
import type { ClassTrack } from "@/features/student/home/VoyageMap";
import { PondDolphin, PondScenery } from "@/features/student/pond/PondArt";
import {
  DEFAULT_EQUIPMENT,
  STAGES,
  formatKg,
} from "@/features/student/pond/pondCatalog";
import type { PondDolphin as DolphinData } from "@/features/student/pond/pondTypes";
import {
  addDays,
  daysBetween,
  sessionInstant,
  shortDayMonth,
  vnDateKey,
  vnTime,
  weekdayLabel,
} from "@/features/student/home/homeTime";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

/** Cohesive single-family sea-glass surfaces (zero multi-color AI rainbow cards!). */
export const CLASSES_SHOWCASE_CSS = `
.classes-panel-surface {
  background: linear-gradient(170deg, #f8fcff 0%, #eff7fd 100%);
  border-color: var(--blue-100);
}
[data-theme="paper"] .classes-panel-surface {
  background: linear-gradient(170deg, #fcfaf4 0%, #f2f7f5 100%);
  border-color: rgba(15, 118, 110, 0.16);
}
[data-theme="dusk"] .classes-panel-surface {
  background: linear-gradient(170deg, #10233a 0%, #0c1b2e 100%);
  border-color: rgba(56, 189, 248, 0.16);
}
[data-theme="lagoon"] .classes-panel-surface {
  background: linear-gradient(170deg, #0d2b2e 0%, #092023 100%);
  border-color: rgba(45, 212, 191, 0.18);
}

.cls-item-card {
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  border-color: var(--line);
}
.cls-item-card:hover {
  background: var(--surface);
  border-color: var(--blue-300);
}

.pond-mini-card {
  background: linear-gradient(170deg, #f8fcff 0%, #edf7fd 100%);
  border-color: var(--blue-100);
}
[data-theme="paper"] .pond-mini-card {
  background: linear-gradient(170deg, #fcfaf4 0%, #eff7f4 100%);
  border-color: rgba(15, 118, 110, 0.16);
}
[data-theme="dusk"] .pond-mini-card {
  background: linear-gradient(170deg, #10233a 0%, #0c1b2e 100%);
  border-color: rgba(56, 189, 248, 0.16);
}
[data-theme="lagoon"] .pond-mini-card {
  background: linear-gradient(170deg, #0d2b2e 0%, #092023 100%);
  border-color: rgba(45, 212, 191, 0.18);
}
`;

function MiniRing({ pct, complete }: { pct: number; complete: boolean }) {
  const r = 20;
  const circ = 2 * Math.PI * r;
  const dash = circ - (circ * Math.min(100, Math.max(0, pct))) / 100;
  return (
    <div className="relative grid size-[50px] shrink-0 place-items-center">
      <svg
        width={50}
        height={50}
        viewBox="0 0 50 50"
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={25}
          cy={25}
          r={r}
          fill="none"
          stroke="var(--line)"
          strokeWidth={4.5}
        />
        <circle
          cx={25}
          cy={25}
          r={r}
          fill="none"
          stroke={complete ? "#10b981" : "var(--blue-600)"}
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dash}
        />
      </svg>
      <span className="absolute text-[11px] font-extrabold tabular-nums text-ink">
        {pct}%
      </span>
    </div>
  );
}

export const EnrolledClassesShowcase = memo(function EnrolledClassesShowcase({
  tracks,
  now,
  today,
  openTasks = [],
  dolphin,
  onOpenTimetable,
  onOpenTask,
  onViewAllTasks,
}: {
  tracks: ClassTrack[];
  now: number;
  today?: string;
  openTasks?: Assignment[];
  dolphin: DolphinData | null;
  onOpenTimetable: () => void;
  onOpenTask?: (assignment: Assignment) => void;
  onViewAllTasks?: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const { t: tp } = useTranslation("pond");

  const fedToday = dolphin
    ? (dolphin.fedToday ?? (!dolphin.hungry && dolphin.dailyBurnGrams <= 0))
    : false;
  const dolphinLevel = dolphin
    ? dolphin.growthLevel
      ? dolphin.growthLevel - 1
      : STAGES.findIndex((s) => s.stage === dolphin.stage)
    : 0;
  const todayKey = today ?? vnDateKey(now);

  const dueBadge = (assignment: Assignment) => {
    if (assignment.isPastDue) {
      return {
        label: t("overdue"),
        cls: "bg-red-500/15 text-red-600",
      };
    }
    const dueDay = vnDateKey(Date.parse(assignment.deadline));
    if (dueDay === todayKey) {
      return {
        label: t("dueToday"),
        cls: "bg-amber-500/15 text-amber-700",
      };
    }
    if (dueDay === addDays(todayKey, 1)) {
      return {
        label: t("dueTomorrow"),
        cls: "bg-amber-500/15 text-amber-700",
      };
    }
    return {
      label: t("dueInDays", { count: daysBetween(todayKey, dueDay) }),
      cls: "bg-surface-muted text-ink-muted",
    };
  };

  return (
    <div data-stack-column className="flex min-w-0 flex-col gap-4">
      {/* 0 · Compact Class Assignments Due (only shown when the student actually has open tasks) */}
      {openTasks.length > 0 && onOpenTask && (
        <section
          data-overview-tasks
          aria-labelledby="overview-tasks-title"
          className="classes-panel-surface overflow-hidden rounded-[22px] border p-4 shadow-[var(--shadow-card)] sm:p-5"
        >
          <header className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2
                id="overview-tasks-title"
                className="m-0 text-base font-extrabold text-ink"
              >
                {t("dailyQuest.tasksDueTitle")}
              </h2>
              <span className="inline-flex h-5 items-center rounded-full bg-[var(--orange-500)] px-2 text-[11px] font-bold tabular-nums text-white">
                {openTasks.length}
              </span>
            </div>
            {onViewAllTasks && (
              <button
                type="button"
                onClick={onViewAllTasks}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-brand-700 transition-colors hover:bg-surface-hover"
              >
                {t("viewAllTasks")}
                <ChevronRight size={13} aria-hidden="true" />
              </button>
            )}
          </header>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {openTasks.slice(0, 3).map((assignment) => {
              const badge = dueBadge(assignment);
              return (
                <li key={assignment.id}>
                  <button
                    type="button"
                    onClick={() => onOpenTask(assignment)}
                    className="cls-item-card group flex w-full cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                      <BookOpen size={15} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-[13px] font-bold text-ink">
                        {assignment.title}
                      </p>
                      <p className="m-0 mt-0.5 truncate text-[11px] text-ink-muted">
                        {assignment.className} · {vnTime(assignment.deadline)}{" "}
                        {shortDayMonth(vnDateKey(Date.parse(assignment.deadline)))}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                        badge.cls,
                      )}
                    >
                      {badge.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* 1 · Clean Cohesive Enrolled Classes Showcase */}
      <section
        data-classes-showcase
        aria-labelledby="enrolled-classes-title"
        className="classes-panel-surface overflow-hidden rounded-[22px] border p-4 shadow-[var(--shadow-card)] sm:p-5"
      >
        <header className="mb-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2
              id="enrolled-classes-title"
              className="m-0 text-base font-extrabold text-ink"
            >
              {t("dailyQuest.myClassesTitle")}
            </h2>
            {tracks.length > 0 && (
              <span className="inline-flex h-5 items-center rounded-full bg-brand-600 px-2 text-[11px] font-bold tabular-nums text-white">
                {tracks.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenTimetable}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-brand-700 transition-colors hover:bg-surface-hover"
          >
            <CalendarDays size={14} aria-hidden="true" />
            {t("openTimetable")}
          </button>
        </header>

        {tracks.length === 0 ? (
          <p className="m-0 rounded-2xl border border-line bg-surface-muted/50 px-4 py-5 text-center text-xs text-ink-muted">
            {t("journeyNoSessions")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {tracks.map((tr) => {
              const total = tr.sessions.length;
              const done = tr.sessions.filter(
                (s) => sessionInstant(s, "end") <= now,
              ).length;
              const pct = total ? Math.round((done / total) * 100) : 0;
              const complete = total > 0 && done === total;
              const nextSess =
                tr.sessions.find((s) => sessionInstant(s, "end") > now) ?? null;

              return (
                <li key={tr.classId}>
                  <Link
                    to={`/student/classes/${tr.classId}`}
                    className="cls-item-card group flex items-center gap-3.5 rounded-2xl border p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm"
                  >
                    <MiniRing pct={pct} complete={complete} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p
                          className="m-0 truncate text-sm font-extrabold text-ink"
                          title={tr.className}
                        >
                          {tr.className}
                        </p>
                        <span className="shrink-0 text-[11px] font-bold tabular-nums text-ink-muted">
                          {done}/{total}
                        </span>
                      </div>

                      <p className="m-0 mt-0.5 flex items-center gap-1 truncate text-xs text-ink-muted">
                        <UserRound
                          size={12}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{tr.mentorName}</span>
                      </p>

                      {nextSess ? (
                        <p className="m-0 mt-1.5 flex items-center gap-1 truncate text-[11px] font-semibold text-brand-700">
                          <Clock3
                            size={11}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate tabular-nums">
                            {t("dailyQuest.nextClassSlot", {
                              number: nextSess.classSessionNumber ?? done + 1,
                              day: `${weekdayLabel(nextSess.sessionDate, "short")} ${shortDayMonth(nextSess.sessionDate)}`,
                              time: nextSess.startTime.slice(0, 5),
                            })}
                          </span>
                        </p>
                      ) : (
                        <p className="m-0 mt-1.5 flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          {t("journeyFinish")}
                        </p>
                      )}
                    </div>

                    <span
                      aria-hidden="true"
                      className="grid size-8 shrink-0 place-items-center rounded-xl border border-line bg-surface-muted/60 text-ink-muted transition-colors group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white"
                    >
                      <ArrowRight size={15} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 2 · Compact Living Mini-Pond Card */}
      <section className="pond-mini-card overflow-hidden rounded-[22px] border shadow-[var(--shadow-card)]">
        <div className="relative flex h-28 items-center justify-center overflow-hidden">
          <PondScenery
            background={dolphin?.equipment.background ?? "lagoon"}
            compact
          />
          <div className="quest-dolphin-float relative z-10 mt-4">
            <PondDolphin
              species={dolphin?.species ?? "bottlenose"}
              equipment={dolphin?.equipment ?? DEFAULT_EQUIPMENT}
              stage={dolphin?.stage ?? "baby"}
              width={130}
              swim
              mood={dolphin?.hungry ? "hungry" : "happy"}
            />
          </div>
          {dolphin && (
            <span
              className={cn(
                "absolute left-3 top-2.5 z-10 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white",
                fedToday ? "bg-emerald-600/90" : "bg-amber-600/90",
              )}
            >
              {fedToday ? (
                <CheckCircle2 size={12} aria-hidden="true" />
              ) : (
                <UtensilsCrossed size={12} aria-hidden="true" />
              )}
              {fedToday
                ? tp("feeding.fedTodayBadge")
                : tp("feeding.notFedTodayBadge")}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          {dolphin ? (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="m-0 truncate text-sm font-extrabold text-ink">
                  {dolphin.name}
                </h3>
                <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-700">
                  +{dolphinLevel}
                </span>
              </div>
              <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                <span className="tabular-nums font-semibold">
                  {formatKg(dolphin.weightGrams)} kg
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-bold tabular-nums text-amber-700">
                  <Coins size={12} aria-hidden="true" />
                  {dolphin.coinBalance.toLocaleString()}
                </span>
                {dolphin.checkInStreak > 0 && (
                  <>
                    <span>·</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {t("dailyQuest.pondStreakShort", {
                        count: dolphin.checkInStreak,
                      })}
                    </span>
                  </>
                )}
              </p>
            </div>
          ) : (
            <p className="m-0 text-sm font-bold text-ink">{tp("title")}</p>
          )}

          <Link
            to="/student/pond"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-brand-600 px-3.5 text-xs font-bold text-white transition-colors hover:bg-brand-700"
          >
            {t("dailyQuest.visitPond")}
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
});
