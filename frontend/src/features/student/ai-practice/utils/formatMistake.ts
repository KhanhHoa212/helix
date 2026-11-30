/**
 * A recorded mistake carries a machine tag ("past_simple", "pronunciation:/z/", "future-plans-going-to").
 * Learners should read a pedagogically sound, friendly label instead.
 */
const COMMON_TAG_LABELS: Record<string, string> = {
  "future-plans-going-to": "Future plans (be going to)",
  "past-simple-regular": "Past simple (regular verbs)",
  "past-simple-irregular": "Past simple (irregular verbs)",
  "wh-question-words": "Wh- question words",
  "verb-to-be": "Verb 'to be'",
  "subject-verb-agreement": "Subject-verb agreement",
  "present-continuous": "Present continuous",
  "present-simple": "Present simple",
  "articles-a-an-the": "Articles (a / an / the)",
  "comparative-adjectives": "Comparative adjectives",
  "superlative-adjectives": "Superlative adjectives",
  "prepositions-of-place": "Prepositions of place",
  "prepositions-of-time": "Prepositions of time",
  "modal-verbs-can-could": "Modal verbs (can / could)",
  "count-uncount-nouns": "Countable & uncountable nouns",
  "pronouns-subject-object": "Subject & object pronouns",
  "possessive-adjectives": "Possessive adjectives",
};

/** True for the line of a weak sound. It is practised aloud: a multiple-choice text question cannot train it. */
export const isSoundWeakness = (weakness: string): boolean =>
  /^pronunciation:/i.test(weakness.trim());

export function formatMistakeTag(
  tag?: string | null,
  type?: string | null,
): string {
  const value = tag?.trim();
  if (!value) return type?.trim() || "Grammar";

  const sound = /^pronunciation:\s*(.+)$/i.exec(value);
  if (sound) return `Sound ${sound[1]}`;

  const normalized = value.toLowerCase().replace(/_/g, "-");
  if (COMMON_TAG_LABELS[normalized]) {
    return COMMON_TAG_LABELS[normalized];
  }

  const words = value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
