import type { UserRole } from "@/features/auth/types";

/** Backend `AiFeature` names, in enum order. */
export type AiFeature =
  | "AcademicAssistant"
  | "ExerciseExtraction"
  | "ExerciseTopicTagging"
  | "QuestionExplanation"
  | "CatalogGeneration"
  | "CatalogCompletion"
  | "CatalogReview"
  | "PlacementFeedback"
  | "ProficiencySummary"
  | "SubmissionFeedback"
  | "PracticeConversation"
  | "PracticeSummary"
  | "SkillWorkout"
  | "MistakeWorkout"
  | "DictationDeck"
  | "ListeningQuiz"
  | "PronunciationScoring"
  | "SpeechSynthesis";

export type AiFeatureStatus =
  | "Healthy"
  | "Attention"
  | "Idle"
  | "NotConfigured";
export type AiProviderKind = "Gemini" | "SelfHosted";

export interface AiUsageTotals {
  operations: number;
  succeeded: number;
  failed: number;
  canceled: number;
  /** Succeeded / (succeeded + failed); null when neither happened. */
  successRate: number | null;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  averageLatencySeconds: number | null;
  distinctUsers: number;
}

export interface AiUsageDailyPoint {
  /** `YYYY-MM-DD`, Vietnam-local day. */
  date: string;
  operations: number;
  failed: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
}

/** One feature over the last 24 hours (rolling, by occurrence time). */
export interface AiRecentActivity {
  operations: number;
  succeeded: number;
  failed: number;
  canceled: number;
  lastFailedAt: string | null;
  topErrorCode: string | null;
}

export interface AiFeatureSummary {
  feature: AiFeature;
  provider: AiProviderKind;
  configured: boolean;
  models: string[];
  status: AiFeatureStatus;
  totals: AiUsageTotals;
  lastUsedAt: string | null;
  recent: AiRecentActivity;
}

/** One model over every feature in the period. */
export interface AiOverviewModelRow {
  model: string | null;
  features: AiFeature[];
  operations: number;
  successRate: number | null;
  averageLatencySeconds: number | null;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  fallbackOperations: number;
}

export interface AiReportOverview {
  days: number;
  from: string;
  to: string;
  metricsSince: string | null;
  totals: AiUsageTotals;
  previous: AiUsageTotals | null;
  daily: AiUsageDailyPoint[];
  features: AiFeatureSummary[];
  byModel: AiOverviewModelRow[];
}

export interface AiUsageModelRow {
  model: string | null;
  operations: number;
  successRate: number | null;
  averageLatencySeconds: number | null;
  p95LatencySeconds: number | null;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  fallbackOperations: number;
}

export interface AiUsageErrorRow {
  errorCode: string;
  count: number;
  lastOccurredAt: string;
  topModel: string | null;
}

export interface AiUsageErrorModelRow {
  model: string | null;
  count: number;
}

export interface AiUsageErrorDay {
  /** `YYYY-MM-DD`, Vietnam-local day. */
  date: string;
  byCode: AiUsageErrorRow[];
  byModel: AiUsageErrorModelRow[];
}

export interface AiFeatureReport {
  feature: AiFeature;
  provider: AiProviderKind;
  configured: boolean;
  models: string[];
  status: AiFeatureStatus;
  days: number;
  from: string;
  to: string;
  metricsSince: string | null;
  lastUsedAt: string | null;
  totals: AiUsageTotals;
  previous: AiUsageTotals | null;
  /** Operations run by background jobs (no user). */
  systemOperations: number;
  daily: AiUsageDailyPoint[];
  byModel: AiUsageModelRow[];
  errors: AiUsageErrorRow[];
  recent: AiRecentActivity;
  errorsByModel: AiUsageErrorModelRow[];
  errorDays: AiUsageErrorDay[];
}

export interface AiFeatureUserUsage {
  userId: number;
  fullName: string;
  email: string;
  role: UserRole;
  operations: number;
  failed: number;
  tokens: number;
  lastUsedAt: string;
}
