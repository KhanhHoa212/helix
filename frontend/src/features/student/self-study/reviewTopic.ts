import type { TFunction } from "i18next";
import type { RecommendationTopic } from "./types";

/**
 * A "review this topic" step or suggestion (the planner's RecurringMistake). It names a topic by its code (`detailTag`) and says
 * where it opens: the speaking-mistake review with that topic first, or a self-study set of the topic's skill.
 */

/** The mistake review's address; a topic puts that topic's mistakes first. */
export const mistakeReviewPath = (topic?: string | null) =>
  topic
    ? `/student/self-study?review=1&topic=${encodeURIComponent(topic)}`
    : "/student/self-study?review=1";

/** The topic's name in the screen's language, or null when the item is not a review. */
export function reviewTopicName(
  item: {
    kind: string;
    topicNameEn?: string | null;
    topicNameVi?: string | null;
    topic?: { nameEn: string; nameVi: string } | null;
  },
  language: string,
): string | null {
  if (item.kind !== "Review") return null;
  const vi = language.startsWith("vi");
  const name = item.topic
    ? vi
      ? item.topic.nameVi
      : item.topic.nameEn
    : vi
      ? item.topicNameVi
      : item.topicNameEn;
  return name?.trim() ? name : null;
}

/**
 * The topic a plan step is about, by name in the screen's language: a review's topic, or the topic a practice step's weak point (a
 * question label such as "articles") belongs to. Null when the server names none; the label itself is never a name to show.
 */
export function stepTopicName(
  item: { topicNameEn?: string | null; topicNameVi?: string | null },
  language: string,
): string | null {
  const name = language.startsWith("vi") ? item.topicNameVi : item.topicNameEn;
  return name?.trim() ? name : null;
}

/** The numbers behind a review: how often it was said wrong in calls, then how the answers on it went. */
export function reviewCountsText(
  topic: RecommendationTopic,
  t: TFunction,
): string | null {
  const parts = [
    topic.speakingTimes > 0
      ? t("selfStudy:reviewCounts.speaking", {
          count: topic.speakingTimes,
          defaultValue: "",
        })
      : "",
    topic.answered > 0
      ? t("selfStudy:reviewCounts.quiz", {
          wrong: topic.wrong,
          answered: topic.answered,
          defaultValue: "",
        })
      : "",
  ].filter((part) => part.length > 0);
  // A line of figures under a name, not a sentence: no full stop.
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** True when the item opens the speaking-mistake review rather than a self-study set. */
export const opensMistakeReview = (item: {
  kind: string;
  target?: string | null;
}) => item.kind === "Review" && item.target === "mistake-review";
