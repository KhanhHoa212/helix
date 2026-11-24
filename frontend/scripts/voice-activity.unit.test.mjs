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
  assert.deepEqual(feed(detector, 30, 200), [], "speech at 30 is below a threshold made from 40");

  feed(detector, 4, 2000); // the room is actually quiet
  assert.ok(detector.noiseFloor < 6, `floor followed the room down (${detector.noiseFloor})`);
  assert.deepEqual(feed(detector, 30, 300), ["speech-start"]);
});

test("speech the inflated threshold missed is recovered once the floor comes down", () => {
  // Used to be lost: the learner answered as the mic opened, calibration measured their voice, and
  // the turn timed out 25 s later with the recording thrown away.
  const detector = createVoiceActivityDetector({ silenceMs: 1500, noSpeechTimeoutMs: 25000 });
  feed(detector, 40, 400);
  assert.deepEqual(feed(detector, 30, 300), [], "not heard yet: threshold made from 40");
  // (The recorder stops at the first "end"; later ticks are ignored.)
  assert.deepEqual(feed(detector, 4, 2500).slice(0, 2), ["speech-start", "end"]);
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

// --- Whole turns, fed the way useVoiceRecorder feeds the detector. Levels are illustrative: a quiet
// room around 6, the learner's voice around 35.

const ROOM = 6;
const VOICE = 35;

/**
 * Speech for `ms`: the level rises and falls with syllables and short gaps (never flat for long),
 * around `peak`. A flat level is what steady noise looks like, so tests must not use one for voice.
 */
function speech(ms, peak = VOICE) {
  const pattern = [peak, peak + 10, peak - 4, peak + 6, peak - 7];
  const segments = [];
  for (let t = 0; t < ms; t += TICK) segments.push([pattern[(t / TICK) % pattern.length], TICK]);
  return segments;
}

/** Runs [level, ms] segments; returns the first "end"/"timeout" (with time) and the detector. */
function run(segments, options = {}) {
  const detector = createVoiceActivityDetector({
    silenceMs: 1800,
    noSpeechTimeoutMs: 25_000,
    ...options,
  });
  let t = 0;
  let speechStartMs = null;
  for (const [level, ms] of segments) {
    for (let i = 0; i < ms; i += TICK) {
      t += TICK;
      const event = detector.push(level, TICK);
      if (event === "speech-start" && speechStartMs === null) speechStartMs = t;
      if (event === "end" || event === "timeout") {
        return { event, atMs: t, speechStartMs, detector };
      }
    }
  }
  return { event: null, atMs: t, speechStartMs, detector };
}

test("normal turn ends silenceMs after the learner stops", () => {
  const r = run([[ROOM, 1000], ...speech(3000), [ROOM, 4000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 4000 + 1800);
});

test("noisy but steady room still ends normally", () => {
  // Threshold is floor × 1.8 + 4 (43.6 here): in a noisy room the learner has to be louder.
  const r = run([[22, 1000], ...speech(3000, 55), [22, 4000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 5800);
});

test("a mid-sentence pause shorter than the wait does not end the turn", () => {
  const r = run([[ROOM, 800], ...speech(1500), [ROOM, 1200], ...speech(1500), [ROOM, 4000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 800 + 1500 + 1200 + 1500 + 1800);
  assert.deepEqual([...r.detector.pauses], [1200]);
});

test("a short click or cough does not start a turn", () => {
  const r = run([[ROOM, 800], [VOICE, 200], [ROOM, 30_000]]);
  assert.equal(r.event, "timeout");
  assert.equal(r.speechStartMs, null);
});

test("echo tail in the first half of calibration is ignored (no false turn)", () => {
  const r = run([[30, 200], [ROOM, 30_000]]);
  assert.equal(r.event, "timeout");
  assert.equal(r.speechStartMs, null);
});

test("learner talks as the mic opens, first turn: speech found by looking back", () => {
  // Calibration hears only the learner's voice (floor 35): the old detector timed out at 25.4 s
  // and the recording was thrown away.
  const r = run([...speech(4000), [ROOM, 10_000]]);
  assert.equal(r.event, "end");
  assert.ok(r.speechStartMs !== null && r.speechStartMs <= 4000 + 1000, `speech found late: ${r.speechStartMs}`);
  assert.ok(r.atMs <= 4000 + 1800, `ended at ${r.atMs} ms`);
});

test("learner talks as the mic opens, later turn: previous floor caps calibration", () => {
  const r = run([...speech(4000), [ROOM, 10_000]], { previousFloor: ROOM });
  // Heard after the first 250 ms of voice following calibration (400 ms + 300 ms of ticks).
  assert.equal(r.speechStartMs, 700);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 4000 + 1800);
});

test("previous floor does not hide a slightly noisier room", () => {
  // Room got a bit louder (6 -> 10): within the cap, calibration is used as measured.
  const r = run([[10, 1000], ...speech(2000), [10, 4000]], { previousFloor: ROOM });
  assert.equal(r.detector.noiseFloor, 10);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 3000 + 1800);
});

test("steady noise that starts while waiting is not a turn", () => {
  // A fan turns on (6 -> 18): the old detector started a "turn" and recorded 60 s of fan.
  const r = run([[ROOM, 1500], [18, 30_000]]);
  assert.equal(r.event, "timeout");
  assert.ok(r.detector.noiseFloor >= 18);
});

test("learner speaks soon after a fan came on: the fan after the answer ends the turn", () => {
  // The fan's false start is still open when the learner speaks; once they stop, the flat fan is
  // quieter than their voice, so the turn ends a window later.
  const r = run([[ROOM, 1500], [18, 3000], ...speech(1500, 50), [18, 8000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 1500 + 3000 + 1500 + 4000);
});

test("fan on longer than the window before the learner speaks becomes the floor", () => {
  // Threshold from the fan is 36.4: speech is measured against it, as in a room that was noisy from
  // the start, and the fan after the answer is quiet.
  const r = run([[ROOM, 1500], [18, 6000], ...speech(1500, 50), [18, 6000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 1500 + 6000 + 1500 + 1800);
});

test("steady noise after the answer ends the turn instead of running to the 60 s cap", () => {
  const r = run([[ROOM, 800], ...speech(3000), [20, 60_000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 800 + 3000 + 4000);
});

for (const [level, silenceMs] of [["A1", 2500], ["B1", 1800]]) {
  test(`${level}: a long "uhhh" in the middle of a sentence keeps the turn open`, () => {
    // A filled pause is as flat as a fan. With a 2 s window it ended the turn mid-sentence.
    const r = run([[ROOM, 800], ...speech(1500), [36, 2200], ...speech(2000), [ROOM, 5000]], { silenceMs });
    assert.equal(r.event, "end");
    assert.equal(r.atMs, 800 + 1500 + 2200 + 2000 + silenceMs);
  });

  test(`${level}: a long "uhhh" before the answer does not hide the answer`, () => {
    // With a 2 s window the "uhhh" became the floor and the answer was never heard (timeout).
    const r = run([[ROOM, 800], [36, 2200], ...speech(2500), [ROOM, 5000]], { silenceMs });
    assert.equal(r.event, "end");
    assert.equal(r.atMs, 800 + 2200 + 2500 + silenceMs);
  });
}

test("a flat sound as loud as the learner is not taken for noise, even past the window", () => {
  // Most likely the learner (a very long "sooo…"): the turn stays open. A fan this loud would keep
  // it open too, as before; the learner can tap to send.
  const r = run([[ROOM, 800], ...speech(2000), [40, 5000], ...speech(1500), [ROOM, 5000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 800 + 2000 + 5000 + 1500 + 1800);
});

test("speech keeps moving, so a long answer is never mistaken for steady noise", () => {
  const r = run([[ROOM, 800], ...speech(20_000), [ROOM, 4000]]);
  assert.equal(r.event, "end");
  assert.equal(r.atMs, 800 + 20_000 + 1800);
});
