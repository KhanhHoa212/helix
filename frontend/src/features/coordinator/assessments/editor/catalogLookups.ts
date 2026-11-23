import { CATALOG_SKILL_META } from "../catalogSeedData";
import type {
  CatalogDetailLabelCountDto,
  CatalogSkillCode,
  CatalogTaxonomySummaryDto,
} from "../types/catalog";

export interface CatalogEditorLookups {
  skills: ReadonlyArray<{ skillCode: CatalogSkillCode; skillAreaId: number }>;
  detailLabelsBySkill?: Partial<
    Record<CatalogSkillCode, CatalogDetailLabelCountDto[]>
  >;
  live?: boolean;
}
export const previewCatalogLookups: CatalogEditorLookups = {
  skills: CATALOG_SKILL_META,
  detailLabelsBySkill: {},
};

export function catalogLookupsFromSummary(
  summary: CatalogTaxonomySummaryDto,
  _language: string,
  live: boolean,
): CatalogEditorLookups {
  const detailLabelsBySkill: Partial<
    Record<CatalogSkillCode, CatalogDetailLabelCountDto[]>
  > = {};
  for (const skill of summary.skills) {
    if (skill.detailLabels?.length) {
      detailLabelsBySkill[skill.skillCode] = skill.detailLabels;
    }
  }
  return {
    live,
    skills: summary.skills,
    detailLabelsBySkill,
  };
}
