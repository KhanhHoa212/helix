import type {
  DictationBlankStrategy,
  DictationGameMode,
  PracticeItem,
} from "../types";
import { normalizeWordToken } from "./textMatcher";
import {
  getWordVisualData,
  getWordVisualIcon,
  type WordVisualCategoryKey,
  type WordVisualTheme,
} from "./wordVisuals";

export type ShooterSubMode = "sound" | "word" | "meaning" | "meteor";
export type ShooterPace = "easy" | "normal" | "hard";

/** Maps the 4 arcade shooter modes onto persisted backend GameMode + BlankStrategy values. */
export function shooterSubModeToBackend(subMode: ShooterSubMode): {
  gameMode: DictationGameMode;
  blankStrategy: DictationBlankStrategy;
} {
  if (subMode === "word") {
    return { gameMode: "ListenAndType", blankStrategy: "FullSentence" };
  }
  if (subMode === "meaning" || subMode === "meteor") {
    return { gameMode: "MeaningRecall", blankStrategy: "QuickFill" };
  }
  return { gameMode: "ListenAndType", blankStrategy: "QuickFill" };
}

/** Resolves shooter sub-mode from URL search params while staying backward-compatible with ?mode=. */
export function resolveShooterSubModeFromParams(
  searchParams: URLSearchParams,
): ShooterSubMode {
  const shooterParam = searchParams.get("shooter");
  if (
    shooterParam === "sound" ||
    shooterParam === "word" ||
    shooterParam === "meaning" ||
    shooterParam === "meteor"
  ) {
    return shooterParam;
  }
  if (searchParams.get("mode") === "MeaningRecall") return "meaning";
  if (searchParams.get("mode") === "ListenAndType") {
    return searchParams.get("blank") === "FullSentence" ? "word" : "sound";
  }
  return "word";
}

/** Cycles cleanly across the 3 Core Pet Training games. */
export function getNextShooterSubMode(current: ShooterSubMode): ShooterSubMode {
  if (current === "sound") return "meaning";
  if (current === "meaning") return "meteor";
  if (current === "meteor") return "sound";
  return "sound";
}

export interface MeteorChoiceOption {
  key: "1" | "2" | "3" | "4";
  word: string;
  icon: string;
  isCorrect: boolean;
}

export function generateMeteorChoices(
  correctWord: string,
  allTargets: readonly WordShooterTarget[],
): MeteorChoiceOption[] {
  const otherWords = Array.from(
    new Set(
      allTargets
        .map((t) => t.word)
        .filter((w) => w.toLowerCase() !== correctWord.toLowerCase()),
    ),
  );
  const shuffledOthers = shuffleTargets(otherWords).slice(0, 3);
  const rawPool = [correctWord, ...shuffledOthers];
  const fallbackList = ["target", "future", "system", "action", "energy"];
  for (const fb of fallbackList) {
    if (rawPool.length >= 4) break;
    if (!rawPool.some((w) => w.toLowerCase() === fb.toLowerCase())) {
      rawPool.push(fb);
    }
  }
  const randomized = shuffleTargets(rawPool.slice(0, 4));
  const keys: ("1" | "2" | "3" | "4")[] = ["1", "2", "3", "4"];
  return randomized.map((word, idx) => ({
    key: keys[idx] ?? "1",
    word,
    icon: getWordVisualIcon(word),
    isCorrect: word.toLowerCase() === correctWord.toLowerCase(),
  }));
}

/**
 * Shuffles an array using Fisher-Yates algorithm.
 * Pure and non-mutating.
 */
export function shuffleTargets<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export interface WordShooterTarget {
  id: string;
  word: string;
  cleanKey: string;
  ipa?: string;
  meaningVi: string;
  voiceName: string;
  sourceItemId: number;
  icon: string;
  theme: WordVisualTheme;
  categoryKey: WordVisualCategoryKey;
}

/**
 * Extracts unique, single-word playable shooter targets from a deck's items.
 * Prefers curated bilingual `focusWords`, and falls back to longest non-stop
 * content words in the sentence when an item lacks focus metadata.
 */
export function extractWordShooterTargets(
  items: PracticeItem[],
): WordShooterTarget[] {
  const seen = new Set<string>();
  const targets: WordShooterTarget[] = [];

  for (const item of items) {
    const focusList = item.focusWords ?? [];
    for (const fw of focusList) {
      const displayWord = fw.word.trim();
      const cleanKey = normalizeWordToken(displayWord).replace(/'/g, "");
      if (cleanKey.length < 2 || !/^[a-z0-9]+$/i.test(cleanKey)) continue;
      if (seen.has(cleanKey)) continue;
      seen.add(cleanKey);

      const visual = getWordVisualData(displayWord);
      targets.push({
        id: `${item.id}-${cleanKey}`,
        word: displayWord,
        cleanKey: cleanKey.toLowerCase(),
        ipa: fw.ipa ?? undefined,
        meaningVi: fw.meaningVi?.trim() || item.vietnameseMeaning,
        voiceName: item.defaultVoiceName || "en-US-JennyNeural",
        sourceItemId: item.id,
        icon: visual.icon,
        theme: visual.theme,
        categoryKey: visual.categoryKey,
      });
    }

    // Fallback: if an AI or legacy item has no focusWords, pick its top content words.
    if (focusList.length === 0) {
      const tokens = item.englishText.split(/\s+/);
      let addedForItem = 0;
      for (const tok of tokens) {
        const clean = normalizeWordToken(tok).replace(/'/g, "");
        if (clean.length < 4 || !/^[a-z]+$/i.test(clean) || seen.has(clean)) {
          continue;
        }
        seen.add(clean);
        const visual = getWordVisualData(clean);
        targets.push({
          id: `${item.id}-${clean}`,
          word: tok.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, ""),
          cleanKey: clean.toLowerCase(),
          ipa: item.ipaTranscription ?? undefined,
          meaningVi: item.vietnameseMeaning,
          voiceName: item.defaultVoiceName || "en-US-JennyNeural",
          sourceItemId: item.id,
          icon: visual.icon,
          theme: visual.theme,
          categoryKey: visual.categoryKey,
        });
        addedForItem += 1;
        if (addedForItem >= 5) break;
      }
    }
  }

  return targets;
}
