import { useCallback, useEffect, useId, useRef, useState } from "react";
import { expressionFor, pitchParam, shiftRate } from "../utils/expression";
import * as speechPlayer from "@/shared/audio/speechPlayer";
import { useSpeechPlayerState } from "./useSpeechPlayerState";

interface SpeakOptions {
  voiceName?: string;
  rate?: string;
  cefrLevel?: string;
  isElementary?: boolean;
  speedMultiplier?: number;
  /** The partner's own reply: its voice gets a little expression. Hints and single words stay neutral. */
  expressive?: boolean;
}

export function getSpeedByCefrLevel(
  cefrLevel?: string,
  isElementary?: boolean,
): {
  neuralRate: string;
  browserRate: number;
} {
  const level = cefrLevel?.toUpperCase();
  switch (level) {
    case "A1":
      return { neuralRate: "-12%", browserRate: 0.82 }; // Clear, beginner pace
    case "A2":
      return { neuralRate: "-6%", browserRate: 0.9 }; // Moderate-slow pace
    case "B1":
      return { neuralRate: "+0%", browserRate: 1.0 }; // Standard conversational pace
    case "B2":
      return { neuralRate: "+2%", browserRate: 1.05 }; // Fluent native pace
    default:
      return isElementary
        ? { neuralRate: "-8%", browserRate: 0.88 }
        : { neuralRate: "+0%", browserRate: 1.0 };
  }
}

const STORAGE_KEY = "helix-ai-auto-speech";
const SPEED_STORAGE_KEY = "helix-ai-speaking-speed";

/**
 * Said only when a reply is slow, so a long wait isn't dead silence. They are "please wait"
 * phrases, not reactions: the reply itself opens with a reaction ("Oh, nice!"), and a filler
 * like "Oh, I see." right before it sounded repeated. Spoken with the persona's own neural
 * voice and cached by the voice service; never routed through the robotic browser fallback.
 */
export const FILLER_PHRASES = [
  "Just a moment...",
  "One second...",
  "Let me think...",
] as const;

/**
 * The neural voice: Edge TTS in pronunciation-service, reached through the backend (`/api/tts`) so it
 * works on the deployed origin too. When it fails, the browser's own speechSynthesis voice speaks.
 */
function ttsUrl(text: string, voice: string, rate: string, pitch?: string | null): string {
  return `/api/tts/synthesize?text=${encodeURIComponent(
    text,
  )}&voice=${encodeURIComponent(voice)}&rate=${encodeURIComponent(rate)}${pitch ? `&pitch=${encodeURIComponent(pitch)}` : ""}`;
}

/** A reply whose neural audio has not started by then is spoken by the browser instead. */
const NEURAL_START_TIMEOUT_MS = 8000;
/** After a neural failure, speak with the browser voice for this long before trying again. */
const NEURAL_RETRY_AFTER_MS = 60_000;

// Shared by every useAiSpeech() so one failure is not paid again by each sentence or component.
let neuralDownUntil = 0;
// The last filler said, so the same phrase is not repeated back to back.
let lastFillerText: string | null = null;

function neuralAvailable(): boolean {
  return Date.now() >= neuralDownUntil;
}

function markNeuralDown() {
  neuralDownUntil = Date.now() + NEURAL_RETRY_AFTER_MS;
}

function resolveVoice(options: SpeakOptions) {
  const { neuralRate, browserRate } = getSpeedByCefrLevel(
    options.cefrLevel,
    options.isElementary,
  );

  const speed = options.speedMultiplier ?? 1.0;
  let effectiveRate = options.rate || neuralRate;
  if (speed === 0.8) {
    effectiveRate = "-18%";
  } else if (speed === 1.2) {
    effectiveRate = "+12%";
  }

  // Keep any rate override (e.g. "-25%" -> 0.75) in the Web Speech fallback.
  const rateMatch = /^([+-]?\d+(?:\.\d+)?)%$/.exec(effectiveRate.trim());
  const pctDelta = rateMatch ? Number(rateMatch[1]) : Number.NaN;
  const resolvedBrowserRate = Number.isFinite(pctDelta)
    ? Math.min(1.5, Math.max(0.55, Number((1 + pctDelta / 100).toFixed(2))))
    : browserRate * speed;

  return {
    // Standard voices only: the Multilingual ones were 2-5× slower to the first audio (see
    // pronunciation-service tts_service.CURATED_VOICES).
    voice: options.voiceName || "en-US-AvaNeural",
    rate: effectiveRate,
    browserRate: resolvedBrowserRate,
  };
}

export function useAiSpeech() {
  // Who this hook's sounds belong to. The player is shared by the whole app: this id is how a
  // component sees (and stops) only its own voice.
  const owner = useId();
  const player = useSpeechPlayerState();
  const isPlaying = player.owner === owner && player.phase !== "idle";
  const currentText = isPlaying ? player.label : null;
  const blockedText =
    player.blocked?.owner === owner ? player.blocked.text : null;

  const [autoSpeechEnabled, setAutoSpeechEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved !== null ? saved === "true" : true;
  });

  const [playbackSpeed, setPlaybackSpeedState] = useState<number>(() => {
    if (typeof window === "undefined") return 1.0;
    try {
      const saved = sessionStorage.getItem(SPEED_STORAGE_KEY);
      const val = saved ? parseFloat(saved) : 1.0;
      return val === 0.8 || val === 1.2 ? val : 1.0;
    } catch {
      return 1.0;
    }
  });

  const setPlaybackSpeed = useCallback((speed: number) => {
    const valid = speed === 0.8 || speed === 1.2 ? speed : 1.0;
    setPlaybackSpeedState(valid);
    try {
      sessionStorage.setItem(SPEED_STORAGE_KEY, String(valid));
    } catch {
      // private browsing / storage error
    }
  }, []);

  const warmedVoicesRef = useRef<Set<string>>(new Set());

  useEffect(() => speechPlayer.warmBrowserVoices(), []);

  const toggleAutoSpeech = useCallback(() => {
    setAutoSpeechEnabled((prev) => {
      const next = !prev;
      sessionStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  /** Silences what this hook started; a voice that belongs to something else plays on. */
  const stop = useCallback(() => speechPlayer.stopIfOwner(owner), [owner]);

  const stopFiller = useCallback(
    () => speechPlayer.stopFiller(owner),
    [owner],
  );

  // Whatever this hook was saying ends with the component.
  useEffect(() => stop, [stop]);

  const speak = useCallback(
    (text: string, options: SpeakOptions = {}) => {
      const clean = text.trim();
      if (!clean) return;

      const effectiveOptions: SpeakOptions = {
        speedMultiplier: options.speedMultiplier ?? playbackSpeed,
        ...options,
      };

      const { voice, rate: baseRate, browserRate } = resolveVoice(effectiveOptions);
      // A little expression on the partner's replies (never when the learner chose a slower or faster speed).
      const expression = effectiveOptions.expressive ? expressionFor(clean) : null;
      const rate = expression && effectiveOptions.speedMultiplier === 1 ? shiftRate(baseRate, expression.ratePoints) : baseRate;
      const pitch = expression ? pitchParam(expression.pitchHz) : null;

      // For single words or short phrases, a rate between 0.82 and 0.9 delivers crystal clear articulation.
      const isSingleWord = !clean.includes(" ");
      const spokenBrowserRate = isSingleWord
        ? Math.min(0.9, Math.max(0.82, browserRate * 0.9))
        : browserRate;

      // The neural voice failed a moment ago: don't make every sentence wait for it to fail again.
      speechPlayer.speak({
        owner,
        text: clean,
        url: neuralAvailable() ? ttsUrl(clean, voice, rate, pitch) : undefined,
        browserRate: spokenBrowserRate,
        startTimeoutMs: NEURAL_START_TIMEOUT_MS,
        onAudioFailed: markNeuralDown,
      });
    },
    [owner, playbackSpeed],
  );

  /** Pre-synthesizes the filler phrases for a voice so they play instantly later. */
  const warmFillers = useCallback((options: SpeakOptions = {}, phrases: readonly string[] = FILLER_PHRASES) => {
    const { voice, rate } = resolveVoice(options);
    const key = `${voice}|${rate}|${phrases[0]}`;
    if (warmedVoicesRef.current.has(key) || !neuralAvailable()) return;
    warmedVoicesRef.current.add(key);

    fetch("/api/tts/warmup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: phrases.map((text) => ({ text, voice, rate })),
      }),
    })
      .then((response) => {
        if (!response.ok) {
          // 503 = the voice service is down: the first reply goes straight to the browser voice.
          if (response.status >= 500) markNeuralDown();
          throw new Error(`TTS warmup failed: ${response.status}`);
        }
        // Pull the files into the browser cache too (the endpoint sends long-lived cache headers).
        phrases.forEach((text) => {
          fetch(ttsUrl(text, voice, rate)).catch(() => {});
        });
      })
      .catch(() => {
        warmedVoicesRef.current.delete(key);
      });
  }, []);

  /**
   * Plays one short thinking sound ("Hmm, okay.") without touching `isPlaying`, so the call
   * keeps showing "thinking". Any real speech (`speak` / `stop`) cuts it off.
   */
  const playFiller = useCallback(
    (options: SpeakOptions = {}, phrases: readonly string[] = FILLER_PHRASES) => {
      stopFiller();
      // Fillers are neural-only (see FILLER_PHRASES): while the voice is down, the wait stays quiet.
      if (!neuralAvailable()) return;
      const { voice, rate } = resolveVoice(options);
      const others = phrases.filter((p) => p !== lastFillerText);
      const choices = others.length ? others : phrases;
      const text = choices[Math.floor(Math.random() * choices.length)];
      lastFillerText = text;

      speechPlayer.playFiller({
        owner,
        url: ttsUrl(text, voice, rate),
        volume: 0.9,
      });
    },
    [owner, stopFiller],
  );

  return {
    isPlaying,
    currentText,
    /** A line the browser would not start by itself: offer a tap to hear it. */
    blockedText,
    autoSpeechEnabled,
    playbackSpeed,
    setPlaybackSpeed,
    speak,
    stop,
    toggleAutoSpeech,
    warmFillers,
    playFiller,
    stopFiller,
  };
}
