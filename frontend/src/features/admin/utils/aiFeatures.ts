import {
  AudioLines,
  BookOpenCheck,
  Bot,
  ClipboardCheck,
  FilePlus2,
  FileSearch,
  FileText,
  Headphones,
  Library,
  Lightbulb,
  MessageSquare,
  Mic,
  PenLine,
  ScanSearch,
  Target,
  Tags,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import type { AiFeature } from "@/features/admin/types/aiReports";

export type AiFeatureGroup =
  | "academic"
  | "content"
  | "assessment"
  | "practice"
  | "speech";

/** Display order of the groups on the overview. */
export const AI_FEATURE_GROUPS: readonly AiFeatureGroup[] = [
  "academic",
  "content",
  "assessment",
  "practice",
  "speech",
];

export interface AiFeatureInfo {
  feature: AiFeature;
  slug: string;
  group: AiFeatureGroup;
  icon: LucideIcon;
}

/** Backend enum order; the slug is the kebab-case of the name. */
export const AI_FEATURES: readonly AiFeatureInfo[] = [
  {
    feature: "AcademicAssistant",
    slug: "academic-assistant",
    group: "academic",
    icon: Bot,
  },
  {
    feature: "ExerciseExtraction",
    slug: "exercise-extraction",
    group: "content",
    icon: FileSearch,
  },
  {
    feature: "ExerciseTopicTagging",
    slug: "exercise-topic-tagging",
    group: "content",
    icon: Tags,
  },
  {
    feature: "QuestionExplanation",
    slug: "question-explanation",
    group: "content",
    icon: Lightbulb,
  },
  {
    feature: "CatalogGeneration",
    slug: "catalog-generation",
    group: "content",
    icon: FilePlus2,
  },
  {
    feature: "CatalogCompletion",
    slug: "catalog-completion",
    group: "content",
    icon: Library,
  },
  {
    feature: "CatalogReview",
    slug: "catalog-review",
    group: "content",
    icon: ScanSearch,
  },
  {
    feature: "PlacementFeedback",
    slug: "placement-feedback",
    group: "assessment",
    icon: ClipboardCheck,
  },
  {
    feature: "ProficiencySummary",
    slug: "proficiency-summary",
    group: "assessment",
    icon: Target,
  },
  {
    feature: "SubmissionFeedback",
    slug: "submission-feedback",
    group: "assessment",
    icon: PenLine,
  },
  {
    feature: "PracticeConversation",
    slug: "practice-conversation",
    group: "practice",
    icon: MessageSquare,
  },
  {
    feature: "PracticeSummary",
    slug: "practice-summary",
    group: "practice",
    icon: FileText,
  },
  {
    feature: "MistakeWorkout",
    slug: "mistake-workout",
    group: "practice",
    icon: BookOpenCheck,
  },
  {
    feature: "DictationDeck",
    slug: "dictation-deck",
    group: "practice",
    icon: AudioLines,
  },
  {
    feature: "ListeningQuiz",
    slug: "listening-quiz",
    group: "practice",
    icon: Headphones,
  },
  {
    feature: "PronunciationScoring",
    slug: "pronunciation-scoring",
    group: "speech",
    icon: Mic,
  },
  {
    feature: "SpeechSynthesis",
    slug: "speech-synthesis",
    group: "speech",
    icon: Volume2,
  },
];

export const AI_REPORTS_PATH = "/admin/ai-reports";

export function featureFromSlug(
  slug: string | undefined,
): AiFeature | undefined {
  return AI_FEATURES.find((item) => item.slug === slug)?.feature;
}

export function featureInfo(feature: AiFeature): AiFeatureInfo {
  return AI_FEATURES.find((item) => item.feature === feature) as AiFeatureInfo;
}

/** Every feature has its own report under the AI reports area, keyed by its slug. */
export function featureReportPath(feature: AiFeature): string {
  return `${AI_REPORTS_PATH}/${featureInfo(feature).slug}`;
}

/** False for features the backend still returns but the reports no longer list (SkillWorkout). */
export function isListedFeature(feature: AiFeature): boolean {
  return AI_FEATURES.some((item) => item.feature === feature);
}
