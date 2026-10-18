// Preview feedback mirrors server scoring. Essays and blanks require mentor grading.
export function matchesExerciseAnswer(
  kind: string,
  value: string,
  acceptedAnswers: readonly string[],
): boolean | null {
  if (kind === "Essay" || kind === "FillBlank") return null;
  if (!value.trim() || !acceptedAnswers.length) return false;
  if (kind === "MultipleChoice") {
    const selected = value.split(",").map((item) => item.trim());
    return (
      new Set(selected).size === selected.length &&
      selected.length === acceptedAnswers.length &&
      selected.every((item) => acceptedAnswers.includes(item))
    );
  }
  if (kind === "ShortAnswer") {
    const normalized = value.trim().normalize("NFC");
    return acceptedAnswers.some(
      (answer) => answer.trim().normalize("NFC") === normalized,
    );
  }
  return acceptedAnswers.includes(value);
}
