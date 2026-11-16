import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Flame,
  GraduationCap,
  Headphones,
  Lightbulb,
  MessagesSquare,
  Target,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui";
import {
  CEFR_LABEL,
  type CefrLevel,
} from "@/features/assessments/types/proficiency";
import { cn } from "@/shared/utils/cn";
import type {
  PracticeCategory,
  SkillFocus,
  StudentAiContextSummary,
} from "../types";

export interface AiPracticeHubViewProps {
  context: StudentAiContextSummary;
  hasContext?: boolean;
  isContextLoading?: boolean;
  onSelectCategory: (
    category: PracticeCategory,
    options?: { skillFocus?: SkillFocus },
  ) => void;
}

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A whole card is one real button: one tab stop, no interactive element nested inside. */
function ActionCard({
  icon: Icon,
  title,
  description,
  tag,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  tag?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full cursor-pointer flex-col gap-3 rounded-2xl border border-line bg-white p-5 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <span className="flex items-center justify-between">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <Icon size={20} aria-hidden />
        </span>
        {tag && (
          <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[13px] font-medium text-ink-muted">
            {tag}
          </span>
        )}
      </span>
      <span className="space-y-1">
        <span className="block text-base font-semibold text-ink">{title}</span>
        <span className="block text-sm text-ink-muted">{description}</span>
      </span>
    </button>
  );
}

function Panel({
  icon: Icon,
  title,
  aside,
  children,
}: {
  icon: LucideIcon;
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-white p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <Icon size={17} className="text-brand-700" aria-hidden />
          {title}
        </h2>
        {aside && (
          <span className="text-[13px] font-medium text-ink-muted">
            {aside}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

function SkillBar({
  label,
  percent,
  tone,
  note,
}: {
  label: string;
  percent: number;
  tone: "weak" | "strong";
  note: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-ink">{label}</span>
        <span className="text-[13px] text-ink-muted">
          {percent}% · {note}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={cn(
            "h-full rounded-full",
            tone === "weak" ? "bg-accent-600" : "bg-brand-600",
          )}
          style={{ width: `${Math.min(100, Math.max(5, percent))}%` }}
        />
      </div>
    </div>
  );
}

export function AiPracticeHubView({
  context,
  hasContext: _hasContext = false,
  isContextLoading = false,
  onSelectCategory,
}: AiPracticeHubViewProps) {
  const navigate = useNavigate();

  const cefrBadge =
    CEFR_LABEL[context.effectiveCefrLevel as CefrLevel] ||
    context.effectiveCefrLevel;

  const streak = context.streakDays ?? 0;
  const activeDays = new Set(context.weeklyActiveDays ?? []);
  const today = (new Date().getDay() + 6) % 7; // 0 = Mon … 6 = Sun
  const hasSkillData = Boolean(context.weakestSkill || context.strongestSkill);

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8 pb-12">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-ink">
              AI Practice
            </h1>
            <p className="mt-1 text-[15px] text-ink-muted">
              Short, focused practice built from your own progress.
            </p>
          </div>
          {isContextLoading ? (
            <div className="h-8 w-28 animate-pulse rounded-full bg-slate-200" />
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-sm font-semibold text-brand-900">
              {cefrBadge}
              <span className="text-brand-300" aria-hidden>
                ·
              </span>
              <span className="font-medium text-ink-muted">
                {context.effectiveCourseLevel}
              </span>
            </span>
          )}
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <main className="space-y-8 lg:col-span-8">
            <section
              aria-labelledby="today-title"
              className="rounded-2xl border border-line bg-white p-6"
            >
              <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-muted">
                <span
                  className="size-2 rounded-full bg-accent-600"
                  aria-hidden
                />
                Today
              </p>
              <h2
                id="today-title"
                className="mt-2 text-xl font-semibold text-ink"
              >
                Your 3-minute challenge
              </h2>
              <p className="mt-1 max-w-xl text-[15px] text-ink-muted">
                One activity picked from your recent practice and learning
                progress.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-100 px-3 py-1 text-sm font-semibold text-accent-800">
                  <Flame size={15} aria-hidden />
                  {streak > 0 ? `${streak}-day streak` : "Start a streak today"}
                </span>
                <Button
                  variant="primary"
                  icon={ArrowRight}
                  onClick={() => onSelectCategory("workout")}
                >
                  Start
                </Button>
              </div>
            </section>

            <section aria-labelledby="skills-title" className="space-y-3">
              <h2
                id="skills-title"
                className="text-[13px] font-semibold text-ink-muted"
              >
                Practice by skill
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <ActionCard
                  icon={MessagesSquare}
                  title="Speaking"
                  description="Role-play real conversations and get feedback on grammar and pronunciation."
                  onClick={() => onSelectCategory("roleplay")}
                />
                <ActionCard
                  icon={Target}
                  title="Weakness workout"
                  description="Review the mistakes you make most with adaptive exercises."
                  onClick={() => onSelectCategory("workout")}
                />
                <ActionCard
                  icon={BookOpen}
                  title="Grammar & Vocabulary"
                  description="Learn, practise and review with short contextual drills."
                  onClick={() =>
                    onSelectCategory("skill-drill", {
                      skillFocus: "grammar-vocabulary",
                    })
                  }
                />
                <ActionCard
                  icon={Headphones}
                  title="Shadowing"
                  description="Say sentences from real YouTube videos and see which words were not clear."
                  tag="YouTube"
                  onClick={() => onSelectCategory("listening")}
                />
              </div>
            </section>

            <section aria-labelledby="goals-title" className="space-y-3">
              <h2
                id="goals-title"
                className="text-[13px] font-semibold text-ink-muted"
              >
                Learning goals
              </h2>
              <button
                type="button"
                onClick={() => navigate("/student/placement")}
                className="group flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-white p-5 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <span className="flex items-center gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                    <GraduationCap size={22} aria-hidden />
                  </span>
                  <span>
                    <span className="block text-base font-semibold text-ink">
                      Exam & Placement
                    </span>
                    <span className="block text-sm text-ink-muted">
                      Check your CEFR level and set your next milestone.
                    </span>
                  </span>
                </span>
                <ArrowUpRight
                  size={18}
                  className="shrink-0 text-ink-subtle transition-colors group-hover:text-brand-700"
                  aria-hidden
                />
              </button>
            </section>
          </main>

          <aside className="space-y-6 lg:col-span-4">
            <Panel
              icon={Flame}
              title="This week"
              aside={`${activeDays.size}/7 days`}
            >
              <ol className="flex items-center justify-between gap-1">
                {DAY_LABELS.map((label, idx) => {
                  const done = activeDays.has(idx);
                  const isToday = idx === today;
                  return (
                    <li
                      key={idx}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span
                        className="text-[13px] font-medium text-ink-muted"
                        aria-hidden
                      >
                        {label}
                      </span>
                      <span
                        className={cn(
                          "grid size-8 place-items-center rounded-xl",
                          done
                            ? "bg-brand-600 text-white"
                            : isToday
                              ? "bg-accent-100 text-accent-800 ring-2 ring-accent-600"
                              : "bg-slate-100 text-ink-subtle",
                        )}
                      >
                        {done ? (
                          <Check size={14} strokeWidth={3} aria-hidden />
                        ) : null}
                        <span className="sr-only">
                          {DAY_NAMES[idx]}
                          {done ? ": practised" : isToday ? ": today" : ""}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </Panel>

            <Panel icon={TrendingUp} title="Skills" aside={`CEFR ${cefrBadge}`}>
              {hasSkillData ? (
                <div className="space-y-4">
                  {context.weakestSkill && (
                    <SkillBar
                      label={context.weakestSkill.name}
                      percent={context.weakestSkill.percent}
                      tone="weak"
                      note="focus here"
                    />
                  )}
                  {context.strongestSkill && (
                    <SkillBar
                      label={context.strongestSkill.name}
                      percent={context.strongestSkill.percent}
                      tone="strong"
                      note="strongest"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-ink-muted">
                    Take the placement test to see which skills to work on
                    first.
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => navigate("/student/placement")}
                  >
                    Take placement test
                  </Button>
                </div>
              )}
            </Panel>

            <Panel icon={Lightbulb} title="Coach note">
              <div className="space-y-3 text-sm">
                <p className="text-ink">
                  {context.activeWeaknesses[0] ||
                    "Pay attention to past simple verb forms when you talk about what you did."}
                </p>
                {context.lastMentorFeedback && (
                  <p className="rounded-xl bg-brand-50 p-3 text-brand-900">
                    <span className="font-semibold">Your mentor: </span>
                    {context.lastMentorFeedback}
                  </p>
                )}
              </div>
            </Panel>
          </aside>
        </div>
      </div>
    </div>
  );
}
