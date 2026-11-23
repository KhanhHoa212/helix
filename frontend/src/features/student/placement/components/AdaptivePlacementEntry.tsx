import { useState, type ReactNode } from "react";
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
import { useMinutesLeft } from "../useMinutesLeft";
import { useWaitParts } from "../useWaitParts";
import { useWaitText } from "./PlacementRetakePanel";
import { formatDateTime } from "@/shared/utils/date";

/**
 * The one card for the placement test. It also renders while the test is unavailable, so the
 * heading and description live in a single place instead of being repeated by the caller; the
 * caller passes whatever status belongs in the action area through `notice`.
 */
export function AdaptivePlacementEntry({
  availability,
  notice,
}: {
  availability?: AdaptiveAvailability;
  notice?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const minutesToResume = useMinutesLeft(availability?.resumeExpiresAt);
  const wait = useWaitParts(availability?.retakeAvailableAt);
  const waitText = useWaitText();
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
  const actionable =
    !!availability &&
    (availability.available ||
      !!availability.resumeAttemptId ||
      !!availability.latestResultAttemptId);
  // Name the skills the running policy actually covers rather than hardcoding them in the copy.
  const skills = availability?.policy?.skills ?? [];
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
            {skills.length
              ? t("assessments:adaptive.optionalIntro", {
                  skills: skills
                    .map((skill) => t(`assessments:adaptive.skills.${skill}`))
                    .join(", "),
                })
              : t("assessments:adaptive.optionalIntroGeneric")}
          </p>
          {actionable && (
            <p className="mt-2 text-sm text-slate-600">
              {t("assessments:adaptive.retakesHelp")}
            </p>
          )}
          {wait && (
            <p className="mt-2 text-sm font-medium text-amber-800">
              {t("assessments:adaptive.retakeWaiting", {
                time: waitText(wait),
              })}{" "}
              <span className="font-normal">
                {t("assessments:adaptive.retakeWaitingAt", {
                  date: formatDateTime(availability?.retakeAvailableAt),
                })}
              </span>
            </p>
          )}
          {availability?.resumeAttemptId && minutesToResume !== null && (
            <p className="mt-2 text-sm font-medium text-amber-800">
              {t("assessments:adaptive.resumeTimeLeft", {
                count: minutesToResume,
              })}
            </p>
          )}
          {availability?.policy && (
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
          {!actionable && notice}
          {availability &&
            (availability.available || availability.resumeAttemptId) && (
              <Button
                isLoading={start.isPending}
                onClick={() =>
                  availability.resumeAttemptId
                    ? start.mutate()
                    : setConfirm(true)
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
          {availability?.latestResultAttemptId && (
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
