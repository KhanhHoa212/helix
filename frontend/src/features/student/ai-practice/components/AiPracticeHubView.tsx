import React from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Flame,
  GraduationCap,
  Headphones,
  Lightbulb,
  MessagesSquare,
  Sparkles,
  Target,
  Gamepad2,
  PenLine,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import {
  CEFR_LABEL,
  type CefrLevel,
} from "@/features/assessments/types/proficiency";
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

export function AiPracticeHubView({
  context,
  hasContext: _hasContext = false,
  isContextLoading = false,
  onSelectCategory,
}: AiPracticeHubViewProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const cefrBadge =
    CEFR_LABEL[context.effectiveCefrLevel as CefrLevel] ||
    context.effectiveCefrLevel;

  // Real habit and streak tracker based on actual database activity
  const streak = context.streakDays ?? 0;
  const activeDaysSet = new Set(context.weeklyActiveDays ?? []);
  const todayDayIndex = (new Date().getDay() + 6) % 7; // 0 = Mon, ..., 6 = Sun
  const dayLabels = ["M", "T", "W", "T", "F", "S", "S"];
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const weekDays = dayLabels.map((day, idx) => ({
    day,
    label: dayNames[idx],
    done: activeDaysSet.has(idx),
    active: idx === todayDayIndex,
  }));

  const hasSkillData = Boolean(context.weakestSkill || context.strongestSkill);

  return (
    <div className="h-full overflow-y-auto bg-[#f8faf9] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl xl:max-w-7xl space-y-6 pb-12">
        {/* =========================================================
            TOP HEADER ROW
        ========================================================= */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              AI Practice
            </h1>
            <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <Sparkles size={13} />
            </span>
          </div>

          {/* Level Pill */}
          {isContextLoading ? (
            <div className="h-8 w-28 animate-pulse rounded-full bg-slate-200" />
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-white px-3.5 py-1 text-xs font-bold text-slate-800 shadow-2xs">
              <span className="font-extrabold text-emerald-700">
                {cefrBadge}
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-medium text-slate-600">
                {context.effectiveCourseLevel}
              </span>
            </div>
          )}
        </header>

        {/* =========================================================
            TWO-COLUMN GRID (MAIN 8 COLS + COMPANION SIDEBAR 4 COLS)
        ========================================================= */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8 items-start">
          {/* =======================================================
              LEFT / PRIMARY COLUMN (8 COLS): UI Wireframe
          ======================================================= */}
          <main className="space-y-6 lg:col-span-8">
            {/* TODAY CARD: 3-MINUTE CHALLENGE */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => onSelectCategory("workout")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectCategory("workout");
                }
              }}
              className="group relative overflow-hidden rounded-2xl border border-amber-200/70 bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/40 p-5 sm:p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md cursor-pointer"
            >
              {/* Soft Ambient Glow */}
              <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-amber-200/25 blur-2xl" />

              {/* Card Top Labels */}
              <div className="flex items-center justify-between text-xs font-black tracking-wider uppercase">
                <span className="inline-flex items-center gap-1.5 text-amber-700">
                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                  TODAY
                </span>
                <span className="text-[11px] font-bold text-slate-400">
                  DAILY LEARNING
                </span>
              </div>

              {/* Main Title & Subtitle */}
              <div className="mt-3.5 space-y-1">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-amber-800 transition-colors">
                  Your 3-minute challenge
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-xl">
                  A personalized activity based on your learning progress and
                  recent practice.
                </p>
              </div>

              {/* Bottom Streak & Start Action */}
              <div className="mt-5 flex items-center justify-between pt-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/95 border border-amber-200/80 px-3.5 py-1 text-xs font-extrabold text-amber-800 shadow-2xs">
                  <span className="text-sm">🔥</span>
                  <span>
                    {streak > 0 ? `${streak}-day streak` : "Start daily streak"}
                  </span>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  icon={ArrowRight}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 py-2 rounded-xl border-none shadow-xs group-hover:scale-105 transition-transform"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCategory("workout");
                  }}
                >
                  Start
                </Button>
              </div>
            </div>

            {/* PRACTICE BY SKILL (2x2 GRID) */}
            {/* Word Quest Interactive Game Spotlight */}
            <section
              onClick={() => onSelectCategory("dictation-game")}
              className="group relative overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-br from-slate-900 via-brand-950 to-indigo-950 p-5 sm:p-6 text-white shadow-md cursor-pointer transition-all hover:shadow-lg hover:border-brand-400"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-black text-amber-200">
                      <Gamepad2 size={12} />
                      {t("dictation.lobby.eyebrow")}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-200">
                      <Headphones size={11} />
                      {t("dictation.modes.listenShort")}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                      <PenLine size={11} />
                      {t("dictation.modes.meaningShort")}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white m-0">
                    {t("dictation.lobby.featuredTitle")}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed m-0">
                    {t("dictation.lobby.featuredDesc")}
                  </p>
                </div>

                <Button
                  icon={Gamepad2}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCategory("dictation-game");
                  }}
                  className="shrink-0 bg-gradient-to-r from-amber-500 to-orange-500 border-amber-500 text-white hover:brightness-110"
                >
                  {t("dictation.lobby.featuredCta")}
                </Button>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                PRACTICE BY SKILL
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* 1. Speaking */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectCategory("roleplay")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectCategory("roleplay");
                    }
                  }}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600 border border-sky-100 transition-transform group-hover:scale-105">
                      <MessagesSquare size={20} />
                    </div>

                    <div className="space-y-1">
                      <h4 className="text-base font-extrabold text-slate-900 group-hover:text-sky-700 transition-colors">
                        Speaking
                      </h4>
                      <p className="text-xs text-slate-500">
                        Roleplay · Conversation
                      </p>
                      <p className="text-xs text-slate-400">
                        Pronunciation & accent clinic
                      </p>
                    </div>
                  </div>
                </div>

                {/* 2. Weakness workout */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectCategory("workout")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectCategory("workout");
                    }
                  }}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 border border-amber-100 transition-transform group-hover:scale-105">
                      <Target size={20} />
                    </div>

                    <div className="space-y-1">
                      <h4 className="text-base font-extrabold text-slate-900 group-hover:text-amber-700 transition-colors">
                        Weakness workout
                      </h4>
                      <p className="text-xs text-slate-500">
                        Target your weak skills
                      </p>
                      <p className="text-xs text-slate-400">
                        Adaptive mistake review
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3. Grammar & Vocabulary */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    onSelectCategory("skill-drill", {
                      skillFocus: "grammar-vocabulary",
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectCategory("skill-drill", {
                        skillFocus: "grammar-vocabulary",
                      });
                    }
                  }}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 transition-transform group-hover:scale-105">
                      <BookOpen size={20} />
                    </div>

                    <div className="space-y-1">
                      <h4 className="text-base font-extrabold text-slate-900 group-hover:text-indigo-700 transition-colors">
                        Grammar & Vocabulary
                      </h4>
                      <p className="text-xs text-slate-500">
                        Learn · Practice · Review
                      </p>
                      <p className="text-xs text-slate-400">
                        Adaptive contextual drills
                      </p>
                    </div>
                  </div>
                </div>

                {/* 4. Listening & Reading */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    onSelectCategory("skill-drill", {
                      skillFocus: "listening-reading",
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectCategory("skill-drill", {
                        skillFocus: "listening-reading",
                      });
                    }
                  }}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-600 border border-teal-100 transition-transform group-hover:scale-105">
                      <Headphones size={20} />
                    </div>

                    <div className="space-y-1">
                      <h4 className="text-base font-extrabold text-slate-900 group-hover:text-teal-700 transition-colors">
                        Listening & Reading
                      </h4>
                      <p className="text-xs text-slate-500">
                        Comprehension practice
                      </p>
                      <p className="text-xs text-slate-400">
                        Audio cues & passages
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* LEARNING GOALS */}
            <section className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                LEARNING GOALS
              </h3>

              <div
                role="button"
                tabIndex={0}
                onClick={() => navigate("/student/placement")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate("/student/placement");
                  }
                }}
                className="group flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md cursor-pointer"
              >
                <div className="flex items-center gap-4">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 transition-transform group-hover:scale-105">
                    <GraduationCap size={22} />
                  </div>

                  <div className="space-y-0.5">
                    <h4 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">
                      Exam & Placement
                    </h4>
                    <p className="text-xs text-slate-500">
                      Assess your CEFR level and set your target milestone.
                    </p>
                  </div>
                </div>

                <div className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all">
                  <ArrowUpRight size={18} />
                </div>
              </div>
            </section>
          </main>

          {/* =======================================================
              RIGHT / SIDEBAR (4 COLS): Habits, Progress & AI Coach
          ======================================================= */}
          <aside className="space-y-6 lg:col-span-4">
            {/* Widget 1: Weekly Practice Habit */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-600">
                    <Flame size={16} />
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Weekly Streak
                  </h4>
                </div>
                <span className="text-xs font-black text-amber-700">
                  {activeDaysSet.size}/7 Days
                </span>
              </div>

              {/* 7-Day Dots/Pills */}
              <div className="flex items-center justify-between gap-1 pt-1">
                {weekDays.map((item, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-400">
                      {item.day}
                    </span>
                    <div
                      className={`grid h-8 w-8 place-items-center rounded-xl text-xs font-extrabold transition-all ${
                        item.active
                          ? "bg-amber-500 text-white shadow-xs shadow-amber-500/30 ring-2 ring-amber-300"
                          : item.done
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {item.done ? "✓" : "·"}
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-slate-500 leading-snug">
                Consistent daily practice builds speaking reflex 3x faster than
                cramming once a week.
              </p>
            </div>

            {/* Widget 2: Skill Proficiency Snapshot */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                    <TrendingUp size={16} />
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Skill Snapshot
                  </h4>
                </div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  CEFR {cefrBadge}
                </span>
              </div>

              {hasSkillData ? (
                <div className="space-y-3 pt-1">
                  {context.weakestSkill && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 flex items-center gap-1.5">
                          <Target size={13} className="text-amber-500" />
                          {context.weakestSkill.name}
                        </span>
                        <span className="font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded text-[10px]">
                          {context.weakestSkill.percent}% · Priority Focus
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{
                            width: `${Math.min(100, Math.max(5, context.weakestSkill.percent))}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {context.strongestSkill && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 flex items-center gap-1.5">
                          <CheckCircle2
                            size={13}
                            className="text-emerald-500"
                          />
                          {context.strongestSkill.name}
                        </span>
                        <span className="font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded text-[10px]">
                          {context.strongestSkill.percent}% · Top Strength
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{
                            width: `${Math.min(100, Math.max(5, context.strongestSkill.percent))}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-2">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    No skill assessment data yet. Complete the Placement Test to
                    unlock detailed skill analytics.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("/student/placement")}
                    className="text-xs font-bold text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                  >
                    Take Placement Test
                  </Button>
                </div>
              )}
            </div>

            {/* Widget 3: AI Coach Insights */}
            <div className="rounded-2xl border border-sky-100/90 bg-gradient-to-br from-sky-50/50 via-white to-amber-50/30 p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="grid h-7 w-7 place-items-center rounded-lg bg-sky-100 text-sky-700">
                    <Lightbulb size={16} />
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    AI Coach Note
                  </h4>
                </div>
                <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                  Tip
                </span>
              </div>

              {/* Dynamic or Recommended Tip */}
              <div className="rounded-xl border border-white/80 bg-white/95 p-3.5 shadow-2xs text-xs text-slate-700 leading-relaxed space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1 text-[11px] uppercase tracking-wider text-sky-800">
                  <span>💡</span> Focus Area
                </div>
                <p>
                  {context.activeWeaknesses[0] ||
                    "Pay attention to past simple verb forms when narrating daily experiences."}
                </p>
              </div>

              {context.lastMentorFeedback && (
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900 leading-snug">
                  <span className="font-bold">Mentor: </span>
                  {context.lastMentorFeedback}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
