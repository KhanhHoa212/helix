import {
  BookOpen,
  BookText,
  CalendarDays,
  ChevronRight,
  Flame,
  GraduationCap,
  Headphones,
  Languages,
  MessageCircle,
  Mic,
  PenLine,
  SpellCheck,
  Target,
  type LucideIcon,
} from "lucide-react";
import type { Assignment } from "@/features/assignments/types";
import type { StudentAiContextSummary } from "@/features/student/ai-practice/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { isSubmitted, returnedPercent } from "@/features/student/home/homeTime";

/** Frosted panel that lets the water show through. */
export const glass =
  "rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] text-[var(--blue-950)]";

const pearl = "[background:var(--pearl-bg)] text-[var(--pearl-fg)]";

const SKILL_ICONS: Record<string, LucideIcon> = {
  grammar: SpellCheck,
  vocabulary: Languages,
  reading: BookText,
  listening: Headphones,
  writing: PenLine,
  speaking: Mic,
  pronunciation: Mic,
};

function skillKey(name: string) {
  return name.trim().toLowerCase();
}

export function useSkillName() {
  const { t } = useTranslation("studentHome");
  return (name: string) =>
    t(`skillNames.${skillKey(name)}`, { defaultValue: name });
}

export interface SkillSummary {
  key: string;
  name: string;
  average: number | null;
  waiting: number;
  total: number;
}

export function summariseSkills(assignments: Assignment[]): SkillSummary[] {
  const bySkill = new Map<
    string,
    { name: string; scores: number[]; waiting: number; total: number }
  >();
  for (const assignment of assignments) {
    const key = skillKey(assignment.skillAreaName || "");
    if (!key) continue;
    const entry = bySkill.get(key) ?? {
      name: assignment.skillAreaName,
      scores: [],
      waiting: 0,
      total: 0,
    };
    entry.total += 1;
    const percent = returnedPercent(assignment);
    if (percent !== null) entry.scores.push(percent);
    else if (isSubmitted(assignment)) entry.waiting += 1;
    bySkill.set(key, entry);
  }
  return [...bySkill.entries()]
    .map(([key, entry]) => ({
      key,
      name: entry.name,
      waiting: entry.waiting,
      total: entry.total,
      average: entry.scores.length
        ? Math.round(
            entry.scores.reduce((a, b) => a + b, 0) / entry.scores.length,
          )
        : null,
    }))
    .sort(
      (a, b) =>
        (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name),
    );
}

/** Three pearls under the greeting: streak, level and lessons done. */
export function PearlStats({
  streakDays,
  level,
  lessonsDone,
}: {
  streakDays: number | null;
  level: string | null;
  lessonsDone: number;
}) {
  const { t } = useTranslation("studentHome");
  const pearls = [
    {
      icon: Flame,
      value: streakDays ?? 0,
      label: t("statStreak"),
      hot: Boolean(streakDays && streakDays > 0),
    },
    { icon: GraduationCap, value: level ?? "—", label: t("statLevel") },
    { icon: BookOpen, value: lessonsDone, label: t("statLessons") },
  ];
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
      {pearls.map(({ icon: Icon, value, label, hot }) => (
        <li
          key={label}
          className="flex items-center gap-2 rounded-full border border-white/80 bg-white/70 py-1 pl-1 pr-3.5 shadow-[0_4px_14px_rgb(13,121,199,0.08)] backdrop-blur"
        >
          <span
            className={cn(
              "grid h-8 w-8 place-items-center rounded-full",
              hot ? "bg-[var(--orange-500)] text-white" : pearl,
            )}
          >
            <Icon size={16} aria-hidden="true" />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-bold tabular-nums text-[var(--blue-950)]">
              {value}
            </span>
            <span className="block text-[11px] text-ink-muted">{label}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Ring({ ratio, label }: { ratio: number; label: string }) {
  const r = 34;
  const length = 2 * Math.PI * r;
  const clamped = Math.min(Math.max(ratio, 0), 1);
  return (
    <svg
      viewBox="0 0 84 84"
      width="88"
      height="88"
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      <circle
        cx="42"
        cy="42"
        r={r}
        fill="none"
        stroke="var(--blue-50)"
        strokeWidth="10"
      />
      <circle
        cx="42"
        cy="42"
        r={r}
        fill="none"
        stroke="var(--orange-500)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${clamped * length} ${length}`}
        transform="rotate(-90 42 42)"
      />
      <text
        x="42"
        y="47"
        textAnchor="middle"
        className="fill-[var(--ink)] text-[16px] font-bold"
      >
        {Math.round(clamped * 100)}%
      </text>
    </svg>
  );
}

export function ProgressCard({
  lessonsDone,
  lessonTotal,
  submitted,
  published,
  averageScore,
}: {
  lessonsDone: number;
  lessonTotal: number;
  submitted: number;
  published: number;
  averageScore: number | null;
}) {
  const { t } = useTranslation("studentHome");
  const rows = [
    { label: t("lessonsDone"), value: `${lessonsDone}/${lessonTotal}` },
    { label: t("tasksSubmitted"), value: `${submitted}/${published}` },
    {
      label: t("averageScore"),
      value: averageScore === null ? t("noScoreYet") : `${averageScore}%`,
    },
  ];
  return (
    <section className={cn(glass, "p-5")} aria-labelledby="progress-title">
      <h2 id="progress-title" className="m-0 text-[15px] font-bold">
        {t("progress")}
      </h2>
      <div className="mt-3 flex items-center gap-4">
        <Ring
          ratio={lessonTotal ? lessonsDone / lessonTotal : 0}
          label={t("progressRing", { done: lessonsDone, total: lessonTotal })}
        />
        <dl className="m-0 grid min-w-0 flex-1 gap-2">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-baseline justify-between gap-2"
            >
              <dt className="truncate text-[13px] text-ink-muted">
                {row.label}
              </dt>
              <dd className="m-0 shrink-0 text-[13px] font-bold tabular-nums">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** Compact horizontal skill mastery telemetry rows so every skill compares on one shared scale. */
export function CoralSkills({ skills }: { skills: SkillSummary[] }) {
  const { t } = useTranslation("studentHome");
  const skillName = useSkillName();
  const graded = skills.filter((skill) => skill.average !== null);
  const overall = graded.length
    ? Math.round(
        graded.reduce((sum, skill) => sum + (skill.average ?? 0), 0) /
          graded.length,
      )
    : null;

  return (
    <section
      className={cn(glass, "flex flex-col p-5")}
      aria-labelledby="skills-title"
    >
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .skill-bar-grow{transform-origin:left;animation:skill-bar-grow .8s cubic-bezier(.22,1,.36,1) both}
        }
        @keyframes skill-bar-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
      `}</style>
      <div className="flex items-center justify-between gap-3">
        <h2 id="skills-title" className="m-0 text-base font-bold text-ink">
          {t("skillsTitle")}
        </h2>
        {overall !== null && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--blue-200)] bg-[var(--blue-50)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--blue-700)]">
            {t("averageScore")}: {overall}%
          </span>
        )}
      </div>
      {skills.length === 0 ? (
        <p className="m-0 mt-3 text-sm text-ink-muted">{t("skillsEmpty")}</p>
      ) : (
        <ul
          className={cn(
            "m-0 mt-4 grid list-none gap-2.5 p-0",
            skills.length >= 5 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
          )}
        >
          {skills.map((skill, index) => {
            const Icon = SKILL_ICONS[skill.key] ?? Target;
            const hasScore = skill.average !== null;
            const strong = (skill.average ?? 0) >= 50;
            const status = hasScore
              ? `${skill.average}%`
              : skill.waiting
                ? t("skillWaiting", { count: skill.waiting })
                : t("skillNotStarted");

            return (
              <li
                key={skill.key}
                className="group rounded-xl border border-line bg-surface-muted px-3.5 py-2.5 transition-[border-color,background-color] duration-150 hover:border-[var(--blue-200)]"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                        hasScore
                          ? strong
                            ? "bg-[var(--blue-50)] text-[var(--blue-700)]"
                            : "bg-[var(--orange-100)] text-[var(--orange-700)]"
                          : "bg-surface text-ink-subtle ring-1 ring-inset ring-[var(--line)]",
                      )}
                    >
                      <Icon size={14} aria-hidden="true" />
                    </span>
                    <span className="truncate text-[13px] font-semibold text-ink">
                      {skillName(skill.name)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 tabular-nums",
                      hasScore
                        ? strong
                          ? "text-sm font-bold text-ink"
                          : "text-sm font-bold text-[var(--orange-700)]"
                        : "text-xs font-medium text-ink-muted",
                    )}
                  >
                    {status}
                  </span>
                </div>
                <div
                  className={cn(
                    "mt-2 h-2 w-full overflow-hidden rounded-full",
                    hasScore
                      ? "bg-[var(--track-muted)]"
                      : "border border-dashed border-[var(--line-dark)] bg-transparent",
                  )}
                >
                  {hasScore && (
                    <span
                      className={cn(
                        "skill-bar-grow block h-full rounded-full",
                        strong
                          ? "bg-[linear-gradient(90deg,var(--blue-600),var(--blue-400))]"
                          : "bg-[linear-gradient(90deg,var(--orange-600),var(--orange-500))]",
                      )}
                      style={{
                        width: `${Math.max(skill.average ?? 0, 4)}%`,
                        animationDelay: `${index * 60}ms`,
                      }}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function AiPracticeCard({
  context,
  onStart,
}: {
  context: StudentAiContextSummary | null;
  onStart: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const skillName = useSkillName();
  const weakest =
    context?.weakestSkill && context.weakestSkill.percent > 0
      ? context.weakestSkill
      : null;
  return (
    <section className="relative flex flex-col justify-center overflow-hidden rounded-[22px] bg-[linear-gradient(135deg,var(--orange-600),var(--orange-700))] p-5 text-white shadow-[0_8px_24px_rgb(243,112,63,0.28)]">
      <span
        aria-hidden="true"
        className="absolute -right-6 -top-6 h-24 w-24 rounded-full border-[12px] border-white/20"
      />
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/25">
        <MessageCircle size={18} aria-hidden="true" />
      </span>
      <h2 className="m-0 mt-2.5 text-base font-bold">{t("aiCardTitle")}</h2>
      <p className="m-0 mt-1 text-[13px] leading-snug text-white/90">
        {weakest
          ? t("aiCardWeak", { skill: skillName(weakest.name) })
          : t("aiCardBody")}
      </p>
      <button
        type="button"
        onClick={onStart}
        className="mt-3 inline-flex min-h-9 items-center self-start rounded-xl bg-white px-3.5 text-[13px] font-semibold text-[var(--orange-700)] transition-colors hover:bg-[var(--orange-100)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {t("aiCardStart")}
      </button>
    </section>
  );
}

export function RecentResults({
  assignments,
  onOpen,
}: {
  assignments: Assignment[];
  onOpen: (assignment: Assignment) => void;
}) {
  const { t } = useTranslation("studentHome");
  const skillName = useSkillName();
  const returned = assignments
    .filter((a) => returnedPercent(a) !== null)
    .sort(
      (a, b) =>
        Date.parse(b.currentSubmission?.currentGrade?.gradedAt ?? "") -
        Date.parse(a.currentSubmission?.currentGrade?.gradedAt ?? ""),
    )
    .slice(0, 3);
  if (!returned.length) return null;
  return (
    <section className={cn(glass, "p-5")} aria-labelledby="results-title">
      <h2 id="results-title" className="m-0 text-[15px] font-bold">
        {t("resultsTitle")}
      </h2>
      <ul className="m-0 mt-2 grid list-none gap-1 p-0">
        {returned.map((assignment) => {
          const percent = returnedPercent(assignment) ?? 0;
          return (
            <li key={assignment.id}>
              <button
                type="button"
                onClick={() => onOpen(assignment)}
                className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
              >
                <span
                  className={cn(
                    "grid h-10 w-10 place-items-center rounded-full text-sm font-extrabold tabular-nums",
                    percent >= 50 ? pearl : "bg-[var(--orange-500)] text-white",
                  )}
                >
                  {assignment.currentSubmission?.currentGrade?.score}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">
                    {assignment.title}
                  </span>
                  <span className="block truncate text-xs text-ink-muted">
                    {t("resultMeta", {
                      skill: skillName(assignment.skillAreaName),
                      max: assignment.maxScore,
                    })}
                  </span>
                </span>
                <ChevronRight
                  size={16}
                  className="text-[var(--blue-300)]"
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Shortcuts({
  onNavigate,
}: {
  onNavigate: (to: string) => void;
}) {
  const { t } = useTranslation("studentHome");
  const links = [
    { label: t("openTimetable"), to: "/student/timetable", icon: CalendarDays },
    { label: t("myCourses"), to: "/student/courses", icon: BookOpen },
    {
      label: t("learningProfile"),
      to: "/student/proficiency",
      icon: Target,
    },
  ];
  return (
    <nav aria-label={t("shortcuts")} className={cn(glass, "p-2")}>
      <ul className="m-0 grid list-none gap-0.5 p-0">
        {links.map(({ label, to, icon: Icon }) => (
          <li key={to}>
            <button
              type="button"
              onClick={() => onNavigate(to)}
              className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium text-[var(--blue-950)] transition-colors hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
            >
              <Icon
                size={18}
                className="text-[var(--blue-300)]"
                aria-hidden="true"
              />
              <span className="flex-1">{label}</span>
              <ChevronRight
                size={16}
                className="text-[var(--blue-300)]"
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
