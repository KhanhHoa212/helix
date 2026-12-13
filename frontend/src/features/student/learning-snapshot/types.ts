import type { AdaptiveAvailability } from "@/features/assessments/api/adaptivePlacementApi";
import type {
  PlacementEvidenceSummary,
  StudentSkillLevel,
} from "@/features/student/ai-practice/types";
import type {
  DailyPlan,
  RecommendationTopic,
  SelfStudyOverview,
} from "@/features/student/self-study/types";

/** A topic that needs review, with its skill. Mirrors ReviewTopicDto. */
export interface ReviewTopic extends RecommendationTopic {
  skill: string;
}

/** Where the student stands, in one read. Mirrors LearningSnapshotDto (GET /api/student/learning-snapshot). */
export interface LearningSnapshot {
  generatedAt: string;
  /** All seven skills, in the companion's order; "NoData" when unknown. */
  skills: StudentSkillLevel[];
  weakestSkill: string | null;
  strongestSkill: string | null;
  /** At most six, highest priority first; the first is the planner's review. */
  reviewTopics: ReviewTopic[];
  /** The same as GET /student/self-study/recommendations. */
  recommendations: SelfStudyOverview;
  /** The same as GET /student/self-study/daily-plan. */
  dailyPlan: DailyPlan;
  /** The same as GET /adaptiveplacement/availability; null when the server could not read it (the rest still came). */
  placement: AdaptiveAvailability | null;
  placementEvidence: PlacementEvidenceSummary | null;
  speakingLevel: string;
  streakDays: number;
  /** Days of this week with practice: 0 = Monday ... 6 = Sunday. */
  weeklyActiveDays: number[];
}
