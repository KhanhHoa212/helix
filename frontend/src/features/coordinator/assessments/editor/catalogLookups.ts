import {
  CATALOG_SKILL_META,
  SEED_CONTENT_TOPICS,
  SEED_LEARNING_OBJECTIVES,
} from "../catalogSeedData";
import type {
  ContentTopicNode,
  LearningObjectiveNode,
  CatalogSkillCode,
  CatalogTaxonomySummaryDto,
} from "../types/catalog";

export interface CatalogEditorLookups {
  skills: ReadonlyArray<{ skillCode: CatalogSkillCode; skillAreaId: number }>;
  objectives: LearningObjectiveNode[];
  topics: ContentTopicNode[];
  live?: boolean;
}
export const previewCatalogLookups: CatalogEditorLookups = {
  skills: CATALOG_SKILL_META,
  objectives: SEED_LEARNING_OBJECTIVES,
  topics: SEED_CONTENT_TOPICS,
};
export const flattenCatalogObjectives = (
  nodes: LearningObjectiveNode[],
): LearningObjectiveNode[] =>
  nodes.flatMap((node) => [
    node,
    ...flattenCatalogObjectives(node.children ?? []),
  ]);

export function catalogLookupsFromSummary(
  summary: CatalogTaxonomySummaryDto,
  language: string,
  live: boolean,
): CatalogEditorLookups {
  const vi = language.startsWith("vi");
  const label = (node: { name: string; labelEn?: string; labelVi?: string }) =>
    (vi ? node.labelVi?.trim() : node.labelEn?.trim()) ||
    node.labelEn?.trim() ||
    node.name;
  const objective = (node: LearningObjectiveNode): LearningObjectiveNode => ({
    ...node,
    name: label(node),
    children: node.children?.map(objective),
  });
  return {
    live,
    skills: summary.skills,
    objectives: summary.objectives.map(objective),
    topics: summary.topics.map((node) => ({ ...node, name: label(node) })),
  };
}
