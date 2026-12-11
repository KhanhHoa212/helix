/**
 * How one answer to a listening question counts: the same rules the server grades with (ListeningGrading in
 * ListeningQuizResultCommands.cs), so the page can say right or wrong at once. The server's grade is the one saved.
 */
import type {
  ListeningQuizQuestion,
  ListeningResponseInput,
} from "../../types/listening";
import type { ListeningAnswer, ListeningResponse } from "./listeningProgress";
import {
  dictationMatches,
  gapMatches,
  spokenWords,
  textTokens,
} from "./listeningText";

type Question = Pick<
  ListeningQuizQuestion,
  "kind" | "options" | "correctIndex" | "answers" | "correctOrder"
>;

/** The kinds answered by choosing one option. True/false only comes from a quiz started before it was dropped. */
export const isChoice = (q: Pick<ListeningQuizQuestion, "kind">) =>
  !q.kind ||
  q.kind === "multiple_choice" ||
  q.kind === "word_choice" ||
  q.kind === "true_false";

/**
 * A wrong first answer gets a second try, except on a choice with only two options (an older true/false question):
 * there the one left is the answer.
 */
export const hasSecondTry = (
  q: Pick<ListeningQuizQuestion, "kind" | "options">,
) => !isChoice(q) || q.options.length > 2;

/** How many words a gap-fill question leaves out. */
export const gapCount = (q: Pick<ListeningQuizQuestion, "answers">) =>
  q.answers?.length ?? 0;

/** How many words the dictation sentence has, as a hint of how much to type. */
export const dictationWordCount = (q: Pick<ListeningQuizQuestion, "answers">) =>
  spokenWords(q.answers?.[0]).length;

const isNumberList = (r: ListeningResponse | undefined): r is number[] =>
  Array.isArray(r) && r.every((x) => typeof x === "number");

const isTextList = (r: ListeningResponse | undefined): r is string[] =>
  Array.isArray(r) && r.every((x) => typeof x === "string");

/** Whether a try has the shape the question takes and is complete enough to be checked. */
export function canCheck(
  q: Question,
  r: ListeningResponse | undefined,
): boolean {
  switch (q.kind) {
    case "order": {
      const items = q.correctOrder?.length ?? 0;
      return (
        isNumberList(r) &&
        items > 0 &&
        r.length === items &&
        [...r].sort((a, b) => a - b).every((x, i) => x === i)
      );
    }
    case "gap_fill":
      return (
        isTextList(r) &&
        r.length === gapCount(q) &&
        r.every((t) => t.trim().length > 0)
      );
    case "dictation":
      return isTextList(r) && r.length === 1 && r[0].trim().length > 0;
    default:
      return typeof r === "number" && r >= 0 && r < q.options.length;
  }
}

export function isCorrect(
  q: Question,
  r: ListeningResponse | undefined,
): boolean {
  switch (q.kind) {
    case "order":
      return (
        isNumberList(r) &&
        !!q.correctOrder &&
        r.length === q.correctOrder.length &&
        r.every((x, i) => x === q.correctOrder![i])
      );
    case "gap_fill":
      return (
        isTextList(r) &&
        !!q.answers &&
        r.length === q.answers.length &&
        q.answers.every((want, i) => gapMatches(want, r[i]))
      );
    case "dictation":
      return (
        isTextList(r) &&
        !!q.answers?.[0] &&
        dictationMatches(q.answers[0], r[0])
      );
    default:
      return r === q.correctIndex;
  }
}

/** The same try twice is not a second try: the same option, the same order, or the same words typed. */
export function sameResponse(
  a: ListeningResponse | undefined,
  b: ListeningResponse | undefined,
) {
  if (typeof a === "number" || typeof b === "number") return a === b;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
    return false;
  if (isNumberList(a) && isNumberList(b)) return a.every((x, i) => x === b[i]);
  if (isTextList(a) && isTextList(b))
    return a.every(
      (t, i) => textTokens(t).join(" ") === textTokens(b[i]).join(" "),
    );
  return false;
}

export const firstTryRight = (q: Question, a?: ListeningAnswer) =>
  a !== undefined && isCorrect(q, a.first);

export const rightInTheEnd = (q: Question, a?: ListeningAnswer) =>
  firstTryRight(q, a) ||
  (a?.second !== undefined &&
    hasSecondTry(q) &&
    !sameResponse(a.first, a.second) &&
    isCorrect(q, a.second));

/** The answer is shown once the student is right, has used both tries, or had no second try to use. */
export const isRevealed = (q: Question, a?: ListeningAnswer) =>
  a !== undefined &&
  (isCorrect(q, a.first) || a.second !== undefined || !hasSecondTry(q));

/** A try as the server takes it. */
export function toResponseInput(
  q: Question,
  r: ListeningResponse,
): ListeningResponseInput {
  if (q.kind === "order") return { order: isNumberList(r) ? r : [] };
  if (q.kind === "gap_fill" || q.kind === "dictation")
    return { texts: isTextList(r) ? r.map((t) => t.trim()) : [] };
  return { choice: typeof r === "number" ? r : -1 };
}

/** The letter of an option: A-D, or T/F on an older true/false question. */
export const optionKey = (
  q: Pick<ListeningQuizQuestion, "kind">,
  index: number,
) =>
  q.kind === "true_false" ? (index === 0 ? "T" : "F") : ("ABCD"[index] ?? "");

/** The largest share of the evidence sentence a label keeps, so it stays under what the server reads (300). */
const LABEL_EVIDENCE_LENGTH = 200;
const clip = (text: string) => text.slice(0, LABEL_EVIDENCE_LENGTH);

/**
 * How a question is kept among "the student's last try", sent with the next start so the AI asks other things and a
 * repeat is dropped. A multiple-choice question is its own wording; the other kinds have a fixed wording, so they are
 * told apart by their sentence. The server builds the same label (ListeningQuizRules.PreviousLabel).
 */
export function previousLabel(
  q: Pick<ListeningQuizQuestion, "kind" | "question" | "evidenceText">,
): string {
  switch (q.kind) {
    case "word_choice":
      return `Which word was said in "${clip(q.evidenceText)}"`;
    case "gap_fill":
      return `Missing words in "${clip(q.evidenceText)}"`;
    case "dictation":
      return `Dictation of "${clip(q.evidenceText)}"`;
    case "order":
      return `Order of "${clip(q.evidenceText)}"`;
    default:
      return q.question;
  }
}

/** What the student is asked to do, as the small label over a question. */
export function kindLabel(
  q: Pick<ListeningQuizQuestion, "kind" | "answers">,
): string {
  switch (q.kind) {
    case "word_choice":
      return "Which word did you hear?";
    case "gap_fill":
      return gapCount(q) > 1 ? "Fill in the gaps" : "Fill in the gap";
    case "dictation":
      return "Dictation";
    case "order":
      return "Put in order";
    case "true_false":
      return "True or false?";
    default:
      return "Choose the best answer";
  }
}

/** How each kind is described in the intro, in the order they are listed. */
const KIND_NAMES: [ListeningQuizQuestion["kind"], string][] = [
  ["multiple_choice", "choose the answer"],
  ["word_choice", "pick the word you heard"],
  ["gap_fill", "type the missing words"],
  ["dictation", "type a whole sentence"],
  ["order", "put ideas in order"],
  ["true_false", "true or false"],
];

/** The intro line naming the kinds of question this quiz has, or null for a quiz of one kind only. */
export function kindsLine(
  questions: Pick<ListeningQuizQuestion, "kind">[],
): string | null {
  const present = KIND_NAMES.filter(([kind]) =>
    questions.some((q) => q.kind === kind),
  ).map(([, name]) => name);
  if (present.length < 2) return null;
  const list =
    present.length === 2
      ? present.join(" and ")
      : `${present.slice(0, -1).join(", ")} and ${present[present.length - 1]}`;
  return `This quiz mixes questions: ${list}.`;
}

/** A question as a line of the review list: its wording, or the sentence with its gap for the kinds about exact words. */
export function reviewTitle(
  q: Pick<ListeningQuizQuestion, "kind" | "question" | "gapText">,
): string {
  switch (q.kind) {
    case "word_choice":
    case "gap_fill":
      return q.gapText ?? q.question;
    case "dictation":
      return "Dictation: type the sentence you heard";
    case "order":
      return "Put the ideas in the order they were said";
    default:
      return q.question;
  }
}

/** The right answer in words, for the review. */
export function correctAnswerText(q: Question): string {
  switch (q.kind) {
    case "order":
      return (q.correctOrder ?? [])
        .map((i, k) => `${k + 1}. ${q.options[i]}`)
        .join("  ");
    case "gap_fill":
      return (q.answers ?? []).join(", ");
    case "dictation":
      return q.answers?.[0] ?? "";
    default:
      return `${optionKey(q, q.correctIndex)}. ${q.options[q.correctIndex] ?? ""}`;
  }
}

/** What the student answered in one try, in words, for the review. */
export function responseText(q: Question, r: ListeningResponse): string {
  if (isNumberList(r))
    return r.map((i, k) => `${k + 1}. ${q.options[i] ?? ""}`).join("  ");
  if (isTextList(r)) return r.map((t) => t.trim() || "…").join(", ");
  return `${optionKey(q, r)}. ${q.options[r] ?? ""}`;
}
