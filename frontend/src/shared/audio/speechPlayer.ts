/**
 * The one voice of the app. Everything that talks to the learner (the partner's replies, hints, a
 * replayed recording, a vocabulary word) plays through this player, so two of them can never be
 * heard at once: starting one ends whatever played before it, wherever it came from.
 *
 * It owns the only audio element and the browser's speech synthesis. A single `generation` number
 * tells every callback (ended, error, timer, utterance events) whether it still belongs to the
 * current playback: a callback of an older playback is ignored, so a late event can never reset the
 * state of a newer one.
 *
 * Plain module, no React: components read it through `useSpeechPlayerState`.
 */

export type SpeechPhase = "idle" | "loading" | "playing";

export interface SpeechState {
  phase: SpeechPhase;
  /** Who asked for what is playing (loading counts: the voice is on its way). */
  owner: string | null;
  /** What plays: the audio url, or the text for the browser voice. */
  source: string | null;
  /** What the learner reads while it plays (the subtitle). */
  label: string | null;
  /** A line whose audio the browser refused to start on its own; it needs a tap. */
  blocked: { owner: string; text: string } | null;
}

export interface SpeakRequest {
  owner: string;
  /** Audio to play: the neural voice, a recording. */
  url?: string;
  /** Said by the browser's own voice when there is no `url` or the audio fails; also what a block reports. */
  text?: string;
  /** Speaking rate of the browser voice (1 = normal). */
  browserRate?: number;
  /** The subtitle shown while it plays; defaults to `text`. */
  label?: string | null;
  /** The audio has not started after this long: it counts as failed. */
  startTimeoutMs?: number;
  /** The audio failed or stalled (not when the browser only refused to autoplay it). */
  onAudioFailed?: () => void;
}

export interface FillerRequest {
  owner: string;
  url: string;
  volume?: number;
}

const IDLE: SpeechState = {
  phase: "idle",
  owner: null,
  source: null,
  label: null,
  blocked: null,
};

let state: SpeechState = IDLE;
const listeners = new Set<() => void>();

let generation = 0;
let startTimer: ReturnType<typeof setTimeout> | undefined;

let voiceElement: HTMLAudioElement | null = null;
let fillerElement: HTMLAudioElement | null = null;
let fillerOwner: string | null = null;
let fillerToken = 0;

/* --- State, for subscribers ------------------------------------------------------------- */

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getState(): SpeechState {
  return state;
}

function setState(next: SpeechState) {
  if (
    next.phase === state.phase &&
    next.owner === state.owner &&
    next.source === state.source &&
    next.label === state.label &&
    next.blocked === state.blocked
  ) {
    return;
  }
  state = next;
  listeners.forEach((listener) => listener());
}

/* --- Browser voice ---------------------------------------------------------------------- */

function hasBrowserVoice(): boolean {
  return typeof speechSynthesis !== "undefined";
}

function selectBestEnVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | undefined {
  if (!voices || voices.length === 0) return undefined;

  const patterns = [
    /google\s*us\s*english/i,
    /jenny\s*online/i,
    /aria\s*online/i,
    /zira/i,
    /samantha/i,
    /google.*en/i,
    /natural.*en/i,
    /online.*en/i,
  ];

  for (const pattern of patterns) {
    const match = voices.find(
      (voice) => voice.lang.startsWith("en") && pattern.test(voice.name),
    );
    if (match) return match;
  }

  // Prefer non-David en-US voices (David Desktop is raspy and swallows consonant endings)
  const nonDavidEnUs = voices.find(
    (voice) =>
      (voice.lang === "en-US" || voice.lang === "en_US") &&
      !/david/i.test(voice.name),
  );
  if (nonDavidEnUs) return nonDavidEnUs;

  return (
    voices.find(
      (voice) => voice.lang.startsWith("en-US") || voice.lang === "en_US",
    ) || voices.find((voice) => voice.lang.startsWith("en"))
  );
}

/** Chrome loads its voice list lazily: ask early so a fallback can pick a natural voice at once. */
export function warmBrowserVoices(): (() => void) | undefined {
  if (!hasBrowserVoice()) return undefined;
  speechSynthesis.getVoices();
  const onVoices = () => {
    speechSynthesis.getVoices();
  };
  speechSynthesis.addEventListener("voiceschanged", onVoices);
  return () => speechSynthesis.removeEventListener("voiceschanged", onVoices);
}

/* --- Teardown --------------------------------------------------------------------------- */

function release(element: HTMLAudioElement) {
  element.onplaying = null;
  element.onended = null;
  element.onerror = null;
  try {
    element.pause();
    element.removeAttribute("src");
    element.load();
  } catch {
    // Nothing left to stop.
  }
}

/** Ends whatever the voice was doing and invalidates every callback it left behind. */
function stopVoice() {
  generation += 1;
  clearTimeout(startTimer);
  if (voiceElement) release(voiceElement);
  if (hasBrowserVoice()) {
    try {
      speechSynthesis.cancel();
    } catch {
      // Ignore speech synthesis errors.
    }
  }
}

function stopFillerAudio() {
  fillerToken += 1;
  fillerOwner = null;
  if (fillerElement) release(fillerElement);
}

function isFillerPlaying(): boolean {
  return (
    fillerOwner !== null &&
    fillerElement !== null &&
    !fillerElement.paused &&
    !fillerElement.ended
  );
}

/* --- Playback --------------------------------------------------------------------------- */

/** The playback of `gen` is over; a newer playback is left alone. */
function settle(gen: number) {
  if (gen !== generation) return;
  clearTimeout(startTimer);
  setState(IDLE);
}

/** The browser would not start this line by itself: keep it so the learner can tap to hear it. */
function block(gen: number, request: SpeakRequest) {
  if (gen !== generation) return;
  clearTimeout(startTimer);
  setState({
    ...IDLE,
    blocked: request.text
      ? { owner: request.owner, text: request.text }
      : null,
  });
}

function speakWithBrowser(gen: number, request: SpeakRequest) {
  if (gen !== generation) return;
  if (!request.text || !hasBrowserVoice()) {
    settle(gen);
    return;
  }

  try {
    speechSynthesis.cancel();
  } catch {
    // Ignore cancel errors.
  }

  const utterance = new SpeechSynthesisUtterance(request.text);
  utterance.lang = "en-US";
  utterance.rate = request.browserRate ?? 1;
  utterance.pitch = 1.02;
  utterance.volume = 1;
  const voice = selectBestEnVoice(speechSynthesis.getVoices());
  if (voice) utterance.voice = voice;

  utterance.onstart = () => {
    if (gen !== generation) return;
    setState({ ...state, phase: "playing" });
  };
  utterance.onend = () => settle(gen);
  utterance.onerror = (event) => {
    if (event.error === "not-allowed") block(gen, request);
    else settle(gen);
  };

  try {
    speechSynthesis.speak(utterance);
  } catch {
    settle(gen);
  }
}

function playAudio(gen: number, request: SpeakRequest & { url: string }) {
  if (gen !== generation) return;
  const element = (voiceElement ??= new Audio());

  /** The audio failed or stalled: the browser voice takes over when there is text to say. */
  const failed = () => {
    if (gen !== generation) return;
    clearTimeout(startTimer);
    release(element);
    request.onAudioFailed?.();
    if (request.text) speakWithBrowser(gen, request);
    else settle(gen);
  };

  element.onplaying = () => {
    if (gen !== generation) return;
    clearTimeout(startTimer);
    setState({ ...state, phase: "playing" });
  };
  element.onended = () => settle(gen);
  element.onerror = failed;
  element.src = request.url;

  if (request.startTimeoutMs) {
    startTimer = setTimeout(failed, request.startTimeoutMs);
  }

  element.play().catch((error: unknown) => {
    // Stopped or replaced on purpose (the pause aborts the pending play): not a failure.
    if (gen !== generation) return;
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      release(element);
      block(gen, request);
    } else {
      failed();
    }
  });
}

/**
 * Plays a line now and ends whatever played before. A filler still saying its last word is allowed to
 * finish first when this line is audio; the line is `loading` meanwhile, so the call already shows
 * the partner as speaking.
 */
export function speak(request: SpeakRequest) {
  const url = request.url;
  const waitForFiller = url !== undefined && isFillerPlaying();

  stopVoice();
  if (!waitForFiller) stopFillerAudio();
  const gen = generation;

  setState({
    phase: "loading",
    owner: request.owner,
    source: url ?? request.text ?? null,
    label: request.label !== undefined ? request.label : (request.text ?? null),
    blocked: null,
  });

  const begin = () => {
    if (gen !== generation) return;
    if (url !== undefined) playAudio(gen, { ...request, url });
    else speakWithBrowser(gen, request);
  };

  if (waitForFiller && fillerElement) {
    const fillerDone = () => {
      stopFillerAudio();
      begin();
    };
    fillerElement.onended = fillerDone;
    fillerElement.onerror = fillerDone;
  } else {
    begin();
  }
}

/**
 * A short thinking sound ("Just a moment..."). It does not change the state, so the call keeps
 * showing "thinking"; any `speak` or `stop` cuts it off. Never over a voice already on its way.
 */
export function playFiller(request: FillerRequest) {
  stopFillerAudio();
  if (state.phase !== "idle") return;

  const element = (fillerElement ??= new Audio());
  const token = fillerToken;
  const done = () => {
    if (token === fillerToken) fillerOwner = null;
  };
  fillerOwner = request.owner;
  element.volume = request.volume ?? 1;
  element.onended = done;
  element.onerror = done;
  element.src = request.url;
  element.play().catch(done);
}

/** Stops the filler, but only when `owner` started it. */
export function stopFiller(owner: string) {
  if (fillerOwner === owner) stopFillerAudio();
}

/** Silences everything, whoever started it. */
export function stopAll() {
  stopVoice();
  stopFillerAudio();
  setState(IDLE);
}

/** Silences what `owner` started (its voice, its filler, a line it was keeping for a tap); others play on. */
export function stopIfOwner(owner: string) {
  if (state.owner === owner && state.phase !== "idle") {
    stopVoice();
    setState(IDLE);
  } else if (state.blocked?.owner === owner) {
    setState(IDLE);
  }
  stopFiller(owner);
}
