export type ListeningChallengeType =
  | "comprehension"
  | "missing-words"
  | "dictation"
  | "shadowing"
  | "fact-detective";

export interface ComprehensionOption {
  id: string; // "A" | "B" | "C" | "D"
  text: string;
}

export interface ComprehensionChallenge {
  type: "comprehension";
  question: string;
  options: ComprehensionOption[];
  correctOptionId: string;
  explanation: string;
}

export interface MissingWordsChallenge {
  type: "missing-words";
  sentenceWithBlanks: string; // e.g. "The human brain remains [blank_1] even during [blank_2]."
  missingWords: string[]; // ["active", "sleep"]
  wordBank: string[]; // 4-6 choices for the student
  explanation: string;
}

export interface DictationChallenge {
  type: "dictation";
  targetSentence: string;
  vietnameseMeaning?: string;
  allowedTolerancePercent?: number; // default 95
}

export interface ShadowingChallenge {
  type: "shadowing";
  quote: string;
  speaker?: string;
  phoneticFocus?: string; // e.g. "Linking sound: check out -> /tʃek aʊt/"
  vietnameseMeaning: string;
}

export interface FactDetectiveChallenge {
  type: "fact-detective";
  statement: string;
  answer: "True" | "False" | "Not Given";
  evidenceSnippet: string;
  explanation: string;
}

export type ListeningChallenge =
  | ComprehensionChallenge
  | MissingWordsChallenge
  | DictationChallenge
  | ShadowingChallenge
  | FactDetectiveChallenge;

export interface YoutubeSegment {
  id: string;
  orderIndex: number;
  title: string;
  startSeconds: number;
  endSeconds: number;
  transcriptSnippet: string;
  challengeType: ListeningChallengeType;
  challenge: ListeningChallenge;
}

export interface YoutubeListeningLesson {
  id: string;
  videoId: string; // YouTube 11-char ID (e.g. "mP0QjAODkX8")
  title: string;
  description: string;
  cefrLevel: "A1" | "A2" | "B1" | "B2";
  topic: string; // "Daily Life" | "Science" | "Technology" | "Music" | "Culture"
  channelTitle: string;
  thumbnailUrl: string;
  durationFormatted: string; // "3:45"
  segments: YoutubeSegment[];
}
