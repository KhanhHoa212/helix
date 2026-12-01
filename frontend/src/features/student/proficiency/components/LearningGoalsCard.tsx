import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Save, Target } from "lucide-react";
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

/** The skills a student can pick: one area per skill. Combined areas ("Grammar & Vocabulary") would only repeat two of them. */
const PICKABLE = new Set([
  "Listening",
  "Speaking",
  "Reading",
  "Writing",
  "Pronunciation",
  "Grammar",
  "Vocabulary",
]);

const MAX_GOALS_LENGTH = 1000;

interface GoalsForm {
  skills: number[];
  goals: string;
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

const toForm = (profile: LearningProfile | null | undefined): GoalsForm => ({
  skills: parseSkills(profile?.targetSkills),
  goals: profile?.learningGoals ?? "",
});

const goalLines = (goals: string) =>
  goals
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/**
 * The student's goals on the proficiency page: the skills they want to focus on (the Learning Hub suggests those first) and what they
 * want English for (the AI practice reads it). Both are optional. It replaces the old learning profile page and its sign-in prompt.
 */
export function LearningGoalsCard({ userId }: { userId: number }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<GoalsForm | null>(null);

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
    // Load skill lookup options only when saved skills exist or the editor is opened.
    enabled: profileQuery.isSuccess && (saved.skills.length > 0 || editing),
    staleTime: 30 * 60 * 1000,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });

  const save = useMutation({
    mutationFn: (form: GoalsForm) =>
      learningProfilesApi.updateMine({
        learningGoals: form.goals.trim() || null,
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
  const savedGoals = goalLines(saved.goals);

  const toggleSkill = (id: number) =>
    setDraft({
      ...form,
      skills: form.skills.includes(id)
        ? form.skills.filter((value) => value !== id)
        : [...form.skills, id],
    });
  const togglePreset = (preset: string) => {
    const lines = goalLines(form.goals);
    const next = lines.includes(preset)
      ? lines.filter((line) => line !== preset)
      : [...lines, preset];
    setDraft({ ...form, goals: next.join("\n") });
  };

  const loading = profileQuery.isLoading || areasQuery.isLoading;
  const failed =
    (profileQuery.isError && profileQuery.data === undefined) ||
    (areasQuery.isError && !areasQuery.data);

  return (
    <section
      aria-labelledby="proficiency-goals"
      data-learning-goals
      className="rounded-[24px] border border-[var(--blue-100)] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="proficiency-goals"
            className="flex items-center gap-2 text-lg font-bold text-slate-900"
          >
            <Target size={18} className="text-brand-700" aria-hidden />
            <span>{t("assessments:adaptive.profile.goals.title")}</span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            {t("assessments:adaptive.profile.goals.help")}
          </p>
        </div>
        {!editing && !loading && !failed && (
          <Button
            variant="outline"
            className="gap-1.5 text-xs"
            onClick={() => setDraft(saved)}
          >
            <Pencil size={13} aria-hidden />
            <span>{t("assessments:adaptive.profile.goals.edit")}</span>
          </Button>
        )}
      </div>

      {loading ? (
        <div
          role="status"
          aria-label={t("assessments:adaptive.loading")}
          className="h-20 animate-pulse rounded-2xl bg-slate-100"
        />
      ) : failed ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-red-800">
            {t("assessments:adaptive.profile.goals.loadError")}
          </p>
          <Button
            variant="outline"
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
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t("assessments:adaptive.profile.goals.skillsLabel")}
            </dt>
            <dd className="flex flex-wrap gap-1.5">
              {chosenAreas.length ? (
                chosenAreas.map((area) => (
                  <span
                    key={area.id}
                    className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800"
                  >
                    {skillName(area.name)}
                  </span>
                ))
              ) : (
                <span className="text-sm text-slate-500">
                  {t("assessments:adaptive.profile.goals.noSkills")}
                </span>
              )}
            </dd>
          </div>
          <div className="space-y-2">
            <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t("assessments:adaptive.profile.goals.goalsLabel")}
            </dt>
            <dd>
              {savedGoals.length ? (
                <ul className="space-y-1 text-sm text-slate-700">
                  {savedGoals.map((line) => (
                    <li key={line} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-sm text-slate-500">
                  {t("assessments:adaptive.profile.goals.noGoals")}
                </span>
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(form);
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-800">
              {t("assessments:adaptive.profile.goals.skillsQuestion")}
            </legend>
            <div className="flex flex-wrap gap-2">
              {areas.map((area) => {
                const selected = form.skills.includes(area.id);
                return (
                  <button
                    key={area.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSkill(area.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                      selected
                        ? "border-brand-600 bg-brand-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    {selected && (
                      <Check size={12} className="stroke-[3]" aria-hidden />
                    )}
                    {skillName(area.name)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-800">
              {t("assessments:adaptive.profile.goals.goalsQuestion")}
            </legend>
            <div className="flex flex-wrap gap-2">
              {LEARNING_GOAL_PRESETS.map((preset) => {
                const active = goalLines(form.goals).includes(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => togglePreset(preset)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                      active
                        ? "border-brand-600 bg-brand-50 text-brand-900"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <textarea
              aria-label={t("assessments:adaptive.profile.goals.goalsLabel")}
              className="w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
              rows={3}
              maxLength={MAX_GOALS_LENGTH}
              placeholder={t("assessments:adaptive.profile.goals.placeholder")}
              value={form.goals}
              onChange={(event) =>
                setDraft({ ...form, goals: event.target.value })
              }
            />
            <p className="text-right text-[11px] text-slate-400">
              {form.goals.length}/{MAX_GOALS_LENGTH}
            </p>
          </fieldset>

          {save.isError && (
            <p role="alert" className="text-sm text-red-800">
              {normalizeApiError(save.error).message}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => {
                save.reset();
                setDraft(null);
              }}
            >
              {t("assessments:adaptive.profile.goals.cancel")}
            </Button>
            <Button type="submit" icon={Save} isLoading={save.isPending}>
              {t("assessments:adaptive.profile.goals.save")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
