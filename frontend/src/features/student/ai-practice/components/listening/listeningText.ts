/**
 * How a typed answer (a gap-fill word, a dictation sentence) is compared with what the speaker said. The server runs
 * the same rules (ListeningTextAnswers.cs) and its grade is the one that is saved, so the two must stay identical:
 * change both, and their tests (listening-text.unit.test.mjs, ListeningTextAnswersTests.cs), together.
 *
 * What does not count as a mistake: capitals, punctuation, curly or straight apostrophes, a contraction written out
 * or typed without its apostrophe ("don't" = "do not" = "dont"), a number in figures or in words ("thirteen" = "13", "1,000" = "thousand"), and one slipped
 * letter in a word of five letters or more ("colour" = "color", "remeber" = "remember"). Short words and numbers must be
 * exact, so "thirteen" and "thirty" stay different: telling them apart is the listening. So must a final "s" or "d"
 * ("answer" is not "answers", "close" is not "closed"): it changes the word, and hearing it is part of the test.
 */

/** A word of a text: as written, where it is, and its comparable tokens (two for a contraction). */
export interface SpokenWord {
  text: string;
  index: number;
  length: number;
  tokens: string[];
}

/** A number with thousands commas, or a run of letters, digits and apostrophes. */
const WORD = /[0-9]{1,3}(?:,[0-9]{3})+|[\p{L}\p{Nd}'’‘`]+/gu;

const WHOLE_CONTRACTIONS = new Map<string, string[]>([
  ["can't", ["can", "not"]],
  ["won't", ["will", "not"]],
  ["shan't", ["shall", "not"]],
  ["i'm", ["i", "am"]],
  ["let's", ["let", "us"]],
  ["it's", ["it", "is"]],
  ["that's", ["that", "is"]],
  ["what's", ["what", "is"]],
  ["there's", ["there", "is"]],
  ["here's", ["here", "is"]],
  ["he's", ["he", "is"]],
  ["she's", ["she", "is"]],
  ["who's", ["who", "is"]],
  ["where's", ["where", "is"]],
  ["how's", ["how", "is"]],
]);

/**
 * Contractions typed without their apostrophe, as students often do (on a phone above all). Only forms that are not
 * also a common word: "were", "well", "ill" and "lets" are left alone.
 */
const BARE_CONTRACTIONS = new Map<string, string>([
  ["dont", "don't"],
  ["doesnt", "doesn't"],
  ["didnt", "didn't"],
  ["isnt", "isn't"],
  ["arent", "aren't"],
  ["wasnt", "wasn't"],
  ["werent", "weren't"],
  ["havent", "haven't"],
  ["hasnt", "hasn't"],
  ["hadnt", "hadn't"],
  ["couldnt", "couldn't"],
  ["wouldnt", "wouldn't"],
  ["shouldnt", "shouldn't"],
  ["mustnt", "mustn't"],
  ["cant", "can't"],
  ["wont", "won't"],
  ["im", "i'm"],
  ["ive", "i've"],
  ["youre", "you're"],
  ["youve", "you've"],
  ["youll", "you'll"],
  ["youd", "you'd"],
  ["theyre", "they're"],
  ["theyve", "they've"],
  ["theyll", "they'll"],
  ["weve", "we've"],
  ["thats", "that's"],
  ["whats", "what's"],
  ["theres", "there's"],
  ["heres", "here's"],
  ["whos", "who's"],
  ["wheres", "where's"],
  ["its", "it's"],
]);

const SUFFIX_CONTRACTIONS: [suffix: string, word: string][] = [
  ["n't", "not"],
  ["'re", "are"],
  ["'ll", "will"],
  ["'ve", "have"],
  ["'d", "would"],
  ["'m", "am"],
];

const NUMBER_WORDS = new Map<string, string>([
  ["zero", "0"],
  ["one", "1"],
  ["two", "2"],
  ["three", "3"],
  ["four", "4"],
  ["five", "5"],
  ["six", "6"],
  ["seven", "7"],
  ["eight", "8"],
  ["nine", "9"],
  ["ten", "10"],
  ["eleven", "11"],
  ["twelve", "12"],
  ["thirteen", "13"],
  ["fourteen", "14"],
  ["fifteen", "15"],
  ["sixteen", "16"],
  ["seventeen", "17"],
  ["eighteen", "18"],
  ["nineteen", "19"],
  ["twenty", "20"],
  ["thirty", "30"],
  ["forty", "40"],
  ["fifty", "50"],
  ["sixty", "60"],
  ["seventy", "70"],
  ["eighty", "80"],
  ["ninety", "90"],
  ["hundred", "100"],
  ["thousand", "1000"],
]);

/** One word, lower case, apostrophes made straight, contractions written out, number words as figures. */
export function tokensOfWord(word: string): string[] {
  let w = word
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^'+|'+$/g, "");
  if (w.length === 0) return [];
  if (w[0] >= "0" && w[0] <= "9") w = w.replace(/,/g, "");
  w = BARE_CONTRACTIONS.get(w) ?? w;

  let parts = WHOLE_CONTRACTIONS.get(w);
  if (!parts) {
    parts = [w.replace(/'/g, "")];
    for (const [suffix, full] of SUFFIX_CONTRACTIONS) {
      if (w.length > suffix.length && w.endsWith(suffix)) {
        parts = [w.slice(0, -suffix.length).replace(/'/g, ""), full];
        break;
      }
    }
  }
  return parts.filter((p) => p.length > 0).map((p) => NUMBER_WORDS.get(p) ?? p);
}

/** The words of a text as they are spoken, each as one or more comparable tokens. */
export function spokenWords(text: string | null | undefined): SpokenWord[] {
  const words: SpokenWord[] = [];
  for (const m of (text ?? "").matchAll(WORD)) {
    const tokens = tokensOfWord(m[0]);
    if (tokens.length > 0)
      words.push({
        text: m[0],
        index: m.index ?? 0,
        length: m[0].length,
        tokens,
      });
  }
  return words;
}

/** The comparable tokens of a whole text. */
export const textTokens = (text: string | null | undefined): string[] =>
  spokenWords(text).flatMap((w) => w.tokens);

const isNumber = (token: string) => /^\p{Nd}+$/u.test(token);

/** "answers" for "answer", "closed" for "close": a plural or past ending heard or missed, not a typo. */
function differsOnlyByEnding(a: string, b: string) {
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  return (
    longer.length === shorter.length + 1 &&
    longer.startsWith(shorter) &&
    (longer.endsWith("s") || longer.endsWith("d"))
  );
}

function editDistance(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  let current = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const substitute = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(substitute, previous[j] + 1, current[j - 1] + 1);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length];
}

/**
 * The same token, or one slipped letter in a word of five letters or more (never in a number, never a final s or d
 * added or left out).
 */
export function sameToken(expected: string, typed: string) {
  if (expected === typed) return true;
  if (
    expected.length < 5 ||
    typed.length < 5 ||
    isNumber(expected) ||
    isNumber(typed)
  )
    return false;
  if (differsOnlyByEnding(expected, typed)) return false;
  return (
    Math.abs(expected.length - typed.length) <= 1 &&
    editDistance(expected, typed) <= 1
  );
}

/** A gap is right when what was typed is exactly the missing word, give or take the allowances. */
export function gapMatches(expected: string, typed: string | null | undefined) {
  const want = textTokens(expected);
  const got = textTokens(typed);
  return (
    want.length > 0 &&
    want.length === got.length &&
    want.every((token, i) => sameToken(token, got[i]))
  );
}

/** A dictation of `words` tokens may have this many wrong, missing or extra words: one in six. */
export const allowedDictationMistakes = (words: number) =>
  Math.floor(words / 6);

/** The word-level edit distance table, with the allowances above (or with `same` in their place). */
function distanceTable(
  want: string[],
  got: string[],
  same: (expected: string, typed: string) => boolean = sameToken,
) {
  const table = Array.from({ length: want.length + 1 }, (_, i) =>
    Array.from({ length: got.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0,
    ),
  );
  for (let i = 1; i <= want.length; i++)
    for (let j = 1; j <= got.length; j++)
      table[i][j] = Math.min(
        table[i - 1][j - 1] + (same(want[i - 1], got[j - 1]) ? 0 : 1),
        table[i - 1][j] + 1,
        table[i][j - 1] + 1,
      );
  return table;
}

/** Wrong, missing and extra words in a dictation. */
export function dictationMistakes(
  target: string,
  typed: string | null | undefined,
) {
  const want = textTokens(target);
  const got = textTokens(typed);
  return distanceTable(want, got)[want.length][got.length];
}

/** A dictation is right when something was typed and it has no more mistakes than allowed. */
export function dictationMatches(
  target: string,
  typed: string | null | undefined,
) {
  const want = textTokens(target);
  const got = textTokens(typed);
  return (
    want.length > 0 &&
    got.length > 0 &&
    distanceTable(want, got)[want.length][got.length] <=
      allowedDictationMistakes(want.length)
  );
}

/**
 * For feedback only (the server has no use for it): the words of the target sentence, each marked heard when the
 * typing has it in the best alignment of the two. A contraction counts as heard only when both its parts are.
 */
export function markHeardWords(
  target: string,
  typed: string | null | undefined,
  /** Only a word typed exactly counts (spelling slips too are not heard): for the word a student must fix. */
  exact = false,
): (SpokenWord & { heard: boolean })[] {
  const match = exact
    ? (expected: string, typedToken: string) => expected === typedToken
    : sameToken;
  const words = spokenWords(target);
  const want = words.flatMap((w, word) =>
    w.tokens.map((token) => ({ token, word })),
  );
  const got = textTokens(typed);
  // Built on the reversed words, so table[i][j] is the distance between the last i words of the sentence and the
  // last j typed ones. Walking it from the start, a typed word is paired with the earliest word it can be: "very
  // well" typed for "very well as well" marks the first "well" heard, not the second.
  const table = distanceTable(
    want.map((w) => w.token).reverse(),
    [...got].reverse(),
    match,
  );
  const matched = new Array<boolean>(want.length).fill(false);
  let i = want.length;
  let j = got.length;
  while (i > 0 && j > 0) {
    const at = want.length - i;
    const same = match(want[at].token, got[got.length - j]);
    if (table[i][j] === table[i - 1][j - 1] + (same ? 0 : 1)) {
      matched[at] = same;
      i--;
      j--;
    } else if (table[i][j] === table[i - 1][j] + 1) i--;
    else j--;
  }
  return words.map((w, word) => ({
    ...w,
    heard: want.every((t, k) => t.word !== word || matched[k]),
  }));
}
