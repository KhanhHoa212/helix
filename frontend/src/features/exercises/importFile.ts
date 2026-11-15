// Mirrors ImportExerciseCommandValidator and ExerciseRules.MaxPdfBytes.
// These limits apply to source documents, not question audio attachments.
export const MIN_EXERCISE_IMPORT_BYTES = 5;
export const MAX_EXERCISE_IMPORT_BYTES = 50 * 1024 * 1024;

export function isValidExerciseImportFile(
  file: Pick<File, "name" | "size">,
): boolean {
  return (
    /\.(pdf|docx|doc)$/i.test(file.name) &&
    file.size >= MIN_EXERCISE_IMPORT_BYTES &&
    file.size <= MAX_EXERCISE_IMPORT_BYTES
  );
}
