import type { CatalogSkillCode } from "./types/catalog";

/** Fixtures mirror the existing DB. Live forms must use the server lookup. */
export const CATALOG_SKILL_IDS: Readonly<Record<CatalogSkillCode, number>> = {
  Grammar: 6,
  Vocabulary: 7,
  Reading: 3,
  Listening: 1,
};

export type DocumentIntakeMode = "ExtractQuestions" | "GenerateQuestions";

/** Approval is the only release action; eligibility is derived by the server. */
export const approvedCatalogEligibility = "Eligible" as const;
