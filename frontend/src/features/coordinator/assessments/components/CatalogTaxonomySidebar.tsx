import { useCatalogLookups } from "../editor/CatalogLookupContext";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderTree,
  Headphones,
  Layers,
  MessageSquareText,
  Search,
  Sparkles,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { catalogGroupLabel } from "../directory/catalogLabels";
import { normalizeCatalogSearch } from "../directory/catalogDirectoryModel";
import type {
  CatalogSkillCode,
  CatalogTaxonomySummaryDto,
} from "../types/catalog";

export type CatalogViewSelection =
  | { mode: "archived"; skillCode: null; groupKey: null }
  | { mode: "all"; skillCode: null; groupKey: null }
  | { mode: "needsReview"; skillCode: null; groupKey: null }
  | { mode: "uncategorized"; skillCode: null; groupKey: null }
  | { mode: "skill"; skillCode: CatalogSkillCode; groupKey: null }
  | { mode: "group"; skillCode: CatalogSkillCode; groupKey: string };

export interface CatalogTaxonomySidebarProps {
  taxonomy: CatalogTaxonomySummaryDto;
  selection: CatalogViewSelection;
  onSelect: (next: CatalogViewSelection) => void;
}

function skillIcon(code: CatalogSkillCode) {
  switch (code) {
    case "Grammar":
      return Sparkles;
    case "Vocabulary":
      return MessageSquareText;
    case "Reading":
      return BookOpen;
    case "Listening":
      return Headphones;
  }
}

export function CatalogTaxonomySidebar({
  taxonomy,
  selection,
  onSelect,
}: CatalogTaxonomySidebarProps) {
  const { t } = useTranslation();
  const { live } = useCatalogLookups();
  const [filterText, setFilterText] = useState("");
  const [expandedSkills, setExpandedSkills] = useState<
    Record<CatalogSkillCode, boolean>
  >({
    Grammar: true,
    Vocabulary: true,
    Reading: true,
    Listening: true,
  });

  const toggleSkillExpand = (code: CatalogSkillCode) => {
    setExpandedSkills((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const needsReviewTotal =
    taxonomy.inReviewCount + taxonomy.draftCount + taxonomy.needsChangesCount;

  const totalGroupsCount = useMemo(
    () => taxonomy.skills.reduce((sum, s) => sum + s.groups.length, 0),
    [taxonomy.skills],
  );

  return (
    <aside
      aria-label={t("assessments:catalog.sidebarTitle")}
      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-3.5"
    >
      <div className="flex items-center justify-between px-1.5 pt-0.5">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          <FolderTree className="h-3.5 w-3.5 text-slate-400" />
          <span>{t("assessments:catalog.sidebarTitle")}</span>
        </div>
      </div>

      {/* Operational Quick Views */}
      <div className="space-y-1">
        <button
          type="button"
          onClick={() =>
            onSelect({ mode: "all", skillCode: null, groupKey: null })
          }
          className={cn(
            "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
            selection.mode === "all"
              ? "border border-slate-300 bg-slate-100 text-slate-900 font-bold shadow-2xs ring-1 ring-slate-200/60"
              : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900",
          )}
        >
          <span className="flex items-center gap-2 truncate">
            <Layers
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                selection.mode === "all" ? "text-slate-800" : "text-slate-500",
              )}
            />
            <span className="truncate">
              {t("assessments:catalog.viewAllContent")}
            </span>
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums transition-colors",
              selection.mode === "all"
                ? "bg-slate-200/90 text-slate-900 font-extrabold"
                : "bg-slate-100 text-slate-600",
            )}
          >
            {taxonomy.totalItems}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            onSelect({ mode: "needsReview", skillCode: null, groupKey: null })
          }
          className={cn(
            "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
            selection.mode === "needsReview"
              ? "border border-amber-300 bg-amber-50/90 text-amber-950 font-bold shadow-2xs ring-1 ring-amber-200/60"
              : "text-slate-700 hover:bg-amber-50/60 hover:text-amber-900",
          )}
        >
          <span className="flex items-center gap-2 truncate">
            <Clock
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                selection.mode === "needsReview"
                  ? "text-amber-700"
                  : "text-amber-600",
              )}
            />
            <span className="truncate">
              {t("assessments:catalog.viewNeedsReview")}
            </span>
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums transition-colors",
              selection.mode === "needsReview"
                ? "bg-amber-200/80 text-amber-950 font-extrabold"
                : "bg-amber-100 text-amber-800",
            )}
          >
            {needsReviewTotal}
          </span>
        </button>

        {!live && (
          <button
            type="button"
            onClick={() =>
              onSelect({ mode: "archived", skillCode: null, groupKey: null })
            }
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold",
              selection.mode === "archived"
                ? "bg-slate-200 text-slate-900"
                : "text-slate-500 hover:bg-slate-100",
            )}
          >
            <span className="flex items-center gap-2">
              <Archive size={14} />
              {t("assessments:reviewFlow.archiveTitle")}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5">
              {taxonomy.archivedCount ?? 0}
            </span>
          </button>
        )}
        {taxonomy.uncategorizedCount > 0 && (
          <button
            type="button"
            onClick={() =>
              onSelect({
                mode: "uncategorized",
                skillCode: null,
                groupKey: null,
              })
            }
            className={cn(
              "w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
              selection.mode === "uncategorized"
                ? "border border-rose-300 bg-rose-50 text-rose-950 font-bold shadow-2xs ring-1 ring-rose-200/60"
                : "text-rose-700 hover:bg-rose-50/70 hover:text-rose-900",
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              <span className="truncate">
                {t("assessments:catalog.viewUncategorized")}
              </span>
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                selection.mode === "uncategorized"
                  ? "bg-rose-200/80 text-rose-950 font-extrabold"
                  : "bg-rose-100 text-rose-800",
              )}
            >
              {taxonomy.uncategorizedCount}
            </span>
          </button>
        )}
      </div>

      {/* Quick Group Search Input (Visible when topic count is larger) */}
      {totalGroupsCount > 4 && (
        <div className="relative pt-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={t("assessments:catalog.filterGroupsPlaceholder")}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none transition-colors"
          />
        </div>
      )}

      {/* Skill Branches & Subgroups */}
      <div className="border-t border-slate-100 pt-3 space-y-2">
        {taxonomy.skills.map((branch) => {
          const Icon = skillIcon(branch.skillCode);
          const isExpanded = expandedSkills[branch.skillCode];
          const isSkillSelected =
            selection.mode === "skill" &&
            selection.skillCode === branch.skillCode;

          const branchDrafts = Math.max(
            0,
            branch.totalCount - branch.approvedCount,
          );

          const filteredGroups = branch.groups.filter((grp) => {
            if (!filterText.trim()) return true;
            return normalizeCatalogSearch(
              `${catalogGroupLabel(t, grp.groupKey, grp.name)} ${grp.name} ${grp.groupKey}`,
            ).includes(normalizeCatalogSearch(filterText));
          });

          // Auto expand if search matches groups inside
          const hasSearchMatch =
            filterText.trim().length > 0 && filteredGroups.length > 0;
          const shouldShowContent = isExpanded || hasSearchMatch;

          return (
            <div
              key={branch.skillCode}
              className="rounded-xl border border-slate-100 bg-slate-50/50 p-1.5 space-y-1"
            >
              {/* Level 1: Skill Header */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleSkillExpand(branch.skillCode)}
                  aria-label={t(
                    `assessments:catalog.skillName.${branch.skillCode}`,
                  )}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
                >
                  {shouldShowContent ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelect({
                      mode: "skill",
                      skillCode: branch.skillCode,
                      groupKey: null,
                    })
                  }
                  title={t("assessments:catalog.approvedTooltip", {
                    approved: branch.approvedCount,
                    drafts: branchDrafts,
                  })}
                  className={cn(
                    "flex-1 flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                    isSkillSelected
                      ? "border border-indigo-200 bg-indigo-50 text-indigo-950 shadow-2xs ring-1 ring-indigo-200/60"
                      : "text-slate-800 hover:bg-white hover:text-slate-900",
                  )}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Icon
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        isSkillSelected ? "text-indigo-700" : "text-indigo-600",
                      )}
                    />
                    <span className="truncate">
                      {t(`assessments:catalog.skillName.${branch.skillCode}`)}
                    </span>
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    {branchDrafts > 0 && !isSkillSelected && (
                      <span className="rounded-md bg-amber-100 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                        {t("assessments:catalog.draftBadge", {
                          count: branchDrafts,
                        })}
                      </span>
                    )}
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                        isSkillSelected
                          ? "bg-indigo-100 text-indigo-900 font-extrabold border border-indigo-200/70"
                          : "bg-white text-slate-600 border border-slate-200/80",
                      )}
                    >
                      {branch.itemFormat === "stimulusSet"
                        ? t("assessments:directory.setAndQuestionCount", {
                            sets: branch.stimulusSetCount ?? 0,
                            questions: branch.totalCount,
                          })
                        : branch.totalCount}
                    </span>
                  </div>
                </button>
              </div>

              {/* Axis Caption */}
              {shouldShowContent && (
                <div className="px-2.5 pb-1 flex items-center justify-between text-[10px] font-medium text-slate-400">
                  <span>
                    {t(`assessments:catalog.axisLabel.${branch.axisKind}`)}
                  </span>
                  <span>{t("assessments:directory.questionUnit")}</span>
                </div>
              )}

              {/* Level 2: Skill-Specific Groups with Scroll Boundary */}
              {shouldShowContent && (
                <div className="space-y-0.5 pl-2 max-h-56 overflow-y-auto pr-1">
                  {filteredGroups.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-[11px] text-slate-400 italic">
                      {t("assessments:catalog.filters.reset")}
                    </div>
                  ) : (
                    filteredGroups.map((grp) => {
                      const isGroupSelected =
                        selection.mode === "group" &&
                        selection.skillCode === branch.skillCode &&
                        selection.groupKey === grp.groupKey;

                      const grpDrafts = Math.max(
                        0,
                        grp.totalCount - grp.approvedCount,
                      );

                      return (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() =>
                            onSelect({
                              mode: "group",
                              skillCode: branch.skillCode,
                              groupKey: grp.groupKey,
                            })
                          }
                          className={cn(
                            "w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                            isGroupSelected
                              ? "border border-indigo-200 bg-indigo-50 text-indigo-950 font-bold ring-1 ring-indigo-300/70 shadow-2xs"
                              : "text-slate-700 hover:bg-white hover:text-slate-900 font-medium",
                          )}
                        >
                          <span
                            className="min-w-0 leading-5"
                            title={catalogGroupLabel(t, grp.groupKey, grp.name)}
                          >
                            {catalogGroupLabel(t, grp.groupKey, grp.name)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {grpDrafts > 0 && !isGroupSelected && (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0"
                                title={t("assessments:catalog.draftBadge", {
                                  count: grpDrafts,
                                })}
                              />
                            )}
                            <span
                              className="text-[11px] font-semibold text-slate-500 tabular-nums"
                              title={
                                branch.itemFormat === "stimulusSet"
                                  ? t(
                                      "assessments:directory.setAndQuestionCount",
                                      {
                                        sets: grp.stimulusSetCount,
                                        questions: grp.totalCount,
                                      },
                                    )
                                  : undefined
                              }
                            >
                              {grp.totalCount}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
