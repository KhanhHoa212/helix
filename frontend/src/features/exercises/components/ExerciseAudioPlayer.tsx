import { PrivateAudioPlayer } from "@/components/common/PrivateAudioPlayer";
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
  return (
    <PrivateAudioPlayer
      key={`${assignmentId}:${questionId}:${storageKey}`}
      title={t("common:exerciseAudio.title")}
      loadUrl={() =>
        exercisesApi.audioUrl(
          assignmentId,
          storageKey ? { storageKey } : { questionId: questionId! },
        )
      }
    />
  );
}
