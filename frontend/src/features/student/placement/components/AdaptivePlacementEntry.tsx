import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, HelpCircle, Sparkles, CheckCircle2, ArrowRight } from "lucide-react";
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
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <Button
              variant="secondary"
              disabled={start.isPending}
              onClick={() => setConfirm(false)}
              className="h-9 px-4 text-xs font-semibold rounded-xl border-slate-200 bg-white hover:bg-slate-50"
            >
              {t("common:actions.cancel")}
            </Button>
            <Button
              isLoading={start.isPending}
              onClick={() => start.mutate()}
              className="h-9 px-5 text-xs font-bold bg-brand-900 text-white hover:bg-brand-950 rounded-xl shadow-sm flex items-center gap-1.5"
            >
              <span>{t("assessments:adaptive.start")}</span>
              <ArrowRight size={14} />
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-center">
            <div className="flex flex-col items-center justify-center p-1">
              <div className="flex items-center gap-1 text-slate-500 text-[11.5px] mb-0.5">
                <Clock size={13} className="text-brand-600" />
                <span>{t("assessments:adaptive.timeLeft")}</span>
              </div>
              <span className="text-sm font-bold text-slate-800">
                {t("assessments:adaptive.durationMinutes", {
                  count: availability?.policy?.minutes ?? 30,
                })}
              </span>
            </div>
            <div className="flex flex-col items-center justify-center p-1 border-x border-slate-200/80">
              <div className="flex items-center gap-1 text-slate-500 text-[11.5px] mb-0.5">
                <HelpCircle size={13} className="text-indigo-600" />
                <span>{t("assessments:adaptive.questions")}</span>
              </div>
              <span className="text-sm font-bold text-slate-800">
                {availability?.policy ? `${availability.policy.minimumItems}–${availability.policy.maximumItems}` : "24–40"}
              </span>
            </div>
            <div className="flex flex-col items-center justify-center p-1">
              <div className="flex items-center gap-1 text-slate-500 text-[11.5px] mb-0.5">
                <Sparkles size={13} className="text-amber-500" />
                <span>{t("assessments:adaptive.skillsHeader")}</span>
              </div>
              <span className="text-xs font-bold text-slate-800 truncate max-w-full">
                {t("assessments:adaptive.skillsCount", {
                  count: skills.length ? skills.length : 3,
                })}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-xs leading-relaxed text-slate-700">
            <div className="flex items-start gap-2">
              <CheckCircle2 size={14} className="text-brand-600 shrink-0 mt-0.5" />
              <p>{t("assessments:adaptive.startHelp")}</p>
            </div>
          </div>
        </div>
      </Modal>
    </section>
  );
}
