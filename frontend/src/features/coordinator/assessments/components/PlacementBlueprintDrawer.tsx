import { useState } from "react";
import { Info, Settings2, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui";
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
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 bg-slate-50/80">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
              <Settings2 className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                {t("assessments:catalog.blueprint.versionBadge", {
                  version: blueprint.versionNumber,
                  author: blueprint.updatedByName,
                })}
              </span>
              <h2
                id="placement-blueprint-title"
                className="text-base sm:text-lg font-extrabold text-slate-900 mt-1"
              >
                {t("assessments:catalog.blueprint.drawerTitle")}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {t("assessments:catalog.blueprint.drawerSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common:actions.closeDialog")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* Reference-Only Policy Banner */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1.5">
            <div className="font-bold text-emerald-950 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              {t("assessments:catalog.blueprint.referenceBannerTitle")}
            </div>
            <p className="text-emerald-900 leading-relaxed">
              {t("assessments:catalog.blueprint.referenceBannerDesc")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="bp-time-limit"
                className="block font-bold text-slate-800"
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bp-stage1-band"
                className="block font-bold text-slate-800"
              >
                {t("assessments:catalog.blueprint.stage1BandLabel")}
              </label>
              <select
                id="bp-stage1-band"
                value={stage1InitialBand}
                onChange={(e) =>
                  setStage1InitialBand(e.target.value as CefrBand)
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 font-semibold"
              >
                {ALL_CEFR_BANDS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3-Stage Adaptive Routing */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">
                {t("assessments:catalog.blueprint.stageCountsLabel")}
              </span>
              <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                {t("assessments:catalog.blueprint.totalQuestionsLabel")}:{" "}
                {totalQuestionsTarget}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Stage 1 (Anchor)
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={stage1ItemCount}
                  onChange={(e) =>
                    setStage1ItemCount(Math.max(2, Number(e.target.value)))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Stage 2 (Adaptive)
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={stage2ItemCount}
                  onChange={(e) =>
                    setStage2ItemCount(Math.max(2, Number(e.target.value)))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Stage 3 (Refinement)
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={stage3ItemCount}
                  onChange={(e) =>
                    setStage3ItemCount(Math.max(2, Number(e.target.value)))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="bp-min-coverage"
                className="block font-bold text-slate-800"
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bp-cooldown"
                className="block font-bold text-slate-800"
              >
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 font-semibold"
              />
            </div>
          </div>

          {/* Pilot Calibration Toggle */}
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={allowPilotItems}
              onChange={(e) => setAllowPilotItems(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <div className="space-y-1">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-indigo-600" />
                {t("assessments:catalog.blueprint.allowPilotToggle", {
                  max: blueprint.pilotItemsMaxPerAttempt,
                })}
              </div>
              <p className="text-slate-600 leading-relaxed">
                {t("assessments:catalog.blueprint.allowPilotHelp")}
              </p>
            </div>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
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
