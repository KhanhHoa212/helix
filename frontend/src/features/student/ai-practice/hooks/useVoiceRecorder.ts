import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export type RecorderStatus =
  | "idle"
  | "requesting"
  | "recording"
  | "sending"
  | "error"
  | "unsupported";

interface UseVoiceRecorderOptions {
  onSend: (payload: { audioBlob: Blob; fileName: string }) => Promise<void> | void;
  maxDurationSeconds?: number;
}

export function useVoiceRecorder({
  onSend,
  maxDurationSeconds = 120,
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

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const isCancelledRef = useRef<boolean>(false);
  const hasHandledStopRef = useRef<boolean>(false);
  const startTimeRef = useRef<number>(0);

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopAllTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      stopAllTracks();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // MIME detection
  const getSupportedMimeType = (): { mimeType: string; fileName: string } => {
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
  };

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
        // ignore
      }
    }
    stopAllTracks();
    chunksRef.current = [];
    setRecordingSeconds(0);
    setStatus("idle");
  }, []);

  const stopRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      clearTimer();
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopAllTracks();
        setStatus("idle");
      }
    }
  }, []);

  const startRecording = useCallback(async () => {
    if (status === "unsupported") return;
    if (status === "recording" || status === "requesting" || status === "sending") {
      return;
    }

    // Stop TTS so mic does not capture AI audio output
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setErrorMessage(null);
    setStatus("requesting");
    isCancelledRef.current = false;
    hasHandledStopRef.current = false;
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;

      const { mimeType, fileName } = getSupportedMimeType();
      const recorderOptions: MediaRecorderOptions = mimeType ? { mimeType } : {};
      const recorder = new MediaRecorder(stream, recorderOptions);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopAllTracks();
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

        // MediaRecorder reports "audio/webm;codecs=opus". Keep the codec parameter on
        // recorderOptions (it selects the encoder) but not on the uploaded Blob's MIME
        // type: HttpClient rewrites ";" to "; " on the wire, which breaks the SigV4
        // signature computed by the backend for the R2 PUT request.
        const blobType = (recorder.mimeType || mimeType || "audio/webm").split(";")[0].trim();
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
          await onSend({ audioBlob, fileName });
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
      stopAllTracks();
      clearTimer();
      setStatus("error");
      const isNotAllowed =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      if (isNotAllowed) {
        setErrorMessage(
          "Microphone permission not granted. Please allow microphone access to practice speaking.",
        );
      } else {
        setErrorMessage("Could not activate microphone on your device.");
      }
    }
  }, [status, maxDurationSeconds, onSend, stopRecording]);

  const retryLastBlob = useCallback(async () => {
    if (!lastBlob) return;
    setStatus("sending");
    setErrorMessage(null);
    try {
      await onSend({ audioBlob: lastBlob, fileName: lastFileName });
      setStatus("idle");
      setLastBlob(null);
    } catch {
      setStatus("error");
      setErrorMessage("Retry failed. Please speak again.");
    }
  }, [lastBlob, lastFileName, onSend]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    if (status === "error") setStatus("idle");
  }, [status]);

  return {
    status,
    isRecording: status === "recording",
    isRequesting: status === "requesting",
    isSending: status === "sending",
    recordingSeconds,
    errorMessage,
    lastBlob,
    hasLastBlob: lastBlob !== null,
    startRecording,
    stopRecording,
    cancelRecording,
    retryLastBlob,
    clearError,
    setExternalError: (msg: string) => {
      setErrorMessage(msg);
      setStatus("error");
    },
  };
}
