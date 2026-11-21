import type {
  DictationBlankStrategy,
  DictationGameMode,
  FocusWord,
} from "../types";

const STOP_WORDS = new Set([
  "i",
  "you",
  "he",
  "she",
  "it",
  "we",
  "they",
  "me",
  "him",
  "her",
  "us",
  "them",
  "my",
  "your",
  "his",
  "our",
  "their",
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "for",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "as",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "do",
  "did",
  "does",
  "will",
  "would",
  "can",
  "could",
  "should",
  "have",
  "has",
  "had",
  "this",
  "that",
  "these",
  "those",
  "there",
  "here",
  "when",
  "while",
  "where",
]);

const CONTRACTION_EXPANSIONS: Record<string, string> = {
  "i'm": "i am",
  "i've": "i have",
  "i'll": "i will",
  "i'd": "i would",
  "you're": "you are",
  "you've": "you have",
  "you'll": "you will",
  "you'd": "you would",
  "he's": "he is",
  "she's": "she is",
  "it's": "it is",
  "we're": "we are",
  "we've": "we have",
  "we'll": "we will",
  "they're": "they are",
  "they've": "they have",
  "they'll": "they will",
  "that's": "that is",
  "there's": "there is",
  "what's": "what is",
  "who's": "who is",
  "let's": "let us",
  "don't": "do not",
  "doesn't": "does not",
  "didn't": "did not",
  "can't": "cannot",
  "won't": "will not",
  "wouldn't": "would not",
  "couldn't": "could not",
  "shouldn't": "should not",
  "isn't": "is not",
  "aren't": "are not",
  "wasn't": "was not",
  "weren't": "were not",
  "haven't": "have not",
  "hasn't": "has not",
  "hadn't": "had not",
};

export interface SentenceSlot {
  index: number;
  targetWord: string;
  displayToken: string;
  leadingPunct: string;
  trailingPunct: string;
  isBlank: boolean;
  focusWord?: FocusWord;
}

export interface WordDiffToken {
  word: string;
  status: "match" | "wrong" | "missing";
}

export function normalizeWordToken(raw: string): string {
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .toLowerCase();
}

export function normalizeSentence(
  input: string,
  expandContractions: boolean,
): string {
  const unified = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/-/g, " ")
    .toLowerCase();

  const cleaned = unified.replace(/[^\p{L}\p{N}'\s]/gu, " ");
  const tokens = cleaned.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);

  const normalized: string[] = [];
  for (const rawToken of tokens) {
    const token = rawToken.replace(/^'+|'+$/g, "");
    if (!token) continue;
    if (expandContractions && CONTRACTION_EXPANSIONS[token]) {
      normalized.push(...CONTRACTION_EXPANSIONS[token].split(" "));
    } else {
      normalized.push(token.replace(/'/g, ""));
    }
  }
  return normalized.join(" ");
}

export function isSentenceMatch(
  expectedText: string,
  submittedText: string,
): boolean {
  if (!submittedText.trim()) return false;
  if (
    normalizeSentence(expectedText, false) ===
    normalizeSentence(submittedText, false)
  ) {
    return true;
  }
  return (
    normalizeSentence(expectedText, true) ===
    normalizeSentence(submittedText, true)
  );
}

export function isSingleWordMatch(
  expectedWord: string,
  typedWord: string,
): boolean {
  const left = normalizeWordToken(expectedWord).replace(/'/g, "");
  const right = normalizeWordToken(typedWord).replace(/'/g, "");
  if (!left || !right) return false;
  if (left === right) return true;
  const expandedLeft = CONTRACTION_EXPANSIONS[normalizeWordToken(expectedWord)];
  const expandedRight = CONTRACTION_EXPANSIONS[normalizeWordToken(typedWord)];
  return Boolean(
    (expandedLeft && expandedLeft.replace(/\s+/g, "") === right) ||
      (expandedRight && expandedRight.replace(/\s+/g, "") === left),
  );
}

export function buildSentenceSlots(
  englishText: string,
  focusWords: FocusWord[],
  blankStrategy: DictationBlankStrategy,
  gameMode: DictationGameMode,
): SentenceSlot[] {
  const rawTokens = englishText.trim().split(/\s+/).filter(Boolean);
  const focusMap = new Map<string, FocusWord>();
  for (const fw of focusWords) {
    const key = normalizeWordToken(fw.word);
    if (key) focusMap.set(key, fw);
  }

  const parsed = rawTokens.map((displayToken, index) => {
    const leadMatch = /^([^\p{L}\p{N}]*)(.*)$/u.exec(displayToken);
    const afterLead = leadMatch ? leadMatch[2] : displayToken;
    const leadingPunct = leadMatch ? leadMatch[1] : "";
    const trailMatch = /^(.*?)([^\p{L}\p{N}]*)$/u.exec(afterLead);
    const targetWord = trailMatch ? trailMatch[1] : afterLead;
    const trailingPunct = trailMatch ? trailMatch[2] : "";
    const normKey = normalizeWordToken(targetWord);

    return {
      index,
      targetWord: targetWord || displayToken,
      displayToken,
      leadingPunct,
      trailingPunct,
      isBlank: true,
      focusWord: focusMap.get(normKey),
    };
  });

  if (gameMode === "ListenAndType" || blankStrategy === "FullSentence") {
    return parsed;
  }

  // QuickFill strategy for MeaningRecall: hide up to 3 high-value focus/content words
  const focusIndices = parsed
    .filter((slot) => Boolean(slot.focusWord))
    .map((slot) => slot.index);

  let selectedIndices = new Set<number>(focusIndices.slice(0, 3));

  if (selectedIndices.size === 0) {
    const fallbackCandidates = parsed
      .filter(
        (slot) =>
          slot.targetWord.length >= 4 &&
          !STOP_WORDS.has(normalizeWordToken(slot.targetWord)),
      )
      .sort((a, b) => b.targetWord.length - a.targetWord.length)
      .slice(0, 2)
      .map((slot) => slot.index);
    selectedIndices = new Set(fallbackCandidates);
  }

  if (selectedIndices.size === 0 && parsed.length > 0) {
    selectedIndices.add(parsed.length - 1);
  }

  return parsed.map((slot) => ({
    ...slot,
    isBlank: selectedIndices.has(slot.index),
  }));
}

export function reconstructSentenceFromBlanks(
  slots: SentenceSlot[],
  blankValues: Record<number, string>,
): string {
  return slots
    .map((slot) => {
      if (!slot.isBlank) return slot.displayToken;
      const typed = (blankValues[slot.index] ?? "").trim();
      return `${slot.leadingPunct}${typed}${slot.trailingPunct}`;
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function diffExpectedWords(
  expectedText: string,
  submittedText: string,
): WordDiffToken[] {
  const expectedWords = expectedText.trim().split(/\s+/).filter(Boolean);
  const submittedWords = normalizeSentence(submittedText, false)
    .split(" ")
    .filter(Boolean);

  return expectedWords.map((word, index) => {
    const typed = submittedWords[index];
    if (!typed) {
      return { word, status: "missing" };
    }
    if (isSingleWordMatch(word, typed)) {
      return { word, status: "match" };
    }
    // Check contraction-expanded flexibility if overall sentence matched
    if (isSentenceMatch(expectedText, submittedText)) {
      return { word, status: "match" };
    }
    return { word, status: "wrong" };
  });
}
