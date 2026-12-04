/**
 * Features that tell a voice from other sounds, computed from one spectrum frame of the microphone.
 *
 * The old detector looked at one number (the average level of every frequency), so a fan, music or
 * somebody else talking looked the same as the learner. These features look at how the sound is
 * built: where its energy sits, whether it is steady, whether it has the comb of harmonics a voice
 * has, and how much it stands out from the room over the last two seconds.
 *
 * Pure logic (no Web Audio): the input is a power spectrum, so the same code runs in the browser,
 * in the unit tests and in the offline evaluation.
 */

/** Spectra are first mapped onto this fixed grid, so the features do not depend on the sample rate. */
export const GRID_HZ = 25;
export const GRID_BINS = 320; // 0 to 8 kHz

export const FEATURE_NAMES = [
  "levelDb",
  "speechShareDb",
  "lowToSpeechDb",
  "highToSpeechDb",
  "flatnessDb",
  "centroidLog2",
  "tiltDb",
  "harmonicity",
  "flux",
  "levelStdDb",
  "aboveFloorDb",
] as const;

export const FEATURE_COUNT = FEATURE_NAMES.length;
export const LEVEL_FEATURE = 0;

const EPS = 1e-12;
/** About two seconds of frames at a 32 ms hop. */
const HISTORY_FRAMES = 64;
const STD_FRAMES = 16;

const bin = (hz: number) => Math.round(hz / GRID_HZ);
const LOW = [bin(50), bin(250)] as const;
const SPEECH = [bin(300), bin(3400)] as const;
const MID_LOW = [bin(300), bin(1000)] as const;
const MID_HIGH = [bin(1000), bin(3400)] as const;
const HIGH = [bin(4000), GRID_BINS] as const;
const TOTAL = [bin(50), GRID_BINS] as const;
const HARM_BAND = [bin(100), bin(1500)] as const;
const HARM_LAGS = [bin(100), bin(400)] as const;

const db10 = (x: number) => 10 * Math.log10(x + EPS);

/**
 * Maps a linear power spectrum (bin width `binHz`) onto the fixed 25 Hz grid, weighting each source
 * bin by how much of the grid cell it covers.
 */
export function toGrid(power: ArrayLike<number>, binHz: number, out: Float32Array = new Float32Array(GRID_BINS)): Float32Array {
  for (let j = 0; j < GRID_BINS; j++) {
    const lo = j * GRID_HZ;
    const hi = lo + GRID_HZ;
    const first = Math.floor(lo / binHz);
    const last = Math.min(power.length - 1, Math.ceil(hi / binHz) - 1);
    let sum = 0;
    let weight = 0;
    for (let k = first; k <= last; k++) {
      const overlap = Math.min(hi, (k + 1) * binHz) - Math.max(lo, k * binHz);
      if (overlap <= 0) continue;
      sum += overlap * power[k];
      weight += overlap;
    }
    out[j] = weight > 0 ? sum / weight : 0;
  }
  return out;
}

function bandEnergy(grid: Float32Array, [from, to]: readonly [number, number]): number {
  let sum = 0;
  for (let j = from; j < to; j++) sum += grid[j];
  return sum;
}

export function createFeatureExtractor() {
  const prevLog = new Float32Array(GRID_BINS);
  let hasPrev = false;
  const levels: number[] = [];
  const logSpec = new Float32Array(GRID_BINS);
  const features = new Float32Array(FEATURE_COUNT);

  return {
    /** Features of one frame (the returned array is reused: copy it to keep it). */
    push(grid: Float32Array): Float32Array {
      const speech = bandEnergy(grid, SPEECH);
      const total = bandEnergy(grid, TOTAL);
      const low = bandEnergy(grid, LOW);
      const high = bandEnergy(grid, HIGH);
      const midLow = bandEnergy(grid, MID_LOW);
      const midHigh = bandEnergy(grid, MID_HIGH);

      const levelDb = db10(speech);

      // Flatness and centroid of the speech band.
      let logSum = 0;
      let weighted = 0;
      for (let j = SPEECH[0]; j < SPEECH[1]; j++) {
        logSum += Math.log(grid[j] + EPS);
        weighted += (j + 0.5) * GRID_HZ * grid[j];
      }
      const bins = SPEECH[1] - SPEECH[0];
      const flatness = Math.exp(logSum / bins) / (speech / bins + EPS);
      const centroidHz = speech > EPS ? weighted / speech : 300;

      // Harmonicity: how well the log spectrum repeats at a voice's pitch spacing.
      for (let j = 0; j < GRID_BINS; j++) logSpec[j] = Math.log10(grid[j] + EPS);
      let mean = 0;
      for (let j = HARM_BAND[0]; j < HARM_BAND[1]; j++) mean += logSpec[j];
      mean /= HARM_BAND[1] - HARM_BAND[0];
      let zero = 0;
      for (let j = HARM_BAND[0]; j < HARM_BAND[1]; j++) zero += (logSpec[j] - mean) ** 2;
      let harmonicity = 0;
      if (zero > EPS) {
        for (let lag = HARM_LAGS[0]; lag <= HARM_LAGS[1]; lag++) {
          let r = 0;
          for (let j = HARM_BAND[0]; j + lag < HARM_BAND[1]; j++) r += (logSpec[j] - mean) * (logSpec[j + lag] - mean);
          harmonicity = Math.max(harmonicity, r / zero);
        }
      }

      // Spectral flux over the speech band (change since the previous frame, in dB).
      let flux = 0;
      if (hasPrev) {
        for (let j = SPEECH[0]; j < SPEECH[1]; j++) flux += Math.abs(10 * (logSpec[j] - prevLog[j]));
        flux /= bins;
      }
      prevLog.set(logSpec);
      hasPrev = true;

      // Temporal behaviour: how much the level moves, and how far it stands above the room.
      levels.push(levelDb);
      if (levels.length > HISTORY_FRAMES) levels.shift();
      const recent = levels.slice(-STD_FRAMES);
      const recentMean = recent.reduce((a, b) => a + b, 0) / recent.length;
      const levelStd = Math.sqrt(recent.reduce((a, b) => a + (b - recentMean) ** 2, 0) / recent.length);
      const sorted = [...levels].sort((a, b) => a - b);
      const floorDb = sorted[Math.floor(sorted.length * 0.2)];

      features[0] = levelDb;
      features[1] = db10(speech / (total + EPS));
      features[2] = db10(low / (speech + EPS));
      features[3] = db10(high / (speech + EPS));
      features[4] = db10(flatness);
      features[5] = Math.log2(centroidHz);
      features[6] = db10(midHigh / (midLow + EPS));
      features[7] = harmonicity;
      features[8] = flux;
      features[9] = levelStd;
      features[10] = levelDb - floorDb;
      return features;
    },
    reset() {
      hasPrev = false;
      levels.length = 0;
    },
  };
}
