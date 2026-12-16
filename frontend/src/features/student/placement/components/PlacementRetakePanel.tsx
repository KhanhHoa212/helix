import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Lock, RotateCcw } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import {
  adaptiveErrorKey,
  adaptivePlacementApi,
  adaptivePlacementKey,
  type AdaptiveAvailability,
} from "@/features/assessments/api/adaptivePlacementApi";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { useMinutesLeft } from "../useMinutesLeft";
import { useWaitParts } from "../useWaitParts";
import type { WaitParts } from "../placementAttemptLabels";

/** "4 days 6 hours", "3 hours 20 minutes" or "12 minutes": the largest unit and the one below it. */
export function useWaitText(): (parts: WaitParts) => string {
  const { t } = useTranslation();
  return ({ days, hours, minutes }) => {
    const unit = (key: "Days" | "Hours" | "Minutes", count: number) =>
      t(`assessments:adaptive.unit${key}`, { count });
    if (days > 0)
      return hours > 0
        ? `${unit("Days", days)} ${unit("Hours", hours)}`
        : unit("Days", days);
    if (hours > 0)
      return minutes > 0
        ? `${unit("Hours", hours)} ${unit("Minutes", minutes)}`
        : unit("Hours", hours);
    return unit("Minutes", minutes);
  };
}

/**
 * The one place a student sees whether a new placement test can be started, and when. It has three states:
 * a test in progress (resume it), a wait after the last result (when it ends, with a countdown) and ready.
 */
export function PlacementRetakePanel({
  availability,
  holding = false,
  layout = "stacked",
  buttonVariant = "primary",
  readyTitle,
  readyBody,
  buttonLabel,
  compactReady = false,
  buttonOnly = false,
}: {
  availability: AdaptiveAvailability;
  /** The newest result was lower than the current level and waits for a second one. */
  holding?: boolean;
  /** Stacked uses a full-width button (compact sidebars); inline aligns prompt and button on wide cards. */
  layout?: "stacked" | "inline";
  /** Visual emphasis of the ready-state retake button. */
  buttonVariant?: "primary" | "outline";
  /** Optional headline when retaking is highlighted (e.g. practice ceiling reached). */
  readyTitle?: string;
  /** Optional custom helper copy in the ready state. */
  readyBody?: string;
  /** Optional custom button label in the ready state. */
  buttonLabel?: string;
  /** Hides the multi-line ready helper copy when retake is a secondary utility row. */
  compactReady?: boolean;
  /** Renders only the action button (used in compact page headers when retake is ready & secondary). */
  buttonOnly?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const waitText = useWaitText();
  const [confirm, setConfirm] = useState(false);
  const wait = useWaitParts(availability.retakeAvailableAt);
  const minutesToResume = useMinutesLeft(availability.resumeExpiresAt);
  const start = useMutation({
    mutationFn: adaptivePlacementApi.start,
    onSuccess: (state) => {
      queryClient.setQueryData(adaptivePlacementKey(state.attemptId), state);
      void queryClient.invalidateQueries({
        queryKey: ["adaptive-placement", "availability"],
      });
      navigate(`/student/placement/adaptive/${state.attemptId}`);
    },
  });

  // The server decides; a wait that just ended on this screen reads as ready, and the next start is checked again there.
  const waiting = !!availability.retakeAvailableAt && wait !== null;
  const ready =
    availability.available || (!!availability.retakeAvailableAt && !waiting);

  if (availability.resumeAttemptId) {
    return (
      <div
        className={cn(
          layout === "inline"
            ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            : "space-y-2",
        )}
        data-retake-state="resume"
      >
        <div className="space-y-1 min-w-0">
          <p className="text-xs font-medium text-amber-700">
            {t("assessments:adaptive.inProgressNotice")}
          </p>
          {minutesToResume !== null && (
            <p className="text-xs text-ink-muted">
              {t("assessments:adaptive.resumeTimeLeft", {
                count: minutesToResume,
              })}
            </p>
          )}
        </div>
        <Button
          variant="primary"
          className={cn(
            "justify-center text-xs",
            layout === "inline"
              ? "w-full sm:w-auto sm:shrink-0 sm:px-5"
              : "w-full",
          )}
          onClick={() =>
            navigate(
              `/student/placement/adaptive/${availability.resumeAttemptId}`,
            )
          }
        >
          {t("assessments:adaptive.resumeTestButton")}
        </Button>
      </div>
    );
  }

  if (waiting) {
    return (
      <div
        className="space-y-2 rounded-xl border border-line bg-surface-muted/60 p-3.5"
        data-retake-state="waiting"
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Clock size={14} className="shrink-0 text-amber-600" aria-hidden />
          {t("assessments:adaptive.retakeWaiting", { time: waitText(wait) })}
        </p>
        <p className="text-xs text-ink-muted">
          {t("assessments:adaptive.retakeWaitingAt", {
            date: formatDateTime(availability.retakeAvailableAt),
          })}
        </p>
        <p className="text-xs leading-5 text-ink-muted">
          {t("assessments:adaptive.retakeWaitReason")}
        </p>
        {holding && (
          <p className="text-xs leading-5 text-amber-700">
            {t("assessments:adaptive.retakeHoldingHint")}
          </p>
        )}
        <Button
          variant="outline"
          icon={Lock}
          disabled
          className="w-full justify-center text-xs"
        >
          {t("assessments:adaptive.retakeTest")}
        </Button>
      </div>
    );
  }

  if (!ready) return null;

  const isQuietUtilityRow =
    !buttonOnly &&
    compactReady &&
    buttonVariant === "outline" &&
    !readyTitle &&
    !readyBody;

  return (
    <div
      className={cn(
        buttonOnly
          ? "inline-flex items-center"
          : layout === "inline" || isQuietUtilityRow
            ? "flex flex-wrap items-center justify-between gap-2.5"
            : "space-y-2",
      )}
      data-retake-state="ready"
    >
      {!buttonOnly && (
        <div className="min-w-0 space-y-0.5">
          {readyTitle && (
            <p className="text-xs font-bold text-ink">{readyTitle}</p>
          )}
          {isQuietUtilityRow ? (
            <p className="text-xs font-medium text-ink-muted">
              {t("assessments:adaptive.profile.sources.Placement")}
            </p>
          ) : (
            <p className="text-xs leading-5 text-ink-muted">
              {readyBody ??
                (holding
                  ? t("assessments:adaptive.retakeHoldingHint")
                  : t("assessments:adaptive.retakeReadyHint"))}
            </p>
          )}
        </div>
      )}
      <Button
        variant={buttonVariant}
        icon={RotateCcw}
        className={cn(
          "justify-center text-xs font-semibold",
          buttonOnly
            ? "shrink-0 rounded-xl px-3.5 py-2"
            : isQuietUtilityRow
              ? "shrink-0 px-3 py-1.5"
              : layout === "inline"
                ? "w-full sm:w-auto sm:shrink-0 sm:px-5"
                : "w-full",
        )}
        onClick={() => setConfirm(true)}
      >
        {buttonLabel ?? t("assessments:adaptive.retakeTest")}
      </Button>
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
        <p className="text-sm leading-6 text-ink-muted">
          {t("assessments:adaptive.startHelp")}
        </p>
        {start.isError && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {t(adaptiveErrorKey(start.error), {
              defaultValue: t("assessments:adaptive.errors.DEFAULT"),
            })}
          </p>
        )}
      </Modal>
    </div>
  );
}
