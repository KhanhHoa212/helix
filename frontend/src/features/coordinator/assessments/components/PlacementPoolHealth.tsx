import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import {
  isEstimatorAlgorithm,
  placementConfigurationApi,
  placementConfigurationKey,
  PLACEMENT_SYSTEM_DEFAULTS,
  type PlacementCapacity,
} from "@/features/assessments/api/adaptivePlacementApi";

// A level holding fewer groups than this makes a student's retakes repeat questions early: about 12 groups last four retakes.
const RETAKE_DEPTH_GROUPS = 12;
// Reading sets hold several questions each, so for Reading the same line is drawn in questions: fewer than 12 per level.
const RETAKE_DEPTH_QUESTIONS = 12;
const COUNTED_IN_QUESTIONS: ReadonlySet<string> = new Set(["Reading"]);
const RETAKE_DEPTH_LISTED = 6;

const required = (capacity: PlacementCapacity) =>
  capacity.startingLevelRequired ??
  PLACEMENT_SYSTEM_DEFAULTS.routingWindowItems;

/**
 * The running policy is only checked against the bank when it is published or opened, but the bank
 * keeps changing afterwards: archiving questions can leave a live test unable to serve a student
 * mid-attempt. This reads the same configuration query the settings dialog uses, so publishing or
 * opening refreshes it, and says something on the page while the test is open.
 */
export function PlacementPoolHealth() {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: placementConfigurationKey,
    queryFn: placementConfigurationApi.get,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const configuration = query.data;
  if (!configuration?.legacyRetired || !configuration.policy) return null;

  const broken = configuration.capacity.filter(
    (capacity) =>
      capacity.minimumGroupLoad === null ||
      capacity.startingLevelQuestionCount < required(capacity),
  );
  const thin = configuration.capacity.filter(
    (capacity) => !broken.includes(capacity) && !!capacity.thinLevels?.length,
  );
  // Retake depth is advice only and only matters for the probability measurement, which serves unseen groups first.
  const shallow = isEstimatorAlgorithm(configuration.algorithm)
    ? configuration.capacity.flatMap((capacity) =>
        configuration
          .policy!.allowedLevels.filter((level) => {
            // An older API without question counts falls back to groups, as before.
            const byQuestions =
              COUNTED_IN_QUESTIONS.has(capacity.skillCode) &&
              !!capacity.questionsByLevel;
            const held = byQuestions
              ? (capacity.questionsByLevel![level] ?? 0)
              : (capacity.groupsByLevel?.[level] ?? 0);
            return (
              held > 0 &&
              held <
                (byQuestions ? RETAKE_DEPTH_QUESTIONS : RETAKE_DEPTH_GROUPS)
            );
          })
          .map((level) => {
            const byQuestions =
              COUNTED_IN_QUESTIONS.has(capacity.skillCode) &&
              !!capacity.questionsByLevel;
            return t(
              byQuestions
                ? "assessments:adaptive.retakeDepthItemQuestions"
                : "assessments:adaptive.retakeDepthItem",
              {
                skill: t(`assessments:adaptive.skills.${capacity.skillCode}`),
                level,
                count: byQuestions
                  ? capacity.questionsByLevel![level]
                  : capacity.groupsByLevel![level],
              },
            );
          }),
      )
    : [];
  if (!broken.length && !thin.length && !shallow.length) return null;

  const names = (rows: PlacementCapacity[]) =>
    rows
      .map((capacity) => t(`assessments:adaptive.skills.${capacity.skillCode}`))
      .join(", ");

  return (
    <div className="assessments-fade-enter space-y-2">
      {(broken.length > 0 || thin.length > 0) && (
        <p
          role="alert"
          className={
            broken.length
              ? "flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs leading-5 text-rose-800"
              : "flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs leading-5 text-amber-800"
          }
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            {broken.length
              ? t("assessments:adaptive.poolHealthBroken", {
                  skills: names(broken),
                })
              : t("assessments:adaptive.poolHealthThin", {
                  skills: names(thin),
                })}
          </span>
        </p>
      )}
      {shallow.length > 0 && (
        <p
          role="note"
          data-retake-depth
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs leading-5 text-amber-800"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            {t("assessments:adaptive.retakeDepth", {
              groups: RETAKE_DEPTH_GROUPS,
              questions: RETAKE_DEPTH_QUESTIONS,
              levels:
                shallow.slice(0, RETAKE_DEPTH_LISTED).join(", ") +
                (shallow.length > RETAKE_DEPTH_LISTED
                  ? t("assessments:adaptive.retakeDepthMore", {
                      count: shallow.length - RETAKE_DEPTH_LISTED,
                    })
                  : ""),
            })}
          </span>
        </p>
      )}
    </div>
  );
}
