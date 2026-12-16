// Mirrors AdaptivePlacementPolicy.Levels on the backend.
export const CEFR_ORDER = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"];

export const cefrRank = (level: string) => {
  const index = CEFR_ORDER.indexOf(level);
  return index < 0 ? CEFR_ORDER.length : index;
};

export function cefrBadgeClass(level: string) {
  if (level.includes("C")) return "border-teal-200 bg-teal-50 text-teal-800";
  if (level.includes("B")) return "border-brand-200 bg-brand-50 text-brand-800";
  if (level.includes("A2"))
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  return "border-amber-200 bg-amber-50 text-amber-800";
}

export function cefrBarClass(level: string) {
  if (level === "C2") return "bg-teal-700";
  if (level === "C1") return "bg-teal-500";
  if (level === "B2") return "bg-brand-700";
  if (level === "B1") return "bg-brand-500";
  if (level === "A2") return "bg-emerald-500";
  if (level === "A1") return "bg-amber-500";
  return "bg-amber-300";
}
