import { useState } from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Headphones,
  Layers,
  PenTool,
  SpellCheck,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import {
  ALL_CEFR_BANDS,
  type CatalogSkillCode,
  type CatalogTaxonomySummaryDto,
  type CefrBand,
} from "../types/catalog";

export type CatalogViewSelection =
  | { mode: "archived"; skillCode: null }
  | { mode: "all"; skillCode: null }
  | { mode: "needsReview"; skillCode: null }
  | { mode: "skill"; skillCode: CatalogSkillCode };

export interface CatalogTaxonomySidebarProps {
  taxonomy: CatalogTaxonomySummaryDto;
  selection: CatalogViewSelection;
  activeCefr?: CefrBand | "All";
  onSelect: (next: CatalogViewSelection, cefr?: CefrBand | "All") => void;
}

const SKILL_ORDER: CatalogSkillCode[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
];

function skillIcon(skillCode: CatalogSkillCode) {
  switch (skillCode) {
    case "Grammar":
      return PenTool;
    case "Vocabulary":
      return SpellCheck;
    case "Reading":
      return BookOpen;
    case "Listening":
      return Headphones;
  }
}

/**
 * Chooses what the list shows: a view (all, drafts, archive) or one skill. While a skill is selected its CEFR levels
 * appear underneath it as the only level filter; a skill × level overview of the whole bank lives in the coverage banner.
 */
export function CatalogTaxonomySidebar({
  taxonomy,
  selection,
  activeCefr = "All",
  onSelect,
}: CatalogTaxonomySidebarProps) {
  const { t } = useTranslation();
  const [toggledSkills, setToggledSkills] = useState<Record<string, boolean>>({});

  const toggleSkill = (skillCode: CatalogSkillCode, currentExpanded: boolean) =>
    setToggledSkills((prev) => ({ ...prev, [skillCode]: !currentExpanded }));

  const pendingCount = Math.max(
    0,
    taxonomy.totalItems - taxonomy.approvedCount,
  );
  const retiredCount = taxonomy.archivedCount ?? 0;

  const branchesBySkill = new Map(
    taxonomy.skills.map((branch) => [branch.skillCode, branch]),
  );
  const orderedBranches = SKILL_ORDER.map((skillCode) =>
    branchesBySkill.get(skillCode),
  ).filter((b): b is NonNullable<typeof b> => Boolean(b));

  return (
    <aside
      aria-label={t("assessments:catalog.sidebarTitle")}
      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-4"
    >
      <div className="space-y-1">
        <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {t("assessments:catalog.sidebarTitle")}
        </p>

        <button
          type="button"
          onClick={() => onSelect({ mode: "all", skillCode: null }, "All")}
          aria-pressed={selection.mode === "all" && activeCefr === "All"}
          className={cn(
            "w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors",
            selection.mode === "all"
              ? "bg-indigo-50 text-indigo-900 ring-1 ring-indigo-200"
              : "text-slate-700 hover:bg-slate-50",
          )}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Layers
              className={cn(
                "h-4 w-4 shrink-0",
                selection.mode === "all" ? "text-indigo-600" : "text-slate-400",
              )}
            />
            <span className="truncate">
              {t("assessments:catalog.viewAllContent")}
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">
            {taxonomy.totalItems}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            onSelect({ mode: "needsReview", skillCode: null }, "All")
          }
          aria-pressed={selection.mode === "needsReview"}
          className={cn(
            "w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors",
            selection.mode === "needsReview"
              ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
              : "text-slate-700 hover:bg-slate-50",
          )}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Clock
              className={cn(
                "h-4 w-4 shrink-0",
                selection.mode === "needsReview"
                  ? "text-amber-600"
                  : "text-slate-400",
              )}
            />
            <span className="truncate">
              {t("assessments:catalog.viewNeedsReview")}
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-amber-100/80 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-900">
            {pendingCount}
          </span>
        </button>

        {(retiredCount > 0 || selection.mode === "archived") && (
          <button
            type="button"
            onClick={() =>
              onSelect({ mode: "archived", skillCode: null }, "All")
            }
            aria-pressed={selection.mode === "archived"}
            className={cn(
              "w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors",
              selection.mode === "archived"
                ? "bg-slate-100 text-slate-900 ring-1 ring-slate-300"
                : "text-slate-700 hover:bg-slate-50",
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Archive className="h-4 w-4 shrink-0 text-slate-500" />
              <span className="truncate">
                {t("assessments:reviewFlow.archiveTitle")}
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">
              {retiredCount}
            </span>
          </button>
        )}
      </div>

      <div className="border-t border-slate-100 pt-3 space-y-2">
        <div className="flex items-center justify-between px-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {t("assessments:catalog.skillsAndCefrHeading", {
              defaultValue: "Skills",
            })}
          </span>
          <span className="text-[10px] font-medium text-slate-400">
            {t("assessments:catalog.approvedTotalLegend", {
              defaultValue: "Approved / Total",
            })}
          </span>
        </div>

        <div className="space-y-1.5">
          {orderedBranches.map((branch) => {
            const Icon = skillIcon(branch.skillCode);
            const isSkillSelected =
              selection.mode === "skill" &&
              selection.skillCode === branch.skillCode;
            const isFullySelected = isSkillSelected && activeCefr === "All";
            const hasContent = branch.totalCount > 0;
            const defaultExpanded = isSkillSelected;
            const isExpanded =
              hasContent && (toggledSkills[branch.skillCode] ?? defaultExpanded);
            const needsContent =
              taxonomy.bankType === "Placement" &&
              branch.approvedCount === 0 &&
              (taxonomy.placementSkills?.includes(branch.skillCode) ?? false);

            return (
              <div
                key={branch.skillCode}
                className={cn(
                  "rounded-xl border transition-colors",
                  isSkillSelected
                    ? "border-indigo-200/80 bg-indigo-50/30"
                    : "border-slate-100 bg-slate-50/40 hover:border-slate-200 hover:bg-slate-50/70",
                )}
              >
                <div className="flex items-center gap-1 p-1">
                  {hasContent ? (
                    <button
                      type="button"
                      aria-label={`${t("assessments:catalog.toggleCefrLevels")} · ${t(`assessments:catalog.skillName.${branch.skillCode}`)}`}
                      aria-expanded={isExpanded}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSkill(branch.skillCode, isExpanded);
                      }}
                      className={cn(
                        "rounded-lg p-1.5 transition-colors",
                        isExpanded
                          ? "text-indigo-600 hover:bg-white"
                          : "text-slate-400 hover:bg-white hover:text-slate-700",
                      )}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="w-6.5 shrink-0" aria-hidden="true" />
                  )}

                  <button
                    type="button"
                    data-sidebar-skill={branch.skillCode}
                    onClick={() => {
                      setToggledSkills((prev) => ({
                        ...prev,
                        [branch.skillCode]: true,
                      }));
                      onSelect(
                        { mode: "skill", skillCode: branch.skillCode },
                        "All",
                      );
                    }}
                    aria-pressed={isFullySelected}
                    title={t("assessments:catalog.approvedTooltip", {
                      approved: branch.approvedCount,
                      drafts: Math.max(
                        0,
                        branch.totalCount - branch.approvedCount,
                      ),
                    })}
                    className={cn(
                      "flex-1 min-w-0 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold transition-colors",
                      isFullySelected
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : isSkillSelected
                          ? "bg-indigo-100/70 text-indigo-900"
                          : hasContent
                            ? "text-slate-800 hover:bg-white"
                            : "text-slate-500 hover:bg-white",
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isFullySelected
                            ? "text-white"
                            : hasContent
                              ? "text-indigo-600"
                              : "text-slate-400",
                        )}
                      />
                      <span className="truncate">
                        {t(`assessments:catalog.skillName.${branch.skillCode}`)}
                      </span>
                      {needsContent && (
                        <>
                          <AlertTriangle
                            aria-hidden="true"
                            className={cn(
                              "h-3.5 w-3.5 shrink-0",
                              isFullySelected
                                ? "text-amber-200"
                                : "text-amber-500",
                            )}
                          />
                          <span className="sr-only">
                            {t("assessments:catalog.skillNeedsContent")}
                          </span>
                        </>
                      )}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                        isFullySelected
                          ? "bg-indigo-500 text-white"
                          : isSkillSelected
                            ? "bg-white text-indigo-900 ring-1 ring-indigo-200"
                            : hasContent
                              ? "bg-slate-100 text-slate-700"
                              : "bg-slate-100 text-slate-400",
                      )}
                    >
                      {branch.approvedCount}/{branch.totalCount}
                    </span>
                  </button>
                </div>

                {isExpanded && (
                  <div className="mt-0.5 border-t border-slate-100 p-1.5 pt-1">
                    <ul className="grid grid-cols-4 gap-1">
                      {ALL_CEFR_BANDS.map((band) => {
                        const total = branch.cefrCounts?.[band] ?? 0;
                        const approved = branch.approvedCefrCounts?.[band] ?? 0;
                        const isBandActive =
                          isSkillSelected && activeCefr === band;

                        return (
                          <li key={band}>
                            <button
                              type="button"
                              data-sidebar-skill-cefr={`${branch.skillCode}:${band}`}
                              aria-pressed={isBandActive}
                              aria-label={t(
                                "assessments:catalog.cefrLevelSummary",
                                {
                                  level: band,
                                  approved,
                                  total,
                                },
                              )}
                              title={t("assessments:catalog.cefrLevelSummary", {
                                level: band,
                                approved,
                                total,
                              })}
                              onClick={() =>
                                onSelect(
                                  {
                                    mode: "skill",
                                    skillCode: branch.skillCode,
                                  },
                                  isBandActive ? "All" : band,
                                )
                              }
                              className={cn(
                                "w-full min-h-[42px] flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center transition-all",
                                isBandActive
                                  ? "border-indigo-600 bg-indigo-600 text-white shadow-2xs font-bold"
                                  : total > 0
                                    ? "border-slate-200/90 bg-white text-slate-800 shadow-2xs hover:border-indigo-300 hover:bg-indigo-50/40"
                                    : "border-slate-200/50 bg-slate-50/60 text-slate-400 hover:bg-white hover:text-slate-600",
                              )}
                            >
                              <span
                                className={cn(
                                  "text-[11px] leading-tight tracking-tight",
                                  isBandActive
                                    ? "font-bold text-white"
                                    : total > 0
                                      ? "font-bold text-slate-800"
                                      : "font-medium text-slate-400",
                                )}
                              >
                                {band}
                              </span>
                              <span
                                className={cn(
                                  "text-[10px] leading-tight tabular-nums",
                                  isBandActive
                                    ? "text-indigo-100 font-semibold"
                                    : approved > 0
                                      ? "font-semibold text-emerald-700"
                                      : total > 0
                                        ? "font-medium text-slate-600"
                                        : "text-slate-400",
                                )}
                              >
                                {approved}/{total}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                      <li>
                        <button
                          type="button"
                          aria-pressed={isFullySelected}
                          onClick={() =>
                            onSelect(
                              {
                                mode: "skill",
                                skillCode: branch.skillCode,
                              },
                              "All",
                            )
                          }
                          className={cn(
                            "w-full min-h-[42px] flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center transition-all",
                            isFullySelected
                              ? "border-indigo-600 bg-indigo-50 text-indigo-900 font-bold ring-1 ring-indigo-200"
                              : "border-dashed border-slate-200 bg-slate-50/70 text-slate-500 hover:bg-white hover:text-slate-800 hover:border-slate-300",
                          )}
                        >
                          <span className="text-[10px] font-bold leading-tight">
                            {t("assessments:catalog.sidebarAllCefr")}
                          </span>
                          <span className="text-[10px] leading-tight tabular-nums text-slate-400">
                            {branch.approvedCount}/{branch.totalCount}
                          </span>
                        </button>
                      </li>
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
