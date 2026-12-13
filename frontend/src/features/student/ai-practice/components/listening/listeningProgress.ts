import type { ListeningQuiz } from "../../types/listening";

/**
 * One try at a question: the option chosen (multiple choice, word choice), the options in the order the student put
 * them (order), or the words typed, one per gap or the whole sentence (gap fill, dictation).
 */
export type ListeningResponse = number | number[] | string[];

/** The first try, and a second one only when the first was wrong. */
export type ListeningAnswer = {
  first: ListeningResponse;
  second?: ListeningResponse;
};

/** Where a student stopped in a quiz they have not finished. */
export interface ListeningProgress {
  quiz: ListeningQuiz;
  answers: Record<string, ListeningAnswer>;
  /** The question the student was on (0-based). */
  index: number;
  savedAt: number;
}

/**
 * Quizzes are written fresh on every start and are not saved on the server, so an unfinished one is kept in this
 * browser (per student and video) to let the student continue it. It is dropped once the quiz is finished, and after a
 * little less than the 6 hours the server accepts its answer key, so a kept quiz can always still be graded.
 */
const KEEP_FOR_MS = 5.5 * 60 * 60 * 1000;

const keyOf = (userId: number | string, videoId: string) =>
  `helix.listening.progress.${userId}.${videoId}`;

export function readListeningProgress(
  userId: number | string | null | undefined,
  videoId: string,
): ListeningProgress | null {
  if (!userId) return null;
  try {
    const raw = window.localStorage.getItem(keyOf(userId, videoId));
    if (!raw) return null;
    const progress = JSON.parse(raw) as ListeningProgress;
    const usable =
      progress?.quiz?.videoId === videoId &&
      typeof progress.quiz.quizToken === "string" &&
      Array.isArray(progress.quiz.questions) &&
      progress.index >= 0 &&
      progress.index < progress.quiz.questions.length &&
      Date.now() - progress.savedAt < KEEP_FOR_MS;
    if (!usable) {
      window.localStorage.removeItem(keyOf(userId, videoId));
      return null;
    }
    return progress;
  } catch {
    return null;
  }
}

export function saveListeningProgress(
  userId: number | string | null | undefined,
  progress: Omit<ListeningProgress, "savedAt">,
) {
  if (!userId) return;
  try {
    // Keep the time the quiz was written: the server's answer key expires from then, not from the last answer.
    const previous = readListeningProgress(userId, progress.quiz.videoId);
    const sameQuiz = previous?.quiz.quizToken === progress.quiz.quizToken;
    window.localStorage.setItem(
      keyOf(userId, progress.quiz.videoId),
      JSON.stringify({
        ...progress,
        savedAt: sameQuiz && previous ? previous.savedAt : Date.now(),
      }),
    );
  } catch {
    // Private mode / full or blocked storage: the student just cannot continue later.
  }
}

export function clearListeningProgress(
  userId: number | string | null | undefined,
  videoId: string,
) {
  if (!userId) return;
  try {
    window.localStorage.removeItem(keyOf(userId, videoId));
  } catch {
    // Nothing to clean up.
  }
}

/** The questions of a student's last finished try at a video, sent with the next try so the AI asks other things. */
interface PreviousQuestions {
  questions: string[];
  savedAt: number;
}

/** Long enough to matter for a student who comes back to a video; old lists are swept away. */
const PREVIOUS_KEEP_FOR_MS = 30 * 24 * 60 * 60 * 1000;

/** The server reads at most this many. */
const MAX_PREVIOUS = 10;

/** How many unfinished quizzes are kept per student in one browser; the oldest go first. */
const MAX_KEPT_PROGRESS = 10;

const previousKeyOf = (userId: number | string, videoId: string) =>
  `helix.listening.previous.${userId}.${videoId}`;

export function readPreviousQuestions(
  userId: number | string | null | undefined,
  videoId: string,
): string[] {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(previousKeyOf(userId, videoId));
    if (!raw) return [];
    const previous = JSON.parse(raw) as PreviousQuestions;
    if (
      !Array.isArray(previous?.questions) ||
      Date.now() - previous.savedAt > PREVIOUS_KEEP_FOR_MS
    ) {
      window.localStorage.removeItem(previousKeyOf(userId, videoId));
      return [];
    }
    return previous.questions
      .filter((q) => typeof q === "string")
      .slice(0, MAX_PREVIOUS);
  } catch {
    return [];
  }
}

export function savePreviousQuestions(
  userId: number | string | null | undefined,
  videoId: string,
  questions: string[],
) {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      previousKeyOf(userId, videoId),
      JSON.stringify({
        questions: questions.slice(0, MAX_PREVIOUS),
        savedAt: Date.now(),
      } satisfies PreviousQuestions),
    );
  } catch {
    // Storage blocked or full: the next try may simply repeat some questions.
  }
}

/**
 * Drops what this browser no longer needs for the student: unfinished quizzes that expired, are broken or belong to a
 * video no longer in the library (keeping the newest few), and old "last try" lists. Other students' entries on a
 * shared computer are left alone.
 */
export function sweepListeningStorage(
  userId: number | string | null | undefined,
  libraryVideoIds: readonly string[],
) {
  if (!userId) return;
  try {
    const library = new Set(libraryVideoIds);
    const progressPrefix = `helix.listening.progress.${userId}.`;
    const previousPrefix = `helix.listening.previous.${userId}.`;
    const kept: { key: string; savedAt: number }[] = [];
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(progressPrefix)) {
        const videoId = key.slice(progressPrefix.length);
        const progress = library.has(videoId)
          ? readListeningProgress(userId, videoId)
          : null;
        if (progress) kept.push({ key, savedAt: progress.savedAt });
        else window.localStorage.removeItem(key);
      } else if (key.startsWith(previousPrefix)) {
        const videoId = key.slice(previousPrefix.length);
        if (!library.has(videoId)) window.localStorage.removeItem(key);
        else readPreviousQuestions(userId, videoId); // drops it when too old
      }
    }
    kept
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(MAX_KEPT_PROGRESS)
      .forEach(({ key }) => window.localStorage.removeItem(key));
  } catch {
    // Storage blocked: nothing to sweep.
  }
}

/**
 * Videos the student hid from "Recent videos" in this browser, with when (ISO time). Hiding keeps every score and every
 * unfinished try: the video only leaves the list, until the student opens it again.
 */
export type HiddenRecent = Record<string, string>;

/** At most this many hidden videos are remembered; the oldest go first. */
const MAX_HIDDEN_RECENT = 50;

const hiddenRecentKeyOf = (userId: number | string) =>
  `helix.listening.recentHidden.${userId}`;

export function readHiddenRecent(
  userId: number | string | null | undefined,
): HiddenRecent {
  if (!userId) return {};
  try {
    const raw = window.localStorage.getItem(hiddenRecentKeyOf(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

function writeHiddenRecent(userId: number | string, hidden: HiddenRecent) {
  try {
    const kept = Object.entries(hidden)
      .sort((a, b) => b[1].localeCompare(a[1]))
      .slice(0, MAX_HIDDEN_RECENT);
    if (kept.length === 0)
      window.localStorage.removeItem(hiddenRecentKeyOf(userId));
    else
      window.localStorage.setItem(
        hiddenRecentKeyOf(userId),
        JSON.stringify(Object.fromEntries(kept)),
      );
  } catch {
    // Storage blocked or full: the video simply stays in the list.
  }
}

/** Hides a video from "Recent videos"; returns the new list. */
export function hideFromRecent(
  userId: number | string | null | undefined,
  videoId: string,
): HiddenRecent {
  if (!userId) return {};
  const hidden = {
    ...readHiddenRecent(userId),
    [videoId]: new Date().toISOString(),
  };
  writeHiddenRecent(userId, hidden);
  return hidden;
}

/** Opening a hidden video brings it back to "Recent videos"; returns the new list. */
export function showInRecent(
  userId: number | string | null | undefined,
  videoId: string,
): HiddenRecent {
  const hidden = readHiddenRecent(userId);
  if (!userId || !(videoId in hidden)) return hidden;
  delete hidden[videoId];
  writeHiddenRecent(userId, hidden);
  return hidden;
}

/** Whether a video stays out of "Recent videos": hidden, and not opened since (here or on another device). */
export const isHiddenFromRecent = (
  hidden: HiddenRecent,
  videoId: string,
  lastOpenedAt: string,
) => {
  const hiddenAt = hidden[videoId];
  return (
    hiddenAt !== undefined && !(Date.parse(lastOpenedAt) > Date.parse(hiddenAt))
  );
};
