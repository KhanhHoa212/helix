import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { MaterialLibraryBrowser } from "@/features/materials/components/MaterialLibraryBrowser";
import { useAuth } from "@/features/auth/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";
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
  const { user } = useAuth();
  const cache = useQueryClient();
  const [libraryError, setLibraryError] = useState<ApiError | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [shared, setShared] = useState(false);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [librarySaved, setLibrarySaved] = useState<string | null>(null);
  const id = useId();
  const uploading = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [rejected, setRejected] = useState(false);
  async function libraryAction(action: () => Promise<void>) {
    if (uploading.current || disabled) return;
    uploading.current = true;
    setLibraryBusy(true);
    setLibraryError(null);
    setInvalid(false);
    setRejected(false);
    setError(false);
    onBusyChange(true);
    try {
      await action();
    } catch (error) {
      setLibraryError(normalizeApiError(error));
    } finally {
      uploading.current = false;
      setLibraryBusy(false);
      onBusyChange(false);
    }
  }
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
      {(!readOnly || audio) && (
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <Button
              size="sm"
              variant="secondary"
              disabled={disabled || progress !== null || libraryBusy}
              onClick={() => setLibraryOpen(true)}
            >
              {t("common:exerciseAudio.fromLibrary")}
            </Button>
          )}
          {audio && (
            <Button
              size="sm"
              variant="ghost"
              disabled={
                disabled || libraryBusy || librarySaved === audio.storageKey
              }
              onClick={() =>
                void libraryAction(async () => {
                  await exercisesApi.saveAudioToLibrary(
                    assignmentId,
                    audio.storageKey,
                  );
                  setLibrarySaved(audio.storageKey);
                  await cache.invalidateQueries({
                    queryKey: ["material-library"],
                  });
                })
              }
            >
              {t(
                librarySaved === audio.storageKey
                  ? "common:exerciseAudio.savedToLibrary"
                  : "common:exerciseAudio.saveToLibrary",
              )}
            </Button>
          )}
        </div>
      )}
      {libraryOpen && (
        <Modal
          open
          title={t("common:exerciseAudio.fromLibrary")}
          size="lg"
          onClose={libraryBusy ? undefined : () => setLibraryOpen(false)}
        >
          {libraryError && (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(libraryError)}
            </p>
          )}
          <fieldset disabled={libraryBusy} className="min-w-0 space-y-4">
            <div className="flex gap-2">
              {[false, true].map((value) => (
                <Button
                  key={String(value)}
                  size="sm"
                  variant={shared === value ? "secondary" : "ghost"}
                  aria-pressed={shared === value}
                  onClick={() => setShared(value)}
                >
                  {t(value ? "materials:shared" : "materials:personal")}
                </Button>
              ))}
            </div>
            <MaterialLibraryBrowser
              key={String(shared)}
              shared={shared}
              ownerId={Number(user?.id)}
              audioOnly
              onChoose={(material) =>
                void libraryAction(async () => {
                  onChange(
                    await exercisesApi.useLibraryAudio(
                      assignmentId,
                      material.id,
                    ),
                  );
                  setLibraryOpen(false);
                })
              }
            />
          </fieldset>
        </Modal>
      )}
      {libraryError && !libraryOpen && (
        <p role="alert" className="text-sm text-red-700">
          {getErrorMessage(libraryError)}
        </p>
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
              setLibraryError(null);
              setInvalid(false);
              setRejected(false);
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
              } catch (uploadError) {
                // The server inspects the file header; say so instead of a generic failure.
                if (normalizeApiError(uploadError).status === 400)
                  setRejected(true);
                else setError(true);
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
          {(error || invalid || rejected) && (
            <p role="alert" className="text-sm text-[var(--red-700)]">
              {t(
                invalid
                  ? "common:exerciseAudio.invalid"
                  : rejected
                    ? "common:exerciseAudio.rejected"
                    : "common:exerciseAudio.uploadFailed",
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
