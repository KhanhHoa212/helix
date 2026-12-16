import client from "@/shared/api/client";
import type { Language } from "@/shared/i18n";

/** Mirrors ProficiencySummaryStatus on the server. */
export type ProficiencySummaryStatus =
  | "Unavailable"
  | "NotEnoughEvidence"
  | "Missing"
  | "Stale"
  | "Generating"
  | "Ready"
  | "Failed";

export type ProficiencySummarySource =
  | "Placement"
  | "Practice"
  | "Speaking"
  | "Mentor";

/** Decided by the server from the measured levels, never by the model. */
export type SkillVerdict =
  | "Strong"
  | "OnTrack"
  | "NeedsWork"
  | "NotEnoughEvidence";

/** A tutor's assessment of one skill. */
export interface ProficiencySkillAssessment {
  skill: string;
  level: string | null;
  verdict: SkillVerdict;
  canDo: string;
  workOn: string;
  nextGoal: string;
  sources: ProficiencySummarySource[];
}

export interface ProficiencyNextStep {
  text: string;
  skill: string | null;
}

export interface ProficiencySummaryContent {
  overview: string;
  skills: ProficiencySkillAssessment[];
  nextSteps: ProficiencyNextStep[];
}

/** What the evidence itself says about one skill: the basis line under its assessment. */
export interface ProficiencySkillBasis {
  skill: string;
  level: string | null;
  verdict: SkillVerdict;
  bands: { level: string; correct: number; total: number }[];
  strongTopics: string[];
  weakTopics: string[];
}

/** A strength or point to work on the system picked by itself, worded on the page. */
export interface ProficiencyFallbackItem {
  kind: "Topic" | "Band" | "Speaking";
  skill: string | null;
  label: string;
  correct: number | null;
  total: number | null;
}

export interface ProficiencySummaryView {
  status: ProficiencySummaryStatus;
  language: Language;
  content: ProficiencySummaryContent | null;
  errorCode: string | null;
  generatedAt: string | null;
  fallback: {
    strengths: ProficiencyFallbackItem[];
    improvements: ProficiencyFallbackItem[];
  };
  basis: {
    /** Every finished placement test. */
    tests: number;
    /** The newest tests whose answers the review reads (three at most). */
    testsRead: number;
    latestTestAt: string | null;
    speakingSessions: number;
    listeningQuizzes: number;
    dictationGames: number;
    /** Self-study sets finished in the last 30 days. */
    selfStudySets: number;
    hasMentorFeedback: boolean;
  };
  skillBasis: ProficiencySkillBasis[];
}

export const proficiencySummaryApi = {
  /** The stored summary or what to show instead. Never asks an AI. */
  get: async (language: Language): Promise<ProficiencySummaryView> =>
    (
      await client.get<ProficiencySummaryView>("/student/proficiency-summary", {
        params: { language },
      })
    ).data,
  /** Writes a new summary when the stored one is missing, out of date or failed. */
  generate: async (language: Language): Promise<ProficiencySummaryView> =>
    (
      await client.post<ProficiencySummaryView>(
        "/student/proficiency-summary",
        null,
        { params: { language } },
      )
    ).data,
};
