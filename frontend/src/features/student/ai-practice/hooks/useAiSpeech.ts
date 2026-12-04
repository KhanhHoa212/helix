import { useCallback, useEffect, useRef, useState } from "react";
import { expressionFor, pitchParam, shiftRate } from "../utils/expression";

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

  for (const pat of patterns) {
    const match = voices.find(
      (v) => v.lang.startsWith("en") && pat.test(v.name),
    );
    if (match) return match;
  }

  // Prefer non-David en-US voices (David Desktop is raspy and swallows consonant endings)
  const nonDavidEnUs = voices.find(
    (v) => (v.lang === "en-US" || v.lang === "en_US") && !/david/i.test(v.name),
  );
  if (nonDavidEnUs) return nonDavidEnUs;

  return (
    voices.find((v) => v.lang.startsWith("en-US") || v.lang === "en_US") ||
    voices.find((v) => v.lang.startsWith("en"))
  );
}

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
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentText, setCurrentText] = useState<string | null>(null);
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

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const fillerAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastFillerRef = useRef<string | null>(null);
  const warmedVoicesRef = useRef<Set<string>>(new Set());
  const stoppedRef = useRef<boolean>(false);
  const generationRef = useRef<number>(0);

  // Eagerly preload voices in browser
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      const onVoices = () => {
        window.speechSynthesis.getVoices();
      };
      window.speechSynthesis.addEventListener("voiceschanged", onVoices);
      return () => {
        window.speechSynthesis.removeEventListener("voiceschanged", onVoices);
      };
    }
  }, []);

  const stopFiller = useCallback(() => {
    if (fillerAudioRef.current) {
      try {
        fillerAudioRef.current.pause();
        fillerAudioRef.current.src = "";
      } catch {
        // Ignore filler stop errors
      }
      fillerAudioRef.current = null;
    }
  }, []);

  const toggleAutoSpeech = useCallback(() => {
    setAutoSpeechEnabled((prev) => {
      const next = !prev;
      sessionStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    generationRef.current += 1;
    stopFiller();
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.src = "";
      } catch {
        // Ignore playback pause errors
      }
      activeAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis cancellation errors
      }
    }
    setIsPlaying(false);
    setCurrentText(null);
  }, [stopFiller]);

  // Cleanup on unmount
  useEffect(() => {
    // Chrome loads its voice list lazily; ask now so a fallback can pick a natural voice at once.
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      stoppedRef.current = true;
      generationRef.current += 1;
      stopFiller();
      if (activeAudioRef.current) {
        try {
          activeAudioRef.current.pause();
          activeAudioRef.current.src = "";
        } catch {
          // Ignore cleanup errors
        }
        activeAudioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore speech synthesis errors
        }
      }
    };
  }, [stopFiller]);

  // Browser SpeechSynthesis fallback if Neural service is offline
  const fallbackSpeak = useCallback(
    (text: string, browserRate = 1.0, currentGen?: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setIsPlaying(false);
        setCurrentText(null);
        return;
      }

      if (
        stoppedRef.current ||
        (currentGen !== undefined && currentGen !== generationRef.current)
      ) {
        setIsPlaying(false);
        setCurrentText(null);
        return;
      }

      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      // For single words or short phrases, a rate between 0.86 and 0.92 delivers crystal clear articulation
      const isSingleWord = !text.includes(" ");
      utterance.rate = isSingleWord
        ? Math.min(0.9, Math.max(0.82, browserRate * 0.9))
        : browserRate;
      utterance.pitch = 1.02;
      utterance.volume = 1.0;

      // Pick the crystal-clear voice (Google US English, Jenny, Zira, Samantha, etc.)
      const voices = window.speechSynthesis.getVoices();
      const enVoice = selectBestEnVoice(voices);
      if (enVoice) {
        utterance.voice = enVoice;
      }

      utterance.onstart = () => {
        if (
          stoppedRef.current ||
          (currentGen !== undefined && currentGen !== generationRef.current)
        ) {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore cancel errors
          }
          return;
        }
        setIsPlaying(true);
        setCurrentText(text);
      };
      utterance.onend = () => {
        setIsPlaying(false);
        setCurrentText(null);
      };
      utterance.onerror = () => {
        setIsPlaying(false);
        setCurrentText(null);
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsPlaying(false);
        setCurrentText(null);
      }
    },
    [],
  );

  const speak = useCallback(
    (text: string, options: SpeakOptions = {}) => {
      const clean = text.trim();
      if (!clean) return;

      // Let a filler that is still playing finish its last word instead of cutting it off.
      const filler = fillerAudioRef.current;
      const fillerPlaying = filler !== null && !filler.paused && !filler.ended;
      if (!fillerPlaying) stop();

      const effectiveOptions: SpeakOptions = {
        speedMultiplier: options.speedMultiplier ?? playbackSpeed,
        ...options,
      };

      const { voice, rate: baseRate, browserRate } = resolveVoice(effectiveOptions);
      // A little expression on the partner's replies (never when the learner chose a slower or faster speed).
      const expression = effectiveOptions.expressive ? expressionFor(clean) : null;
      const rate = expression && effectiveOptions.speedMultiplier === 1 ? shiftRate(baseRate, expression.ratePoints) : baseRate;
      const pitch = expression ? pitchParam(expression.pitchHz) : null;

      // The neural voice failed a moment ago: don't make every sentence wait for it to fail again.
      // A newer speak() or stop() invalidates earlier audio and fallback callbacks (generation check).
      const beginSpeech = () => {
        stoppedRef.current = false;
        generationRef.current += 1;
        return generationRef.current;
      };

      if (!neuralAvailable()) {
        if (fillerPlaying) stop();
        fallbackSpeak(clean, browserRate, beginSpeech());
        return;
      }

      const currentGen = beginSpeech();

      const audio = new Audio(ttsUrl(clean, voice, rate, pitch));
      activeAudioRef.current = audio;
      setIsPlaying(true);
      setCurrentText(clean);
      let startTimer: ReturnType<typeof setTimeout> | undefined;

      /** Neural audio failed or stalled: speak the sentence with the browser voice instead. */
      const switchToBrowserVoice = (serviceFailed: boolean) => {
        clearTimeout(startTimer);
        // A newer speak() or stop() since then wins.
        if (activeAudioRef.current !== audio) return;
        activeAudioRef.current = null;
        audio.onerror = null;
        audio.pause();
        if (serviceFailed) markNeuralDown();
        fallbackSpeak(clean, browserRate, currentGen);
      };

      audio.onplaying = () => clearTimeout(startTimer);

      audio.onended = () => {
        clearTimeout(startTimer);
        if (activeAudioRef.current !== audio) return;
        setIsPlaying(false);
        setCurrentText(null);
        activeAudioRef.current = null;
      };

      // 503/502 from the backend, a broken stream or an unplayable response.
      audio.onerror = () => switchToBrowserVoice(true);

      const start = () => {
        // A newer speak() or stop() since then wins.
        if (activeAudioRef.current !== audio) return;
        startTimer = setTimeout(
          () => switchToBrowserVoice(true),
          NEURAL_START_TIMEOUT_MS,
        );
        audio.play().catch((error: unknown) => {
          // Autoplay was refused: the service is fine, only this play() was blocked.
          const blocked =
            error instanceof DOMException && error.name === "NotAllowedError";
          // AbortError = stop() paused it on purpose; switchToBrowserVoice ignores a stopped audio.
          switchToBrowserVoice(!blocked);
        });
      };

      if (fillerPlaying) {
        filler.onended = () => {
          if (fillerAudioRef.current === filler) fillerAudioRef.current = null;
          start();
        };
      } else {
        start();
      }
    },
    [fallbackSpeak, stop, playbackSpeed],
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
      const others = phrases.filter((p) => p !== lastFillerRef.current);
      const choices = others.length ? others : phrases;
      const text = choices[Math.floor(Math.random() * choices.length)];
      lastFillerRef.current = text;

      const audio = new Audio(ttsUrl(text, voice, rate));
      audio.volume = 0.9;
      fillerAudioRef.current = audio;
      audio.onended = () => {
        if (fillerAudioRef.current === audio) fillerAudioRef.current = null;
      };
      audio.play().catch(() => {
        if (fillerAudioRef.current === audio) fillerAudioRef.current = null;
      });
    },
    [stopFiller],
  );

  return {
    isPlaying,
    currentText,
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
