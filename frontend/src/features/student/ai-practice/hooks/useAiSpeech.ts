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

export function useAiSpeech() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentText, setCurrentText] = useState<string | null>(null);
  const [autoSpeechEnabled, setAutoSpeechEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved !== null ? saved === "true" : true;
  });

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  const toggleAutoSpeech = useCallback(() => {
    setAutoSpeechEnabled((prev) => {
      const next = !prev;
      sessionStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  const stop = useCallback(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setCurrentText(null);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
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
  const fallbackSpeak = useCallback(
    (text: string, browserRate = 1.0) => {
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
    },
    [],
  );

  const speak = useCallback(
    (text: string, options: SpeakOptions = {}) => {
      const clean = text.trim();
      if (!clean) return;

      stop();

      const { neuralRate, browserRate } = getSpeedByCefrLevel(
        options.cefrLevel,
        options.isElementary,
      );

      const voice = options.voiceName || "en-US-JennyNeural";
      const rate = options.rate || neuralRate;

      const ttsUrl = `/ai-voice/api/v1/tts/synthesize?text=${encodeURIComponent(
        clean,
      )}&voice=${encodeURIComponent(voice)}&rate=${encodeURIComponent(rate)}`;

      const audio = new Audio(ttsUrl);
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

      audio.play().catch(() => {
        // Autoplay rejection or network failure -> fallback
        activeAudioRef.current = null;
        fallbackSpeak(clean, browserRate);
      });
    },
    [fallbackSpeak, stop],
  );

  return {
    isPlaying,
    currentText,
    autoSpeechEnabled,
    speak,
    stop,
    toggleAutoSpeech,
  };
}
