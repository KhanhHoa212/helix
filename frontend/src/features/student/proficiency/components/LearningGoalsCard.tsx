import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  Check,
  ChevronDown,
  Headphones,
  MessageCircle,
  NotebookPen,
  Pencil,
  Plus,
  Save,
  Target,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui";
import { learningProfilesApi } from "@/features/student/api/learningProfilesApi";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import type { SkillArea } from "@/features/lookups/types";
import type { LearningProfile } from "@/features/student/types";
import {
  DATABASE_BUSY_RETRY_DELAY,
  normalizeApiError,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { DailyGoalPicker } from "@/features/student/self-study/components/DailyGoalPicker";

/**
 * The skills a student can pick: one area per skill. Combined areas ("Grammar & Vocabulary") would only repeat two of them.
 * Writing is not offered while the profile has no Writing practice to plan.
 */
const PICKABLE = new Set([
  "Listening",
  "Speaking",
  "Reading",
  "Pronunciation",
  "Grammar",
  "Vocabulary",
]);

const MAX_GOALS_LENGTH = 1000;
const MAX_VISIBLE_GOALS = 3;

interface GoalPresetMeta {
  value: string;
  labelKey:
    | "assessments:adaptive.profile.goals.presets.conversation"
    | "assessments:adaptive.profile.goals.presets.grades"
    | "assessments:adaptive.profile.goals.presets.media"
    | "assessments:adaptive.profile.goals.presets.vocabulary"
    | "assessments:adaptive.profile.goals.presets.pronunciation"
    | "assessments:adaptive.profile.goals.presets.exams";
  Icon: LucideIcon;
}

const PRESET_META: readonly GoalPresetMeta[] = [
  {
    value: LEARNING_GOAL_PRESETS[0],
    labelKey: "assessments:adaptive.profile.goals.presets.conversation",
    Icon: MessageCircle,
  },
  {
    value: LEARNING_GOAL_PRESETS[1],
    labelKey: "assessments:adaptive.profile.goals.presets.grades",
    Icon: BookOpen,
  },
  {
    value: LEARNING_GOAL_PRESETS[2],
    labelKey: "assessments:adaptive.profile.goals.presets.media",
    Icon: Headphones,
  },
  {
    value: LEARNING_GOAL_PRESETS[3],
    labelKey: "assessments:adaptive.profile.goals.presets.vocabulary",
    Icon: NotebookPen,
  },
  {
    value: LEARNING_GOAL_PRESETS[4],
    labelKey: "assessments:adaptive.profile.goals.presets.pronunciation",
    Icon: Volume2,
  },
  {
    value: LEARNING_GOAL_PRESETS[5],
    labelKey: "assessments:adaptive.profile.goals.presets.exams",
    Icon: Award,
  },
];

const PRESET_BY_VALUE = new Map(PRESET_META.map((item) => [item.value, item]));

interface GoalsForm {
  skills: number[];
  presets: string[];
  customGoals: string;
}

/** The profile keeps the chosen skill areas as a JSON array of ids; older rows may hold ids as strings. */
const parseSkills = (value?: string | null): number[] => {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.map(Number).filter((id) => Number.isInteger(id) && id > 0)
      : [];
  } catch {
    return [];
  }
};

const goalLines = (goals: string) =>
  goals
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const toForm = (profile: LearningProfile | null | undefined): GoalsForm => {
  const lines = goalLines(profile?.learningGoals ?? "");
  const presets: string[] = [];
  const custom: string[] = [];
  for (const line of lines) {
    if (PRESET_BY_VALUE.has(line)) presets.push(line);
    else custom.push(line);
  }
  return {
    skills: parseSkills(profile?.targetSkills),
    presets,
    customGoals: custom.join("\n"),
  };
};

const serializeGoals = (form: GoalsForm): string | null => {
  const combined = [...form.presets, ...goalLines(form.customGoals)].join("\n");
  return combined.trim() ? combined.slice(0, MAX_GOALS_LENGTH) : null;
};

/**
 * The student's goals card, placed in Tier 1 right beside the Hero level card so goals act as a compass.
 * Keeps persisted LEARNING_GOAL_PRESETS values compatible with AI practice scenarios while rendering clean
 * localised labels + Lucide icons and separating preset chips from the custom goals textarea in edit mode.
 */
export function LearningGoalsCard({
  userId,
  prioritySkill,
  showDailyGoal = true,
  embedded = false,
  className,
}: {
  userId: number;
  /** The skill currently prioritised by the recommendation planner, highlighted without hiding other chosen skills. */
  prioritySkill?: string | null;
  /** Hide the embedded daily goal picker when the parent surface already places it in the Hero action tier. */
  showDailyGoal?: boolean;
  /** When rendered inside a slide-over drawer, omit outer card chrome. */
  embedded?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<GoalsForm | null>(null);
  const [showAllGoals, setShowAllGoals] = useState(false);

  const profileQuery = useQuery({
    queryKey: ["student", "learning-profile", userId],
    queryFn: () => learningProfilesApi.getMine(),
    staleTime: 5 * 60 * 1000,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });
  const saved = toForm(profileQuery.data);
  const editing = draft !== null;
  const areasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: lookupsApi.skillAreas,
    enabled: profileQuery.isSuccess && (saved.skills.length > 0 || editing),
    staleTime: 30 * 60 * 1000,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });

  const save = useMutation({
    mutationFn: (form: GoalsForm) =>
      learningProfilesApi.updateMine({
        learningGoals: serializeGoals(form),
        targetSkills: JSON.stringify([...form.skills].sort((a, b) => a - b)),
      }),
    onSuccess: async () => {
      setDraft(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["student", "learning-profile"],
        }),
        queryClient.invalidateQueries({ queryKey: ["ai-practice", "context"] }),
      ]);
    },
  });

  const form = draft ?? saved;
  const areas: SkillArea[] = (areasQuery.data ?? []).filter((area) =>
    PICKABLE.has(area.name),
  );
  const skillName = (name: string) =>
    t(`assessments:adaptive.profile.skillNames.${name}`, {
      defaultValue: name,
    });
  const chosenAreas = areas.filter((area) => saved.skills.includes(area.id));
  const savedGoalEntries = [
    ...saved.presets.map((value) => ({
      key: value,
      preset: PRESET_BY_VALUE.get(value) ?? null,
      text: value,
    })),
    ...goalLines(saved.customGoals).map((line) => ({
      key: `custom-${line}`,
      preset: null,
      text: line,
    })),
  ];

  const toggleSkill = (id: number) =>
    setDraft({
      ...form,
      skills: form.skills.includes(id)
        ? form.skills.filter((value) => value !== id)
        : [...form.skills, id],
    });
  const togglePreset = (presetValue: string) =>
    setDraft({
      ...form,
      presets: form.presets.includes(presetValue)
        ? form.presets.filter((value) => value !== presetValue)
        : [...form.presets, presetValue],
    });

  const loading = profileQuery.isLoading || areasQuery.isLoading;
  const failed =
    (profileQuery.isError && profileQuery.data === undefined) ||
    (areasQuery.isError && !areasQuery.data);

  return (
    <section
      aria-labelledby="proficiency-goals"
      data-learning-goals
      className={cn(
        embedded
          ? "flex flex-col space-y-4"
          : "flex flex-col rounded-2xl border border-slate-900/[0.07] bg-white p-6 shadow-[0_1px_2px_rgb(8,46,79,0.03)] space-y-4",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            id="proficiency-goals"
            className="text-base font-semibold tracking-[-0.015em] text-slate-950 truncate"
          >
            {t("assessments:adaptive.profile.goals.title")}
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-500 [text-wrap:pretty]">
            {t("assessments:adaptive.profile.goals.help")}
          </p>
        </div>
        {!editing && !loading && !failed && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-xs border-slate-200/90 text-slate-600 hover:text-slate-900"
            onClick={() => setDraft(saved)}
          >
            <Pencil size={12} strokeWidth={1.75} aria-hidden />
            <span>{t("assessments:adaptive.profile.goals.edit")}</span>
          </Button>
        )}
      </div>

      {loading ? (
        <div
          role="status"
          aria-label={t("assessments:adaptive.loading")}
          className="h-28 animate-pulse rounded-xl bg-slate-100"
        />
      ) : failed ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-red-800">
            {t("assessments:adaptive.profile.goals.loadError")}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (profileQuery.isError && profileQuery.data === undefined) {
                void profileQuery.refetch();
              }
              if (areasQuery.isError && !areasQuery.data) {
                void areasQuery.refetch();
              }
            }}
          >
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      ) : !editing ? (
        chosenAreas.length === 0 && savedGoalEntries.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-brand-200/90 bg-sky-50/45 px-4 py-5 text-center space-y-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-white text-brand-600 shadow-2xs border border-sky-100">
              <Target size={18} strokeWidth={1.75} aria-hidden />
            </span>
            <div className="space-y-1 max-w-[26ch]">
              <p className="text-xs font-bold text-slate-900">
                {t("assessments:adaptive.profile.goals.emptyTitle")}
              </p>
              <p className="text-xs leading-5 text-slate-500">
                {t("assessments:adaptive.profile.goals.emptyBody")}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="mt-1 bg-white text-xs font-semibold border-brand-200 text-brand-800 hover:bg-brand-50"
              onClick={() => setDraft(saved)}
            >
              <Target size={12} className="mr-1.5 text-brand-600" aria-hidden />
              {t("assessments:adaptive.profile.goals.setupAction")}
            </Button>
          </div>
        ) : (
          <dl className="flex-1 space-y-4">
            <div className="space-y-2">
              <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                {t("assessments:adaptive.profile.goals.skillsLabel")}
              </dt>
              <dd className="flex flex-wrap gap-1.5">
                {chosenAreas.length ? (
                  chosenAreas.map((area) => {
                    const isPriority =
                      Boolean(prioritySkill) &&
                      area.name.toLowerCase() === prioritySkill!.toLowerCase();
                    return (
                      <span
                        key={area.id}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium",
                          isPriority
                            ? "border border-brand-200 bg-brand-50 font-semibold text-brand-900"
                            : "bg-slate-100/85 text-slate-700",
                        )}
                      >
                        <span>{skillName(area.name)}</span>
                        {isPriority && (
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-brand-700">
                            {t("assessments:adaptive.profile.priorityToday")}
                          </span>
                        )}
                      </span>
                    );
                  })
                ) : (
                  <button
                    type="button"
                    onClick={() => setDraft(saved)}
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-brand-700 hover:border-brand-300 hover:bg-brand-50/50 transition-colors cursor-pointer"
                  >
                    <Plus size={12} aria-hidden />
                    {t("assessments:adaptive.profile.goals.addSkills")}
                  </button>
                )}
              </dd>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3.5">
              <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                {t("assessments:adaptive.profile.goals.goalsLabel")}
              </dt>
              <dd>
                {savedGoalEntries.length ? (
                  <div className="space-y-2">
                    <ul className="space-y-1.5">
                      {(showAllGoals
                        ? savedGoalEntries
                        : savedGoalEntries.slice(0, MAX_VISIBLE_GOALS)
                      ).map((entry) => {
                        const PresetIcon = entry.preset?.Icon ?? null;
                        return (
                          <li
                            key={entry.key}
                            className="flex items-start gap-2.5 rounded-xl bg-slate-50/75 px-3 py-2 text-[13px] text-slate-700 leading-5"
                          >
                            {PresetIcon ? (
                              <PresetIcon
                                size={14}
                                strokeWidth={1.75}
                                className="mt-0.5 shrink-0 text-slate-400"
                                aria-hidden
                              />
                            ) : (
                              <span
                                className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500"
                                aria-hidden
                              />
                            )}
                            <span className="min-w-0 break-words">
                              {entry.preset
                                ? t(entry.preset.labelKey)
                                : entry.text}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {savedGoalEntries.length > MAX_VISIBLE_GOALS && (
                      <button
                        type="button"
                        onClick={() => setShowAllGoals((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-900 transition-colors"
                      >
                        <span>
                          {showAllGoals
                            ? t("assessments:adaptive.profile.goals.lessGoals")
                            : t(
                                "assessments:adaptive.profile.goals.moreGoals",
                                {
                                  count:
                                    savedGoalEntries.length - MAX_VISIBLE_GOALS,
                                },
                              )}
                        </span>
                        <ChevronDown
                          size={13}
                          strokeWidth={1.75}
                          className={cn(
                            "transition-transform duration-150",
                            showAllGoals && "rotate-180",
                          )}
                          aria-hidden
                        />
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDraft(saved)}
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-brand-700 hover:border-brand-300 hover:bg-brand-50/50 transition-colors cursor-pointer"
                  >
                    <Plus size={12} aria-hidden />
                    {t("assessments:adaptive.profile.goals.addGoals")}
                  </button>
                )}
              </dd>
            </div>
          </dl>
        )
      ) : (
        <form
          className="space-y-4 border-t border-slate-100 pt-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(form);
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-slate-700">
              {t("assessments:adaptive.profile.goals.skillsQuestion")}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {areas.map((area) => {
                const selected = form.skills.includes(area.id);
                return (
                  <button
                    key={area.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSkill(area.id)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors",
                      selected
                        ? "border-brand-500 bg-brand-50 text-brand-800 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    {selected && (
                      <Check
                        size={12}
                        className="stroke-[2.5] text-brand-600"
                        aria-hidden
                      />
                    )}
                    {skillName(area.name)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-slate-700">
              {t("assessments:adaptive.profile.goals.goalsQuestion")}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_META.map((preset) => {
                const active = form.presets.includes(preset.value);
                const PresetIcon = preset.Icon;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => togglePreset(preset.value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
                      active
                        ? "border-brand-500 bg-brand-50 text-brand-900 font-semibold shadow-2xs"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    <PresetIcon
                      size={12}
                      className={cn(
                        "shrink-0",
                        active ? "text-brand-600" : "text-slate-400",
                      )}
                      aria-hidden
                    />
                    <span>{t(preset.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1 space-y-1">
              <label
                htmlFor="proficiency-custom-goals"
                className="block text-[11px] font-semibold text-slate-500"
              >
                {t("assessments:adaptive.profile.goals.customLabel")}
              </label>
              <textarea
                id="proficiency-custom-goals"
                aria-label={t("assessments:adaptive.profile.goals.goalsLabel")}
                className="w-full resize-y rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-5 text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                rows={2}
                maxLength={MAX_GOALS_LENGTH}
                placeholder={t(
                  "assessments:adaptive.profile.goals.placeholder",
                )}
                value={form.customGoals}
                onChange={(event) =>
                  setDraft({ ...form, customGoals: event.target.value })
                }
              />
            </div>
          </fieldset>

          {save.isError && (
            <p role="alert" className="text-xs text-red-800">
              {normalizeApiError(save.error).message}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={save.isPending}
              onClick={() => {
                save.reset();
                setDraft(null);
              }}
            >
              {t("assessments:adaptive.profile.goals.cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              icon={Save}
              isLoading={save.isPending}
            >
              {t("assessments:adaptive.profile.goals.save")}
            </Button>
          </div>
        </form>
      )}

      {showDailyGoal && !editing && !loading && !failed && (
        <DailyGoalPicker className="border-t border-slate-100 pt-3" />
      )}
    </section>
  );
}
