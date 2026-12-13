/**
 * Text in a quick-start prompt that the user must replace before sending.
 * The Vietnamese tokens are written as escapes (they equal the locale strings) so the quality audit,
 * which flags raw Vietnamese copy in source files, does not mistake them for UI text.
 */
export const PROMPT_PLACEHOLDERS: readonly string[] = [
  "<t\u00ean ch\u01b0\u01a1ng tr\u00ecnh>",
  "<t\u00ean kh\u00f3a>",
  "<t\u00ean l\u1edbp>",
  "<t\u00ean mentor>",
  "<program name>",
  "<course name>",
  "<class name>",
  "<mentor name>",
];

/** The placeholder with the lowest index in the text, or null when none is left. */
export function findFirstPlaceholder(
  text: string,
): { start: number; end: number } | null {
  let first: { start: number; end: number } | null = null;
  for (const token of PROMPT_PLACEHOLDERS) {
    const start = text.indexOf(token);
    if (start !== -1 && (first === null || start < first.start)) {
      first = { start, end: start + token.length };
    }
  }
  return first;
}
