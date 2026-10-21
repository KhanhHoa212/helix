import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  Check,
  Headphones,
  MessageSquare,
  PenTool,
  Save,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, InlineNotice, Modal } from "@/components/ui";
import { TakePlacementDialog } from "./TakePlacementDialog";
import { placementApi } from "../placement/api/placementApi";
import { useAuth } from "@/features/auth/AuthContext";
import { learningProfilesApi } from "@/features/student/api/learningProfilesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import type {
  LearningProfile,
  LearningProfileInput,
  LearningProfileUpdateResult,
} from "@/features/student/types";

export interface LearningProfileDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (result: LearningProfileUpdateResult) => void;
  initialProfile?: LearningProfile | null;
}

interface FormState {
  learningGoals: string;
  selfAssessedLevel: string;
  targetSkills: string[];
}

const emptyForm: FormState = {
  learningGoals: "",
  selfAssessedLevel: "",
  targetSkills: [],
};

const parseMultiSelection = (value?: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [String(value)];
  } catch {
    return [String(value)];
  }
};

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

export function LearningProfileDialog({
  open,
  onClose,
  onSuccess,
  initialProfile,
}: LearningProfileDialogProps) {
  if (!open) return null;

  return (
    <LearningProfileForm
      onClose={onClose}
      onSuccess={onSuccess}
      initialProfile={initialProfile}
    />
  );
}

function LearningProfileForm({
  onClose,
  onSuccess,
  initialProfile,
}: Omit<LearningProfileDialogProps, "open">) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(() => {
    if (initialProfile) {
      return {
        learningGoals: initialProfile.learningGoals || "",
        selfAssessedLevel: initialProfile.selfAssessedLevel || "",
        targetSkills: parseMultiSelection(initialProfile.targetSkills),
      };
    }
    return emptyForm;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch lookup data
  const { data: lookupData, isLoading: lookupsLoading } = useQuery({
    queryKey: ["lookups", "student-learning-profile-options"],
    queryFn: async () => {
      const [levels, skills] = await Promise.all([
        lookupsApi.learningLevels(),
        lookupsApi.skillAreas(),
      ]);
      return { levels, skills };
    },
    staleTime: 5 * 60 * 1000,
  });

  const handleChange = <K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError(null);
  };

  const toggleSkill = (skillId: string) => {
    const current = form.targetSkills;
    const exists = current.includes(skillId);
    const updated = exists
      ? current.filter((id) => id !== skillId)
      : [...current, skillId];
    handleChange("targetSkills", updated);
  };

  const toggleGoalPreset = (preset: string) => {
    const current = form.learningGoals;
    if (current.includes(preset)) {
      const updated = current
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && line !== preset)
        .join("\n");
      handleChange("learningGoals", updated);
    } else {
      const updated = current.trim() ? `${current.trim()}\n${preset}` : preset;
      handleChange("learningGoals", updated);
    }
  };

  const isFormValid = Boolean(
    form.targetSkills.length > 0 &&
      form.selfAssessedLevel &&
      form.learningGoals.trim().length > 0,
  );

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (busy || !isFormValid) return;

    setBusy(true);
    setError(null);

    try {
      const input: LearningProfileInput = {
        learningGoals: form.learningGoals.trim() || null,
        selfAssessedLevel: form.selfAssessedLevel || null,
        targetSkills: asMultiSelectionPayload(form.targetSkills),
      };

      const result = await learningProfilesApi.updateMine(input);
      toast.success(
        "Learning profile completed successfully! Welcome to HELIX.",
      );

      // Invalidate relevant queries
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["student", "learning-profile"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["learning-profile"],
        }),
      ]);

      onSuccess?.(result);
      onClose();
    } catch (err: unknown) {
      const apiError = normalizeApiError(
        err,
        "Failed to save learning profile. Please review the highlighted fields.",
      );
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={busy ? undefined : onClose}
      size="lg"
      title={
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700">
            <Sparkles size={20} />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-700 block">
              Welcome to HELIX
            </span>
            <span className="text-lg font-bold text-ink">
              Complete your learning profile
            </span>
          </div>
        </div>
      }
      description="Tell us your goals, schedule availability, and learning preferences so we can match you with the best class and mentor."
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onClose}
          >
            Remind me later
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              icon={Save}
              isLoading={busy}
              disabled={busy || !isFormValid || lookupsLoading}
              onClick={() => handleSubmit()}
            >
              {busy ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Banner guidance */}
        <div className="flex items-start gap-3.5 rounded-xl border border-brand-800/15 bg-gradient-to-r from-brand-50/80 via-white to-brand-50/40 p-4 shadow-xs">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700">
            <BookOpen size={17} />
          </div>
          <div className="space-y-0.5 text-xs">
            <strong className="font-bold text-brand-900 block">
              Why complete your profile?
            </strong>
            <p className="text-ink-muted leading-relaxed m-0">
              Coordinators and mentors use this information to match you into
              the best-fitting class, schedule live sessions that accommodate
              your availability, and adapt materials to your learning goals.
            </p>
          </div>
        </div>

        {error && (
          <InlineNotice tone="danger" title="Unable to save learning profile">
            {error}
          </InlineNotice>
        )}

        {lookupsLoading ? (
          <div className="py-8 text-center text-sm text-ink-muted">
            Loading configuration options…
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* 1. Target Skills (Multi-select) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-1.5">
                  <Target size={14} className="text-brand-600" />
                  1. Focus Skill Areas <span className="text-red-500">*</span>
                </label>
                <span className="text-[11px] text-ink-muted font-medium">
                  {form.targetSkills.length > 0
                    ? `${form.targetSkills.length} selected`
                    : "Select 1 or more"}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {lookupData?.skills.map((skill) => {
                  const isSelected = form.targetSkills.includes(String(skill.id));
                  const Icon = getSkillIcon(skill.name);
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      disabled={busy}
                      onClick={() => toggleSkill(String(skill.id))}
                      className={cn(
                        "flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all cursor-pointer relative",
                        isSelected
                          ? "border-brand-600 bg-brand-50/70 text-brand-900 shadow-xs ring-2 ring-brand-500/20 font-bold"
                          : "border-line bg-white hover:border-slate-300 text-ink-muted hover:text-ink"
                      )}
                    >
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-brand-600 text-white flex items-center justify-center">
                          <Check size={8} className="stroke-[3]" />
                        </span>
                      )}
                      <div
                        className={cn(
                          "grid h-8 w-8 place-items-center rounded-lg mb-1 transition-colors",
                          isSelected ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"
                        )}
                      >
                        <Icon size={16} />
                      </div>
                      <span className="text-xs">{skill.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Self-assessed Level */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-1.5">
                <Award size={14} className="text-brand-600" />
                2. Self-assessed Level <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {lookupData?.levels.map((item) => {
                  const isSelected = form.selfAssessedLevel === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      disabled={busy}
                      onClick={() => handleChange("selfAssessedLevel", item.value)}
                      className={cn(
                        "p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between",
                        isSelected
                          ? "border-brand-600 bg-brand-50/70 text-brand-900 shadow-xs ring-2 ring-brand-500/20"
                          : "border-line bg-white hover:border-slate-300 text-ink"
                      )}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className="text-xs font-extrabold text-ink">{item.value}</span>
                        {isSelected && <Check size={12} className="text-brand-600 stroke-[3]" />}
                      </div>
                      <span className="text-[11px] text-ink-muted line-clamp-1 font-medium">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Personal Learning Goals */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-1.5">
                <Sparkles size={14} className="text-brand-600" />
                3. Personal Learning Goals <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {LEARNING_GOAL_PRESETS.map((preset) => {
                  const active = form.learningGoals.includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={busy}
                      onClick={() => toggleGoalPreset(preset)}
                      className={cn(
                        "px-2.5 py-1 rounded-full text-xs font-medium border transition-all cursor-pointer inline-flex items-center gap-1",
                        active
                          ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                          : "border-line bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                      )}
                    >
                      {preset}
                      {active && <Check size={11} className="stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
              <textarea
                className="w-full rounded-xl border border-line bg-white p-3 text-xs text-ink transition-colors focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 resize-y disabled:bg-surface-muted"
                rows={2}
                maxLength={1000}
                disabled={busy}
                placeholder="Optional personal notes (e.g. want to speak more confidently, improve school exam scores)..."
                value={form.learningGoals}
                onChange={(e) => handleChange("learningGoals", e.target.value)}
              />
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

/**
 * Gatekeeper component that checks if a logged-in student has completed
 * their learning profile. If not completed, it automatically prompts the dialog.
 */
export function StudentLearningProfileGate() {
  const { user, role } = useAuth();
  const location = useLocation();

  // Check if profile dismissed in this session
  const [profileDismissed, setProfileDismissed] = useState(() => {
    try {
      return (
        sessionStorage.getItem("helix_learning_profile_dismissed") === "true"
      );
    } catch {
      return false;
    }
  });

  // Check if placement reminder dismissed in this session
  const [placementDismissed, setPlacementDismissed] = useState(() => {
    try {
      return (
        sessionStorage.getItem("helix_placement_remind_dismissed") === "true"
      );
    } catch {
      return false;
    }
  });

  // Query student profile
  const { data: profile, isLoading: isProfileLoading } = useQuery({
    queryKey: ["student", "learning-profile", user?.id],
    queryFn: () => learningProfilesApi.getMine(),
    enabled: role === "Student" && Boolean(user),
    staleTime: 5 * 60 * 1000,
  });

  // Query active placement assessments
  const { data: placementAssessments, isLoading: isPlacementLoading } = useQuery({
    queryKey: ["placement", "active"],
    queryFn: placementApi.getActive,
    enabled: role === "Student" && Boolean(user),
    staleTime: 60 * 1000,
  });

  const placementTest =
    placementAssessments?.find((a) => a.purpose === "Placement") ?? null;

  const isPlacementFinished = placementTest?.studentAttemptStatus
    ? ["Graded", "Submitted", "Expired"].includes(
        placementTest.studentAttemptStatus,
      )
    : false;

  // Don't show modals on specific pages where it would interfere
  const isOnProfilePage = location.pathname === "/student/learning-profile";
  const isTakingOrViewingPlacement =
    location.pathname.startsWith("/student/placement/take") ||
    location.pathname.startsWith("/student/placement/result");

  const [showPlacementAfterProfile, setShowPlacementAfterProfile] = useState(false);

  // Check if profile is completed
  const isProfileCompleted = Boolean(profile && profile.isCompleted);

  // Profile modal opens if student hasn't completed profile yet
  const shouldOpenProfile =
    role === "Student" &&
    Boolean(user) &&
    !isProfileLoading &&
    profile !== undefined &&
    !isProfileCompleted &&
    !profileDismissed &&
    !isOnProfilePage;

  // Placement modal opens automatically if:
  // 1. Profile IS completed
  // 2. Placement test exists and is NOT finished yet
  // 3. Student has NOT clicked "Remind me later" in this session
  // 4. Not currently on placement test page or profile page
  const shouldOpenPlacement =
    role === "Student" &&
    Boolean(user) &&
    !isProfileLoading &&
    !isPlacementLoading &&
    isProfileCompleted &&
    Boolean(placementTest) &&
    !isPlacementFinished &&
    !placementDismissed &&
    !isTakingOrViewingPlacement &&
    !isOnProfilePage;

  const handleProfileClose = () => {
    setProfileDismissed(true);
    try {
      sessionStorage.setItem("helix_learning_profile_dismissed", "true");
    } catch {
      // Ignore storage errors
    }
  };

  const handleProfileSuccess = () => {
    setProfileDismissed(true);
    try {
      sessionStorage.setItem("helix_learning_profile_dismissed", "true");
    } catch {
      // Ignore storage errors
    }
    setShowPlacementAfterProfile(true);
  };

  const handlePlacementClose = () => {
    setPlacementDismissed(true);
    try {
      sessionStorage.setItem("helix_placement_remind_dismissed", "true");
    } catch {
      // Ignore storage errors
    }
    setShowPlacementAfterProfile(false);
  };

  return (
    <>
      {shouldOpenProfile && (
        <LearningProfileDialog
          open={shouldOpenProfile}
          onClose={handleProfileClose}
          onSuccess={handleProfileSuccess}
          initialProfile={profile}
        />
      )}
      <TakePlacementDialog
        open={shouldOpenPlacement || showPlacementAfterProfile}
        onClose={handlePlacementClose}
        assessment={placementTest}
      />
    </>
  );
}
