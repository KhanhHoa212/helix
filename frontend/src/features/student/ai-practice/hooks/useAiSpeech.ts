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
  return {
    voice: options.voiceName || "en-US-AvaMultilingualNeural",
    rate: options.rate || neuralRate,
    browserRate,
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

  const stopFiller = useCallback(() => {
    if (fillerAudioRef.current) {
      fillerAudioRef.current.pause();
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
    stopFiller();
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setCurrentText(null);
  }, [stopFiller]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      fillerAudioRef.current?.pause();
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Browser SpeechSynthesis fallback if Neural service is offline
  const fallbackSpeak = useCallback((text: string, browserRate = 1.0) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsPlaying(false);
      setCurrentText(null);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = browserRate;

    // Try to pick a natural or Google voice if available
    const voices = window.speechSynthesis.getVoices();
    const enVoice =
      voices.find(
        (v) =>
          v.lang.startsWith("en") &&
          /natural|online|google|samantha/i.test(v.name),
      ) || voices.find((v) => v.lang.startsWith("en"));

    if (enVoice) {
      utterance.voice = enVoice;
    }

    utterance.onstart = () => {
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

    window.speechSynthesis.speak(utterance);
  }, []);

  const speak = useCallback(
    (text: string, options: SpeakOptions = {}) => {
      const clean = text.trim();
      if (!clean) return;

      // Let a filler that is still playing finish its last word instead of cutting it off.
      const filler = fillerAudioRef.current;
      const fillerPlaying = filler !== null && !filler.paused && !filler.ended;
      if (!fillerPlaying) stop();

      const { voice, rate, browserRate } = resolveVoice(options);
      const audio = new Audio(ttsUrl(clean, voice, rate));
      activeAudioRef.current = audio;
      setIsPlaying(true);
      setCurrentText(clean);

      audio.onended = () => {
        setIsPlaying(false);
        setCurrentText(null);
        activeAudioRef.current = null;
      };

      audio.onerror = () => {
        // Fallback to browser Web Speech API
        activeAudioRef.current = null;
        fallbackSpeak(clean, browserRate);
      };

      const start = () => {
        // A newer speak() or stop() since then wins.
        if (activeAudioRef.current !== audio) return;
        audio.play().catch(() => {
          // Autoplay rejection or network failure -> fallback
          activeAudioRef.current = null;
          fallbackSpeak(clean, browserRate);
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
