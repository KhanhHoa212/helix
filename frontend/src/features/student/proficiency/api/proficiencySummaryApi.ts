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

export type ProficiencySummarySource = "Placement" | "Speaking" | "Mentor";

export interface ProficiencySummaryPoint {
  text: string;
  sources: ProficiencySummarySource[];
}

export interface ProficiencySummaryContent {
  summary: string;
  strengths: ProficiencySummaryPoint[];
  improvements: ProficiencySummaryPoint[];
  nextSteps: ProficiencySummaryPoint[];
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
    tests: number;
    latestTestAt: string | null;
    speakingSessions: number;
    listeningQuizzes: number;
    dictationGames: number;
    hasMentorFeedback: boolean;
  };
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
