/**
 * The voice / not-voice model: a very small neural network (one hidden layer) over the frame
 * features of speechFeatures. It is trained by us on learner speech mixed with room noise, music,
 * keyboards, doors and other voices, and its weights are generated (see speechModelWeights.ts), so
 * the model ships as plain numbers with no runtime or download.
 */
export interface SpeechModelWeights {
  mean: number[];
  std: number[];
  w1: number[][];
  b1: number[];
  w2: number[];
  b2: number;
}

export function createSpeechModel(weights: SpeechModelWeights) {
  const hidden = weights.b1.length;
  const activations = new Float32Array(hidden);
  return {
    /** Probability (0–1) that the frame holds a voice. */
    probability(features: ArrayLike<number>): number {
      for (let h = 0; h < hidden; h++) {
        let sum = weights.b1[h];
        const row = weights.w1[h];
        for (let i = 0; i < row.length; i++) sum += row[i] * ((features[i] - weights.mean[i]) / weights.std[i]);
        activations[h] = sum > 0 ? sum : 0;
      }
      let z = weights.b2;
      for (let h = 0; h < hidden; h++) z += weights.w2[h] * activations[h];
      return 1 / (1 + Math.exp(-z));
    },
  };
}
