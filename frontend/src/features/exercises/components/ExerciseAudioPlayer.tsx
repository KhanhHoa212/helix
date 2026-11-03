import { useRef, useState } from "react";
import { Headphones, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";

export function ExerciseAudioPlayer({
  assignmentId,
  questionId,
  storageKey,
}: {
  assignmentId: number;
  questionId?: string;
  storageKey?: string;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const requesting = useRef(false);
  const audio = useRef<HTMLAudioElement>(null);
  const position = useRef(0);
  async function load() {
    if (requesting.current) return;
    requesting.current = true;
    if (audio.current && Number.isFinite(audio.current.currentTime))
      position.current = audio.current.currentTime;
    setLoading(true);
    setFailed(false);
    setUrl("");
    try {
      const next = await exercisesApi.audioUrl(
        assignmentId,
        storageKey ? { storageKey } : { questionId: questionId! },
      );
      if (new URL(next).protocol !== "https:")
        throw new Error("Invalid audio URL");
      setUrl(next);
    } catch {
      setFailed(true);
    } finally {
      requesting.current = false;
      setLoading(false);
    }
  }
  return (
    <section
      className="min-w-0 space-y-2 rounded-xl border border-line bg-surface-muted p-3"
      aria-label={t("common:exerciseAudio.title")}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
        <Headphones size={17} aria-hidden="true" />
        <span>{t("common:exerciseAudio.title")}</span>
        {(!url || failed) && (
          <Button
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={() => void load()}
            icon={loading ? Loader2 : failed ? RotateCcw : Headphones}
          >
            {t(
              loading
                ? "common:exerciseAudio.loading"
                : failed
                  ? "common:actions.retry"
                  : "common:exerciseAudio.listen",
            )}
          </Button>
        )}
      </div>
      {url && !failed && (
        <audio
          ref={audio}
          className="w-full min-w-0"
          src={url}
          controls
          preload="metadata"
          aria-label={t("common:exerciseAudio.title")}
          onLoadedMetadata={(event) => {
            const player = event.currentTarget;
            if (Number.isFinite(player.duration) && position.current > 0)
              player.currentTime = Math.min(position.current, player.duration);
          }}
          onError={(event) => {
            if (Number.isFinite(event.currentTarget.currentTime))
              position.current = event.currentTarget.currentTime;
            setFailed(true);
          }}
        />
      )}
      {failed && (
        <p role="alert" className="text-sm text-[var(--red-700)]">
          {t("common:exerciseAudio.failed")}
        </p>
      )}
    </section>
  );
}
