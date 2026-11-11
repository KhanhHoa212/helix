import { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import {
  ALL_CEFR_BANDS,
  type CatalogSkillCode,
  type CatalogTaxonomySummaryDto,
  type CefrBand,
} from "../types/catalog";
import type { CatalogViewSelection } from "./CatalogTaxonomySidebar";

export interface GroupCoverageBannerProps {
  taxonomy: CatalogTaxonomySummaryDto;
  selection: CatalogViewSelection;
  activeCefrFilter?: CefrBand | "All";
  onSelectGroupAndCefr: (
    nextSelection: CatalogViewSelection,
    cefr: CefrBand | "All",
  ) => void;
}

const CORE_CEFR_BANDS: CefrBand[] = ["A1", "A2", "B1", "B2"];
const SKILL_ORDER: CatalogSkillCode[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
];

function computeReadiness(approvedCount: number, missingBands: string[]) {
  if (approvedCount === 0) return "empty" as const;
  if (missingBands.some((b) => CORE_CEFR_BANDS.includes(b as CefrBand))) {
    return "lowCoverage" as const;
  }
  return "ready" as const;
}

export function GroupCoverageBanner({
  taxonomy,
  selection,
  activeCefrFilter: activeCefr = "All",
  onSelectGroupAndCefr,
}: GroupCoverageBannerProps) {
  const { t } = useTranslation();
  const [matrixOpen, setMatrixOpen] = useState(false);

  const selectedSkillBranch =
    selection.mode === "skill"
      ? (taxonomy.skills.find((s) => s.skillCode === selection.skillCode) ??
        null)
      : null;

  const approvedCount = selectedSkillBranch
    ? selectedSkillBranch.approvedCount
    : taxonomy.approvedCount;
  const totalCount = selectedSkillBranch
    ? selectedSkillBranch.totalCount
    : taxonomy.totalItems;
  const draftCount = Math.max(0, totalCount - approvedCount);
  const stimulusSetCount =
    (selectedSkillBranch
      ? selectedSkillBranch.stimulusSetCount
      : taxonomy.stimulusSetCount) ?? 0;
  const cefrCounts = selectedSkillBranch
    ? selectedSkillBranch.cefrCounts
    : taxonomy.cefrCounts;
  const approvedCefrCounts = selectedSkillBranch
    ? selectedSkillBranch.approvedCefrCounts
    : taxonomy.approvedCefrCounts;

  const missingCoreBands = CORE_CEFR_BANDS.filter(
    (band) => (approvedCefrCounts?.[band] ?? 0) === 0,
  );
  const readiness = computeReadiness(approvedCount, missingCoreBands);

  const orderedBranches = SKILL_ORDER.map((skillCode) =>
    taxonomy.skills.find((s) => s.skillCode === skillCode),
  ).filter((b): b is NonNullable<typeof b> => Boolean(b));

  const title = selectedSkillBranch
    ? t(`assessments:catalog.skillName.${selectedSkillBranch.skillCode}`)
    : t("assessments:catalog.coverageBanner.bankOverview");

  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">{title}</h2>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                readiness === "ready"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : readiness === "lowCoverage"
                    ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                    : "bg-slate-100 text-slate-600",
              )}
            >
              {readiness === "ready" ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              <span>{t(`assessments:catalog.readiness.${readiness}`)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {t("assessments:catalog.coverageBanner.approvedQuestions", {
                approved: approvedCount,
                total: totalCount,
              })}
            </span>
            {stimulusSetCount > 0 && (
              <span className="text-indigo-700 font-semibold">
                {t("assessments:catalog.coverageBanner.stimulusSetsCount", {
                  count: stimulusSetCount,
                })}
              </span>
            )}
            {draftCount > 0 && (
              <span>
                {t("assessments:catalog.coverageBanner.draftPendingCount", {
                  count: draftCount,
                })}
              </span>
            )}
            {!selectedSkillBranch && taxonomy.bankType === "Placement" && (
              <>
                <span className="text-emerald-700 font-medium">
                  {t("assessments:catalog.coverageBanner.eligibleLiveCount", {
                    count: taxonomy.eligibleCount,
                  })}
                </span>
                {(taxonomy.pilotCount ?? 0) > 0 && (
                  <span className="text-sky-700 font-medium">
                    {t("assessments:catalog.coverageBanner.pilotCount", {
                      count: taxonomy.pilotCount ?? 0,
                    })}
                  </span>
                )}
              </>
            )}
          </div>

          {!selectedSkillBranch && (
            <p className="text-[11px] text-slate-500">
              {t("assessments:catalog.coverageBanner.bankOverviewHint")}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMatrixOpen((prev) => !prev)}
          aria-expanded={matrixOpen}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
          <span>
            {t(
              matrixOpen
                ? "assessments:catalog.coverageBanner.hideMatrix"
                : "assessments:catalog.coverageBanner.toggleMatrix",
            )}
          </span>
          {matrixOpen ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Interactive CEFR Bar for current skill or whole bank */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold text-slate-500">
          {t("assessments:catalog.coverageBanner.cefrDistribution")}:
        </span>
        {ALL_CEFR_BANDS.map((band) => {
          const total = cefrCounts?.[band] ?? 0;
          const approved = approvedCefrCounts?.[band] ?? 0;
          const isActive = activeCefr === band;
          const targetSelection: CatalogViewSelection = selectedSkillBranch
            ? { mode: "skill", skillCode: selectedSkillBranch.skillCode }
            : selection.mode === "needsReview"
              ? { mode: "needsReview", skillCode: null }
              : { mode: "all", skillCode: null };

          return (
            <button
              key={band}
              type="button"
              onClick={() =>
                onSelectGroupAndCefr(targetSelection, isActive ? "All" : band)
              }
              aria-pressed={isActive}
              aria-label={t("assessments:catalog.cefrLevelSummary", {
                level: band,
                approved,
                total,
              })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors",
                isActive
                  ? "border-indigo-600 bg-indigo-600 text-white font-bold"
                  : total > 0
                    ? "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                    : "border-slate-100 bg-slate-50/70 text-slate-400 hover:bg-slate-100",
              )}
            >
              <span className="font-bold">{band}</span>
              <span
                className={cn(
                  "tabular-nums text-[11px]",
                  isActive
                    ? "text-indigo-100"
                    : approved > 0
                      ? "text-emerald-700 font-semibold"
                      : "text-slate-400",
                )}
              >
                {approved}/{total}
              </span>
            </button>
          );
        })}
      </div>

      {missingCoreBands.length > 0 ? (
        <p className="text-xs font-medium text-amber-800">
          {t("assessments:catalog.coverageBanner.missingBands", {
            bands: missingCoreBands.join(", "),
          })}
        </p>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <Sparkles className="h-3.5 w-3.5" />
          <span>
            {t("assessments:catalog.coverageBanner.allCoreBandsCovered")}
          </span>
        </p>
      )}

      {/* Expandable Skill × CEFR Matrix */}
      {matrixOpen && (
        <div className="border-t border-slate-100 pt-3 space-y-2">
          <div>
            <h3 className="text-xs font-bold text-slate-800">
              {t("assessments:catalog.coverageBanner.matrixTitle")}
            </h3>
            <p className="text-[11px] text-slate-500">
              {t("assessments:catalog.coverageBanner.matrixSubtitle")}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="py-1.5 pr-3">
                    {t("assessments:catalog.coverageBanner.groupColumn")}
                  </th>
                  {ALL_CEFR_BANDS.map((band) => (
                    <th key={band} className="px-2 py-1.5 text-center">
                      {band}
                    </th>
                  ))}
                  <th className="pl-3 py-1.5 text-right">
                    {t(
                      "assessments:catalog.coverageBanner.approvedRatioColumn",
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orderedBranches.map((branch) => {
                  const isRowActive =
                    selection.mode === "skill" &&
                    selection.skillCode === branch.skillCode;
                  return (
                    <tr
                      key={branch.skillCode}
                      className={cn(
                        isRowActive ? "bg-indigo-50/40" : "hover:bg-slate-50",
                      )}
                    >
                      <td className="py-1.5 pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectGroupAndCefr(
                              { mode: "skill", skillCode: branch.skillCode },
                              "All",
                            )
                          }
                          className="font-bold text-slate-800 hover:text-indigo-700 text-left"
                        >
                          {t(
                            `assessments:catalog.skillName.${branch.skillCode}`,
                          )}
                        </button>
                      </td>
                      {ALL_CEFR_BANDS.map((band) => {
                        const cellTotal = branch.cefrCounts?.[band] ?? 0;
                        const cellApproved =
                          branch.approvedCefrCounts?.[band] ?? 0;
                        const isCellSelected =
                          isRowActive && activeCefr === band;

                        return (
                          <td key={band} className="px-1 py-1 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onSelectGroupAndCefr(
                                  {
                                    mode: "skill",
                                    skillCode: branch.skillCode,
                                  },
                                  band,
                                )
                              }
                              className={cn(
                                "min-w-[2.75rem] rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums transition-colors",
                                isCellSelected
                                  ? "bg-indigo-600 text-white"
                                  : cellApproved > 0
                                    ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                    : cellTotal > 0
                                      ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
                                      : "text-slate-400 hover:bg-slate-100",
                              )}
                            >
                              {cellApproved}/{cellTotal}
                            </button>
                          </td>
                        );
                      })}
                      <td className="pl-3 py-1.5 text-right font-bold tabular-nums text-slate-700">
                        {branch.approvedCount}/{branch.totalCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
