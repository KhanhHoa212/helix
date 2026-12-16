import { ArrowRight, CheckCircle2, Clock, FileUp, List } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import {
  ALL_CEFR_BANDS,
  type CatalogSkillCode,
  type CatalogTaxonomySummaryDto,
} from "../types/catalog";
import { catalogSkillIcon } from "./SkillBadge";

const SKILL_ORDER: CatalogSkillCode[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
];

// Solid squircles, same treatment as the shared pill tabs.
const SKILL_TONE: Record<CatalogSkillCode, string> = {
  Grammar: "bg-brand-600 text-white",
  Vocabulary: "bg-orange-500 text-white",
  Reading: "bg-teal-600 text-white",
  Listening: "bg-amber-500 text-white",
};

export interface CatalogBankOverviewProps {
  taxonomy: CatalogTaxonomySummaryDto;
  onOpenSkill: (skill: CatalogSkillCode) => void;
  onOpenDrafts: () => void;
  onOpenAll: () => void;
  onAddFromDocument: () => void;
}

/**
 * Landing view of the question bank: one card per skill instead of a long
 * question list. A card opens that skill's questions.
 */
export function CatalogBankOverview({
  taxonomy,
  onOpenSkill,
  onOpenDrafts,
  onOpenAll,
  onAddFromDocument,
}: CatalogBankOverviewProps) {
  const { t } = useTranslation();
  const drafts = Math.max(0, taxonomy.totalItems - taxonomy.approvedCount);

  return (
    <div className="space-y-4" data-catalog-overview>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SKILL_ORDER.map((skill) => {
          const branch = taxonomy.skills.find((s) => s.skillCode === skill);
          const total = branch?.totalCount ?? 0;
          const approved = branch?.approvedCount ?? 0;
          const skillDrafts = Math.max(0, total - approved);
          const percent = total > 0 ? Math.round((approved / total) * 100) : 0;
          const Icon = catalogSkillIcon(skill);
          const name = t(`assessments:catalog.skillName.${skill}`);
          const bandCounts = ALL_CEFR_BANDS.map(
            (band) => branch?.cefrCounts?.[band] ?? 0,
          );
          const maxBand = Math.max(1, ...bandCounts);

          if (total === 0) {
            return (
              <div
                key={skill}
                data-overview-skill={skill}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-dashed border-line bg-surface p-4"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-xl opacity-60",
                      SKILL_TONE[skill],
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{name}</p>
                    <p className="text-xs text-ink-muted">
                      {t("assessments:catalog.overview.empty")}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  icon={FileUp}
                  onClick={onAddFromDocument}
                  className="w-full justify-center"
                >
                  {t("assessments:live.addFromDocument")}
                </Button>
              </div>
            );
          }

          return (
            <button
              key={skill}
              type="button"
              data-overview-skill={skill}
              onClick={() => onOpenSkill(skill)}
              aria-label={t("assessments:catalog.overview.openSkill", {
                skill: name,
              })}
              className="group flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:border-brand-300 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-xl",
                    SKILL_TONE[skill],
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{name}</p>
                  <p className="text-xs tabular-nums text-ink-muted">
                    <span className="font-semibold text-ink">{approved}</span>
                    {" / "}
                    {total}
                  </p>
                </div>
                <ArrowRight
                  className="size-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
                  aria-hidden="true"
                />
              </div>

              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label={t("assessments:catalog.approvedTotalLegend")}
                className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
              >
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${percent}%` }}
                />
              </div>

              {/* Questions per CEFR band, as tiny columns */}
              <div
                aria-label={t("assessments:catalog.overview.cefrSpread")}
                className="grid grid-cols-7 items-end gap-1"
              >
                {ALL_CEFR_BANDS.map((band, index) => {
                  const count = bandCounts[index];
                  return (
                    <div
                      key={band}
                      className="flex flex-col items-center gap-1"
                      title={`${band}: ${count}`}
                    >
                      <div className="flex h-8 w-full items-end">
                        <div
                          className={cn(
                            "w-full rounded-sm",
                            count > 0 ? "bg-brand-400" : "bg-line",
                          )}
                          style={{
                            height:
                              count > 0
                                ? `${Math.max(12, (count / maxBand) * 100)}%`
                                : "2px",
                          }}
                        />
                      </div>
                      <span className="text-[10px] font-medium leading-none text-ink-subtle">
                        {band}
                      </span>
                    </div>
                  );
                })}
              </div>

              {skillDrafts > 0 ? (
                <span className="inline-flex w-fit items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  <Clock className="size-3" aria-hidden="true" />
                  {t("assessments:catalog.overview.drafts", {
                    count: skillDrafts,
                  })}
                </span>
              ) : (
                <span className="inline-flex w-fit items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  {t("assessments:catalog.overview.allApproved")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" icon={List} onClick={onOpenAll}>
          {t("assessments:catalog.overview.browseAll", {
            count: taxonomy.totalItems,
          })}
        </Button>
        {drafts > 0 && (
          <Button
            variant="outline"
            size="sm"
            icon={Clock}
            onClick={onOpenDrafts}
          >
            {t("assessments:catalog.overview.reviewDrafts", { count: drafts })}
          </Button>
        )}
      </div>
    </div>
  );
}
