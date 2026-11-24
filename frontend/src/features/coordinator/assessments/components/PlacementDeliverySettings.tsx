import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { PlacementEstimatorParameters } from "./PlacementEstimatorParameters";
import {
  adaptiveErrorKey,
  placementConfigurationApi,
  isEstimatorAlgorithm,
  placementConfigurationKey,
  PLACEMENT_SYSTEM_DEFAULTS,
  type PlacementCapacity,
  type PlacementConfiguration,
  type PlacementPolicy,
} from "@/features/assessments/api/adaptivePlacementApi";

// Minimum per skill is twice the routing window, so a skill has to hold its level across two
// adjustments before the test may stop on it. Minimum total is that floor across every skill.
const proposed: PlacementPolicy = {
  startingLevel: "A1",
  allowedLevels: ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"],
  minimumItems: 24,
  maximumItems: 40,
  minimumItemsPerSkill: 8,
  minutes: 30,
  ...PLACEMENT_SYSTEM_DEFAULTS,
};
/** The numeric fields a coordinator owns. The measurement parameters are system-set. */
type CoordinatorField =
  | "minimumItems"
  | "maximumItems"
  | "minimumItemsPerSkill"
  | "minutes";
const levels = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];
/** The API carries the threshold; fall back to the shared default when it is an older build. */
const startingLevelRequired = (capacity: PlacementCapacity) =>
  capacity.startingLevelRequired ??
  PLACEMENT_SYSTEM_DEFAULTS.routingWindowItems;
const queryKey = placementConfigurationKey;
const policySignature = (policy: PlacementPolicy | null) =>
  policy
    ? JSON.stringify({
        ...policy,
        allowedLevels: levels.filter((level) =>
          policy.allowedLevels.includes(level),
        ),
      })
    : "";

export function PlacementDeliverySettings() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey,
    queryFn: placementConfigurationApi.get,
    enabled: open,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        icon={Settings2}
        onClick={() => setOpen(true)}
      >
        {t("assessments:adaptive.configuration")}
      </Button>
      <Modal
        open={open}
        title={t("assessments:adaptive.configuration")}
        onClose={() => setOpen(false)}
        size="lg"
      >
        {query.isError ? (
          <div role="alert" className="space-y-3 text-sm text-red-700">
            <p>
              {t(adaptiveErrorKey(query.error), {
                defaultValue: t("assessments:adaptive.errors.DEFAULT"),
              })}
            </p>
            <Button variant="outline" onClick={() => void query.refetch()}>
              {t("assessments:adaptive.retry")}
            </Button>
          </div>
        ) : query.data ? (
          <SettingsBody
            key={query.data.publishedId ?? "unpublished"}
            configuration={query.data}
          />
        ) : (
          <p role="status">{t("assessments:adaptive.loading")}</p>
        )}
      </Modal>
    </>
  );
}
function SettingsBody({
  configuration,
}: {
  configuration: PlacementConfiguration;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [policy, setPolicy] = useState<PlacementPolicy>(() => ({
    ...(configuration.policy ?? proposed),
    ...PLACEMENT_SYSTEM_DEFAULTS,
  }));
  // skills arrives from the API; fall back to the capacity rows so an API older than this build
  // degrades to a disabled publish instead of a blank screen.
  const skillCount = Math.max(
    configuration.skills?.length ?? configuration.capacity.length,
    1,
  );
  const [confirm, setConfirm] = useState(false);
  const signature = policySignature(policy);
  const [capacity, setCapacity] = useState(configuration.capacity);
  const [checked, setChecked] = useState(() =>
    policySignature(configuration.policy),
  );
  // A published v2 version can be moved to v3 with the same limits once the database accepts v3: publishing again is then the upgrade.
  const upgradeToEstimator =
    configuration.publishedId !== null &&
    configuration.v3Available === true &&
    !isEstimatorAlgorithm(configuration.algorithm);
  // The measurement settings are the system's: when they have moved on since the version was published, publishing again applies them.
  const estimatorOutdated =
    isEstimatorAlgorithm(configuration.algorithm) &&
    configuration.estimatorCurrent === false;
  const changed =
    policySignature(configuration.policy) !== signature ||
    upgradeToEstimator ||
    estimatorOutdated;
  const valid =
    policy.allowedLevels.includes(policy.startingLevel) &&
    policy.minimumItemsPerSkill >=
      PLACEMENT_SYSTEM_DEFAULTS.routingWindowItems &&
    policy.minimumItemsPerSkill <= 12 &&
    policy.minimumItems >= policy.minimumItemsPerSkill * skillCount &&
    policy.maximumItems >= policy.minimumItems &&
    policy.maximumItems <= 64 &&
    policy.minutes >= 5 &&
    policy.minutes <= 120 &&
    Object.values(policy)
      .filter((v) => typeof v === "number")
      .every((v) => Number.isFinite(v) && Number.isInteger(v));
  const preview = useMutation({
    mutationFn: () => placementConfigurationApi.preview(policy),
    onSuccess: (data) => {
      setCapacity(data);
      setChecked(signature);
    },
  });
  const publish = useMutation({
    mutationFn: () =>
      // Without the measurement settings: Coordinators do not set them, so the server publishes the system's current ones.
      placementConfigurationApi.publish(
        { ...policy, estimator: undefined },
        configuration.publishedId,
      ),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
      if (data.policy) setPolicy(data.policy);
      setCapacity(data.capacity);
      setChecked(policySignature(data.policy));
    },
  });
  const activate = useMutation({
    mutationFn: () =>
      placementConfigurationApi.activate(configuration.publishedId!),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
      setConfirm(false);
      void cache.invalidateQueries({
        queryKey: ["adaptive-placement", "availability"],
      });
    },
  });
  const pending = preview.isPending || publish.isPending || activate.isPending;
  const ready =
    checked === signature &&
    capacity.length === skillCount &&
    capacity.every(
      (c) =>
        c.minimumGroupLoad !== null &&
        c.startingLevelQuestionCount >= startingLevelRequired(c),
    ) &&
    capacity.reduce((n, c) => n + (c.minimumGroupLoad ?? 0), 0) <=
      policy.maximumItems &&
    capacity.reduce((n, c) => n + c.questionCount, 0) >= policy.minimumItems;
  const error = publish.error ?? activate.error ?? preview.error;
  const numbers: Array<{ key: CoordinatorField; min: number; max: number }> = [
    { key: "minimumItems", min: 8, max: 64 },
    { key: "maximumItems", min: 8, max: 64 },
    {
      key: "minimumItemsPerSkill",
      min: PLACEMENT_SYSTEM_DEFAULTS.routingWindowItems,
      max: 12,
    },
    { key: "minutes", min: 5, max: 120 },
  ];
  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-sky-50 p-4 text-sm leading-6 text-sky-950">
        {t("assessments:adaptive.configurationHelp")}
      </p>
      <div className="space-y-1">
        <p className="text-sm font-medium text-slate-700">
          {configuration.legacyRetired
            ? t("assessments:adaptive.live")
            : t("assessments:adaptive.preparing")}
          {configuration.versionNumber !== null &&
            ` · ${t("assessments:adaptive.version", { number: configuration.versionNumber })}`}
          {configuration.algorithm &&
            ` · ${t(
              isEstimatorAlgorithm(configuration.algorithm)
                ? "assessments:adaptive.algorithmV3"
                : "assessments:adaptive.algorithmV2",
            )}`}
        </p>
        {configuration.v3Available === false && (
          <p
            role="note"
            data-v3-unavailable
            className="text-xs leading-5 text-amber-800"
          >
            {t("assessments:adaptive.v3Unavailable")}
          </p>
        )}
        {estimatorOutdated && (
          <p
            role="note"
            data-estimator-outdated
            className="text-xs leading-5 text-amber-800"
          >
            {t("assessments:adaptive.estimatorOutdated")}
          </p>
        )}
        <p className="text-xs leading-5 text-slate-500">
          {configuration.legacyRetired
            ? t("assessments:adaptive.questionsLive")
            : configuration.publishedId === null
              ? t("assessments:adaptive.nextStepPublish")
              : t("assessments:adaptive.nextStepActivate")}
        </p>
      </div>
      <h3 className="text-sm font-bold text-slate-900">
        {t("assessments:adaptive.stepConfigure")}
      </h3>
      <fieldset
        disabled={pending}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <legend className="sr-only">
          {t("assessments:adaptive.configuration")}
        </legend>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-slate-700">
            {t("assessments:adaptive.fields.startingLevel")}
          </span>
          <select
            className="w-full rounded-lg border border-slate-300 bg-white p-2.5"
            value={policy.startingLevel}
            onChange={(e) =>
              setPolicy({ ...policy, startingLevel: e.target.value })
            }
          >
            {policy.allowedLevels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {numbers.map((field) => (
          <label key={field.key} className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">
              {t(`assessments:adaptive.fields.${field.key}`)}
            </span>
            <input
              type="number"
              min={field.min}
              max={field.max}
              step={1}
              value={
                Number.isFinite(policy[field.key]) ? policy[field.key] : ""
              }
              className="w-full rounded-lg border border-slate-300 p-2.5"
              onChange={(e) =>
                setPolicy({ ...policy, [field.key]: e.target.valueAsNumber })
              }
            />
          </label>
        ))}
      </fieldset>
      <fieldset disabled={pending}>
        <legend className="mb-2 text-sm font-medium text-slate-700">
          {t("assessments:adaptive.fields.allowedLevels")}
        </legend>
        <div className="flex flex-wrap gap-3">
          {levels.map((level) => (
            <label
              key={level}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={policy.allowedLevels.includes(level)}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    allowedLevels: e.target.checked
                      ? [...policy.allowedLevels, level]
                      : policy.allowedLevels.filter((l) => l !== level),
                  })
                }
              />
              {level}
            </label>
          ))}
        </div>
      </fieldset>
      {!valid && (
        <p role="alert" className="text-sm text-amber-800">
          {t("assessments:adaptive.policyInvalid")}
        </p>
      )}
      <p className="text-xs leading-5 text-slate-500">
        {t(
          isEstimatorAlgorithm(configuration.algorithm)
            ? "assessments:adaptive.routingHelpEstimator"
            : "assessments:adaptive.routingHelp",
        )}
      </p>
      {isEstimatorAlgorithm(configuration.algorithm) &&
        configuration.policy?.estimator && (
          <PlacementEstimatorParameters
            estimator={configuration.policy.estimator}
          />
        )}
      <h3 className="text-sm font-bold text-slate-900">
        {t("assessments:adaptive.stepCoverage")}
      </h3>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!valid || pending}
          isLoading={preview.isPending}
          onClick={() => preview.mutate()}
        >
          {t("assessments:adaptive.checkCoverage")}
        </Button>
      </div>
      {checked === signature && capacity.length > 0 ? (
        <div className="space-y-3">
          {!ready && (
            <p role="alert" className="text-sm leading-6 text-amber-800">
              {t("assessments:adaptive.coverageIncomplete")}
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {capacity.map((c) => (
              <div
                key={c.skillCode}
                className="rounded-xl border border-slate-200 p-3 text-sm"
              >
                <strong>
                  {t(`assessments:adaptive.skills.${c.skillCode}`)}
                </strong>
                <p className="mt-1 text-slate-600">
                  {t("assessments:adaptive.capacity", {
                    questions: formatNumber(c.questionCount),
                    groups: formatNumber(c.groupCount),
                  })}
                </p>
                <p
                  className={
                    c.startingLevelQuestionCount >= startingLevelRequired(c)
                      ? "mt-1 text-xs text-emerald-700"
                      : "mt-1 text-xs font-semibold text-red-700"
                  }
                >
                  {c.startingLevelQuestionCount >= startingLevelRequired(c)
                    ? t("assessments:adaptive.startCoverage", {
                        level: policy.startingLevel,
                        count: c.startingLevelQuestionCount,
                      })
                    : t("assessments:adaptive.startCoverageShort", {
                        level: policy.startingLevel,
                        count: c.startingLevelQuestionCount,
                        minimum: startingLevelRequired(c),
                      })}
                </p>
                {!!c.thinLevels?.length && (
                  <p className="mt-1 text-xs text-amber-800">
                    {t("assessments:adaptive.thinLevels", {
                      minimum: startingLevelRequired(c),
                      levels: c.thinLevels.join(", "),
                    })}
                  </p>
                )}
                {c.minimumGroupLoad === null && (
                  <p className="mt-1 text-amber-800">
                    {t("assessments:adaptive.coverageMissing")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {t("assessments:adaptive.checkCoverageHelp")}
        </p>
      )}
      <h3 className="text-sm font-bold text-slate-900">
        {t("assessments:adaptive.stepRelease")}
      </h3>
      <p className="text-xs leading-5 text-slate-500">
        {t("assessments:adaptive.publishNotNeeded")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!valid || !ready || !changed || pending}
          isLoading={publish.isPending}
          onClick={() => publish.mutate()}
        >
          {t("assessments:adaptive.publish")}
        </Button>
        {!configuration.legacyRetired && configuration.publishedId !== null && (
          <Button
            variant="outline"
            disabled={changed || pending}
            onClick={() => setConfirm(true)}
          >
            {t("assessments:adaptive.activate")}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(adaptiveErrorKey(error), {
            defaultValue: t("assessments:adaptive.errors.DEFAULT"),
            minimum: PLACEMENT_SYSTEM_DEFAULTS.routingWindowItems,
          })}
        </p>
      )}
      <Modal
        open={confirm}
        title={t("assessments:adaptive.activate")}
        onClose={() => !activate.isPending && setConfirm(false)}
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              disabled={activate.isPending}
              onClick={() => setConfirm(false)}
            >
              {t("common:actions.cancel")}
            </Button>
            <Button
              isLoading={activate.isPending}
              onClick={() => activate.mutate()}
            >
              {t("assessments:adaptive.activate")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-slate-700">
          {t("assessments:adaptive.activateHelp")}
        </p>
      </Modal>
    </div>
  );
}
