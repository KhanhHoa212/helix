import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addCuratedDecks,
  appendItemsToDeck,
  buildDeckStats,
  gradeBandForCefr,
  upsertPersonalPack,
  validateCuratedDecks,
  validatePersonalPacks,
} from "./dictation-deck-tool.mjs";

function makeSampleDeck() {
  return [
    {
      id: 1,
      slug: "a1-animals",
      title: "Animals & Pets",
      description: "Simple animal vocabulary for young learners.",
      category: "DailyLife",
      cefrLevel: "A1",
      topicTag: "Animals",
      estimatedMinutes: 10,
      items: [
        {
          id: 101,
          orderIndex: 1,
          englishText: "The friendly puppy plays in the garden.",
          vietnameseMeaning: "Chú cún thân thiện chơi trong vườn.",
          ipaTranscription: "/ˈpʌpi ˈɡɑːrdn/",
          difficultyRank: 1,
          focusWords: [
            { word: "friendly", ipa: "/ˈfrendli/", meaningVi: "thân thiện" },
            { word: "puppy", ipa: "/ˈpʌpi/", meaningVi: "cún con" },
            { word: "garden", ipa: "/ˈɡɑːrdn/", meaningVi: "khu vườn" },
          ],
        },
        {
          id: 102,
          orderIndex: 2,
          englishText: "A small orange kitten sleeps on the sofa.",
          vietnameseMeaning: "Một chú mèo con màu cam ngủ trên ghế sofa.",
          difficultyRank: 1,
          focusWords: [
            { word: "orange", ipa: "/ˈɔːrɪndʒ/", meaningVi: "màu cam" },
            { word: "kitten", ipa: "/ˈkɪtn/", meaningVi: "mèo con" },
          ],
        },
      ],
    },
  ];
}

test("validateCuratedDecks passes valid deck with >= 4 playable focus words", () => {
  const errors = validateCuratedDecks(makeSampleDeck());
  assert.deepEqual(errors, []);
});

test("validateCuratedDecks detects duplicate sentences (strict) and mojibake", () => {
  const decks = makeSampleDeck();
  decks[0].items.push({
    ...decks[0].items[0],
    id: 103,
    orderIndex: 3,
    vietnameseMeaning: "Chú cún Ã© lỗi font",
  });
  const errors = validateCuratedDecks(decks, { includeWarnings: true });
  assert.ok(errors.some((e) => e.includes("duplicate englishText")));
  assert.ok(errors.some((e) => e.includes("mojibake")));
});

test("appendItemsToDeck appends unique sentences and skips duplicates cleanly", () => {
  const decks = makeSampleDeck();
  const result = appendItemsToDeck(decks, "a1-animals", [
    {
      englishText: "The friendly puppy plays in the garden.",
      vietnameseMeaning: "Trùng câu cũ.",
      focusWords: [{ word: "puppy", meaningVi: "cún" }],
    },
    {
      englishText: "Two white rabbits eat crisp carrots.",
      vietnameseMeaning: "Hai chú thỏ trắng ăn cà rốt giòn.",
      focusWords: [
        { word: "rabbits", meaningVi: "những chú thỏ" },
        { word: "carrots", meaningVi: "cà rốt" },
      ],
    },
  ]);

  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.totalItems, 3);
  assert.equal(decks[0].items[2].id, 103);
  assert.equal(decks[0].items[2].orderIndex, 3);
  assert.deepEqual(validateCuratedDecks(decks), []);
});

test("addCuratedDecks assigns sequential ids and detects duplicate slugs", () => {
  const decks = makeSampleDeck();
  const added = addCuratedDecks(decks, {
    slug: "a2-school-clubs",
    title: "School Clubs",
    description: "After-school activities for secondary students.",
    category: "Education",
    cefrLevel: "A2",
    topicTag: "Clubs",
    items: [
      {
        englishText: "Our science club builds small solar robots.",
        vietnameseMeaning: "Câu lạc bộ khoa học chế tạo robot năng lượng mặt trời.",
        focusWords: [
          { word: "science", meaningVi: "khoa học" },
          { word: "solar", meaningVi: "mặt trời" },
          { word: "robots", meaningVi: "robot" },
          { word: "builds", meaningVi: "chế tạo" },
        ],
      },
    ],
  });

  assert.equal(added.addedDecks, 1);
  assert.equal(decks[1].id, 2);
  assert.equal(decks[1].items[0].id, 103);
  assert.equal(gradeBandForCefr(decks[1].cefrLevel), "Cap 2 (Secondary)");
  assert.deepEqual(validateCuratedDecks(decks), []);

  assert.throws(() =>
    addCuratedDecks(decks, { ...decks[1] }),
  );
});

test("upsertPersonalPack creates/updates student personal starter decks cleanly", () => {
  const packs = [];
  const created = upsertPersonalPack(packs, "Student1@helix.com", {
    slug: "custom-starter-1-morning",
    title: "My Morning Phrases",
    cefrLevel: "A1",
    items: [
      {
        englishText: "I brush my teeth before breakfast.",
        vietnameseMeaning: "Mình đánh răng trước bữa sáng.",
        focusWords: [
          { word: "brush", meaningVi: "đánh" },
          { word: "teeth", meaningVi: "răng" },
          { word: "breakfast", meaningVi: "bữa sáng" },
        ],
      },
    ],
  });
  assert.equal(created.action, "created");
  assert.deepEqual(validatePersonalPacks(packs), []);

  const stats = buildDeckStats(makeSampleDeck(), packs);
  assert.equal(stats.personalDecks, 1);
  assert.equal(stats.personalItems, 1);
});
