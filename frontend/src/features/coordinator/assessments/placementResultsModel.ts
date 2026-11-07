import type { CatalogSkillCode } from "./types/catalog";
import type { SkillAreaDto } from "./types";

export const RESULT_SKILLS = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
] as const;
export interface PlacementSkillScore {
  id: string;
  code: CatalogSkillCode | null;
  name: string | null;
  earned: number | null;
  max: number | null;
  percent: number | null;
}
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const isResultNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function placementSkillCode(name: string): CatalogSkillCode | null {
  const text = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u0111\u0110]/g, "d")
    .toLowerCase();
  if (/grammar|ngu phap/.test(text)) return "Grammar";
  if (/vocab|tu vung/.test(text)) return "Vocabulary";
  if (/reading|doc hieu|^doc$/.test(text)) return "Reading";
  if (/listening|nghe/.test(text)) return "Listening";
  return null;
}

/** Grader JSON uses PascalCase; Web DTOs use camelCase. Invalid/missing evidence stays unknown. */
export function parsePlacementSkills(
  raw: unknown,
  areas: readonly SkillAreaDto[] = [],
): PlacementSkillScore[] {
  let data = raw;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return [];
    }
  }
  if (!record(data)) return [];
  return Object.entries(data).map(([id, value]) => {
    const name = areas.find((area) => String(area.id) === id)?.name ?? null;
    const earned = record(value) ? (value.earned ?? value.Earned) : null;
    const max = record(value) ? (value.max ?? value.Max) : null;
    const valid =
      isResultNumber(earned) &&
      isResultNumber(max) &&
      max > 0 &&
      earned >= 0 &&
      earned <= max;
    return {
      id,
      name,
      code: name ? placementSkillCode(name) : null,
      earned: valid ? earned : null,
      max: valid ? max : null,
      percent: valid ? Math.round((earned / max) * 10000) / 100 : null,
    };
  });
}
