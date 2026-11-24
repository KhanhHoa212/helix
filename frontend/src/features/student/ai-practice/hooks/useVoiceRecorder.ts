import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { toast } from "@/shared/utils/toast";
import {
  adaptiveSilenceMs,
  createVoiceActivityDetector,
  type VoicePhase,
} from "./voiceActivity";

/** Mid-sentence pauses remembered across turns to fit the hands-free wait to the learner. */
const MAX_REMEMBERED_PAUSES = 30;

/** Live values are rounded to this step so a steady signal does not re-render the call 10×/s. */
const roundStep = (value: number, step = 0.05) => Math.round(value / step) * step;

export type RecorderStatus =
  | "idle"
  | "requesting"
  | "recording"
  | "sending"
  | "error"
  | "unsupported";

export interface HandsFreeOptions {
  /** Quiet time after speech before the turn is sent automatically. */
  silenceMs: number;
  /** Stop listening if the learner never starts talking. */
  noSpeechTimeoutMs: number;
  /** Called when listening stopped because nobody spoke. */
  onTimeout?: () => void;
}

interface UseVoiceRecorderOptions {
  onSend: (payload: {
    audioBlob: Blob;
    fileName: string;
  }) => Promise<void> | void;
  maxDurationSeconds?: number;
  /**
   * Hands-free mode: voice activity detection ends the turn, and the microphone
   * stays open between turns (call `releaseMic` when the call pauses or ends).
   */
  handsFree?: HandsFreeOptions | null;
  /**
   * Keep the microphone open between turns in tap mode too (call `releaseMic` when the call pauses,
   * ends or goes to the background). A fresh `getUserMedia` takes 0.2–2 s and its gain control and
   * echo cancellation need time to settle, so the first word of a turn was lost or came out quiet.
   */
  keepMicOpen?: boolean;
}

const ANALYSER_TICK_MS = 100;

/** Live numbers of the hands-free detector, shown on the call screen with `?vadDebug=1`. */
export interface VadDebugInfo {
  phase: VoicePhase;
  /** Analyser level this tick (0–255 frequency average). */
  level: number;
  threshold: number;
  floor: number;
  /** Quiet time counted so far, and the wait before the turn is sent. */
  quietMs: number;
  silenceMs: number;
  /** Time since the level was last at or above the threshold. */
  sinceVoiceMs: number;
}

/** `?vadDebug=1` in the URL, or localStorage "helix-vad-debug" = "1". */
function readVadDebugFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).get("vadDebug") === "1") return true;
    return window.localStorage.getItem("helix-vad-debug") === "1";
  } catch {
    return false;
  }
}

export function useVoiceRecorder({
  onSend,
  maxDurationSeconds = 60,
  handsFree = null,
  keepMicOpen = false,
}: UseVoiceRecorderOptions) {
  const [status, setStatus] = useState<RecorderStatus>(() => {
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      return "unsupported";
    }
    return "idle";
  });

  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastBlob, setLastBlob] = useState<Blob | null>(null);
  const [lastFileName, setLastFileName] = useState<string>("speech.webm");
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);

  // Live signal for the UI (hands-free and tap mode alike)
  const [level, setLevel] = useState(0);
  const [voicePhase, setVoicePhase] = useState<VoicePhase | null>(null);
  const [silenceProgress, setSilenceProgress] = useState(0);
  const [waitingSeconds, setWaitingSeconds] = useState(0);
  const [noiseFloor, setNoiseFloor] = useState(0);
  const [isVadDebug] = useState(readVadDebugFlag);
  const [vadDebug, setVadDebug] = useState<VadDebugInfo | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const isCancelledRef = useRef<boolean>(false);
  const hasHandledStopRef = useRef<boolean>(false);
  const startTimeRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const volumeIntervalRef = useRef<number | null>(null);
  const maxVolumeRef = useRef<number>(0);
  const statusRef = useRef<RecorderStatus>(status);
  const onSendRef = useRef(onSend);
  const handsFreeRef = useRef(handsFree);
  const keepMicOpenRef = useRef(keepMicOpen);
  const pausesRef = useRef<number[]>([]);
  /** Room noise of the last finished turn on this open mic (null once the mic is closed). */
  const lastFloorRef = useRef<number | null>(null);

  // Latest values for async callbacks (MediaRecorder / analyser timers outlive renders).
  useLayoutEffect(() => {
    statusRef.current = status;
    onSendRef.current = onSend;
    handsFreeRef.current = handsFree;
    keepMicOpenRef.current = keepMicOpen;
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopVolumeLoop = useCallback(() => {
    if (volumeIntervalRef.current) {
      window.clearInterval(volumeIntervalRef.current);
      volumeIntervalRef.current = null;
    }
    setLevel(0);
    setVoicePhase(null);
    setSilenceProgress(0);
    setWaitingSeconds(0);
  }, []);

  /** Close the microphone, analyser and audio context. */
  const releaseMicResources = useCallback(() => {
    stopVolumeLoop();
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    // A reopened mic may be in another room (or another device): calibrate from scratch.
    lastFloorRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, [stopVolumeLoop]);

  /** End of one turn: hands-free (or keepMicOpen) keeps the mic warm, otherwise it is released. */
  const finishTurnResources = useCallback(() => {
    if (handsFreeRef.current || keepMicOpenRef.current) {
      stopVolumeLoop();
    } else {
      releaseMicResources();
    }
  }, [stopVolumeLoop, releaseMicResources]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      isCancelledRef.current = true;
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Already inactive or closed
        }
      }
      releaseMicResources();
    };
  }, [clearTimer, releaseMicResources]);

  const getSupportedMimeType = useCallback((): {
    mimeType: string;
    fileName: string;
  } => {
    if (typeof MediaRecorder === "undefined") {
      return { mimeType: "", fileName: "speech.webm" };
    }
    if (MediaRecorder.isTypeSupported("audio/webm; codecs=opus")) {
      return { mimeType: "audio/webm;codecs=opus", fileName: "speech.webm" };
    }
    if (MediaRecorder.isTypeSupported("audio/webm")) {
      return { mimeType: "audio/webm", fileName: "speech.webm" };
    }
    if (MediaRecorder.isTypeSupported("audio/mp4")) {
      return { mimeType: "audio/mp4", fileName: "speech.m4a" };
    }
    if (MediaRecorder.isTypeSupported("audio/aac")) {
      return { mimeType: "audio/aac", fileName: "speech.aac" };
    }
    return { mimeType: "", fileName: "speech.webm" };
  }, []);

  const cancelRecording = useCallback(() => {
    isCancelledRef.current = true;
    clearTimer();
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Already inactive or closed
      }
    }
    finishTurnResources();
    chunksRef.current = [];
    setRecordingSeconds(0);
    if (
      statusRef.current === "recording" ||
      statusRef.current === "requesting"
    ) {
      setStatus("idle");
    }
  }, [clearTimer, finishTurnResources]);

  const stopRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      clearTimer();
      try {
        mediaRecorderRef.current.stop();
      } catch {
        finishTurnResources();
        setStatus("idle");
      }
    }
  }, [clearTimer, finishTurnResources]);

  /** Release the microphone entirely (pause / leave the call). */
  const releaseMic = useCallback(() => {
    cancelRecording();
    releaseMicResources();
  }, [cancelRecording, releaseMicResources]);

  const ensureMic = useCallback(async (): Promise<MediaStream> => {
    const live = streamRef.current
      ?.getAudioTracks()
      .some((t) => t.readyState === "live");
    if (streamRef.current && live) {
      await audioContextRef.current?.resume().catch(() => {});
      return streamRef.current;
    }

    releaseMicResources();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // Echo cancellation stays on: the AI voice plays through the speakers during the call.
        // Noise suppression is off: it smears fricatives and final consonants (s, z, ʃ, θ, -t/-d),
        // exactly the sounds pronunciation scoring checks for Vietnamese learners. Gemini copes
        // with room noise, and the voice-activity detector calibrates its own noise floor.
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: true,
      },
    });
    streamRef.current = stream;

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioContextClass) {
        const audioCtx = new AudioContextClass();
        audioContextRef.current = audioCtx;
        const analyserNode = audioCtx.createAnalyser();
        analyserNode.fftSize = 256;
        audioCtx.createMediaStreamSource(stream).connect(analyserNode);
        analyserRef.current = analyserNode;
        await audioCtx.resume().catch(() => {});
      }
    } catch {
      // Analyser unavailable: tap mode still works, hands-free cannot detect silence.
      analyserRef.current = null;
    }
    return stream;
  }, [releaseMicResources]);

  const startVolumeLoop = useCallback(() => {
    stopVolumeLoop();
    const analyserNode = analyserRef.current;
    if (!analyserNode) return;

    const config = handsFreeRef.current;
    const detector = config
      ? createVoiceActivityDetector({
          silenceMs: adaptiveSilenceMs(config.silenceMs, pausesRef.current),
          noSpeechTimeoutMs: config.noSpeechTimeoutMs,
          previousFloor: lastFloorRef.current,
        })
      : null;
    const dataArray = new Uint8Array(analyserNode.frequencyBinCount);
    let sinceVoiceMs = 0;

    volumeIntervalRef.current = window.setInterval(() => {
      analyserNode.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
      const avg = sum / dataArray.length;
      if (avg > maxVolumeRef.current) maxVolumeRef.current = avg;
      setLevel(roundStep(Math.min(1, avg / 48)));

      if (!detector) return;
      const event = detector.push(avg, ANALYSER_TICK_MS);
      // The floor moves after calibration too (follows the room down, takes in steady noise).
      if (detector.phase !== "calibrating") {
        setNoiseFloor(roundStep(detector.noiseFloor, 1));
      }
      if (event === "end" || event === "timeout") {
        lastFloorRef.current = detector.noiseFloor;
      }
      setVoicePhase(detector.phase);
      setSilenceProgress(roundStep(detector.silenceProgress));
      setWaitingSeconds(Math.floor(detector.waitingMs / 1000));
      if (isVadDebug) {
        sinceVoiceMs = avg >= detector.threshold ? 0 : sinceVoiceMs + ANALYSER_TICK_MS;
        setVadDebug({
          phase: detector.phase,
          level: Math.round(avg * 10) / 10,
          threshold: Math.round(detector.threshold * 10) / 10,
          floor: Math.round(detector.noiseFloor * 10) / 10,
          quietMs: Math.round(detector.silenceProgress * detector.silenceMs),
          silenceMs: detector.silenceMs,
          sinceVoiceMs,
        });
      }

      if (event === "end") {
        pausesRef.current = [...pausesRef.current, ...detector.pauses].slice(-MAX_REMEMBERED_PAUSES);
        stopRecording();
      } else if (event === "timeout") {
        cancelRecording();
        handsFreeRef.current?.onTimeout?.();
      }
    }, ANALYSER_TICK_MS);
  }, [stopVolumeLoop, stopRecording, cancelRecording, isVadDebug]);

  const startRecording = useCallback(async () => {
    const current = statusRef.current;
    if (current === "unsupported") return;
    if (
      current === "recording" ||
      current === "requesting" ||
      current === "sending"
    ) {
      return;
    }

    // Stop TTS so mic does not capture AI audio output
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setErrorMessage(null);
    setIsPermissionDenied(false);
    setStatus("requesting");
    statusRef.current = "requesting";
    isCancelledRef.current = false;
    hasHandledStopRef.current = false;
    chunksRef.current = [];

    try {
      const stream = await ensureMic();

      // Cancelled (pause / leave) while waiting for permission
      if (isCancelledRef.current) {
        if (!handsFreeRef.current && !keepMicOpenRef.current) releaseMicResources();
        return;
      }

      maxVolumeRef.current = 0;
      startVolumeLoop();

      const { mimeType, fileName } = getSupportedMimeType();
      const recorderOptions: MediaRecorderOptions = mimeType
        ? { mimeType }
        : {};
      const recorder = new MediaRecorder(stream, recorderOptions);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        finishTurnResources();
        clearTimer();

        if (hasHandledStopRef.current) return;
        hasHandledStopRef.current = true;

        if (isCancelledRef.current) {
          chunksRef.current = [];
          setRecordingSeconds(0);
          setStatus("idle");
          return;
        }

        const duration = (Date.now() - startTimeRef.current) / 1000;
        if (duration < 1) {
          chunksRef.current = [];
          setRecordingSeconds(0);
          setStatus("idle");
          toast.info("No speech detected. Please try again.");
          return;
        }

        // Catch silent / muted recording early before sending empty network request
        if (duration >= 2 && maxVolumeRef.current < 2) {
          chunksRef.current = [];
          setRecordingSeconds(0);
          setStatus("idle");
          toast.warning(
            "No sound detected. Please check your microphone and speak clearly.",
          );
          return;
        }

        // MediaRecorder reports "audio/webm;codecs=opus". Keep the codec parameter on
        // recorderOptions (it selects the encoder) but not on the uploaded Blob's MIME
        // type: HttpClient rewrites ";" to "; " on the wire, which breaks the SigV4
        // signature computed by the backend for the R2 PUT request.
        const blobType = (recorder.mimeType || mimeType || "audio/webm")
          .split(";")[0]
          .trim();
        const audioBlob = new Blob(chunksRef.current, { type: blobType });
        chunksRef.current = [];
        setRecordingSeconds(0);

        if (audioBlob.size === 0) {
          setStatus("idle");
          toast.info("No audio recorded. Please try again.");
          return;
        }

        setLastBlob(audioBlob);
        setLastFileName(fileName);
        setStatus("sending");

        try {
          await onSendRef.current({ audioBlob, fileName });
          setStatus("idle");
          setLastBlob(null);
          setErrorMessage(null);
        } catch {
          setStatus("error");
          setErrorMessage("Could not send audio. You can tap retry.");
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250); // Collect chunk every 250ms
      startTimeRef.current = Date.now();
      setRecordingSeconds(0);
      setStatus("recording");

      // Start counting seconds and auto-stop at maxDurationSeconds
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= maxDurationSeconds) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch (err: unknown) {
      releaseMicResources();
      clearTimer();
      setStatus("error");
      const isNotAllowed =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" ||
          err.name === "PermissionDeniedError");
      setIsPermissionDenied(isNotAllowed);
      if (isNotAllowed) {
        setErrorMessage(
          "Microphone permission not granted. Please allow microphone access to practice speaking.",
        );
      } else {
        setErrorMessage("Could not activate microphone on your device.");
      }
    }
  }, [
    maxDurationSeconds,
    stopRecording,
    clearTimer,
    ensureMic,
    startVolumeLoop,
    getSupportedMimeType,
    finishTurnResources,
    releaseMicResources,
  ]);

  const retryLastBlob = useCallback(async () => {
    if (!lastBlob) return;
    setStatus("sending");
    setErrorMessage(null);
    try {
      await onSendRef.current({ audioBlob: lastBlob, fileName: lastFileName });
      setStatus("idle");
      setLastBlob(null);
    } catch {
      setStatus("error");
      setErrorMessage("Retry failed. Please speak again.");
    }
  }, [lastBlob, lastFileName]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setIsPermissionDenied(false);
    if (statusRef.current === "error") setStatus("idle");
  }, []);

  return {
    status,
    isRecording: status === "recording",
    isRequesting: status === "requesting",
    isSending: status === "sending",
    recordingSeconds,
    errorMessage,
    isPermissionDenied,
    lastBlob,
    hasLastBlob: lastBlob !== null,
    /** 0–1 live microphone level. */
    level,
    /** Hands-free turn phase while recording (null in tap mode). */
    voicePhase,
    /** 0–1 countdown before a hands-free turn is sent. */
    silenceProgress,
    /** Seconds spent waiting for the learner to start talking (hands-free). */
    waitingSeconds,
    /** Measured room noise (frequency average) from the latest calibration. */
    noiseFloor,
    /** Live detector numbers, only with `?vadDebug=1` (null otherwise). */
    vadDebug,
    startRecording,
    stopRecording,
    cancelRecording,
    releaseMic,
    retryLastBlob,
    clearError,
    setExternalError: (msg: string) => {
      setErrorMessage(msg);
      setStatus("error");
    },
  };
}
