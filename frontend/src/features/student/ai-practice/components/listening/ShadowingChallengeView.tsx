import { useState } from "react";
import {
  CheckCircle2,
  Mic,
  MicOff,
  Quote,
  Sparkles,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useVoiceRecorder } from "../../hooks/useVoiceRecorder";
import type { ShadowingChallenge } from "../../types/listening";

interface ShadowingChallengeViewProps {
  challenge: ShadowingChallenge;
  onCompleted: () => void;
  onReplaySegment: () => void;
}

export function ShadowingChallengeView({
  challenge,
  onCompleted,
  onReplaySegment,
}: ShadowingChallengeViewProps) {
  const [hasRecorded, setHasRecorded] = useState(false);
  const [userAudioUrl, setUserAudioUrl] = useState<string | null>(null);

  const {
    isRecording,
    recordingSeconds,
    startRecording,
    stopRecording,
  } = useVoiceRecorder({
    maxDurationSeconds: 30,
    onSend: ({ audioBlob }) => {
      const url = URL.createObjectURL(audioBlob);
      setUserAudioUrl(url);
      setHasRecorded(true);
    },
  });

  const handleToggleRecord = async () => {
    if (isRecording) {
      stopRecording();
    } else {
      if (userAudioUrl) {
        URL.revokeObjectURL(userAudioUrl);
        setUserAudioUrl(null);
      }
      await startRecording();
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Badge */}
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-1">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-700">
          <Quote size={15} />
          <span>Shadowing Studio (Nhại giọng bản xứ)</span>
        </div>
        <p className="text-xs text-slate-600">
          Listen to this key phrase, mimic the native rhythm and vocal inflection,
          then record yourself repeating it!
        </p>
      </div>

      {/* Target Quote Card */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-white via-indigo-50/30 to-white p-5 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
              {challenge.speaker ? `Speaker: ${challenge.speaker}` : "Native Quote"}
            </span>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed italic">
              "{challenge.quote}"
            </p>
          </div>
          <button
            type="button"
            onClick={onReplaySegment}
            title="Listen to native audio"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 active:scale-95 transition-all cursor-pointer"
          >
            <Volume2 size={18} />
          </button>
        </div>

        {/* Phonetic & Meaning Tips */}
        <div className="rounded-xl border border-indigo-100 bg-white/90 p-3 text-xs space-y-1">
          {challenge.phoneticFocus && (
            <p className="text-indigo-950 font-medium">
              🎯 <strong className="font-bold">Phonetic Tip:</strong>{" "}
              {challenge.phoneticFocus}
            </p>
          )}
          <p className="text-slate-600">
            🇻🇳 <strong className="font-bold">Nghĩa tiếng Việt:</strong>{" "}
            {challenge.vietnameseMeaning}
          </p>
        </div>
      </div>

      {/* Mic Recording Area */}
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-3">
        <button
          type="button"
          onClick={handleToggleRecord}
          className={cn(
            "relative grid h-16 w-16 place-items-center rounded-full transition-all cursor-pointer",
            isRecording
              ? "bg-rose-600 text-white shadow-lg shadow-rose-600/40 animate-pulse scale-105"
              : "bg-indigo-600 text-white shadow-md shadow-indigo-600/30 hover:bg-indigo-700 active:scale-95",
          )}
        >
          {isRecording ? <MicOff size={26} /> : <Mic size={26} />}
        </button>

        <div className="space-y-0.5">
          <span className="text-xs font-extrabold text-slate-800">
            {isRecording
              ? `Recording... (${recordingSeconds}s)`
              : hasRecorded
                ? "Tap to Re-record"
                : "Tap Mic to Start Shadowing"}
          </span>
          <p className="text-[11px] text-slate-500">
            {isRecording
              ? "Speak the quote out loud clearly!"
              : "Try to copy the speaker's speed and pitch."}
          </p>
        </div>

        {/* User audio playback */}
        {userAudioUrl && !isRecording && (
          <div className="w-full pt-2">
            <audio src={userAudioUrl} controls className="w-full h-9 rounded-lg" />
          </div>
        )}
      </div>

      {/* Completion card after recording */}
      {hasRecorded && !isRecording && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>Well done! Shadowing recording captured.</span>
          </div>
          <span className="text-[11px] font-semibold text-emerald-800">
            Intonation practiced ✨
          </span>
        </div>
      )}

      {/* Action footer */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onReplaySegment}
          className="text-xs text-slate-600"
        >
          Replay Native Audio
        </Button>

        <Button
          type="button"
          variant="primary"
          disabled={!hasRecorded && !isRecording}
          onClick={onCompleted}
        >
          Continue to Next Segment →
        </Button>
      </div>
    </div>
  );
}
