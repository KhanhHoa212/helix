import { useState } from "react";
import { Info, Settings2, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { useTranslation } from "@/shared/i18n";
import {
  ALL_CEFR_BANDS,
  type CefrBand,
  type PlacementBlueprintConfigDto,
} from "../types/catalog";

export interface PlacementBlueprintDrawerProps {
  open: boolean;
  blueprint: PlacementBlueprintConfigDto;
  isSaving?: boolean;
  onClose: () => void;
  onSave: (
    next: Omit<
      PlacementBlueprintConfigDto,
      "versionNumber" | "updatedAt" | "updatedByName"
    >,
  ) => void;
}

export function PlacementBlueprintDrawer({
  open,
  blueprint,
  isSaving = false,
  onClose,
  onSave,
}: PlacementBlueprintDrawerProps) {
  const { t } = useTranslation();
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(
    blueprint.timeLimitMinutes,
  );
  const [stage1InitialBand, setStage1InitialBand] = useState<CefrBand>(
    blueprint.stage1InitialBand,
  );
  const [stage1ItemCount, setStage1ItemCount] = useState(
    blueprint.stage1ItemCount,
  );
  const [stage2ItemCount, setStage2ItemCount] = useState(
    blueprint.stage2ItemCount,
  );
  const [stage3ItemCount, setStage3ItemCount] = useState(
    blueprint.stage3ItemCount,
  );
  const [minimumEligible, setMinimumEligible] = useState(
    blueprint.minimumEligibleItemsPerSkillCefr,
  );
  const [cooldownDays, setCooldownDays] = useState(
    blueprint.cooldownDaysBeforeRetake,
  );
  const [allowPilotItems, setAllowPilotItems] = useState(
    blueprint.allowPilotItems,
  );

  if (!open) return null;

  const totalQuestionsTarget =
    Number(stage1ItemCount || 0) +
    Number(stage2ItemCount || 0) +
    Number(stage3ItemCount || 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="placement-blueprint-title"
      className="assessments-fade-enter fixed inset-0 z-[75] flex justify-end bg-slate-950/45 backdrop-blur-xs"
    >
      <div className="assessments-drawer-in flex h-full w-full max-w-xl flex-col border-l border-line bg-surface shadow-md">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface-muted/80 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700">
              <Settings2 className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-800">
                {t("assessments:catalog.blueprint.versionBadge", {
                  version: blueprint.versionNumber,
                  author: blueprint.updatedByName,
                })}
              </span>
              <h2
                id="placement-blueprint-title"
                className="mt-1 text-base font-bold text-ink sm:text-lg"
              >
                {t("assessments:catalog.blueprint.drawerTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t("assessments:catalog.blueprint.drawerSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common:actions.closeDialog")}
            className="rounded-lg p-1.5 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6 text-xs">
          {/* Reference-Only Policy Banner */}
          <div className="space-y-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center gap-1.5 font-bold text-emerald-950">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              {t("assessments:catalog.blueprint.referenceBannerTitle")}
            </div>
            <p className="leading-relaxed text-emerald-900">
              {t("assessments:catalog.blueprint.referenceBannerDesc")}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="bp-time-limit"
                className="block font-bold text-ink"
              >
                {t("assessments:catalog.blueprint.timeLimitLabel")}
              </label>
              <input
                id="bp-time-limit"
                type="number"
                min={10}
                max={120}
                value={timeLimitMinutes}
                onChange={(e) =>
                  setTimeLimitMinutes(Math.max(10, Number(e.target.value)))
                }
                className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block font-bold text-ink">
                {t("assessments:catalog.blueprint.stage1BandLabel")}
              </span>
              <CoordinatorSelectDropdown
                size="lg"
                matchTriggerWidth
                value={stage1InitialBand}
                onChange={(val) => setStage1InitialBand(val)}
                ariaLabel={t("assessments:catalog.blueprint.stage1BandLabel")}
                options={ALL_CEFR_BANDS.map((b) => ({ value: b, label: b }))}
              />
            </div>
          </div>

          {/* 3-Stage Adaptive Routing */}
          <div className="space-y-3 rounded-2xl border border-line bg-surface-muted/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-ink">
                {t("assessments:catalog.blueprint.stageCountsLabel")}
              </span>
              <span className="rounded-full bg-brand-700 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-white">
                {t("assessments:catalog.blueprint.totalQuestionsLabel")}:{" "}
                {totalQuestionsTarget}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-ink-muted">
                  {t("assessments:catalog.blueprint.stage1Anchor")}
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={stage1ItemCount}
                  onChange={(e) =>
                    setStage1ItemCount(Math.max(2, Number(e.target.value)))
                  }
                  className="h-9 w-full rounded-lg border border-line-dark bg-surface px-2.5 font-bold tabular-nums text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-ink-muted">
                  {t("assessments:catalog.blueprint.stage2Adaptive")}
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={stage2ItemCount}
                  onChange={(e) =>
                    setStage2ItemCount(Math.max(2, Number(e.target.value)))
                  }
                  className="h-9 w-full rounded-lg border border-line-dark bg-surface px-2.5 font-bold tabular-nums text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-ink-muted">
                  {t("assessments:catalog.blueprint.stage3Refinement")}
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={stage3ItemCount}
                  onChange={(e) =>
                    setStage3ItemCount(Math.max(2, Number(e.target.value)))
                  }
                  className="h-9 w-full rounded-lg border border-line-dark bg-surface px-2.5 font-bold tabular-nums text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="bp-min-coverage"
                className="block font-bold text-ink"
              >
                {t("assessments:catalog.blueprint.minCoverageLabel")}
              </label>
              <input
                id="bp-min-coverage"
                type="number"
                min={1}
                max={50}
                value={minimumEligible}
                onChange={(e) =>
                  setMinimumEligible(Math.max(1, Number(e.target.value)))
                }
                className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bp-cooldown" className="block font-bold text-ink">
                {t("assessments:catalog.blueprint.cooldownDaysLabel")}
              </label>
              <input
                id="bp-cooldown"
                type="number"
                min={0}
                max={365}
                value={cooldownDays}
                onChange={(e) =>
                  setCooldownDays(Math.max(0, Number(e.target.value)))
                }
                className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-sm font-semibold tabular-nums text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>
          </div>

          {/* Pilot Calibration Toggle */}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-surface-muted/60 p-4">
            <input
              type="checkbox"
              checked={allowPilotItems}
              onChange={(e) => setAllowPilotItems(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-line-dark accent-brand-600"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-ink">
                <Info className="h-3.5 w-3.5 text-brand-600" />
                {t("assessments:catalog.blueprint.allowPilotToggle", {
                  max: blueprint.pilotItemsMaxPerAttempt,
                })}
              </div>
              <p className="leading-relaxed text-ink-muted">
                {t("assessments:catalog.blueprint.allowPilotHelp")}
              </p>
            </div>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-line bg-surface-muted/80 px-6 py-4">
          <Button variant="outline" size="sm" onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            size="sm"
            disabled={isSaving}
            onClick={() =>
              onSave({
                isActive: true,
                timeLimitMinutes,
                totalQuestionsTarget,
                evaluatedSkills: blueprint.evaluatedSkills,
                stage1InitialBand,
                stage1ItemCount,
                stage2ItemCount,
                stage3ItemCount,
                allowPilotItems,
                pilotItemsMaxPerAttempt: blueprint.pilotItemsMaxPerAttempt,
                cooldownDaysBeforeRetake: cooldownDays,
                minimumEligibleItemsPerSkillCefr: minimumEligible,
                referenceOnlyDisclaimer: true,
              })
            }
          >
            {t("assessments:catalog.blueprint.saveBlueprintBtn", {
              next: blueprint.versionNumber + 1,
            })}
          </Button>
        </div>
      </div>
    </div>
  );
}
