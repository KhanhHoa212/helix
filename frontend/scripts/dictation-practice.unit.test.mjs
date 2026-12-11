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
  assert.equal(shooterTargets.getNextShooterSubMode("sound"), "meaning");
  assert.equal(shooterTargets.getNextShooterSubMode("meaning"), "meteor");
  assert.equal(shooterTargets.getNextShooterSubMode("meteor"), "sound");
});

test("shuffleTargets produces a non-mutating permutation preserving all elements", () => {
  const original = [
    "apple",
    "banana",
    "cherry",
    "date",
    "elderberry",
    "fig",
    "grape",
  ];
  const copy = [...original];
  const shuffled = shooterTargets.shuffleTargets(original);

  assert.equal(shuffled.length, original.length);
  assert.deepEqual(original, copy); // Ensure original array is not mutated
  assert.deepEqual([...shuffled].sort(), [...original].sort()); // Ensure same elements
});

test("stagePresentation maps real backend slugs and categories without mock decks", async () => {
  const presentation = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/stagePresentation.ts",
  );
  assert.equal(
    presentation.getStageIcon({
      slug: "daily-life-coffee",
      category: "DailyLife",
      source: "System",
    }),
    "☕",
  );
  assert.equal(
    presentation.getStageIcon({
      slug: "ai-9-abc",
      category: "Work",
      source: "AiGenerated",
    }),
    "💼",
  );
  assert.equal(
    presentation.isCustomStage({
      category: "CustomGrammar",
      slug: "custom-9-xyz",
    }),
    true,
  );
  assert.equal(
    presentation.isCustomStage({
      category: "DailyLife",
      slug: "daily-life-coffee",
    }),
    false,
  );
  assert.equal(
    presentation.isPersonalStarterStage({
      slug: "personal-starter-1-animals-family",
    }),
    true,
  );
  assert.equal(
    presentation.getStageIcon({
      slug: "personal-starter-2-school-backpack",
      category: "Education",
      source: "System",
    }),
    "🎒",
  );
  assert.equal(
    presentation.getStageIcon({
      slug: "highschool-science-discovery",
      category: "Technology",
      source: "System",
    }),
    "🔬",
  );
  assert.equal(
    presentation.resolveStageGradeBand({
      cefrLevel: "A1",
    }),
    "Cap1",
  );
  assert.equal(
    presentation.resolveStageGradeBand({
      cefrLevel: "B2",
      gradeBand: "Cap2",
    }),
    "Cap2",
  );
  assert.equal(
    presentation.resolveStageGradeBand({
      cefrLevel: "B1",
    }),
    "Cap3",
  );
});

test("roundLifecycle resolves terminal won/lost states once and blocks finished input", async () => {
  const lifecycle = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/roundLifecycle.ts",
  );

  assert.equal(
    lifecycle.resolveRoundOutcome(
      {
        queueIdx: 10,
        activeCount: 0,
        hits: 8,
        misses: 2,
        hearts: 3,
        finished: false,
      },
      10,
      "Challenge",
    ),
    "won",
  );

  assert.equal(
    lifecycle.resolveRoundOutcome(
      {
        queueIdx: 5,
        activeCount: 1,
        hits: 3,
        misses: 5,
        hearts: 0,
        finished: false,
      },
      10,
      "Challenge",
    ),
    "lost",
  );

  assert.equal(
    lifecycle.resolveRoundOutcome(
      {
        queueIdx: 5,
        activeCount: 1,
        hits: 3,
        misses: 5,
        hearts: 0,
        finished: false,
      },
      10,
      "Chill",
    ),
    null,
  );

  assert.equal(
    lifecycle.resolveRoundOutcome(
      {
        queueIdx: 10,
        activeCount: 0,
        hits: 10,
        misses: 0,
        hearts: 5,
        finished: true,
      },
      10,
      "Challenge",
    ),
    null,
  );

  assert.equal(
    lifecycle.canAcceptArenaInput({
      finished: true,
      paused: false,
      activeCount: 1,
    }),
    false,
  );
  assert.equal(
    lifecycle.canAcceptArenaInput({
      finished: false,
      paused: true,
      activeCount: 1,
    }),
    false,
  );
  assert.equal(
    lifecycle.canAcceptArenaInput({
      finished: false,
      paused: false,
      activeCount: 1,
    }),
    true,
  );
});

test("rainLaneScheduler spreads drops across lanes without overlapping upper cards", async () => {
  const scheduler = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/rainLaneScheduler.ts",
  );

  for (const mode of ["sound", "meaning", "meteor", "word"]) {
    const first = scheduler.pickRainSpawnSlot({
      subMode: mode,
      pace: "normal",
      queueIdx: 0,
      activeCards: [],
      lastLaneX: null,
    });
    assert.ok(first);

    const second = scheduler.pickRainSpawnSlot({
      subMode: mode,
      pace: "normal",
      queueIdx: 1,
      activeCards: [{ xPct: first.xPct, yPct: 14, speedMultiplier: first.speedMultiplier }],
      lastLaneX: first.xPct,
    });
    assert.ok(second);
    assert.notEqual(second.xPct, first.xPct);
  }

  // When every lane is still crowded near the top, scheduler returns null instead of overlapping.
  const crowded = scheduler
    .getRainLanesForMode("meaning")
    .map((xPct) => ({ xPct, yPct: 16, speedMultiplier: 1 }));
  assert.equal(
    scheduler.pickRainSpawnSlot({
      subMode: "meaning",
      pace: "hard",
      queueIdx: 4,
      activeCards: crowded,
      lastLaneX: 50,
    }),
    null,
  );

  // Upper card in same lane is clamped so it cannot overtake a slower lower card.
  const sameLane = scheduler.pickRainSpawnSlot({
    subMode: "meaning",
    pace: "normal",
    queueIdx: 2,
    activeCards: [
      { xPct: 17, yPct: 12 },
      { xPct: 33, yPct: 12 },
      { xPct: 50, yPct: 60, speedMultiplier: 0.94 },
      { xPct: 67, yPct: 12 },
      { xPct: 81, yPct: 12 },
    ],
    lastLaneX: 33,
  });
  assert.ok(sameLane);
  assert.equal(sameLane.xPct, 50);
  assert.ok(sameLane.speedMultiplier <= 0.94);

  const lowest = scheduler.pickLowestActiveCard([
    { uid: "top", xPct: 20, yPct: 22 },
    { uid: "low", xPct: 60, yPct: 71 },
    { uid: "mid", xPct: 40, yPct: 45 },
  ]);
  assert.equal(lowest?.uid, "low");

  const safeSpot = scheduler.pickPopupSafeSpot({
    originX: 50,
    originY: 40,
    activeCards: [{ xPct: 50, yPct: 36 }],
  });
  assert.ok(Math.hypot(safeSpot.xPct - 50, safeSpot.yPct - 36) >= 15);
  assert.ok(safeSpot.xPct >= 14 && safeSpot.xPct <= 82);
  assert.ok(safeSpot.yPct >= 16 && safeSpot.yPct <= 76);
});

test("gameSfx exposes combat feedback cues and degrades safely without Web Audio", async () => {
  const { gameSfx } = await vite.ssrLoadModule(
    "/src/features/student/dictation-practice/utils/gameSfx.ts",
  );
  assert.doesNotThrow(() => {
    gameSfx.playWrongKeyTap();
    gameSfx.playHintReveal();
    gameSfx.playTargetLock();
    gameSfx.playLaserShot(2);
    gameSfx.playWordExplosion(4);
  });
});
