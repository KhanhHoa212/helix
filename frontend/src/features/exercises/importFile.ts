// Mirrors ImportExerciseCommandValidator and ExerciseRules.MaxSourceBytes.
// .doc is accepted here so the server can explain how to convert it to .docx.
export const MIN_EXERCISE_IMPORT_BYTES = 5;
export const MAX_EXERCISE_IMPORT_MB = 20;
export const MAX_EXERCISE_IMPORT_BYTES = MAX_EXERCISE_IMPORT_MB * 1024 * 1024;
export const EXERCISE_IMPORT_ACCEPT = ".docx,.pdf,.doc";

export function isValidExerciseImportFile(
  file: Pick<File, "name" | "size">,
): boolean {
  return (
    /\.(pdf|docx|doc)$/i.test(file.name) &&
    file.size >= MIN_EXERCISE_IMPORT_BYTES &&
    file.size <= MAX_EXERCISE_IMPORT_BYTES
  );
}
