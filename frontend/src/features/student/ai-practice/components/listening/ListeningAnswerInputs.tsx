import { Fragment, useState, type ReactNode } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { cn } from "@/shared/utils/cn";
import type { ListeningQuizQuestion } from "../../types/listening";
import type { ListeningAnswer, ListeningResponse } from "./listeningProgress";
import {
  canCheck,
  dictationWordCount,
  gapCount,
  isCorrect,
  optionKey,
  sameResponse,
} from "./listeningAnswers";
import { gapMatches, markHeardWords } from "./listeningText";

/** Where a word or words are missing in a sentence; the server writes exactly this. */
const BLANK = "_____";

interface AnswerProps {
  question: ListeningQuizQuestion;
  /** The tries so far: none, a wrong first one waiting for a second, or the finished answer. */
  answer?: ListeningAnswer;
  /** Right, both tries used, or no second try: the answer is shown and nothing can change. */
  revealed: boolean;
  onAnswer: (response: ListeningResponse) => void;
}

const asTexts = (r: ListeningResponse | undefined) =>
  Array.isArray(r) && r.every((x) => typeof x === "string")
    ? (r as string[])
    : undefined;

const asOrder = (r: ListeningResponse | undefined) =>
  Array.isArray(r) && r.every((x) => typeof x === "number")
    ? (r as number[])
    : undefined;

/** The try the answer ended with: the second when there is one. */
const finalTry = (a?: ListeningAnswer) => a?.second ?? a?.first;

/** A sentence with its gaps filled in by `fill(i)`, so typing or the answer sits right where the words were said. */
function GapSentence({
  text,
  fill,
}: {
  text: string;
  fill: (gap: number) => ReactNode;
}) {
  const parts = text.split(BLANK);
  return (
    <p className="text-lg font-medium leading-[2.4] text-ink xl:text-xl">
      “
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && fill(i)}
        </Fragment>
      ))}
      ”
    </p>
  );
}

/** The quiet check button under a typed or ordered answer, with why it is not ready yet. */
function CheckRow({
  ready,
  repeated,
  onCheck,
  hint,
}: {
  ready: boolean;
  /** The same answer as the wrong first try: it would not be a second try. */
  repeated: boolean;
  onCheck: () => void;
  hint?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button icon={Check} disabled={!ready || repeated} onClick={onCheck}>
        Check
      </Button>
      <p className="text-[13px] text-ink-muted">
        {repeated
          ? "That is what you tried before. Listen again and change it."
          : hint}
      </p>
    </div>
  );
}

/** Multiple choice and word choice: four options; a word choice shows its sentence with the gap first. */
export function ChoiceAnswer({
  question,
  answer,
  revealed,
  onAnswer,
}: AnswerProps) {
  const pickedNow = finalTry(answer);
  return (
    <div className="space-y-4">
      {question.gapText && (
        <div className="rounded-2xl bg-surface-muted px-4 py-3">
          <GapSentence
            text={question.gapText}
            fill={() =>
              revealed ? (
                <span className="rounded-md bg-emerald-100 px-1.5 font-semibold text-emerald-900">
                  {question.options[question.correctIndex]}
                </span>
              ) : (
                <span className="mx-0.5 inline-block w-20 border-b-2 border-brand-400 align-baseline">
                  <span className="sr-only">blank</span>
                </span>
              )
            }
          />
        </div>
      )}
      <div
        className={cn(
          "grid gap-2.5",
          question.kind === "true_false" && "sm:grid-cols-2",
        )}
        role="group"
        aria-label="Answers"
      >
        {question.options.map((option, i) => {
          const wrongFirst = answer?.first === i && i !== question.correctIndex;
          const chosen = revealed && pickedNow === i;
          const right = i === question.correctIndex;
          return (
            <button
              key={i}
              type="button"
              disabled={revealed || wrongFirst}
              aria-pressed={answer?.first === i || answer?.second === i}
              onClick={() => onAnswer(i)}
              className={cn(
                "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-[15px] transition-colors xl:min-h-16 xl:gap-4 xl:px-4 xl:text-[17px]",
                !revealed &&
                  !wrongFirst &&
                  "cursor-pointer border-line bg-white text-ink hover:border-brand-400 hover:bg-brand-50",
                wrongFirst && "border-red-300 bg-red-50 text-red-950",
                revealed &&
                  right &&
                  "border-emerald-600 bg-emerald-50 font-semibold text-ink",
                revealed &&
                  chosen &&
                  !right &&
                  "border-red-300 bg-red-50 text-red-950",
                revealed &&
                  !chosen &&
                  !right &&
                  !wrongFirst &&
                  "border-line bg-white text-ink-muted",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border text-[13px] font-bold xl:size-10 xl:text-sm",
                  revealed && right
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : wrongFirst || (chosen && !right)
                      ? "border-red-600 bg-red-600 text-white"
                      : "border-brand-100 bg-brand-50 text-brand-800",
                )}
              >
                {optionKey(question, i)}
              </span>
              <span className="min-w-0 flex-1">{option}</span>
              {revealed && right && (
                <Check
                  size={18}
                  className="shrink-0 text-emerald-700"
                  aria-label="Correct answer"
                />
              )}
              {(wrongFirst || (chosen && !right)) && (
                <X
                  size={18}
                  className="shrink-0 text-red-700"
                  aria-label="Wrong answer"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Gap fill: the sentence with a box where each missing word goes. After a wrong first try the words stay to be fixed,
 * and each box says whether it was right; once revealed, a wrong box shows the word under it.
 */
export function GapFillAnswer({
  question,
  answer,
  revealed,
  onAnswer,
}: AnswerProps) {
  const count = gapCount(question);
  const first = asTexts(answer?.first);
  const [values, setValues] = useState<string[]>(() =>
    Array.from({ length: count }, (_, i) => first?.[i] ?? ""),
  );
  const shown = revealed ? (asTexts(finalTry(answer)) ?? values) : values;
  const expected = question.answers ?? [];
  const ready = canCheck(question, values);
  const repeated = first !== undefined && sameResponse(first, values);
  const check = () => {
    if (ready && !repeated) onAnswer(values);
  };

  /** Right or wrong for a box: after the answer, or for the first try while the second is being typed. */
  const markOf = (i: number): boolean | undefined => {
    if (revealed) return gapMatches(expected[i] ?? "", shown[i]);
    if (first && values[i] === first[i])
      return gapMatches(expected[i] ?? "", first[i]);
    return undefined;
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-surface-muted px-4 py-3">
        <GapSentence
          text={question.gapText ?? ""}
          fill={(i) => {
            const mark = markOf(i);
            return (
              <span className="mx-0.5 inline-flex flex-col items-center align-baseline leading-normal">
                <input
                  value={shown[i] ?? ""}
                  readOnly={revealed}
                  aria-label={
                    count > 1 ? `Missing word ${i + 1}` : "Missing word"
                  }
                  aria-invalid={mark === false || undefined}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  onChange={(e) =>
                    setValues((prev) =>
                      prev.map((v, k) => (k === i ? e.target.value : v)),
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      check();
                    }
                  }}
                  style={{
                    width: `${Math.max(7, (shown[i]?.length ?? 0) + 2)}ch`,
                  }}
                  className={cn(
                    "rounded-lg border-2 bg-white px-2 py-0.5 text-center text-lg font-semibold text-ink outline-none transition-colors focus:ring-4 focus:ring-brand-200 xl:text-xl",
                    mark === true && "border-emerald-600 bg-emerald-50",
                    mark === false && "border-red-500 bg-red-50",
                    mark === undefined &&
                      "border-brand-300 focus:border-brand-600",
                  )}
                />
                {revealed && mark === false && (
                  <span className="text-[13px] font-semibold text-emerald-800">
                    {expected[i]}
                  </span>
                )}
              </span>
            );
          }}
        />
      </div>
      {!revealed && (
        <CheckRow
          ready={ready}
          repeated={repeated}
          onCheck={check}
          hint={
            count > 1
              ? "Fill every gap, then check."
              : "Type the word, then press Enter or Check."
          }
        />
      )}
    </div>
  );
}

/**
 * Dictation: type the whole sentence. Once revealed, the speaker's sentence is shown with the words the typing missed
 * marked, which is what is worth listening to again.
 */
export function DictationAnswer({
  question,
  answer,
  revealed,
  onAnswer,
}: AnswerProps) {
  const first = asTexts(answer?.first);
  const [text, setText] = useState(first?.[0] ?? "");
  const typed = revealed ? (asTexts(finalTry(answer))?.[0] ?? text) : text;
  const sentence = question.answers?.[0] ?? "";
  const ready = canCheck(question, [text]);
  const repeated = first !== undefined && sameResponse(first, [text]);
  const check = () => {
    if (ready && !repeated) onAnswer([text]);
  };
  const words = revealed ? markHeardWords(sentence, typed) : [];
  const missed = words.filter((w) => !w.heard).length;

  return (
    <div className="space-y-4">
      <label className="block space-y-1.5">
        <span className="text-[13px] font-semibold text-ink-muted">
          {dictationWordCount(question)} words
        </span>
        <AutoGrowTextarea
          value={typed}
          readOnly={revealed}
          rows={2}
          placeholder="Type what you heard…"
          autoComplete="off"
          autoCapitalize="sentences"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              check();
            }
          }}
          className={cn(
            "w-full rounded-xl border-2 bg-white px-3 py-2.5 text-lg text-ink outline-none transition-colors focus:ring-4 focus:ring-brand-200 xl:text-xl",
            revealed
              ? isCorrect(question, [typed])
                ? "border-emerald-600 bg-emerald-50"
                : "border-red-400 bg-red-50"
              : "border-brand-300 focus:border-brand-600",
          )}
        />
      </label>
      {!revealed && (
        <CheckRow
          ready={ready}
          repeated={repeated}
          onCheck={check}
          hint="Press Enter or Check. Capitals, commas and small typos do not count."
        />
      )}
      {revealed && (
        <div className="space-y-1.5 rounded-2xl bg-surface-muted px-4 py-3">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-ink-muted">
            The speaker said
          </p>
          <p className="text-lg font-medium leading-relaxed text-ink xl:text-xl">
            {words.length === 0
              ? sentence
              : words.map((w, i) => (
                  <Fragment key={w.index}>
                    {sentence.slice(
                      i === 0 ? 0 : words[i - 1].index + words[i - 1].length,
                      w.index,
                    )}
                    <span
                      className={cn(
                        !w.heard &&
                          "rounded bg-red-100 px-0.5 text-red-900 underline decoration-red-500 decoration-2 underline-offset-4",
                      )}
                    >
                      {w.text}
                    </span>
                  </Fragment>
                ))}
            {words.length > 0 &&
              sentence.slice(
                words[words.length - 1].index + words[words.length - 1].length,
              )}
          </p>
          <p className="text-[13px] text-ink-muted">
            {missed === 0
              ? "You caught every word."
              : `${missed} ${missed === 1 ? "word" : "words"} to listen for again (marked).`}
          </p>
        </div>
      )}
    </div>
  );
}

const ordinal = (n: number) => ["1st", "2nd", "3rd", "4th"][n - 1] ?? `${n}th`;

/**
 * Order: tap the statements in the order the speaker says them; tapping a numbered one takes it out again. A second
 * try starts empty. Once revealed, the statements are listed in the spoken order with where the student put each.
 */
export function OrderAnswer({
  question,
  answer,
  revealed,
  onAnswer,
}: AnswerProps) {
  const first = asOrder(answer?.first);
  const [picked, setPicked] = useState<number[]>([]);
  const ready = canCheck(question, picked);
  const repeated = first !== undefined && sameResponse(first, picked);
  const items = question.options;

  if (revealed) {
    const final = asOrder(finalTry(answer)) ?? [];
    return (
      <ol className="space-y-2" aria-label="The order the speaker says them">
        {(question.correctOrder ?? []).map((item, place) => {
          const theirs = final.indexOf(item);
          const right = theirs === place;
          return (
            <li
              key={item}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-[15px] xl:text-[17px]",
                right
                  ? "border-emerald-600 bg-emerald-50"
                  : "border-red-300 bg-red-50",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-600 text-[13px] font-bold text-white">
                {place + 1}
              </span>
              <span className="min-w-0 flex-1 text-ink">{items[item]}</span>
              {right ? (
                <Check
                  size={18}
                  className="shrink-0 text-emerald-700"
                  aria-label="In the right place"
                />
              ) : (
                <span className="shrink-0 text-[13px] font-semibold text-red-800">
                  {theirs >= 0
                    ? `you put it ${ordinal(theirs + 1)}`
                    : "not placed"}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[15px] text-ink-muted">
        Tap them in the order you heard them: first, then second, then third.
      </p>
      <div className="grid gap-2.5" role="group" aria-label="Statements">
        {items.map((item, i) => {
          const place = picked.indexOf(i);
          return (
            <button
              key={i}
              type="button"
              aria-pressed={place >= 0}
              aria-label={
                place >= 0 ? `${item}, placed ${ordinal(place + 1)}` : item
              }
              onClick={() =>
                setPicked((prev) =>
                  prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
                )
              }
              className={cn(
                "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-[15px] text-ink transition-colors xl:min-h-16 xl:gap-4 xl:px-4 xl:text-[17px]",
                place >= 0
                  ? "border-brand-500 bg-brand-50"
                  : "border-line bg-white hover:border-brand-400 hover:bg-brand-50",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border text-[13px] font-bold xl:size-10 xl:text-sm",
                  place >= 0
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-dashed border-line-dark bg-white text-ink-muted",
                )}
              >
                {place >= 0 ? place + 1 : ""}
              </span>
              <span className="min-w-0 flex-1">{item}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CheckRow
          ready={ready}
          repeated={repeated}
          onCheck={() => onAnswer(picked)}
          hint={
            ready ? undefined : `${picked.length} of ${items.length} placed.`
          }
        />
        {picked.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            icon={RotateCcw}
            onClick={() => setPicked([])}
          >
            Start over
          </Button>
        )}
      </div>
    </div>
  );
}

/** The answer area for a question of any kind. */
export function QuestionAnswer(props: AnswerProps) {
  switch (props.question.kind) {
    case "gap_fill":
      return <GapFillAnswer {...props} />;
    case "dictation":
      return <DictationAnswer {...props} />;
    case "order":
      return <OrderAnswer {...props} />;
    default:
      return <ChoiceAnswer {...props} />;
  }
}
