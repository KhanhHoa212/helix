import type { PlacementEvidenceSummary, StudentSkillLevel } from "../types";
import type {
  ListeningQuizResultItem,
  ListeningVideo,
} from "../types/listening";

/** The level a listening quiz is written at when the student's listening was never measured (ListeningLevel.Unmeasured). */
const UNMEASURED_LISTENING_LEVEL = "A2";

/**
 * "b1", "B1+", "B1 (Intermediate)" → "B1"; null when no level can be read (as ListeningLevel.Normalize on the server). PreA1 counts as
 * A1 here, as the Hub always did: the library has no easier videos.
 */
function normalizeLevel(level: string | null | undefined): string | null {
  const text = level?.trim() ?? "";
  if (/^pre-?a1/i.test(text)) return "A1";
  const match = text.match(/^[ABCabc][12]/);
  return match ? match[0].toUpperCase() : null;
}

/**
 * The student's listening level, by the server's rule for listening quizzes (ListeningLevel.For): the Listening level the learning
 * ledger holds, then the listening part of the latest placement test, then the overall placement level, then the latest test's overall
 * result, then A2. The plan's listening step suggests videos at this level, so it matches the questions the quiz will ask.
 */
export function listeningLevelFor(input: {
  skillLevels?: readonly StudentSkillLevel[] | null;
  placementEvidence?: PlacementEvidenceSummary | null;
  placementLevel?: string | null;
}): string {
  const ledger = input.skillLevels?.find(
    (skill) => skill.skill.toLowerCase() === "listening",
  )?.level;
  const placementPart = input.placementEvidence?.skills?.find(
    (skill) => skill.skillCode.toLowerCase() === "listening",
  )?.supportedQuestionLevel;
  return (
    normalizeLevel(ledger) ??
    normalizeLevel(placementPart) ??
    normalizeLevel(input.placementLevel) ??
    normalizeLevel(input.placementEvidence?.estimatedCefr) ??
    UNMEASURED_LISTENING_LEVEL
  );
}

/**
 * The library ordered for the plan's listening step, the suggested video first: videos at the student's level before the others; among
 * them, one never opened first, then one opened but not finished, then one finished (a quiz or a dictation), the one practised longest ago
 * first. So the step suggests a new video each day until the level's videos run out, and the Hub's "another video" goes down this list.
 */
export function pickListeningVideos(
  videos: readonly ListeningVideo[],
  level: string,
  results: readonly ListeningQuizResultItem[] | null | undefined,
): ListeningVideo[] {
  const byVideo = new Map(
    (results ?? []).map((result) => [result.videoId, result]),
  );
  const stage = (video: ListeningVideo) => {
    const result = byVideo.get(video.videoId);
    if (!result) return 0;
    return result.attempts > 0 || result.dictationAttempts > 0 ? 2 : 1;
  };
  const lastPractised = (video: ListeningVideo) =>
    Date.parse(byVideo.get(video.videoId)?.lastOpenedAt ?? "") || 0;
  const atLevel = (video: ListeningVideo) =>
    normalizeLevel(video.cefrLevel) === level ? 0 : 1;

  return videos
    .map((video, order) => ({ video, order }))
    .sort(
      (a, b) =>
        atLevel(a.video) - atLevel(b.video) ||
        stage(a.video) - stage(b.video) ||
        lastPractised(a.video) - lastPractised(b.video) ||
        a.order - b.order,
    )
    .map((entry) => entry.video);
}
