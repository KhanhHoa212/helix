import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui";
import type { ExerciseAudio } from "@/features/exercises/types";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { ExerciseAudioPlayer } from "@/features/exercises/components/ExerciseAudioPlayer";
import { useTranslation } from "@/shared/i18n";

export function ExerciseAudioControl({
  assignmentId,
  audio,
  disabled,
  readOnly,
  onChange,
  onBusyChange,
}: {
  assignmentId: number;
  audio: ExerciseAudio | null | undefined;
  disabled: boolean;
  readOnly: boolean;
  onChange: (audio: ExerciseAudio | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const uploading = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [invalid, setInvalid] = useState(false);
  return (
    <div className="min-w-0 space-y-2">
      {audio && (
        <>
          <p className="break-words text-sm font-medium text-ink">
            {audio.fileName}
          </p>
          <ExerciseAudioPlayer
            key={audio.storageKey}
            assignmentId={assignmentId}
            storageKey={audio.storageKey}
          />
        </>
      )}
      {!readOnly && (
        <>
          <label htmlFor={id} className="block text-sm font-semibold text-ink">
            {t(
              audio
                ? "common:exerciseAudio.replace"
                : "common:exerciseAudio.upload",
            )}
          </label>
          <input
            id={id}
            type="file"
            accept=".mp3,.wav,.m4a,.ogg"
            disabled={disabled || progress !== null}
            className="block w-full min-w-0 rounded-lg border border-line bg-surface p-2 text-sm text-ink"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file || uploading.current || disabled) return;
              setError(false);
              setInvalid(false);
              if (
                !/\.(mp3|wav|m4a|ogg)$/i.test(file.name) ||
                file.size <= 0 ||
                file.size > 10 * 1024 * 1024
              ) {
                setInvalid(true);
                return;
              }
              uploading.current = true;
              setProgress(0);
              onBusyChange(true);
              try {
                onChange(
                  await exercisesApi.uploadAudio(
                    assignmentId,
                    file,
                    setProgress,
                  ),
                );
              } catch {
                setError(true);
              } finally {
                uploading.current = false;
                setProgress(null);
                onBusyChange(false);
              }
            }}
          />
          <p className="text-xs text-ink-muted">
            {t("common:exerciseAudio.hint")}
          </p>
          {audio && (
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onChange(null)}
            >
              {t("common:exerciseAudio.remove")}
            </Button>
          )}
          {progress !== null && (
            <p role="status" className="text-sm text-ink-muted">
              {t("common:exerciseAudio.uploading", { percent: progress })}
            </p>
          )}
          {(error || invalid) && (
            <p role="alert" className="text-sm text-[var(--red-700)]">
              {t(
                invalid
                  ? "common:exerciseAudio.invalid"
                  : "common:exerciseAudio.uploadFailed",
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
