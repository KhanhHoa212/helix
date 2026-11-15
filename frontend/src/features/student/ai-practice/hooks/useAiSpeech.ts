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

export function useAiSpeech() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentText, setCurrentText] = useState<string | null>(null);
  const [autoSpeechEnabled, setAutoSpeechEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved !== null ? saved === "true" : true;
  });

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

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
  const fallbackSpeak = useCallback((text: string, browserRate = 1.0) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsPlaying(false);
      setCurrentText(null);
      return;
    }

    window.speechSynthesis.cancel();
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

      stop();

      const { neuralRate, browserRate } = getSpeedByCefrLevel(
        options.cefrLevel,
        options.isElementary,
      );

      const voice = options.voiceName || "en-US-JennyNeural";
      const rate = options.rate || neuralRate;

      // Preserve caller speed overrides (e.g. "-25%" -> 0.75) in Web Speech fallback.
      const rateMatch = /^([+-]?\d+(?:\.\d+)?)%$/.exec(rate.trim());
      const pctDelta = rateMatch ? Number(rateMatch[1]) : Number.NaN;
      const resolvedBrowserRate = Number.isFinite(pctDelta)
        ? Math.min(1.5, Math.max(0.55, Number((1 + pctDelta / 100).toFixed(2))))
        : browserRate;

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
        fallbackSpeak(clean, resolvedBrowserRate);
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
        // Fallback to browser Web Speech API and avoid repeated 502 retries this session.
        activeAudioRef.current = null;
        markEdgeTtsOffline();
        fallbackSpeak(clean, resolvedBrowserRate);
      };

      audio.play().catch(() => {
        // Autoplay rejection or network failure -> fallback
        activeAudioRef.current = null;
        markEdgeTtsOffline();
        fallbackSpeak(clean, resolvedBrowserRate);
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
