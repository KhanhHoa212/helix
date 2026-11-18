import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import {
  placementConfigurationApi,
  placementConfigurationKey,
  PLACEMENT_SYSTEM_DEFAULTS,
  type PlacementCapacity,
} from "@/features/assessments/api/adaptivePlacementApi";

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
  if (!broken.length && !thin.length) return null;

  const names = (rows: PlacementCapacity[]) =>
    rows
      .map((capacity) => t(`assessments:adaptive.skills.${capacity.skillCode}`))
      .join(", ");

  return (
    <p
      role="alert"
      className={
        broken.length
          ? "flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-800"
          : "flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-800"
      }
    >
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        {broken.length
          ? t("assessments:adaptive.poolHealthBroken", {
              skills: names(broken),
            })
          : t("assessments:adaptive.poolHealthThin", { skills: names(thin) })}
      </span>
    </p>
  );
}
