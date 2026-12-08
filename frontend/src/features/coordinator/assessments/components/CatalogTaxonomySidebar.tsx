import { useState } from "react";
import {
  AlertTriangle,
  Archive,
  ChevronRight,
  Clock,
  Layers,
} from "lucide-react";
import { catalogSkillIcon } from "./SkillBadge";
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
  embedded?: boolean;
  onSelect: (next: CatalogViewSelection, cefr?: CefrBand | "All") => void;
}

const SKILL_ORDER: CatalogSkillCode[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
];

const SKILL_ICON_TONE: Record<
  CatalogSkillCode,
  { idle: string; active: string }
> = {
  Grammar: {
    idle: "bg-brand-50 text-brand-600",
    active: "bg-brand-600 text-white",
  },
  Vocabulary: {
    idle: "bg-accent-100 text-accent-700",
    active: "bg-brand-600 text-white",
  },
  Reading: {
    idle: "bg-teal-50 text-teal-600",
    active: "bg-brand-600 text-white",
  },
  Listening: {
    idle: "bg-amber-50 text-amber-600",
    active: "bg-brand-600 text-white",
  },
};

/**
 * Mentor ClassMasterPanel-aligned taxonomy list: clean rounded-xl rows with
 * circular status indicators and compact inline CEFR sub-tiles.
 */
export function CatalogTaxonomySidebar({
  taxonomy,
  selection,
  activeCefr = "All",
  embedded = false,
  onSelect,
}: CatalogTaxonomySidebarProps) {
  const { t } = useTranslation();
  const [toggledSkills, setToggledSkills] = useState<Record<string, boolean>>(
    {},
  );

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
      className={cn(
        "space-y-2.5",
        !embedded && "rounded-2xl border border-line bg-surface p-2",
      )}
    >
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => onSelect({ mode: "all", skillCode: null }, "All")}
          aria-pressed={selection.mode === "all" && activeCefr === "All"}
          className={cn(
            "relative flex min-h-10 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors",
            selection.mode === "all"
              ? "border-line-dark bg-surface-muted text-ink shadow-xs"
              : "border-transparent text-ink-muted hover:bg-surface-hover hover:text-ink",
          )}
        >
          {selection.mode === "all" && (
            <span
              className="absolute inset-y-2 left-0.5 w-1 rounded-full bg-brand-600"
              aria-hidden="true"
            />
          )}
          <Layers
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0",
              selection.mode === "all" ? "text-brand-600" : "text-ink-subtle",
            )}
          />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              selection.mode === "all" ? "font-semibold" : "font-medium",
            )}
          >
            {t("assessments:catalog.viewAllContent")}
          </span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-muted">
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
            "relative flex min-h-10 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors",
            selection.mode === "needsReview"
              ? "border-line-dark bg-surface-muted text-ink shadow-xs"
              : "border-transparent text-ink-muted hover:bg-surface-hover hover:text-ink",
          )}
        >
          {selection.mode === "needsReview" && (
            <span
              className="absolute inset-y-2 left-0.5 w-1 rounded-full bg-brand-600"
              aria-hidden="true"
            />
          )}
          <Clock
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0",
              selection.mode === "needsReview"
                ? "text-brand-600"
                : pendingCount > 0
                  ? "text-amber-500"
                  : "text-ink-subtle",
            )}
          />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              selection.mode === "needsReview"
                ? "font-semibold"
                : "font-medium",
            )}
          >
            {t("assessments:catalog.viewNeedsReview")}
          </span>
          <span
            className={cn(
              "shrink-0 text-xs font-semibold tabular-nums",
              pendingCount > 0 ? "text-amber-700" : "text-ink-muted",
            )}
          >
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
              "flex min-h-9 w-full items-center gap-2 rounded-xl border border-transparent px-2.5 py-1.5 text-left transition-colors",
              selection.mode === "archived"
                ? "border-brand-100 bg-brand-50 text-ink"
                : "text-ink-muted hover:bg-slate-50 hover:text-ink",
            )}
          >
            <Archive
              aria-hidden="true"
              className="size-3.5 shrink-0 text-slate-400"
            />
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-xs",
                selection.mode === "archived" && "font-semibold",
              )}
            >
              {t("assessments:reviewFlow.archiveTitle")}
            </span>
            <span className="shrink-0 text-[11px] font-medium tabular-nums text-ink-muted">
              {retiredCount}
            </span>
          </button>
        )}
      </div>

      <div className="space-y-1">
        <h3 className="px-2 pb-0.5 pt-1 text-[10px] font-medium uppercase tracking-wide text-ink-muted">
          {t("assessments:catalog.skillsAndCefrHeading", {
            defaultValue: "Skills",
          })}
        </h3>

        <ul className="m-0 space-y-0.5 p-0">
          {orderedBranches.map((branch) => {
            const isSkillSelected =
              selection.mode === "skill" &&
              selection.skillCode === branch.skillCode;
            const isFullySelected = isSkillSelected && activeCefr === "All";
            const hasContent = branch.totalCount > 0;
            const SkillIcon = catalogSkillIcon(branch.skillCode);
            const iconTone = SKILL_ICON_TONE[branch.skillCode];
            const defaultExpanded = isSkillSelected;
            const isExpanded =
              hasContent &&
              (toggledSkills[branch.skillCode] ?? defaultExpanded);
            const needsContent =
              taxonomy.bankType === "Placement" &&
              branch.approvedCount === 0 &&
              (taxonomy.placementSkills?.includes(branch.skillCode) ?? false);

            return (
              <li key={branch.skillCode} className="space-y-1">
                <div
                  className={cn(
                    "flex items-center gap-1 rounded-xl border border-transparent px-1 transition-colors",
                    isSkillSelected
                      ? "border-brand-100 bg-brand-50 text-ink"
                      : "text-ink-muted hover:bg-slate-50",
                  )}
                >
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
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-2 px-1.5 py-1 text-left focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
                        isSkillSelected ? iconTone.active : iconTone.idle,
                      )}
                    >
                      <SkillIcon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "flex items-center gap-1 truncate text-xs leading-4",
                          isSkillSelected
                            ? "font-semibold text-ink"
                            : "text-ink",
                        )}
                      >
                        <span className="truncate">
                          {t(
                            `assessments:catalog.skillName.${branch.skillCode}`,
                          )}
                        </span>
                        {needsContent && (
                          <AlertTriangle
                            aria-hidden="true"
                            className="size-3 shrink-0 text-amber-500"
                          />
                        )}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-3 tabular-nums text-ink-muted">
                        {branch.approvedCount}/{branch.totalCount}
                      </span>
                    </span>
                  </button>

                  {hasContent && (
                    <button
                      type="button"
                      aria-label={`${t("assessments:catalog.toggleCefrLevels")} · ${t(`assessments:catalog.skillName.${branch.skillCode}`)}`}
                      aria-expanded={isExpanded}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSkill(branch.skillCode, isExpanded);
                      }}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-white/80 hover:text-ink"
                    >
                      <ChevronRight
                        aria-hidden="true"
                        className={cn(
                          "size-3.5 transition-transform duration-150",
                          isExpanded && "rotate-90",
                        )}
                      />
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="assessments-fade-enter px-1 pb-1">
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
                                "flex min-h-[34px] w-full flex-col items-center justify-center rounded-lg border px-0.5 py-0.5 text-center transition-colors",
                                isBandActive
                                  ? "border-brand-600 bg-brand-600 font-bold text-white"
                                  : total > 0
                                    ? "border-line bg-white text-ink hover:border-brand-300 hover:bg-brand-50/50"
                                    : "border-line/50 bg-slate-50 text-ink-subtle",
                              )}
                            >
                              <span className="text-[10px] leading-tight">
                                {band}
                              </span>
                              <span
                                className={cn(
                                  "text-[9px] leading-tight tabular-nums",
                                  isBandActive
                                    ? "text-brand-100"
                                    : approved > 0
                                      ? "text-emerald-700"
                                      : "text-ink-subtle",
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
                            "flex min-h-[34px] w-full flex-col items-center justify-center rounded-lg border px-0.5 py-0.5 text-center transition-colors",
                            isFullySelected
                              ? "border-brand-500 bg-brand-50 font-semibold text-brand-800"
                              : "border-dashed border-line-dark bg-slate-50 text-ink-muted hover:bg-white",
                          )}
                        >
                          <span className="text-[9.5px] font-semibold leading-tight">
                            {t("assessments:catalog.sidebarAllCefr")}
                          </span>
                        </button>
                      </li>
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
