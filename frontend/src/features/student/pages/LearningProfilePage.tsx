import { AdaptivePlacementEntry } from "../placement/components/AdaptivePlacementEntry";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  FileQuestion,
  GraduationCap,
  Headphones,
  MessageSquare,
  PenTool,
  Pencil,
  Play,
  Save,
  Sparkles,
  Target,
} from "lucide-react";
import { Button, PageHeader, Toast } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { learningProfilesApi } from "@/features/student/api/learningProfilesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { placementApi } from "@/features/student/placement/api/placementApi";
import { TakePlacementDialog } from "@/features/student/components/TakePlacementDialog";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import type {
  LearningProfile,
  LearningProfileInput,
} from "@/features/student/types";
import type {
  LearningLevelOption,
  LookupOption,
} from "@/features/lookups/types";
import type { FeedbackMessage } from "@/shared/types/api";

interface LearningProfileForm {
  learningGoals: string;
  selfAssessedLevel: string;
  targetSkills: string[];
}

const blank: LearningProfileForm = {
  learningGoals: "",
  selfAssessedLevel: "",
  targetSkills: [],
};

const optionValue = (item: LookupOption | LearningLevelOption) => item.value;

const parseMultiSelection = (value?: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [String(value)];
  } catch {
    return [String(value)];
  }
};

const normalizeProfile = (
  value: LearningProfile | null,
): LearningProfileForm =>
  value
    ? {
        learningGoals: value.learningGoals || "",
        selfAssessedLevel: value.selfAssessedLevel || "",
        targetSkills: parseMultiSelection(value.targetSkills),
      }
    : blank;

const asMultiSelectionPayload = (items: (string | number)[]): string =>
  JSON.stringify(items.map((i) => Number(i) || i));

const getSkillIcon = (skillName: string) => {
  const lower = skillName.toLowerCase();
  if (lower.includes("listen")) return Headphones;
  if (lower.includes("speak")) return MessageSquare;
  if (lower.includes("read")) return BookOpen;
  if (lower.includes("write")) return PenTool;
  return Sparkles;
};

export default function LearningProfilePage() {
  const { t } = useTranslation();
  const adaptive = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    retry: 1,
    staleTime: 30000,
  });
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState<LearningProfileForm>(blank);
  const [initialized, setInitialized] = useState(false);
  const [editing, setEditing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const [showPlacementDialog, setShowPlacementDialog] = useState(false);

  const { data: placementAssessments, isLoading: placementLoading } = useQuery({
    queryKey: ["placement", "active"],
    queryFn: placementApi.getActive,
    staleTime: 60 * 1000,
  });

  const placementTest =
    placementAssessments?.find((a) => a.purpose === "Placement") ??
    placementAssessments?.[0] ??
    null;

  const isCompleted = placementTest?.studentAttemptStatus
    ? ["Graded", "Submitted", "Expired"].includes(
        placementTest.studentAttemptStatus,
      )
    : false;
  const isInProgress = placementTest?.studentAttemptStatus === "InProgress";

  const startPlacementMutation = useMutation({
    mutationFn: () => {
      if (!placementTest) throw new Error("No available placement test found.");
      return placementApi.startAttempt(placementTest.id);
    },
    onSuccess: (result) => {
      if (!placementTest) return;
      sessionStorage.setItem(
        `placement-expires-${result.attemptId}`,
        result.expiresAt,
      );
      navigate(`/student/placement/take/${result.attemptId}`, {
        state: { assessmentId: placementTest.id, expiresAt: result.expiresAt },
      });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, "Unable to start assessment."));
    },
  });

  useEffect(() => {
    if (location.hash === "#placement") {
      const el =
        document.getElementById("adaptive-placement-section") ??
        document.getElementById("placement-test-section");
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, [location.hash, placementAssessments, adaptive.data]);

  const profile = useApiResource(
    (signal) =>
      learningProfilesApi.getMine({ signal }).catch((error: unknown) => {
        const apiError = normalizeApiError(error);
        return apiError.status === 404 ? null : Promise.reject(apiError);
      }),
    [],
  );

  const lookups = useApiResource(async (signal) => {
    const [levelsRaw, skillsRaw] = await Promise.all([
      lookupsApi.learningLevels({ signal }),
      lookupsApi.skillAreas({ signal }),
    ]);
    const levels = Array.isArray(levelsRaw)
      ? levelsRaw
      : (levelsRaw as { items?: typeof levelsRaw })?.items || [];
    const skills = Array.isArray(skillsRaw)
      ? skillsRaw
      : (skillsRaw as { items?: typeof skillsRaw })?.items || [];
    return { levels, skills };
  }, []);

  const isEditing =
    editing !== null ? editing : profile.data === null && !profile.loading;

  const currentForm =
    !initialized && profile.data ? normalizeProfile(profile.data) : form;

  const change = <K extends keyof LearningProfileForm>(
    key: K,
    value: LearningProfileForm[K],
  ) => {
    if (!isEditing) return;
    if (!initialized) setInitialized(true);
    setForm({ ...currentForm, [key]: value });
  };

  const toggleSkill = (skillId: string) => {
    if (!isEditing) return;
    const current = currentForm.targetSkills;
    const exists = current.includes(skillId);
    const updated = exists
      ? current.filter((id) => id !== skillId)
      : [...current, skillId];
    change("targetSkills", updated);
  };

  const toggleGoalPreset = (preset: string) => {
    if (!isEditing) return;
    const current = currentForm.learningGoals;
    if (current.includes(preset)) {
      const updated = current
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && line !== preset)
        .join("\n");
      change("learningGoals", updated);
    } else {
      const updated = current.trim() ? `${current.trim()}\n${preset}` : preset;
      change("learningGoals", updated);
    }
  };

  const handleCancel = () => {
    setEditing(false);
    setInitialized(false);
  };

  const save = async () => {
    if (
      busy ||
      currentForm.targetSkills.length === 0 ||
      !currentForm.selfAssessedLevel ||
      !currentForm.learningGoals.trim()
    )
      return;

    setBusy(true);
    try {
      const input: LearningProfileInput = {
        learningGoals: currentForm.learningGoals.trim() || null,
        selfAssessedLevel: currentForm.selfAssessedLevel || null,
        targetSkills: asMultiSelectionPayload(currentForm.targetSkills),
      };
      await learningProfilesApi.updateMine(input);
      setNotice({
        tone: "success",
        text: "Learning profile updated successfully.",
      });
      profile.reload();
      setInitialized(false);
      setEditing(false);
      if (!adaptive.data?.isLive && placementTest && !isCompleted) {
        setShowPlacementDialog(true);
      }
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };

  if (profile.loading || lookups.loading) return <SkeletonState />;
  if (profile.error || lookups.error)
    return (
      <ErrorState
        error={profile.error || lookups.error}
        onRetry={() => {
          profile.reload();
          lookups.reload();
        }}
      />
    );

  const lookupData = lookups.data;
  if (!lookupData)
    return (
      <ErrorState error={{ message: "Lookup options are unavailable." }} />
    );

  const isFormValid = Boolean(
    currentForm.targetSkills.length > 0 &&
      currentForm.selfAssessedLevel &&
      currentForm.learningGoals.trim().length > 0,
  );

  return (
    <main className="grid gap-6">
      <PageHeader
        eyebrow="STUDENT · PERSONALIZATION"
        title="Learning profile"
        description="Personalize your English goals and target skill areas."
      />

      {/* Guidance Banner */}
      <section className="flex flex-col sm:flex-row items-start gap-4 rounded-xl border border-brand-800/15 bg-gradient-to-r from-brand-50/80 via-white to-brand-50/40 p-5 shadow-xs">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700">
          <Sparkles size={20} />
        </div>
        <div className="space-y-1 text-xs">
          <strong className="text-sm font-bold text-brand-900 block">
            Why keep your profile updated?
          </strong>
          <p className="text-ink-muted leading-relaxed m-0">
            Coordinators and mentors use this information to understand your
            strengths, adapt English materials to your personal goals, and guide
            your learning journey.
          </p>
        </div>
      </section>

      {adaptive.data && <AdaptivePlacementEntry availability={adaptive.data} />}
      {adaptive.isError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p>{t("assessments:adaptive.availabilityError")}</p>
          <Button variant="outline" onClick={() => void adaptive.refetch()}>
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      )}
      {/* Keep older attempts accessible after the new entry is activated. */}
      {(!adaptive.data?.isLive || isCompleted || isInProgress) && (
        <section
          id="placement-test-section"
          className="rounded-xl border border-sky-200/90 bg-gradient-to-br from-sky-50/70 via-white to-sky-50/30 p-6 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-sky-100">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-700">
                <GraduationCap size={22} />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700 block">
                  Initial Proficiency Assessment
                </span>
                <h2 className="text-base font-extrabold text-slate-900 m-0">
                  Placement Test
                </h2>
              </div>
            </div>
            {placementTest && (
              <div>
                {isCompleted ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <CheckCircle2 size={14} className="text-emerald-600" />{" "}
                    Completed
                  </span>
                ) : isInProgress ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                    <Clock size={14} className="text-amber-600" /> In progress
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200">
                    Not started
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="pt-4">
            {placementLoading ? (
              <div className="h-24 bg-sky-100/50 rounded-xl animate-pulse" />
            ) : !placementTest ? (
              <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
                <FileQuestion className="w-5 h-5 text-slate-400 shrink-0" />
                <span>
                  No placement test is currently published. Please check back
                  after your coordinator assigns one.
                </span>
              </div>
            ) : (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-slate-900 m-0">
                    {placementTest.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200">
                      <FileQuestion size={14} className="text-sky-600" />
                      <strong>{placementTest.questionCount}</strong> questions
                    </span>
                    <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200">
                      <Clock size={14} className="text-sky-600" />
                      <strong>{placementTest.timeLimitMinutes}</strong> mins
                    </span>
                    <span className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200 text-slate-500">
                      Single attempt only
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 m-0 max-w-xl leading-relaxed">
                    {isCompleted
                      ? "You have completed your placement test. Your mentor can view your skill breakdown to support your learning."
                      : "Each student has one assigned assessment. Click the button to enter the test; your timer will begin immediately."}
                  </p>
                </div>

                <div className="shrink-0 flex items-center gap-3">
                  {isCompleted && placementTest.studentAttemptId ? (
                    <Button
                      variant="outline"
                      onClick={() =>
                        navigate(
                          `/student/placement/attempt/${placementTest.studentAttemptId}/result`,
                        )
                      }
                    >
                      View test results
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      icon={Play}
                      isLoading={startPlacementMutation.isPending}
                      onClick={() => startPlacementMutation.mutate()}
                    >
                      {isInProgress ? "Continue test" : "Start test"}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Main Settings Form */}
      <div className="rounded-2xl border border-line bg-white p-6 sm:p-8 shadow-xs space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <h2 className="text-lg font-black text-ink m-0 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-brand-600" />
              Profile Preferences & Goals
            </h2>
            <p className="text-xs text-ink-muted mt-1 mb-0">
              Personalize your learning profile to receive tailored lessons and
              materials.
            </p>
          </div>
          {!isEditing && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 w-fit">
              View only
            </span>
          )}
        </div>

        {/* 1. Target Skills (Multi-select) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-ink flex items-center gap-2">
              <Target size={16} className="text-brand-600" />
              1. What skills do you want to focus on most?{" "}
              <span className="text-red-500">*</span>
            </label>
            <span className="text-xs text-ink-muted font-medium">
              {currentForm.targetSkills.length > 0
                ? `${currentForm.targetSkills.length} selected`
                : "Select 1 or more skills"}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {lookupData.skills.map((skill) => {
              const isSelected = currentForm.targetSkills.includes(
                String(skill.id),
              );
              const Icon = getSkillIcon(skill.name);
              return (
                <button
                  key={skill.id}
                  type="button"
                  disabled={!isEditing}
                  onClick={() => toggleSkill(String(skill.id))}
                  className={cn(
                    "flex flex-col items-center justify-center p-3.5 rounded-xl border text-center transition-all relative",
                    !isEditing && "cursor-default",
                    isEditing && "cursor-pointer",
                    isSelected
                      ? "border-brand-600 bg-brand-50/70 text-brand-900 shadow-xs ring-2 ring-brand-500/20 font-bold"
                      : isEditing
                        ? "border-line bg-white hover:border-slate-300 text-ink-muted hover:text-ink"
                        : "border-line bg-slate-50/60 text-slate-400 opacity-60",
                  )}
                >
                  {isSelected && (
                    <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-brand-600 text-white flex items-center justify-center">
                      <Check size={10} className="stroke-[3]" />
                    </span>
                  )}
                  <div
                    className={cn(
                      "grid h-10 w-10 place-items-center rounded-xl mb-2 transition-colors",
                      isSelected
                        ? "bg-brand-600 text-white"
                        : "bg-slate-100 text-slate-500",
                    )}
                  >
                    <Icon size={20} />
                  </div>
                  <span className="text-xs">{skill.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Self-Assessed Level */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-ink flex items-center gap-2">
              <Award size={16} className="text-brand-600" />
              2. What is your self-assessed English level?{" "}
              <span className="text-red-500">*</span>
            </label>
            <span className="text-xs text-ink-muted">
              A rough estimation of your foundation
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {lookupData.levels.map((item) => {
              const val = optionValue(item);
              const isSelected = currentForm.selfAssessedLevel === val;
              return (
                <button
                  key={val}
                  type="button"
                  disabled={!isEditing}
                  onClick={() => change("selfAssessedLevel", val)}
                  className={cn(
                    "flex flex-col items-start p-3.5 rounded-xl border text-left transition-all",
                    !isEditing && "cursor-default",
                    isEditing && "cursor-pointer",
                    isSelected
                      ? "border-brand-600 bg-brand-50/70 text-brand-900 shadow-xs ring-2 ring-brand-500/20"
                      : isEditing
                        ? "border-line bg-white hover:border-slate-300 text-ink"
                        : "border-line bg-slate-50/60 text-slate-400 opacity-60",
                  )}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span className="text-sm font-extrabold text-ink">
                      {val}
                    </span>
                    {isSelected && (
                      <Check size={14} className="text-brand-600 stroke-[3]" />
                    )}
                  </div>
                  <span className="text-xs text-brand-700 font-semibold mb-1">
                    {item.label}
                  </span>
                  <p className="text-[11px] text-ink-muted leading-relaxed m-0 line-clamp-2">
                    {item.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Learning Goals & Aspirations */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-ink flex items-center gap-2">
              <Sparkles size={16} className="text-brand-600" />
              3. What are your personal learning goals?{" "}
              <span className="text-red-500">*</span>
            </label>
            <span className="text-xs text-ink-muted">
              {isEditing
                ? "Tap to quick-select, or type below"
                : "Your selected goals"}
            </span>
          </div>

          {/* Quick preset tags */}
          <div className="flex flex-wrap gap-2">
            {LEARNING_GOAL_PRESETS.map((preset) => {
              const active = currentForm.learningGoals.includes(preset);
              if (!isEditing && !active) return null;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={!isEditing}
                  onClick={() => toggleGoalPreset(preset)}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all inline-flex items-center gap-1.5",
                    !isEditing ? "cursor-default" : "cursor-pointer",
                    active
                      ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                      : "border-line bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                  )}
                >
                  {preset}
                  {active && <Check size={12} className="stroke-[3]" />}
                </button>
              );
            })}
          </div>

          <textarea
            disabled={!isEditing}
            className={cn(
              "w-full rounded-xl border p-3.5 text-sm transition-colors resize-y",
              isEditing
                ? "border-line bg-white text-ink focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
                : "border-slate-200 bg-slate-50 text-slate-700 cursor-default",
            )}
            rows={3}
            maxLength={1000}
            placeholder={
              isEditing
                ? "Add personal notes or extra details (e.g., I want to practice speaking with a foreigner, overcome feeling shy in front of classmates)..."
                : "No additional notes."
            }
            value={currentForm.learningGoals}
            onChange={(event) => change("learningGoals", event.target.value)}
          />
          {isEditing && (
            <div className="flex justify-between items-center text-[11px] text-ink-subtle">
              <span>
                Choose at least one preset tag or describe your goal above.
              </span>
              <span>{currentForm.learningGoals.length}/1000 characters</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line">
          {!isEditing ? (
            <>
              <p className="text-xs text-ink-muted m-0">
                Your profile is saved. Click &ldquo;Update profile&rdquo; to
                modify your information.
              </p>
              <Button
                variant="primary"
                icon={Pencil}
                onClick={() => setEditing(true)}
              >
                Update profile
              </Button>
            </>
          ) : (
            <div className="flex items-center justify-end gap-3 w-full sm:w-auto ml-auto">
              <Button variant="ghost" disabled={busy} onClick={handleCancel}>
                Cancel
              </Button>
              <Button
                icon={Save}
                isLoading={busy}
                disabled={busy || !isFormValid}
                onClick={save}
              >
                Save learning profile
              </Button>
            </div>
          )}
        </div>
      </div>

      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}

      <TakePlacementDialog
        open={showPlacementDialog}
        onClose={() => setShowPlacementDialog(false)}
        assessment={placementTest}
      />
    </main>
  );
}
