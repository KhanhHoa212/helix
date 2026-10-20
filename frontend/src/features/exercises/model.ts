import type {
  ExerciseAnswer,
  ExerciseQuestion,
  SourceRegion,
} from "@/features/exercises/types";

export function editQuestion(
  question: ExerciseQuestion,
  changes: Partial<ExerciseQuestion>,
): ExerciseQuestion {
  return { ...question, ...changes };
}
export function nextChoiceOptionId(
  options: readonly { id: string }[],
): string | null {
  return (
    Array.from("ABCDEFGH").find(
      (id) => !options.some((option) => option.id === id),
    ) ?? null
  );
}
export function answerPayload(
  values: Record<string, string>,
): ExerciseAnswer[] {
  return Object.entries(values)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([questionId, value]) => ({ questionId, value }));
}
export function cropRegion(
  page: number,
  start: [number, number],
  end: [number, number],
): SourceRegion | null {
  if (![...start, ...end].every(Number.isFinite)) return null;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const [x1, y1] = start.map(clamp);
  const [x2, y2] = end.map(clamp);
  if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
  const width = Math.abs(x2 - x1),
    height = Math.abs(y2 - y1);
  if (width < 0.01 || height < 0.01) return null;
  return { page, x: Math.min(x1, x2), y: Math.min(y1, y2), width, height };
}

export function pendingQuestionImages(
  questions: readonly { id: string; hasImage: boolean }[],
  imageUrls: Record<string, string>,
  loadedUrls: Record<string, string>,
): string[] {
  return questions
    .filter(
      (q) =>
        q.hasImage &&
        (!imageUrls[q.id] || loadedUrls[q.id] !== imageUrls[q.id]),
    )
    .map((q) => q.id);
}
