/**
 * A recorded mistake carries a machine tag ("past_simple", "pronunciation:/z/"). Learners should
 * read a plain label instead: "Past simple", "Sound /z/".
 */
export function formatMistakeTag(
  tag?: string | null,
  type?: string | null,
): string {
  const value = tag?.trim();
  if (!value) return type?.trim() || "Grammar";

  const sound = /^pronunciation:\s*(.+)$/i.exec(value);
  if (sound) return `Sound ${sound[1]}`;

  const words = value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
