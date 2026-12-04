/**
 * The whole hands-free listening chain for one turn: microphone spectrum → voice features →
 * voice probability → turn-taking. The recorder feeds it spectra from an AnalyserNode and the
 * offline evaluation feeds it spectra computed from recorded clips, so both run this same code.
 */
import { GRID_BINS, createFeatureExtractor, toGrid } from "./speechFeatures";
import { createSpeechModel } from "./speechModel";
import { SPEECH_MODEL_WEIGHTS } from "./speechModelWeights";
import { createSpeechTurnDetector, type SpeechTurnConfig } from "./speechTurnDetector";

export function createSpeechPipeline(config: SpeechTurnConfig, weights = SPEECH_MODEL_WEIGHTS) {
  const extractor = createFeatureExtractor();
  const model = createSpeechModel(weights);
  const detector = createSpeechTurnDetector(config);
  const grid = new Float32Array(GRID_BINS);
  let lastProbability = 0;
  let lastLevelDb = -120;

  return {
    detector,
    get probability() {
      return lastProbability;
    },
    get levelDb() {
      return lastLevelDb;
    },
    /** One frame: a linear power spectrum with bins `binHz` wide, `dtMs` after the previous frame. */
    push(power: ArrayLike<number>, binHz: number, dtMs: number) {
      toGrid(power, binHz, grid);
      const features = extractor.push(grid);
      lastLevelDb = features[0];
      lastProbability = model.probability(features);
      return detector.push(lastProbability, lastLevelDb, dtMs);
    },
  };
}
