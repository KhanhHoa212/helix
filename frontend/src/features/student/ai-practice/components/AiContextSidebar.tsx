import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Compass,
  Headphones,
  MessageSquare,
  Mic2,
  Sparkles,
  Target,
} from "lucide-react";
import { CEFR_LABEL, type CefrLevel } from "@/features/student/placement/types";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { cn } from "@/shared/utils/cn";
import type {
  AiPracticeMode,
  AiScenarioPreset,
  StudentAiContextSummary,
} from "../types";

export const DEFAULT_SCENARIOS: AiScenarioPreset[] = [
  {
    id: "everyday-intro",
    title: "Daily Life & School Chat",
    goalCategory: LEARNING_GOAL_PRESETS[0],
    targetSkill: "Speaking & Listening",
    cefrLevel: "A2",
    aiRole: "Friendly Classmate at Hope School",
    openingPrompt:
      "Hi there! How was your week at school? Did you do anything fun after class?",
    suggestedStarters: [
      "My week was great! Yesterday I played football with my friends.",
      "It was a bit busy because we had an English test.",
    ],
  },
  {
    id: "music-movies",
    title: "Favorite Music & Movies",
    goalCategory: LEARNING_GOAL_PRESETS[2],
    targetSkill: "Vocabulary & Expressing Opinions",
    cefrLevel: "A2",
    aiRole: "Music & Film Club Partner",
    openingPrompt:
      "I love listening to English songs to learn new words! What kind of music or movies do you enjoy watching?",
    suggestedStarters: [
      "I really like pop music and animated movies.",
      "I often watch action movies with English subtitles.",
    ],
  },
  {
    id: "school-grades",
    title: "Grammar & Exam Reflex",
    goalCategory: LEARNING_GOAL_PRESETS[1],
    targetSkill: "Grammar & Sentence Accuracy",
    cefrLevel: "B1",
    aiRole: "HELIX AI Study Coach",
    openingPrompt:
      "Let's practice building accurate sentences! Tell me about a goal you want to achieve this semester.",
    suggestedStarters: [
      "This semester, I want to improve my listening score.",
      "I am practicing speaking every day to feel more confident.",
    ],
  },
];

interface AiContextSidebarProps {
  context: StudentAiContextSummary;
  mode: AiPracticeMode;
  onModeChange: (mode: AiPracticeMode) => void;
  selectedScenarioId: string;
  onSelectScenario: (scenario: AiScenarioPreset) => void;
}

export function AiContextSidebar({
  context,
  mode,
  onModeChange,
  selectedScenarioId,
  onSelectScenario,
}: AiContextSidebarProps) {
  const cefrBadge =
    CEFR_LABEL[context.effectiveCefrLevel as CefrLevel] ||
    context.effectiveCefrLevel;

  return (
    <aside className="flex h-full flex-col gap-4 overflow-y-auto border-r border-line bg-white p-4 sm:p-5">
      {/* Brand Header */}
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-900 text-white shadow-xs">
          <Bot size={20} />
        </div>
        <div className="min-w-0">
          <span className="block text-[10px] font-extrabold uppercase tracking-wider text-accent-600">
            PERSONALIZED FOR YOU
          </span>
          <h2 className="truncate text-base font-extrabold text-brand-950">
            AI Practice Studio
          </h2>
        </div>
      </div>

      {/* Mode Switcher: Dialogue vs Skill Workout */}
      <div
        className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-muted p-1"
        role="tablist"
        aria-label="Practice mode"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "roleplay"}
          onClick={() => onModeChange("roleplay")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all cursor-pointer",
            mode === "roleplay"
              ? "bg-brand-900 text-white shadow-xs"
              : "text-ink-muted hover:text-ink",
          )}
        >
          <Mic2 size={14} />
          <span>Speak & Listen</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "workout"}
          onClick={() => onModeChange("workout")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all cursor-pointer",
            mode === "workout"
              ? "bg-brand-900 text-white shadow-xs"
              : "text-ink-muted hover:text-ink",
          )}
        >
          <Target size={14} />
          <span>Skill Workout</span>
        </button>
      </div>

      {/* Student Competency Snapshot Card (From LearningProfile + Placement) */}
      <div className="rounded-2xl border border-brand-200/80 bg-brand-50/40 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-800">
            Your AI Memory Profile
          </span>
          <span className="rounded-full bg-brand-900 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
            {cefrBadge}
          </span>
        </div>

        {/* Weakest Skill Highlight from Placement */}
        {context.weakestSkill && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 p-2.5 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-bold text-amber-950 block">
                Priority Focus: {context.weakestSkill.name} (
                {context.weakestSkill.percent}%)
              </span>
              <span className="text-[11px] text-amber-800">
                AI adapts speed & questions to strengthen this skill.
              </span>
            </div>
          </div>
        )}

        {/* Active Learning Goals */}
        <div className="space-y-1.5">
          <span className="flex items-center gap-1 text-[11px] font-bold text-ink-muted">
            <Compass size={12} className="text-brand-700" />
            Active Learning Goals:
          </span>
          <div className="flex flex-wrap gap-1">
            {context.learningGoals.map((goal) => (
              <span
                key={goal}
                className="rounded-md border border-line bg-white px-2 py-0.5 text-[10px] font-semibold text-brand-900"
              >
                {goal}
              </span>
            ))}
          </div>
        </div>

        {/* Recurring Weaknesses in StudentAiMemory */}
        {context.activeWeaknesses.length > 0 && (
          <div className="space-y-1 border-t border-brand-200/60 pt-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Tracked Points to Practice:
            </span>
            <ul className="space-y-1">
              {context.activeWeaknesses.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-1.5 text-[11px] text-ink-muted"
                >
                  <Sparkles
                    size={12}
                    className="mt-0.5 shrink-0 text-accent-600"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Scenario Selector List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-ink">
            Recommended Topics
          </span>
          <span className="text-[10px] font-semibold text-ink-subtle">
            Matched to goals
          </span>
        </div>

        <div className="grid gap-2">
          {DEFAULT_SCENARIOS.map((scenario) => {
            const active = scenario.id === selectedScenarioId;
            return (
              <button
                key={scenario.id}
                type="button"
                onClick={() => onSelectScenario(scenario)}
                className={cn(
                  "flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-all cursor-pointer",
                  active
                    ? "border-brand-600 bg-brand-50/70 shadow-2xs"
                    : "border-line bg-white hover:border-brand-300 hover:bg-surface-muted",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-brand-950">
                    {scenario.title}
                  </span>
                  {active && (
                    <CheckCircle2 size={14} className="shrink-0 text-brand-600" />
                  )}
                </div>
                <span className="text-[11px] text-ink-muted line-clamp-1">
                  Role: {scenario.aiRole}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center gap-1 rounded bg-white border border-line px-1.5 py-0.5 text-[10px] font-bold text-brand-800">
                    <Headphones size={10} /> {scenario.targetSkill}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-accent-100 px-1.5 py-0.5 text-[10px] font-bold text-accent-700">
                    <MessageSquare size={10} /> {scenario.goalCategory}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}