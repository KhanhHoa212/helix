import { useState } from "react";
import {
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

export function CatalogTaxonomySidebar({
  taxonomy,
  selection,
  activeCefr = "All",
  onSelect,
}: CatalogTaxonomySidebarProps) {
  const { t } = useTranslation();
  const [expandedSkills, setExpandedSkills] = useState<Record<string, boolean>>(
    {
      Grammar: true,
      Vocabulary: true,
      Reading: true,
      Listening: true,
    },
  );

  const toggleSkill = (skillCode: CatalogSkillCode) =>
    setExpandedSkills((prev) => ({ ...prev, [skillCode]: !prev[skillCode] }));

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
              defaultValue: "Skills & CEFR",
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
            const isExpanded =
              expandedSkills[branch.skillCode] ?? isSkillSelected;

            return (
              <div
                key={branch.skillCode}
                data-sidebar-skill={branch.skillCode}
                className="rounded-xl border border-slate-100 bg-slate-50/40 p-1"
              >
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${t(`assessments:catalog.toggleCefrLevels`)} · ${t(`assessments:catalog.skillName.${branch.skillCode}`)}`}
                    aria-expanded={isExpanded}
                    onClick={() => toggleSkill(branch.skillCode)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 transition-colors"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onSelect(
                        { mode: "skill", skillCode: branch.skillCode },
                        "All",
                      )
                    }
                    aria-pressed={isSkillSelected && activeCefr === "All"}
                    title={t("assessments:catalog.approvedTooltip", {
                      approved: branch.approvedCount,
                      drafts: Math.max(
                        0,
                        branch.totalCount - branch.approvedCount,
                      ),
                    })}
                    className={cn(
                      "flex-1 min-w-0 flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors",
                      isSkillSelected && activeCefr === "All"
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : isSkillSelected
                          ? "bg-indigo-50 text-indigo-900"
                          : "text-slate-800 hover:bg-white",
                    )}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Icon
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          isSkillSelected && activeCefr === "All"
                            ? "text-white"
                            : "text-indigo-600",
                        )}
                      />
                      <span className="truncate">
                        {t(`assessments:catalog.skillName.${branch.skillCode}`)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                        isSkillSelected && activeCefr === "All"
                          ? "bg-indigo-500 text-white"
                          : "bg-white text-slate-700 ring-1 ring-slate-200/80",
                      )}
                    >
                      {branch.approvedCount}/{branch.totalCount}
                    </span>
                  </button>
                </div>

                {isExpanded && (
                  <ul className="mt-1 space-y-0.5 pl-6 pr-0.5 pb-0.5">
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
                              "w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs transition-colors",
                              isBandActive
                                ? "bg-indigo-600 text-white font-bold shadow-2xs"
                                : total > 0
                                  ? "text-slate-700 hover:bg-white font-medium"
                                  : "text-slate-400 hover:bg-white/70",
                            )}
                          >
                            <span className="font-semibold tracking-tight">
                              {band}
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums text-[11px]">
                              <span
                                className={cn(
                                  "font-semibold",
                                  isBandActive
                                    ? "text-emerald-100"
                                    : approved > 0
                                      ? "text-emerald-700"
                                      : "text-slate-400",
                                )}
                              >
                                {approved}
                              </span>
                              <span
                                className={
                                  isBandActive
                                    ? "text-indigo-200"
                                    : "text-slate-300"
                                }
                              >
                                /
                              </span>
                              <span
                                className={cn(
                                  "font-semibold",
                                  isBandActive
                                    ? "text-white"
                                    : total > 0
                                      ? "text-slate-700"
                                      : "text-slate-400",
                                )}
                              >
                                {total}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
