import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { MaterialLibraryBrowser } from "@/features/materials/components/MaterialLibraryBrowser";
import { useAuth } from "@/features/auth/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Library } from "lucide-react";
import { Button, Modal, UploadZone } from "@/components/ui";
import type { ExerciseAudio } from "@/features/exercises/types";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { ExerciseAudioPlayer } from "@/features/exercises/components/ExerciseAudioPlayer";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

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
  const uploading = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [rejected, setRejected] = useState(false);
  async function libraryAction(action: () => Promise<void>) {
    if (uploading.current || disabled) return;
    uploading.current = true;
    setLibraryBusy(true);
    setLibraryError(null);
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
  const saveToLibraryButton = audio && (
    <Button
      size="sm"
      variant="ghost"
      disabled={disabled || libraryBusy || librarySaved === audio.storageKey}
      onClick={() =>
        void libraryAction(async () => {
          await exercisesApi.saveAudioToLibrary(assignmentId, audio.storageKey);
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
  );
  const libraryHintId = `${assignmentId}-audio-library-hint`;
  return (
    <div className="min-w-0 space-y-2">
      {!readOnly && (
        <h3 className="m-0 text-sm font-semibold text-ink">
          {t("common:exerciseAudio.title")}
        </h3>
      )}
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
          {saveToLibraryButton}
          {!readOnly && audio && (
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onChange(null)}
            >
              {t("common:exerciseAudio.remove")}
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
          <div className="grid gap-3 sm:grid-cols-2">
            <UploadZone
              compact
              className="h-full"
              accept=".mp3,.wav,.m4a,.ogg"
              maxSizeMb={10}
              title={t("common:exerciseAudio.fromDevice")}
              description={t("common:exerciseAudio.fromDeviceHint")}
              disabled={disabled || progress !== null}
              onChange={async (file) => {
                // UploadZone shows its own message for a rejected file and passes null.
                if (!file || uploading.current || disabled) return;
                setError(false);
                setLibraryError(null);
                setRejected(false);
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
            <button
              type="button"
              aria-label={t("common:exerciseAudio.fromLibrary")}
              aria-describedby={libraryHintId}
              disabled={disabled || progress !== null || libraryBusy}
              onClick={() => setLibraryOpen(true)}
              className={cn(
                "flex h-full min-h-[110px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand-200/90 bg-surface-muted/60 p-3 text-center transition-colors hover:border-brand-500 hover:bg-brand-50/40",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2",
                "disabled:cursor-not-allowed disabled:opacity-50",
              )}
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-100/70 text-brand-700"
              >
                <Library size={20} />
              </span>
              <strong className="text-sm font-bold text-ink">
                {t("common:exerciseAudio.fromLibrary")}
              </strong>
              <span id={libraryHintId} className="text-xs text-ink-muted">
                {t("common:exerciseAudio.fromLibraryHint")}
              </span>
            </button>
          </div>
          <p className="text-xs text-ink-muted">
            {t("common:exerciseAudio.saveDraftNote")}
          </p>
          {progress !== null && (
            <p role="status" className="text-sm text-ink-muted">
              {t("common:exerciseAudio.uploading", { percent: progress })}
            </p>
          )}
          {(error || rejected) && (
            <p role="alert" className="text-sm text-[var(--red-700)]">
              {t(
                rejected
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
