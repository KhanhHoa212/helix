import { useCallback, useEffect, useRef, useState } from "react";

interface SpeakOptions {
  voiceName?: string;
  rate?: string;
  cefrLevel?: string;
  isElementary?: boolean;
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

function ttsUrl(text: string, voice: string, rate: string): string {
  return `/ai-voice/api/v1/tts/synthesize?text=${encodeURIComponent(
    text,
  )}&voice=${encodeURIComponent(voice)}&rate=${encodeURIComponent(rate)}`;
}

function resolveVoice(options: SpeakOptions) {
  const { neuralRate, browserRate } = getSpeedByCefrLevel(
    options.cefrLevel,
    options.isElementary,
  );
  const voice = options.voiceName || "en-US-AvaMultilingualNeural";
  const rate = options.rate || neuralRate;

  // Preserve caller speed overrides (e.g. "-25%" -> 0.75) in Web Speech fallback.
  const rateMatch = /^([+-]?\d+(?:\.\d+)?)%$/.exec(rate.trim());
  const pctDelta = rateMatch ? Number(rateMatch[1]) : Number.NaN;
  const resolvedBrowserRate = Number.isFinite(pctDelta)
    ? Math.min(1.5, Math.max(0.55, Number((1 + pctDelta / 100).toFixed(2))))
    : browserRate;

  return {
    voice,
    rate,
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
  }, []);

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

      stoppedRef.current = false;
      generationRef.current += 1;
      const currentGen = generationRef.current;

      const { voice, rate, browserRate } = resolveVoice(options);

      const aiVoiceEnabled = import.meta.env.VITE_ENABLE_AI_VOICE === "true";

      let edgeTtsOffline = false;
      try {
        edgeTtsOffline =
          typeof window !== "undefined" &&
          window.sessionStorage.getItem("helix_edge_tts_offline") === "1";
      } catch {
        edgeTtsOffline = false;
      }

      if (!aiVoiceEnabled || edgeTtsOffline) {
        fallbackSpeak(clean, browserRate, currentGen);
        return;
      }

      const markEdgeTtsOffline = () => {
        try {
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("helix_edge_tts_offline", "1");
          }
        } catch {
          // Ignore storage unavailability cleanly.
        }
      };

      const audio = new Audio(ttsUrl(clean, voice, rate));
      activeAudioRef.current = audio;
      setIsPlaying(true);
      setCurrentText(clean);

      audio.onended = () => {
        if (currentGen === generationRef.current) {
          setIsPlaying(false);
          setCurrentText(null);
          activeAudioRef.current = null;
        }
      };

      audio.onerror = () => {
        if (stoppedRef.current || currentGen !== generationRef.current) return;
        activeAudioRef.current = null;
        markEdgeTtsOffline();
        fallbackSpeak(clean, browserRate, currentGen);
      };

      const start = () => {
        // A newer speak() or stop() since then wins.
        if (
          activeAudioRef.current !== audio ||
          stoppedRef.current ||
          currentGen !== generationRef.current
        ) {
          return;
        }
        audio.play().catch((err: unknown) => {
          if (
            stoppedRef.current ||
            currentGen !== generationRef.current ||
            (err instanceof Error && err.name === "AbortError")
          ) {
            return;
          }
          activeAudioRef.current = null;
          markEdgeTtsOffline();
          fallbackSpeak(clean, browserRate, currentGen);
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
    [fallbackSpeak, stop],
  );

  /** Pre-synthesizes the filler phrases for a voice so they play instantly later. */
  const warmFillers = useCallback((options: SpeakOptions = {}) => {
    const { voice, rate } = resolveVoice(options);
    const key = `${voice}|${rate}`;
    if (warmedVoicesRef.current.has(key)) return;
    warmedVoicesRef.current.add(key);

    fetch("/ai-voice/api/v1/tts/warmup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: FILLER_PHRASES.map((text) => ({ text, voice, rate })),
      }),
    })
      .then(() => {
        // Pull the files into the browser cache too (the endpoint sends long-lived cache headers).
        FILLER_PHRASES.forEach((text) => {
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
    (options: SpeakOptions = {}) => {
      stopFiller();
      const { voice, rate } = resolveVoice(options);
      const choices = FILLER_PHRASES.filter((p) => p !== lastFillerRef.current);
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
    speak,
    stop,
    toggleAutoSpeech,
    warmFillers,
    playFiller,
    stopFiller,
  };
}
