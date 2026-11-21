import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_SILENCE_MS,
  adaptiveSilenceMs,
  createVoiceActivityDetector,
  silenceMsForLevel,
} from "../src/features/student/ai-practice/hooks/voiceActivity.ts";

const TICK = 100;

/** Feeds `level` for `ms` and returns the events that fired. */
function feed(detector, level, ms) {
  const events = [];
  for (let t = 0; t < ms; t += TICK) {
    const event = detector.push(level, TICK);
    if (event) events.push(event);
  }
  return events;
}

test("beginners get more time to find the next word than B2 learners", () => {
  assert.equal(silenceMsForLevel("A1"), 2500);
  assert.equal(silenceMsForLevel("a2"), 2200);
  assert.equal(silenceMsForLevel("B1"), 1800);
  assert.equal(silenceMsForLevel("B2"), 1500);
  assert.equal(silenceMsForLevel(undefined), 1500);
});

test("the wait follows the learner's own pauses, within the level's wait and the cap", () => {
  assert.equal(adaptiveSilenceMs(1800, [2500, 2600]), 1800, "too few pauses: level's wait");
  assert.equal(adaptiveSilenceMs(1800, [400, 500, 600, 700, 800]), 1800, "short pauses never shorten it");
  assert.equal(
    adaptiveSilenceMs(1500, [600, 900, 1200, 1500, 1800, 2000, 2100, 2200, 2300, 2400]),
    2800,
    "p90 (2400) + 400",
  );
  assert.equal(adaptiveSilenceMs(1500, [5000, 6000, 7000, 8000, 9000]), MAX_SILENCE_MS);
});

test("calibration ignores the fading echo of the AI voice", () => {
  const detector = createVoiceActivityDetector({ silenceMs: 1500, noSpeechTimeoutMs: 25000 });
  // 400 ms calibration: two loud echo samples, then the quiet room.
  [40, 30, 6, 5].forEach((level) => detector.push(level, TICK));

  assert.equal(detector.phase, "waiting");
  assert.equal(detector.noiseFloor, 5.5);
  assert.deepEqual(feed(detector, 20, 300), ["speech-start"], "normal speech is heard");
});

test("a floor measured on echo only comes down while nobody talks", () => {
  const detector = createVoiceActivityDetector({ silenceMs: 1500, noSpeechTimeoutMs: 25000 });
  feed(detector, 40, 400); // calibration hears nothing but echo
  assert.deepEqual(feed(detector, 30, 300), [], "speech at 30 is below a threshold made from 40");

  feed(detector, 4, 2000); // the room is actually quiet
  assert.ok(detector.noiseFloor < 6, `floor followed the room down (${detector.noiseFloor})`);
  assert.deepEqual(feed(detector, 30, 300), ["speech-start"]);
});

test("a mid-sentence pause is remembered and does not end the turn", () => {
  const detector = createVoiceActivityDetector({ silenceMs: 1500, noSpeechTimeoutMs: 25000 });
  feed(detector, 5, 400);
  feed(detector, 30, 500);
  assert.deepEqual(feed(detector, 5, 1200), [], "1.2 s thinking pause keeps the turn open");
  feed(detector, 30, 400);
  assert.deepEqual([...detector.pauses], [1200]);

  assert.deepEqual(feed(detector, 5, 1500), ["end"]);
  assert.deepEqual([...detector.pauses], [1200], "the final silence is not a pause");
});

test("nobody talking still times out", () => {
  const detector = createVoiceActivityDetector({ silenceMs: 1500, noSpeechTimeoutMs: 2000 });
  feed(detector, 5, 400);
  assert.ok(feed(detector, 5, 2100).includes("timeout"));
});
