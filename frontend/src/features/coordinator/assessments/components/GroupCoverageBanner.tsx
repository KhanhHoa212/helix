import { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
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
import { computeCatalogApprovalPercent } from "../review/catalogReviewModel";

export interface GroupCoverageBannerProps {
  taxonomy: CatalogTaxonomySummaryDto;
  selection: CatalogViewSelection;
  activeCefrFilter?: CefrBand | "All";
  /** True when the list below is narrowed by a view or filter, so these whole-bank figures differ from it. */
  listNarrowed?: boolean;
  /** Opens the Skill x CEFR breakdown matrix immediately on mount (e.g., on the Coverage tab). */
  defaultMatrixOpen?: boolean;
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

function computeReadiness(
  approvedCount: number,
  missingBands: string[],
  missingSkills: string[],
) {
  if (approvedCount === 0) return "empty" as const;
  // A skill with nothing approved blocks the placement test more than a thin CEFR band does.
  if (missingSkills.length > 0) return "missingSkills" as const;
  if (missingBands.some((b) => CORE_CEFR_BANDS.includes(b as CefrBand))) {
    return "lowCoverage" as const;
  }
  return "ready" as const;
}

export function GroupCoverageBanner({
  taxonomy,
  selection,
  activeCefrFilter: activeCefr = "All",
  listNarrowed = false,
  defaultMatrixOpen = false,
  onSelectGroupAndCefr,
}: GroupCoverageBannerProps) {
  const { t } = useTranslation();
  const [matrixOpen, setMatrixOpen] = useState(defaultMatrixOpen);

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
  const approvedCefrCounts = selectedSkillBranch
    ? selectedSkillBranch.approvedCefrCounts
    : taxonomy.approvedCefrCounts;

  const missingCoreBands = CORE_CEFR_BANDS.filter(
    (band) => (approvedCefrCounts?.[band] ?? 0) === 0,
  );
  const isPlacementOverview =
    !selectedSkillBranch && taxonomy.bankType === "Placement";
  // Only the skills the placement test draws on; a deferred skill is expected to be empty.
  const missingSkills = isPlacementOverview
    ? (taxonomy.placementSkills ?? []).filter(
        (code) =>
          (taxonomy.skills.find((s) => s.skillCode === code)?.approvedCount ??
            0) === 0,
      )
    : [];
  const readiness = computeReadiness(
    approvedCount,
    missingCoreBands,
    missingSkills,
  );

  const orderedBranches = SKILL_ORDER.map((skillCode) =>
    taxonomy.skills.find((s) => s.skillCode === skillCode),
  ).filter((b): b is NonNullable<typeof b> => Boolean(b));

  const title = selectedSkillBranch
    ? t(`assessments:catalog.skillName.${selectedSkillBranch.skillCode}`)
    : t("assessments:catalog.coverageBanner.bankOverview");

  const approvalPercent = computeCatalogApprovalPercent(
    approvedCount,
    totalCount,
  );

  return (
    <section
      aria-label={title}
      className="space-y-2.5 rounded-2xl border border-line bg-surface px-4 py-3 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-ink">{title}</h2>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                readiness === "ready"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : readiness === "lowCoverage" || readiness === "missingSkills"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-line bg-surface-muted text-ink-muted",
              )}
            >
              {readiness === "ready" ? (
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              )}
              <span>
                {readiness === "ready"
                  ? t(
                      isPlacementOverview
                        ? "assessments:catalog.coverageBanner.skillsReadyBadge"
                        : "assessments:catalog.coverageBanner.approvedAllBandsBadge",
                    )
                  : readiness === "missingSkills"
                    ? t(
                        "assessments:catalog.coverageBanner.skillsMissingBadge",
                        {
                          skills: missingSkills
                            .map((code) =>
                              t(`assessments:catalog.skillName.${code}`),
                            )
                            .join(", "),
                        },
                      )
                    : readiness === "lowCoverage"
                      ? t(
                          "assessments:catalog.coverageBanner.missingBandsShort",
                          { bands: missingCoreBands.join(", ") },
                        )
                      : t("assessments:catalog.readiness.empty")}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            <span className="font-semibold text-ink tabular-nums">
              {t("assessments:catalog.coverageBanner.approvedQuestions", {
                approved: approvedCount,
                total: totalCount,
              })}
            </span>
            {totalCount > 0 && (
              <span
                className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-surface-muted sm:inline-block"
                aria-hidden="true"
              >
                <span
                  className={cn(
                    "block h-full rounded-full transition-all duration-300",
                    readiness === "ready" ? "bg-emerald-600" : "bg-brand-600",
                  )}
                  style={{ width: `${approvalPercent}%` }}
                />
              </span>
            )}
            {/* Sets and drafts are per-skill detail; the sidebar already shows the bank-wide draft count. */}
            {selectedSkillBranch && stimulusSetCount > 0 && (
              <span className="font-semibold text-brand-700 tabular-nums">
                {t("assessments:catalog.coverageBanner.stimulusSetsCount", {
                  count: stimulusSetCount,
                })}
              </span>
            )}
            {selectedSkillBranch && draftCount > 0 && (
              <span className="tabular-nums text-amber-800">
                {t("assessments:catalog.coverageBanner.draftPendingCount", {
                  count: draftCount,
                })}
              </span>
            )}
          </div>

          {/* Only needed while the list below shows a narrower slice than these whole-bank figures. */}
          {!selectedSkillBranch && listNarrowed && (
            <p className="text-[11px] leading-4 text-ink-subtle">
              {t("assessments:catalog.coverageBanner.bankOverviewHint")}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMatrixOpen((prev) => !prev)}
          aria-expanded={matrixOpen}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors duration-150",
            matrixOpen
              ? "border-brand-200 bg-brand-50 text-brand-800"
              : "border-line bg-surface-muted/70 text-ink-muted hover:border-line-dark hover:bg-surface-muted hover:text-ink",
          )}
        >
          <BarChart3
            className="h-3.5 w-3.5 text-brand-600"
            aria-hidden="true"
          />
          <span>
            {t(
              matrixOpen
                ? "assessments:catalog.coverageBanner.hideMatrix"
                : "assessments:catalog.coverageBanner.toggleMatrix",
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-3.5 w-3.5 transition-transform duration-150",
              matrixOpen && "rotate-180",
            )}
          />
        </button>
      </div>

      {/* Expandable Skill x CEFR Matrix */}
      {matrixOpen && (
        <div className="assessments-stage-enter space-y-2.5 border-t border-line pt-3">
          <div>
            <h3 className="text-xs font-bold text-ink">
              {t("assessments:catalog.coverageBanner.matrixTitle")}
            </h3>
            <p className="text-[11px] text-ink-subtle">
              {t("assessments:catalog.coverageBanner.matrixSubtitle")}
            </p>
            {isPlacementOverview && (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] font-medium tabular-nums">
                <span className="text-emerald-700">
                  {t("assessments:catalog.coverageBanner.eligibleLiveCount", {
                    count: taxonomy.eligibleCount,
                  })}
                </span>
                {(taxonomy.pilotCount ?? 0) > 0 && (
                  <span className="text-brand-700">
                    {t("assessments:catalog.coverageBanner.pilotCount", {
                      count: taxonomy.pilotCount ?? 0,
                    })}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] font-bold text-ink-subtle">
                  <th className="py-1.5 pr-3">
                    {t("assessments:catalog.coverageBanner.groupColumn")}
                  </th>
                  {ALL_CEFR_BANDS.map((band) => (
                    <th key={band} className="px-2 py-1.5 text-center">
                      {band}
                    </th>
                  ))}
                  <th className="py-1.5 pl-3 text-right">
                    {t(
                      "assessments:catalog.coverageBanner.approvedRatioColumn",
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {orderedBranches.map((branch) => {
                  const isRowActive =
                    selection.mode === "skill" &&
                    selection.skillCode === branch.skillCode;
                  return (
                    <tr
                      key={branch.skillCode}
                      className={cn(
                        "transition-colors",
                        isRowActive
                          ? "bg-brand-50/40"
                          : "hover:bg-surface-muted/70",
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
                          className="text-left font-bold text-ink transition-colors hover:text-brand-700"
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
                                "min-w-[2.75rem] rounded-lg px-1.5 py-0.5 text-[11px] font-semibold tabular-nums transition-colors duration-150",
                                isCellSelected
                                  ? "bg-brand-700 text-white"
                                  : cellApproved > 0
                                    ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                    : cellTotal > 0
                                      ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
                                      : "text-ink-subtle hover:bg-surface-muted",
                              )}
                            >
                              {cellApproved}/{cellTotal}
                            </button>
                          </td>
                        );
                      })}
                      <td className="py-1.5 pl-3 text-right font-bold tabular-nums text-ink-muted">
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
