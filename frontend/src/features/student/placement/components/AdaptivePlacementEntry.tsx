import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import {
  adaptiveErrorKey,
  adaptivePlacementApi,
  adaptivePlacementKey,
  type AdaptiveAvailability,
} from "@/features/assessments/api/adaptivePlacementApi";

export function AdaptivePlacementEntry({
  availability,
}: {
  availability: AdaptiveAvailability;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const start = useMutation({
    mutationFn: adaptivePlacementApi.start,
    onSuccess: (state) => {
      cache.setQueryData(adaptivePlacementKey(state.attemptId), state);
      void cache.invalidateQueries({
        queryKey: ["adaptive-placement", "availability"],
      });
      navigate(`/student/placement/adaptive/${state.attemptId}`);
    },
  });
  if (
    !availability.available &&
    !availability.resumeAttemptId &&
    !availability.latestResultAttemptId
  )
    return null;
  return (
    <section
      id="adaptive-placement-section"
      className="rounded-2xl border border-sky-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-bold text-slate-900">
            {t("assessments:adaptive.title")}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {t("assessments:adaptive.optionalIntro")}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            {t("assessments:adaptive.retakesHelp")}
          </p>
          {availability.policy && (
            <p className="mt-2 text-sm text-sky-800">
              {t("assessments:adaptive.policySummary", {
                min: availability.policy.minimumItems,
                max: availability.policy.maximumItems,
                minutes: availability.policy.minutes,
              })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {(availability.available || availability.resumeAttemptId) && (
            <Button
              isLoading={start.isPending}
              onClick={() =>
                availability.resumeAttemptId ? start.mutate() : setConfirm(true)
              }
            >
              {t(
                availability.resumeAttemptId
                  ? "assessments:adaptive.resume"
                  : availability.latestResultAttemptId
                    ? "assessments:adaptive.retake"
                    : "assessments:adaptive.start",
              )}
            </Button>
          )}
          {availability.latestResultAttemptId && (
            <Button
              variant="outline"
              onClick={() =>
                navigate(
                  `/student/placement/adaptive/${availability.latestResultAttemptId}`,
                )
              }
            >
              {t("assessments:adaptive.viewResult")}
            </Button>
          )}
        </div>
      </div>
      {start.isError && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {t(adaptiveErrorKey(start.error), {
            defaultValue: t("assessments:adaptive.errors.DEFAULT"),
          })}
        </p>
      )}
      <Modal
        open={confirm}
        title={t("assessments:adaptive.startTitle")}
        onClose={() => !start.isPending && setConfirm(false)}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              disabled={start.isPending}
              onClick={() => setConfirm(false)}
            >
              {t("common:actions.cancel")}
            </Button>
            <Button isLoading={start.isPending} onClick={() => start.mutate()}>
              {t("assessments:adaptive.start")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-600">
          {t("assessments:adaptive.startHelp")}
        </p>
      </Modal>
    </section>
  );
}
