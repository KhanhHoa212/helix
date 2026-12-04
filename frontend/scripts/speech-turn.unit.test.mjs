import assert from "node:assert/strict";
import test from "node:test";
import {
  FEATURE_COUNT,
  FEATURE_NAMES,
  GRID_BINS,
  GRID_HZ,
  createFeatureExtractor,
  toGrid,
} from "../src/features/student/ai-practice/hooks/speechFeatures.ts";
import { createSpeechModel } from "../src/features/student/ai-practice/hooks/speechModel.ts";
import { SPEECH_MODEL_WEIGHTS } from "../src/features/student/ai-practice/hooks/speechModelWeights.ts";
import { createSpeechTurnDetector } from "../src/features/student/ai-practice/hooks/speechTurnDetector.ts";

const FRAME = 32;
const idx = (name) => FEATURE_NAMES.indexOf(name);

/** A linear power spectrum on a `binHz` grid from a function of frequency. */
function spectrum(binHz, power) {
  const bins = 1024;
  return Float32Array.from({ length: bins }, (_, k) => power((k + 0.5) * binHz));
}
/** Harmonics every `f0` Hz with a falling slope, like a voiced sound. */
const voiceLike = (f0) => (f) => {
  const nearest = Math.round(f / f0) * f0;
  const near = Math.abs(f - nearest) < 12 ? 1 : 1e-4;
  return (near * 1e-6) / (1 + f / 800);
};
/** A fan: rumble and hum, nothing above a few hundred hertz. */
const fanLike = (f) => (f < 600 ? 1e-6 * (f < 250 ? 4 : 1) : 1e-10);
const flat = () => 1e-9;

function featuresOf(power, binHz = 48000 / 2048) {
  const ext = createFeatureExtractor();
  const grid = new Float32Array(GRID_BINS);
  let out;
  for (let i = 0; i < 5; i++) out = Float32Array.from(ext.push(toGrid(spectrum(binHz, power), binHz, grid)));
  return out;
}

test("the grid does not depend on the sample rate", () => {
  const a = toGrid(spectrum(48000 / 2048, () => 1), 48000 / 2048);
  const b = toGrid(spectrum(44100 / 2048, () => 1), 44100 / 2048);
  assert.equal(a.length, GRID_BINS);
  for (let j = 0; j < 300; j++) assert.ok(Math.abs(a[j] - b[j]) < 1e-6, `bin ${j}`);
  assert.equal(GRID_HZ * GRID_BINS, 8000);
});

test("a fan has its energy low, a voice in the speech band", () => {
  const fan = featuresOf(fanLike);
  const voice = featuresOf(voiceLike(150));
  assert.ok(fan[idx("lowToSpeechDb")] > voice[idx("lowToSpeechDb")] + 10);
  assert.ok(voice[idx("speechShareDb")] > fan[idx("speechShareDb")]);
});

test("a voice has the comb of harmonics that noise lacks", () => {
  const voice = featuresOf(voiceLike(150));
  const noise = featuresOf(flat);
  assert.ok(voice[idx("harmonicity")] > noise[idx("harmonicity")] + 0.2);
  assert.ok(voice[idx("flatnessDb")] < noise[idx("flatnessDb")] - 5);
});

test("a sound that appears stands out from the room it appeared in", () => {
  const ext = createFeatureExtractor();
  const grid = new Float32Array(GRID_BINS);
  const binHz = 48000 / 2048;
  let last;
  for (let i = 0; i < 40; i++) last = ext.push(toGrid(spectrum(binHz, flat), binHz, grid));
  assert.ok(Math.abs(last[idx("aboveFloorDb")]) < 1);
  for (let i = 0; i < 20; i++) last = ext.push(toGrid(spectrum(binHz, (f) => 100 * flat(f)), binHz, grid));
  assert.ok(last[idx("aboveFloorDb")] > 15);
});

test("the shipped model fits the features and answers with a probability", () => {
  assert.equal(SPEECH_MODEL_WEIGHTS.mean.length, FEATURE_COUNT);
  assert.equal(SPEECH_MODEL_WEIGHTS.std.length, FEATURE_COUNT);
  assert.equal(SPEECH_MODEL_WEIGHTS.w1[0].length, FEATURE_COUNT);
  const model = createSpeechModel(SPEECH_MODEL_WEIGHTS);
  for (const power of [voiceLike(150), fanLike, flat]) {
    const p = model.probability(featuresOf(power));
    assert.ok(Number.isFinite(p) && p >= 0 && p <= 1);
  }
});

test("the model is a small network that computes what its weights say", () => {
  const model = createSpeechModel({ mean: [0, 0], std: [1, 1], w1: [[1, 0], [0, 1]], b1: [0, 0], w2: [2, -2], b2: 0 });
  assert.equal(model.probability([0, 0]), 0.5);
  assert.ok(model.probability([3, 0]) > 0.99);
  assert.ok(model.probability([0, 3]) < 0.01);
});

// ---------------------------------------------------------------- turn detector

/** Feeds a constant probability and level for `ms`; returns the events that fired. */
function feed(det, p, levelDb, ms) {
  const events = [];
  for (let t = 0; t < ms; t += FRAME) {
    const e = det.push(p, levelDb, FRAME);
    if (e) events.push(e);
  }
  return events;
}
const make = (extra = {}) => createSpeechTurnDetector({ silenceMs: 1500, noSpeechTimeoutMs: 5000, ...extra });

test("nothing happens while the first frames warm the detector up", () => {
  const det = make();
  assert.deepEqual(feed(det, 1, -30, 160), []);
  assert.equal(det.phase, "calibrating");
});

test("a spoken answer is sent once the learner has been quiet for the wait", () => {
  const det = make();
  feed(det, 0, -60, 600);
  assert.deepEqual(feed(det, 1, -30, 2000), ["speech-start"]);
  assert.deepEqual(feed(det, 0, -60, 1400), []);
  assert.equal(det.phase, "finishing");
  const events = feed(det, 0, -60, 200);
  assert.equal(events[0], "end");
  assert.equal(det.verified, true);
});

test("a pause shorter than the wait keeps the turn open", () => {
  const det = make();
  feed(det, 0, -60, 600);
  feed(det, 1, -30, 1500);
  feed(det, 0, -60, 1000);
  assert.deepEqual(feed(det, 1, -30, 500), []);
  assert.equal(det.phase, "speaking");
  assert.equal(det.silenceProgress, 0);
});

test("a short burst of sound is not speech, and a longer one that is too short to answer is not sent", () => {
  const blip = make();
  feed(blip, 0, -60, 600);
  assert.deepEqual(feed(blip, 1, -30, 128), []);
  feed(blip, 0, -60, 600);
  assert.equal(blip.phase, "waiting");

  const cough = make();
  feed(cough, 0, -60, 600);
  assert.deepEqual(feed(cough, 1, -30, 400), ["speech-start"]);
  const events = feed(cough, 0, -60, 1700);
  assert.equal(events[0], "end");
  assert.equal(cough.verified, false, "400 ms of voice is a cough, not an answer");
});

test("a turn that is mostly silence with a few blips of voice is not verified", () => {
  const det = make();
  feed(det, 0, -60, 600);
  feed(det, 1, -30, 700);
  for (let i = 0; i < 6; i++) {
    feed(det, 0, -60, 1000); // shorter than the wait, so the turn stays open
    feed(det, 1, -30, 160);
  }
  const events = feed(det, 0, -60, 1700);
  assert.equal(events[0], "end");
  assert.ok(det.voicedMs >= 600, "enough voice in total");
  assert.equal(det.verified, false, "but too small a share of the time the turn was open");
});

test("a voice far quieter than the learner's usual level does not count as the learner", () => {
  const det = make({ referenceDb: -30, gateDb: 12 });
  feed(det, 0, -60, 600);
  assert.deepEqual(feed(det, 1, -55, 3000), [], "background talk at -55 dB never starts a turn");
  assert.deepEqual(feed(det, 1, -35, 800), ["speech-start"]);
});

test("without earlier turns, the louder voice of this turn decides what is background", () => {
  const det = make({ gateDb: 12 });
  feed(det, 0, -60, 600);
  assert.deepEqual(feed(det, 1, -30, 1500), ["speech-start"]);
  // The learner stops; the TV (30 dB quieter, still a voice) goes on.
  const events = feed(det, 1, -60, 2200);
  assert.equal(events[0], "end", "a quieter voice does not hold the turn open");
  assert.equal(det.verified, true);
});

test("the turn's level is how loud its voice gets, so a later turn can be compared with it", () => {
  const det = make();
  feed(det, 0, -60, 600);
  feed(det, 1, -40, 1000);
  feed(det, 1, -30, 1000);
  assert.ok(det.turnLevelDb > -41 && det.turnLevelDb <= -30);
});

test("listening gives up when nobody speaks", () => {
  const det = make({ noSpeechTimeoutMs: 3000 });
  const events = feed(det, 0, -60, 3600);
  assert.equal(events[0], "timeout");
});
