// What today's listening step opens (planStepContent.ts): the level follows the server's rule for listening quizzes (ListeningLevel.For),
// and the video is a new one at that level before one already watched.
import assert from "node:assert/strict";
import test from "node:test";
import {
  listeningLevelFor,
  pickListeningVideos,
} from "../src/features/student/ai-practice/utils/planStepContent.ts";

const video = (videoId, cefrLevel) => ({
  videoId,
  title: videoId,
  channelTitle: "",
  cefrLevel,
  topic: "",
  description: "",
  durationSeconds: 120,
});
const result = (videoId, { attempts = 0, dictations = 0, at } = {}) => ({
  videoId,
  attempts,
  bestFirstTryCorrect: 0,
  totalQuestions: 0,
  lastAttemptAt: attempts > 0 ? at : null,
  lastOpenedAt: at,
  title: videoId,
  channelTitle: "",
  dictationAttempts: dictations,
  bestDictationCorrectWords: 0,
  bestDictationTotalWords: 0,
});
const ids = (videos) => videos.map((v) => v.videoId);

test("the listening level: the ledger first, then the placement's listening part, the placement level, the newest test, A2", () => {
  const evidence = (listening, overall) => ({
    attemptId: 1,
    completedAt: "2026-12-01T00:00:00Z",
    estimationStatus: "Estimated",
    estimatedCefr: overall,
    skills: [
      { skillCode: "Listening", count: 6, supportedQuestionLevel: listening },
    ],
  });
  const ledger = (level) => [{ skill: "Listening", level }];

  assert.equal(
    listeningLevelFor({
      skillLevels: ledger("B1"),
      placementEvidence: evidence("A2", "A2"),
      placementLevel: "A2",
    }),
    "B1",
  );
  assert.equal(
    listeningLevelFor({
      skillLevels: ledger(null),
      placementEvidence: evidence("A2", "B2"),
      placementLevel: "B1",
    }),
    "A2",
  );
  assert.equal(
    listeningLevelFor({
      placementEvidence: evidence(null, "B2"),
      placementLevel: "b1 (Intermediate)",
    }),
    "B1",
  );
  assert.equal(
    listeningLevelFor({ placementEvidence: evidence(null, "B2") }),
    "B2",
  );
  assert.equal(listeningLevelFor({}), "A2");
  // The library has nothing easier than A1.
  assert.equal(listeningLevelFor({ skillLevels: ledger("PreA1") }), "A1");
});

test("a video at the level comes before the others, and a new one before one already watched", () => {
  const videos = [
    video("b1-old", "B1"),
    video("a2-new", "A2"),
    video("b1-new", "B1"),
    video("b1-opened", "B1"),
  ];
  const results = [
    result("b1-old", { attempts: 1, at: "2026-12-10T08:00:00Z" }),
    result("b1-opened", { at: "2026-12-12T08:00:00Z" }),
  ];

  assert.deepEqual(ids(pickListeningVideos(videos, "B1", results)), [
    "b1-new",
    "b1-opened",
    "b1-old",
    "a2-new",
  ]);
});

test("a dictation counts as watched, and the one practised longest ago comes back first", () => {
  const videos = [video("a", "A2"), video("b", "A2"), video("c", "A2")];
  const results = [
    result("a", { attempts: 2, at: "2026-12-12T08:00:00Z" }),
    result("b", { dictations: 1, at: "2026-12-05T08:00:00Z" }),
    result("c", { attempts: 1, dictations: 1, at: "2026-12-08T08:00:00Z" }),
  ];

  assert.deepEqual(ids(pickListeningVideos(videos, "A2", results)), [
    "b",
    "c",
    "a",
  ]);
});

test("without results the library keeps its order at the level, and an empty library is an empty list", () => {
  const videos = [video("x", "B2"), video("y", "A2"), video("z", "A2")];

  assert.deepEqual(ids(pickListeningVideos(videos, "A2", null)), [
    "y",
    "z",
    "x",
  ]);
  assert.deepEqual(pickListeningVideos([], "A2", []), []);
});
