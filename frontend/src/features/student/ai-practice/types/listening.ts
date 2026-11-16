/** One sentence of a video that the student listens to and then says aloud. */
export interface ShadowingSentence {
  id: string;
  /** Exactly what is said in the clip; the pronunciation score is measured against it. */
  text: string;
  vietnameseMeaning: string;
  tip?: string;
  speaker?: string;
  /** Where the sentence sits in the video. */
  startSeconds: number;
  endSeconds: number;
}

export interface ShadowingLesson {
  id: string;
  videoId: string; // YouTube 11-char ID (e.g. "mP0QjAODkX8")
  title: string;
  description: string;
  cefrLevel: "A1" | "A2" | "B1" | "B2";
  topic: string; // "Daily Life" | "Science" | "Music"
  channelTitle: string;
  thumbnailUrl: string;
  durationFormatted: string; // "3:45"
  sentences: ShadowingSentence[];
}
