import { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { catalogGroupLabel } from "../directory/catalogLabels";
import {
  ALL_CEFR_BANDS,
  type CatalogTaxonomySummaryDto,
  type CefrBand,
  type SkillGroupSummaryDto,
} from "../types/catalog";
import type { CatalogViewSelection } from "./CatalogTaxonomySidebar";

export interface GroupCoverageBannerProps {
  taxonomy: CatalogTaxonomySummaryDto;
  selection: CatalogViewSelection;
  activeCefrFilter: CefrBand | "All";
  onSelectGroupAndCefr: (
    nextSelection: CatalogViewSelection,
    cefr?: CefrBand | "All",
  ) => void;
}

export function GroupCoverageBanner({
  taxonomy,
  selection,
  activeCefrFilter,
  onSelectGroupAndCefr,
}: GroupCoverageBannerProps) {
  const { t } = useTranslation();
  const [showFullMatrix, setShowFullMatrix] = useState(false);

  const allGroups: SkillGroupSummaryDto[] = taxonomy.skills.flatMap(
    (s) => s.groups,
  );

  const scopedGroups =
    selection.mode === "group"
      ? allGroups.filter(
          (g) =>
            g.skillCode === selection.skillCode &&
            g.groupKey === selection.groupKey,
        )
      : selection.mode === "skill"
        ? allGroups.filter((g) => g.skillCode === selection.skillCode)
        : allGroups;

  const aggregatedCefr: Record<CefrBand, number> = {
    PreA1: 0,
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  };

  const aggregatedApprovedCefr: Record<CefrBand, number> = {
    PreA1: 0,
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  };

  let totalInScope = 0;
  let approvedInScope = 0;
  let eligibleInScope = 0;
  let pilotInScope = 0;
  let setsInScope = 0;

  for (const grp of scopedGroups) {
    totalInScope += grp.totalCount;
    approvedInScope += grp.approvedCount;
    eligibleInScope += grp.eligibleCount ?? grp.approvedCount;
    pilotInScope += grp.pilotCount ?? 0;
    setsInScope += grp.stimulusSetCount;
    for (const band of ALL_CEFR_BANDS) {
      aggregatedCefr[band] += grp.cefrCounts[band] ?? 0;
      aggregatedApprovedCefr[band] += grp.approvedCefrCounts?.[band] ?? 0;
    }
  }

  // A set can cover several objective groups: group set totals are not additive.
  const skillScope =
    selection.mode === "skill" || selection.mode === "group"
      ? taxonomy.skills.find((skill) => skill.skillCode === selection.skillCode)
      : null;
  if (selection.mode === "skill") {
    setsInScope = skillScope?.stimulusSetCount ?? 0;
    totalInScope = skillScope?.totalCount ?? 0;
    approvedInScope = skillScope?.approvedCount ?? 0;
  } else if (selection.mode !== "group") {
    setsInScope = taxonomy.stimulusSetCount ?? 0;
    totalInScope = taxonomy.totalItems;
    approvedInScope = taxonomy.approvedCount;
    eligibleInScope = taxonomy.eligibleCount ?? eligibleInScope;
    pilotInScope = taxonomy.pilotCount ?? pilotInScope;
    for (const band of ALL_CEFR_BANDS) {
      aggregatedCefr[band] =
        taxonomy.cefrCounts?.[band] ?? aggregatedCefr[band];
      aggregatedApprovedCefr[band] =
        taxonomy.approvedCefrCounts?.[band] ?? aggregatedApprovedCefr[band];
    }
  }
  const operationalView = ["needsReview", "uncategorized", "archived"].includes(
    selection.mode,
  );

  const coreBands: CefrBand[] = ["A1", "A2", "B1", "B2"];
  const missingCoreBands = coreBands.filter(
    (band) => aggregatedApprovedCefr[band] === 0,
  );

  const selectedGroupSingle =
    selection.mode === "group" ? scopedGroups[0] : null;
  const selectedSkillBranch =
    selection.mode === "skill" || selection.mode === "group"
      ? taxonomy.skills.find((s) => s.skillCode === selection.skillCode)
      : null;

  const headingTitle = selectedGroupSingle
    ? `${t(`assessments:catalog.skillName.${selectedGroupSingle.skillCode}`)} › ${catalogGroupLabel(t, selectedGroupSingle.groupKey, selectedGroupSingle.name)}`
    : selectedSkillBranch
      ? t(`assessments:catalog.skillName.${selectedSkillBranch.skillCode}`)
      : operationalView
        ? t("assessments:catalog.coverageBanner.bankOverview")
        : t("assessments:catalog.viewAllContent");

  const headingSubtitle = operationalView
    ? t("assessments:catalog.coverageBanner.bankOverviewHint")
    : selectedGroupSingle
      ? selectedGroupSingle.description
      : selectedSkillBranch
        ? `${t(`assessments:catalog.axisLabel.${selectedSkillBranch.axisKind}`)} · ${t(`assessments:catalog.formatBadge.${selectedSkillBranch.itemFormat}`)}`
        : taxonomy.bankType === "Practice"
          ? t("assessments:catalog.isolationNoticePractice")
          : t("assessments:catalog.isolationNoticePlacement");

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      {/* Top Row: Scope Title & Matrix Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              {headingTitle}
            </h2>
            {selectedSkillBranch && (
              <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                <Layers className="h-3 w-3" />
                {t(
                  `assessments:catalog.formatBadge.${selectedSkillBranch.itemFormat}`,
                )}
              </span>
            )}
            <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {t("assessments:catalog.coverageBanner.approvedQuestions", {
                approved: approvedInScope,
                total: totalInScope,
              })}
            </span>
            {setsInScope > 0 && (
              <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                {t("assessments:catalog.coverageBanner.stimulusSetsCount", {
                  count: setsInScope,
                })}
              </span>
            )}
          </div>
          {headingSubtitle && (
            <p className="text-xs text-slate-600">{headingSubtitle}</p>
          )}

          {/* Placement Bank Operational Breakdown */}
          {taxonomy.bankType === "Placement" && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-800">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                {t("assessments:catalog.coverageBanner.eligibleLiveCount", {
                  count: eligibleInScope,
                })}
              </span>
              {pilotInScope > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 font-bold text-sky-800">
                  {t("assessments:catalog.coverageBanner.pilotCount", {
                    count: pilotInScope,
                  })}
                </span>
              )}
              {totalInScope - approvedInScope > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-800">
                  {t("assessments:catalog.coverageBanner.draftPendingCount", {
                    count: totalInScope - approvedInScope,
                  })}
                </span>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowFullMatrix((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
          <span>
            {showFullMatrix
              ? t("assessments:catalog.coverageBanner.hideMatrix")
              : t("assessments:catalog.coverageBanner.toggleMatrix")}
          </span>
          {showFullMatrix ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* CEFR Distribution Pills & Missing Band Alert */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-slate-500 mr-1">
            {t("assessments:catalog.coverageBanner.cefrDistribution")}:
          </span>
          {ALL_CEFR_BANDS.map((band) => {
            const approved = aggregatedApprovedCefr[band];
            const total = aggregatedCefr[band];
            const isSelectedBand = activeCefrFilter === band;
            return (
              <button
                key={band}
                type="button"
                onClick={() =>
                  onSelectGroupAndCefr(selection, isSelectedBand ? "All" : band)
                }
                title={`${band}: ${approved}/${total}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-all",
                  isSelectedBand
                    ? "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-400/80 shadow-2xs font-extrabold"
                    : approved > 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-950 hover:border-emerald-300"
                      : total > 0
                        ? "border-amber-200 bg-amber-50 text-amber-950 hover:border-amber-300"
                        : "border-dashed border-slate-200 bg-white text-slate-400 hover:border-slate-300",
                )}
              >
                <span>{band}</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.2 text-[10px]",
                    isSelectedBand
                      ? "bg-indigo-200/90 text-indigo-950 font-extrabold"
                      : approved > 0
                        ? "bg-emerald-200/70 text-emerald-900"
                        : total > 0
                          ? "bg-amber-200/70 text-amber-900"
                          : "bg-slate-100 text-slate-400",
                  )}
                >
                  {total > approved ? `${approved}/${total}` : approved}
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs">
          {missingCoreBands.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              {t("assessments:catalog.coverageBanner.missingBands", {
                bands: missingCoreBands.join(", "),
              })}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              {t("assessments:catalog.coverageBanner.allCoreBandsCovered")}
            </span>
          )}
        </div>
      </div>

      {/* Collapsible Full Bank Coverage Matrix */}
      {showFullMatrix && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              {t("assessments:catalog.coverageBanner.matrixTitle")}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {t("assessments:catalog.coverageBanner.matrixSubtitle")}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold">
                  <th className="py-2 pr-3">
                    {t("assessments:catalog.coverageBanner.groupColumn")}
                  </th>
                  {ALL_CEFR_BANDS.map((band) => (
                    <th key={band} className="py-2 px-2 text-center">
                      {band}
                    </th>
                  ))}
                  <th className="py-2 pl-3 text-right">
                    {t(
                      "assessments:catalog.coverageBanner.approvedRatioColumn",
                      {
                        defaultValue: "Approved / Total",
                      },
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {allGroups.map((grp) => {
                  const grpApproved = grp.approvedCount;
                  const grpTotal = grp.totalCount;
                  return (
                    <tr
                      key={grp.id}
                      className="hover:bg-white/90 transition-colors"
                    >
                      <td className="py-2 pr-3 font-semibold text-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectGroupAndCefr(
                              {
                                mode: "group",
                                skillCode: grp.skillCode,
                                groupKey: grp.groupKey,
                              },
                              "All",
                            );
                            setShowFullMatrix(false);
                          }}
                          className="hover:text-indigo-600 text-left"
                        >
                          <span className="text-slate-400 font-normal mr-1.5">
                            {t(
                              `assessments:catalog.skillName.${grp.skillCode}`,
                            )}{" "}
                            ›
                          </span>
                          {catalogGroupLabel(t, grp.groupKey, grp.name)}
                        </button>
                      </td>
                      {ALL_CEFR_BANDS.map((band) => {
                        const app = grp.approvedCefrCounts?.[band] ?? 0;
                        const tot = grp.cefrCounts[band] ?? 0;
                        return (
                          <td key={band} className="py-1.5 px-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectGroupAndCefr(
                                  {
                                    mode: "group",
                                    skillCode: grp.skillCode,
                                    groupKey: grp.groupKey,
                                  },
                                  band,
                                );
                                setShowFullMatrix(false);
                              }}
                              title={`${band}: ${app}/${tot}`}
                              className={cn(
                                "inline-flex h-6 min-w-[28px] items-center justify-center rounded font-bold text-[11px]",
                                app > 0
                                  ? "bg-emerald-100 text-emerald-900"
                                  : tot > 0
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-slate-100 text-slate-400",
                              )}
                            >
                              {tot > app && app > 0
                                ? `${app}/${tot}`
                                : app > 0
                                  ? app
                                  : tot > 0
                                    ? `0/${tot}`
                                    : 0}
                            </button>
                          </td>
                        );
                      })}
                      <td className="py-2 pl-3 text-right">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums",
                            grpApproved === grpTotal && grpTotal > 0
                              ? "bg-emerald-100 text-emerald-800"
                              : grpApproved > 0
                                ? "bg-amber-100 text-amber-900"
                                : "bg-slate-100 text-slate-500",
                          )}
                        >
                          {grpApproved} / {grpTotal}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
