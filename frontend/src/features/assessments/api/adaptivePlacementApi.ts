import client from "@/shared/api/client";
import { normalizeApiError } from "@/shared/api/apiError";
import type { PagedResponse } from "@/shared/types/api";

export type PlacementSkill = "Grammar" | "Vocabulary" | "Reading" | "Listening";
export interface PlacementPolicy {
  startingLevel: string;
  allowedLevels: string[];
  minimumItems: number;
  maximumItems: number;
  minimumItemsPerSkill: number;
  minutes: number;
  audioGrants: number;
  routingWindowItems: number;
  upThresholdPercent: number;
  downThresholdPercent: number;
  minimumItemsPerBand: number;
  /** Settings of the v3 estimator. Null for v2 versions. The system sets them; coordinators do not edit them. */
  estimator?: Record<string, number> | null;
}
export interface PlacementCapacity {
  skillCode: PlacementSkill;
  questionCount: number;
  groupCount: number;
  minimumGroupLoad: number | null;
  startingLevelQuestionCount: number;
  /** Questions needed at the starting level for routing to work. Optional: older API omits it. */
  startingLevelRequired?: number;
  /** Allowed CEFR levels holding too few questions for routing to leave them. */
  thinLevels?: string[];
  /** Question groups the bank holds at each level (only levels with a group appear). Absent in older API versions. */
  groupsByLevel?: Record<string, number>;
  /** Approved questions the bank holds at each level (each at its own level). Reading is judged by this, not by groups. */
  questionsByLevel?: Record<string, number>;
}
export interface PlacementConfiguration {
  publishedId: number | null;
  versionNumber: number | null;
  publishedAt: string | null;
  legacyRetired: boolean;
  policy: PlacementPolicy | null;
  capacity: PlacementCapacity[];
  skills: PlacementSkill[];
  /** Which measurement the published version uses: "adaptive-placement-rule-v2" or "...-v3". Null when nothing is published. */
  algorithm?: string | null;
  /** Whether the database already accepts v3, so it can be published. */
  v3Available?: boolean;
  /** False when the published v3 version runs with older estimator settings than the system's: publishing again applies the current ones. */
  estimatorCurrent?: boolean;
}

/** True for results and versions made by the probability-based measurement (v3). */
export const isEstimatorAlgorithm = (algorithm: string | null | undefined) =>
  Boolean(algorithm && algorithm.endsWith("-v3"));

/**
 * Measurement parameters the backend owns (AdaptivePlacementPolicy.Defaults). Coordinators do not
 * set these: a 4-response window keeps the routing signal above the noise of one lucky or careless
 * answer, and 3 responses is the least evidence we accept before calling a CEFR level supported.
 * The backend overwrites whatever is sent, so these values only keep the form honest.
 */
export const placementConfigurationKey = ["catalog", "placement-delivery"];

export const PLACEMENT_SYSTEM_DEFAULTS = {
  audioGrants: 1,
  routingWindowItems: 4,
  upThresholdPercent: 75,
  downThresholdPercent: 50,
  minimumItemsPerBand: 3,
} as const;
export interface PlacementPolicySummary {
  minimumItems: number;
  maximumItems: number;
  minimumItemsPerSkill: number;
  minutes: number;
  audioGrants: number;
  skills: PlacementSkill[];
}
export interface AdaptiveAvailability {
  available: boolean;
  isLive: boolean;
  reason: string | null;
  resumeAttemptId: number | null;
  /** When the test that can be resumed runs out of time. Null when there is none to resume. */
  resumeExpiresAt?: string | null;
  /** Set only while the wait after a saved result runs: the earliest moment a new test can be started. */
  retakeAvailableAt?: string | null;
  latestResultAttemptId: number | null;
  policy: PlacementPolicySummary | null;
  /** The level now, by the rule that looks at earlier tests too. Null when no finished test set a level. */
  currentLevel?: string | null;
  /** What the newest test alone said. */
  latestLevel?: string | null;
  /** True while a lower newest result waits for a second one before the level comes down. */
  levelHolding?: boolean;
}
export interface PlacementAnswer {
  itemId: number;
  optionKeys: string[];
}
export interface AdaptiveBlock {
  id: number;
  sequenceNo: number;
  skillCode: PlacementSkill;
  passage: string | null;
  hasAudio: boolean;
  audioGrantsUsed: number;
  audioGrantsAllowed: number;
  lastAudioRequestKey: string | null;
  questions: Array<{
    itemId: number;
    type: "SingleChoice" | "MultipleChoice";
    prompt: string;
    options: Array<{ optionKey: string; content: string }>;
    selectedKeys: string[];
  }>;
}
export interface AdaptiveState {
  attemptId: number;
  /** "Cancelled": the student quit, or time ran out before enough was answered. It has no result. */
  status: "Running" | "Completed" | "Expired" | "Cancelled";
  revision: number;
  serverTime: string;
  expiresAt: string;
  submittedItems: number;
  deliveredItems: number;
  policy: PlacementPolicySummary;
  block: AdaptiveBlock | null;
  // True for the per-item delivery algorithm (v2): submitting an item already grades and saves it,
  // so the client's answer-save debounce is redundant and only adds latency. False for legacy (v1)
  // block-based attempts still in flight, where the debounce still matters.
  perItem: boolean;
}
export interface AdaptiveResult {
  attemptId: number;
  studentId: number;
  completedAt: string;
  status: string;
  completionReason: string;
  estimationStatus: "Provisional" | "InsufficientEvidence";
  estimatedCefr: string | null;
  earned: number | null;
  maximum: number | null;
  methodVersion: string;
  repeatedItems?: number;
  /**
   * Set when enough was answered in every skill yet no level held up: the lowest level tested properly in a skill
   * with no supported level. "Not yet at this level", as opposed to "not enough answers".
   */
  notReachedLevel?: string | null;
  /** v3: how far apart the skills' levels are, in levels. From 2 on the overall level is only an average. */
  skillSpread?: number | null;
  skills: Array<{
    skillAreaId: number;
    skillCode: PlacementSkill;
    count: number;
    earned: number;
    maximum: number;
    supportedQuestionLevel: string | null;
    /** v3: the estimated level as a number (PreA1 = 0 ... C2 = 6) and how uncertain it is, in levels. Absent for v1 and v2 results. */
    posteriorMean?: number | null;
    posteriorSd?: number | null;
    bands: Array<{
      level: string;
      count: number;
      earned: number;
      maximum: number;
    }>;
  }>;
}
export interface PlacementReviewItem {
  itemId: number;
  blockId: number;
  skillCode: PlacementSkill;
  prompt: string;
  type: string;
  targetCefr: string;
  options: Array<{ optionKey: string; content: string }>;
  selectedKeys: string[];
  correctKeys: string[];
  explanation: { rationale?: string; evidenceQuote?: string };
  earned: number | null;
  maximum: number;
  passage: string | null;
  hasAudio: boolean;
  transcript: string | null;
}
export interface PlacementFeedback {
  status: "Pending" | "Generating" | "Completed" | "Failed";
  language: string;
  model: string | null;
  errorCode: string | null;
  content: {
    summary: string;
    strengths: string[];
    practiceSuggestions: string[];
    // skillCode ... correctAnswer are filled in by the server from the graded answer (absent on feedback saved earlier).
    evidence: Array<{
      itemId: number;
      observation: string;
      skillCode?: PlacementSkill | null;
      correct?: boolean | null;
      question?: string | null;
      yourAnswer?: string | null;
      correctAnswer?: string | null;
    }>;
  } | null;
}
export interface PlacementHistoryRow {
  attemptId: number;
  assessmentId: number;
  assessmentTitle: string;
  totalScore: number | null;
  maxScore: number | null;
  percent: number | null;
  testedAt: string;
  estimatedCefr: string | null;
  estimationStatus: string | null;
  /** Why the attempt ended (StudentFinished, TimeExpired, ...). Null when the result's evidence cannot be read. */
  completionReason: string | null;
  /** Questions the student answered. Null when the result's evidence cannot be read. */
  answeredItems: number | null;
  /** The level a finished test did not reach (see AdaptiveResult.notReachedLevel). Null when not applicable. */
  notReachedLevel?: string | null;
}
export const adaptivePlacementKey = (id: number) =>
  ["adaptive-placement", "state", id] as const;
export const adaptiveErrorKey = (error: unknown) => {
  const e = normalizeApiError(error);
  return `assessments:adaptive.errors.${e.code || "DEFAULT"}`;
};
const base = "/AdaptivePlacement";
export const adaptivePlacementApi = {
  history: async (
    studentId: number,
    programId?: number,
    pageNumber = 1,
  ): Promise<PagedResponse<PlacementHistoryRow>> =>
    (
      await client.get<PagedResponse<PlacementHistoryRow>>(
        `${base}/students/${studentId}/history`,
        { params: { programId, pageNumber, pageSize: 10 } },
      )
    ).data,
  availability: async (): Promise<AdaptiveAvailability> => {
    try {
      return (await client.get<AdaptiveAvailability>(`${base}/availability`))
        .data;
    } catch (error) {
      if (normalizeApiError(error).status === 404)
        return {
          available: false,
          isLive: false,
          reason: "ADAPTIVE_NOT_DEPLOYED",
          resumeAttemptId: null,
          latestResultAttemptId: null,
          policy: null,
        };
      throw error;
    }
  },
  start: async () => (await client.post<AdaptiveState>(`${base}/start`)).data,
  state: async (id: number) =>
    (await client.get<AdaptiveState>(`${base}/attempts/${id}`)).data,
  save: async (
    id: number,
    blockId: number,
    expectedRevision: number,
    answers: PlacementAnswer[],
  ) =>
    (
      await client.post<AdaptiveState>(`${base}/attempts/${id}/answers`, {
        blockId,
        expectedRevision,
        answers,
      })
    ).data,
  next: async (
    id: number,
    blockId: number,
    expectedRevision: number,
    answers: PlacementAnswer[],
  ) =>
    (
      await client.post<AdaptiveState>(`${base}/attempts/${id}/next`, {
        blockId,
        expectedRevision,
        answers,
      })
    ).data,
  finish: async (
    id: number,
    expectedRevision: number,
    blockId: number | null,
    answers: PlacementAnswer[],
  ) =>
    (
      await client.post<AdaptiveState>(`${base}/attempts/${id}/finish`, {
        expectedRevision,
        blockId,
        answers,
      })
    ).data,
  /** Quit the test: it ends with no result. Reports the state it ended in, so calling it twice is harmless. */
  cancel: async (id: number) =>
    (await client.post<AdaptiveState>(`${base}/attempts/${id}/cancel`)).data,
  audio: async (id: number, blockId: number, requestKey: string) =>
    (
      await client.post<{
        url: string;
        grantNumber: number;
        allowedGrants: number;
        expiresAt: string;
      }>(`${base}/attempts/${id}/audio`, { blockId, requestKey })
    ).data,
  review: async (id: number) =>
    (await client.get<PlacementReviewItem[]>(`${base}/attempts/${id}/review`))
      .data,
  reviewAudio: async (id: number, blockId: number) =>
    (await client.get<string>(`${base}/attempts/${id}/review/audio/${blockId}`))
      .data,
  feedback: async (id: number, language: string) =>
    (
      await client.post<PlacementFeedback>(
        `${base}/attempts/${id}/feedback`,
        null,
        { params: { language }, timeout: 190000 },
      )
    ).data,
  feedbackStatus: async (id: number, language: string) =>
    (
      await client.get<PlacementFeedback>(`${base}/attempts/${id}/feedback`, {
        params: { language },
      })
    ).data,
  result: async (id: number) =>
    (await client.get<AdaptiveResult>(`${base}/attempts/${id}/result`)).data,
};
const coordinator = "/QuestionCatalog/Placement/delivery";
export const placementConfigurationApi = {
  get: async () => (await client.get<PlacementConfiguration>(coordinator)).data,
  preview: async (policy: PlacementPolicy) =>
    (await client.post<PlacementCapacity[]>(`${coordinator}/preview`, policy))
      .data,
  publish: async (
    policy: PlacementPolicy,
    expectedPublishedId: number | null,
    algorithm?: string,
  ) =>
    (
      await client.post<PlacementConfiguration>(`${coordinator}/publish`, {
        policy,
        expectedPublishedId,
        // Left out, the server publishes v3 once the database accepts it.
        ...(algorithm ? { algorithm } : {}),
      })
    ).data,
  activate: async (publishedId: number) =>
    (
      await client.post<PlacementConfiguration>(`${coordinator}/activate`, {
        publishedId,
      })
    ).data,
};
