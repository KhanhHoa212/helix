import type {
  PracticeItem,
  PracticeStageSummary,
  PracticeStageDetail,
} from "../types";
import rawDecks from "./mockShooterDecksData.json";

export interface MockShooterDeck {
  id: number;
  slug: string;
  title: string;
  titleVi: string;
  description: string;
  icon: string;
  category: string;
  cefrLevel: string;
  topicTag: string;
  estimatedMinutes: number;
  items: PracticeItem[];
  isCustom?: boolean;
}

export const MOCK_SHOOTER_DECKS: MockShooterDeck[] =
  rawDecks as unknown as MockShooterDeck[];

const CUSTOM_DECKS_SESSION_KEY = "helix_custom_shooter_decks";

function loadSessionCustomDecks(): MockShooterDeck[] {
  try {
    const raw =
      typeof window !== "undefined"
        ? window.sessionStorage?.getItem(CUSTOM_DECKS_SESSION_KEY)
        : null;
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback
  }
  return [];
}

function saveSessionCustomDecks(decks: MockShooterDeck[]): void {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(
        CUSTOM_DECKS_SESSION_KEY,
        JSON.stringify(decks),
      );
    }
  } catch {
    // ignore
  }
}

const inMemoryCustomDecks = new Map<number, MockShooterDeck>(
  loadSessionCustomDecks().map((d) => [d.id, d]),
);

export function registerCustomShooterDeck(deck: MockShooterDeck): void {
  inMemoryCustomDecks.set(deck.id, deck);
  saveSessionCustomDecks([...inMemoryCustomDecks.values()]);
}

export function getAllShooterDecks(): MockShooterDeck[] {
  return [...inMemoryCustomDecks.values(), ...MOCK_SHOOTER_DECKS];
}

export function getMockStageSummaries(): PracticeStageSummary[] {
  return getAllShooterDecks().map((d) => ({
    id: d.id,
    slug: d.slug,
    title: d.title,
    description: d.description,
    category: d.category,
    cefrLevel: d.cefrLevel,
    topicTag: d.topicTag,
    estimatedMinutes: d.estimatedMinutes,
    itemCount: d.items.length,
    source: d.isCustom ? "Custom" : "System",
    bestStarsListen: 3,
    bestAccuracyListen: 100,
    bestStarsMeaning: 3,
    bestAccuracyMeaning: 100,
    attemptsCount: 1,
    lastPlayedAt: new Date().toISOString(),
  }));
}

export function getMockStageDetail(deckId: number): PracticeStageDetail {
  const found =
    inMemoryCustomDecks.get(deckId) ||
    MOCK_SHOOTER_DECKS.find((d) => d.id === deckId) ||
    MOCK_SHOOTER_DECKS[0];
  return {
    id: found.id,
    slug: found.slug,
    title: found.title,
    description: found.description,
    category: found.category,
    cefrLevel: found.cefrLevel,
    topicTag: found.topicTag,
    estimatedMinutes: found.estimatedMinutes,
    source: found.isCustom ? "Custom" : "System",
    bestStarsListen: 3,
    bestAccuracyListen: 100,
    bestStarsMeaning: 3,
    bestAccuracyMeaning: 100,
    items: found.items,
  };
}
