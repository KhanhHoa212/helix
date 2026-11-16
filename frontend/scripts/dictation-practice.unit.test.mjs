import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

let vite;
let matcher;
let shooterTargets;

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    cacheDir: "artifacts/dictation-practice-unit/.vite",
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: "custom",
    logLevel: "silent",
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
  });
  matcher = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/textMatcher.ts",
  );
  shooterTargets = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/wordShooterTargets.ts",
  );
});

after(async () => vite?.close());

test("isSentenceMatch normalizes punctuation, casing, and contractions", () => {
  assert.equal(
    matcher.isSentenceMatch(
      "I'd like an iced coffee with milk, please.",
      "i would like an iced coffee with milk please",
    ),
    true,
  );
  assert.equal(
    matcher.isSentenceMatch(
      "She didn't arrive on time.",
      "she did not arrive on time",
    ),
    true,
  );
  assert.equal(
    matcher.isSentenceMatch(
      "Keep the change, please.",
      "take the change please",
    ),
    false,
  );
});

test("buildSentenceSlots QuickFill blanks focus words and preserves context", () => {
  const slots = matcher.buildSentenceSlots(
    "I would like an iced coffee with milk, please.",
    [
      { word: "iced", ipa: "/aɪst/", meaningVi: "có đá" },
      { word: "coffee", ipa: "/ˈkɒfi/", meaningVi: "cà phê" },
      { word: "milk", ipa: "/mɪlk/", meaningVi: "sữa" },
    ],
    "QuickFill",
    "MeaningRecall",
  );

  const blanks = slots.filter((s) => s.isBlank).map((s) => s.targetWord);
  assert.deepEqual(blanks, ["iced", "coffee", "milk"]);
  const nonBlank = slots.find((s) => s.targetWord === "would");
  assert.equal(nonBlank.isBlank, false);

  const rebuilt = matcher.reconstructSentenceFromBlanks(slots, {
    4: "iced",
    5: "coffee",
    7: "milk",
  });
  assert.equal(
    matcher.isSentenceMatch(
      "I would like an iced coffee with milk, please.",
      rebuilt,
    ),
    true,
  );
});

test("buildSentenceSlots FullSentence blanks every token in FullSentence strategy", () => {
  const slots = matcher.buildSentenceSlots(
    "Can I pay here?",
    [{ word: "pay" }],
    "FullSentence",
    "MeaningRecall",
  );
  assert.equal(slots.length, 4);
  assert.ok(slots.every((s) => s.isBlank));
});

test("diffExpectedWords marks matched, wrong, and missing words cleanly", () => {
  const diff = matcher.diffExpectedWords("Turn off the lights.", "turn on the");
  assert.deepEqual(
    diff.map((d) => d.status),
    ["match", "wrong", "match", "missing"],
  );
});

test("extractWordShooterTargets deduplicates focus words and falls back on AI items without focusWords", () => {
  const targets = shooterTargets.extractWordShooterTargets([
    {
      id: 1,
      englishText: "The market has a big discount label today.",
      vietnameseMeaning: "Chợ hôm nay có nhãn giảm giá lớn.",
      defaultVoiceName: "en-US-JennyNeural",
      focusWords: [
        { word: "Market", ipa: "/ˈmɑːrkɪt/", meaningVi: "chợ" },
        { word: "discount", ipa: "/ˈdɪskaʊnt/", meaningVi: "giảm giá" },
        { word: "market", meaningVi: "trùng lặp" },
        { word: "a", meaningVi: "quá ngắn" },
      ],
    },
    {
      id: 2,
      englishText: "Always keep your shopping receipt.",
      vietnameseMeaning: "Luôn giữ hóa đơn mua sắm.",
      defaultVoiceName: "en-GB-SoniaNeural",
      focusWords: [],
    },
  ]);

  assert.deepEqual(
    targets.map((t) => t.cleanKey),
    ["market", "discount", "always", "keep", "your", "shopping", "receipt"],
  );
  assert.equal(targets[0].meaningVi, "chợ");
  assert.equal(targets[1].sourceItemId, 1);
  assert.equal(targets[6].voiceName, "en-GB-SoniaNeural");
  assert.ok(targets[0].icon);
  assert.ok(targets[0].theme);
});

test("generateMeteorChoices generates 4 distinct options with visual icons and exactly 1 correct answer", () => {
  const choices = shooterTargets.generateMeteorChoices("coffee", [
    {
      id: "1-coffee",
      word: "coffee",
      cleanKey: "coffee",
      meaningVi: "cà phê",
      icon: "☕",
      theme: "amber",
      categoryKey: "foodDining",
      sourceItemId: 1,
      voiceName: "en-US-JennyNeural",
    },
    {
      id: "1-tea",
      word: "tea",
      cleanKey: "tea",
      meaningVi: "trà",
      icon: "🍵",
      theme: "amber",
      categoryKey: "foodDining",
      sourceItemId: 1,
      voiceName: "en-US-JennyNeural",
    },
    {
      id: "1-milk",
      word: "milk",
      cleanKey: "milk",
      meaningVi: "sữa",
      icon: "🥛",
      theme: "amber",
      categoryKey: "foodDining",
      sourceItemId: 1,
      voiceName: "en-US-JennyNeural",
    },
    {
      id: "1-juice",
      word: "juice",
      cleanKey: "juice",
      meaningVi: "nước ép",
      icon: "🧃",
      theme: "amber",
      categoryKey: "foodDining",
      sourceItemId: 1,
      voiceName: "en-US-JennyNeural",
    },
  ]);
  assert.equal(choices.length, 4);
  assert.equal(choices.filter((c) => c.isCorrect).length, 1);
  const correctChoice = choices.find((c) => c.isCorrect);
  assert.equal(correctChoice?.word, "coffee");
  choices.forEach((c) => {
    assert.ok(c.icon);
    assert.ok(["1", "2", "3", "4"].includes(c.key));
  });
});

test("shooter sub-mode backend mapping and URL param resolution stay consistent", () => {
  assert.deepEqual(shooterTargets.shooterSubModeToBackend("sound"), {
    gameMode: "ListenAndType",
    blankStrategy: "QuickFill",
  });
  assert.deepEqual(shooterTargets.shooterSubModeToBackend("word"), {
    gameMode: "ListenAndType",
    blankStrategy: "FullSentence",
  });
  assert.deepEqual(shooterTargets.shooterSubModeToBackend("meaning"), {
    gameMode: "MeaningRecall",
    blankStrategy: "QuickFill",
  });
  assert.deepEqual(shooterTargets.shooterSubModeToBackend("meteor"), {
    gameMode: "MeaningRecall",
    blankStrategy: "QuickFill",
  });

  assert.equal(
    shooterTargets.resolveShooterSubModeFromParams(
      new URLSearchParams("shooter=sound"),
    ),
    "sound",
  );
  assert.equal(
    shooterTargets.resolveShooterSubModeFromParams(
      new URLSearchParams("shooter=meteor"),
    ),
    "meteor",
  );
  assert.equal(
    shooterTargets.resolveShooterSubModeFromParams(
      new URLSearchParams("mode=MeaningRecall"),
    ),
    "meaning",
  );
  assert.equal(shooterTargets.getNextShooterSubMode("sound"), "word");
  assert.equal(shooterTargets.getNextShooterSubMode("word"), "meaning");
  assert.equal(shooterTargets.getNextShooterSubMode("meaning"), "meteor");
  assert.equal(shooterTargets.getNextShooterSubMode("meteor"), "sound");
});

test("shuffleTargets produces a non-mutating permutation preserving all elements", () => {
  const original = ["apple", "banana", "cherry", "date", "elderberry", "fig", "grape"];
  const copy = [...original];
  const shuffled = shooterTargets.shuffleTargets(original);

  assert.equal(shuffled.length, original.length);
  assert.deepEqual(original, copy); // Ensure original array is not mutated
  assert.deepEqual([...shuffled].sort(), [...original].sort()); // Ensure same elements
});

test("mock shooter decks provide 12 complete curated decks with summaries and details", async () => {
  const mockModule = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/mockShooterDecks.ts",
  );
  assert.equal(mockModule.MOCK_SHOOTER_DECKS.length, 12);

  const summaries = mockModule.getMockStageSummaries();
  assert.equal(summaries.length, 12);
  assert.ok(summaries.every((s) => s.id > 0 && s.title.length > 0));

  const deck3 = mockModule.getMockStageDetail(3);
  assert.equal(deck3.id, 3);
  assert.equal(deck3.items.length, 100);
  assert.ok(deck3.items[0].focusWords.length > 0);

  // Custom deck registration test
  const customId = 9999;
  mockModule.registerCustomShooterDeck({
    id: customId,
    slug: "unit-test-custom-deck",
    title: "Unit Test Custom Deck",
    titleVi: "Bộ bài kiểm thử đơn vị",
    category: "CustomGrammar",
    cefrLevel: "B2",
    topicTag: "Custom",
    estimatedMinutes: 5,
    description: "Custom user grammar test",
    icon: "✨",
    isCustom: true,
    items: [
      {
        id: 999901,
        orderIndex: 1,
        difficultyRank: 2,
        englishText: "Artificial intelligence empowers modern education effectively.",
        vietnameseMeaning: "Trí tuệ nhân tạo trao quyền cho giáo dục hiện đại một cách hiệu quả.",
        focusWords: [
          { word: "artificial", meaningVi: "nhân tạo" },
          { word: "intelligence", meaningVi: "trí tuệ" },
          { word: "empowers", meaningVi: "trao quyền" },
        ],
      },
    ],
  });

  const customDeck = mockModule.getMockStageDetail(customId);
  assert.equal(customDeck.title, "Unit Test Custom Deck");
  assert.equal(customDeck.items.length, 1);
  assert.equal(customDeck.items[0].focusWords.length, 3);
});

