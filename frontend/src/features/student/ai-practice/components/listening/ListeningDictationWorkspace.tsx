import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Headphones,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Snail,
  X,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { Button } from "@/components/ui";
import { normalizeApiError } from "@/shared/api/apiError";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import type {
  ListeningDictation,
  ListeningDictationAnswer,
  ListeningDictationResult,
  ListeningDictationSentenceResult,
} from "../../types/listening";
import {
  ListeningHeader,
  YoutubeClipPlayer,
  useYoutubeClip,
  type StepState,
} from "./YoutubeClipPlayer";
import {
  dictationMatches,
  dictationMistakes,
  markHeardWords,
  spokenWords,
} from "./listeningText";
import {
  dictationCategory,
  dictationHint,
  wordShare,
} from "./listeningDictation";

const RESULTS_KEY = ["ai-practice", "listening-quiz-results"] as const;

/** The slow button plays the sentence at this speed. */
const SLOW_RATE = 0.75;

interface ListeningDictationWorkspaceProps {
  dictation: ListeningDictation;
  onBackToLobby: () => void;
  /** Another dictation of the same video (other sentences) was picked: the page shows it instead. */
  onNewDictation: (dictation: ListeningDictation) => void;
}

/** One sentence as the student left it: what they typed, how often they played it again, and whether they used the hint. */
interface Typed {
  text: string;
  replays: number;
  hintUsed: boolean;
}

/** The sentence with every word coloured: heard (green) or not (red, underlined). */
function MarkedSentence({
  text,
  typed,
  className,
}: {
  text: string;
  typed: string;
  className?: string;
}) {
  const words = markHeardWords(text, typed);
  const parts: ReactNode[] = [];
  let at = 0;
  words.forEach((word, i) => {
    if (word.index > at) parts.push(text.slice(at, word.index));
    parts.push(
      <span
        key={i}
        className={cn(
          "rounded px-0.5",
          word.heard
            ? "text-emerald-800"
            : "bg-red-50 text-red-700 underline decoration-red-400 decoration-2 underline-offset-4",
        )}
      >
        {word.text}
        <span className="sr-only">{word.heard ? "" : " (missed)"}</span>
      </span>,
    );
    at = word.index + word.length;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <p className={className}>{parts}</p>;
}

/** What each kind of mistake was, in the summary: a count, a label, a tip and a few examples. */
function MistakeList({ result }: { result: ListeningDictationResult }) {
  if (result.mistakes.length === 0)
    return (
      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
        No mistakes at all. Every word was right.
      </p>
    );
  return (
    <ul className="grid gap-2">
      {result.mistakes.map((m) => {
        const category = dictationCategory(m.category);
        return (
          <li
            key={m.category}
            className="rounded-xl border border-line bg-white px-4 py-3"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[15px] font-semibold text-ink">
                {category.label}
              </span>
              <span className="text-sm font-bold tabular-nums text-ink">
                {m.count}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-muted">{category.tip}</p>
            {m.examples.length > 0 && (
              <p className="mt-1.5 flex flex-wrap gap-1.5">
                {m.examples.map((e) => (
                  <span
                    key={e}
                    className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[12.5px] text-ink"
                  >
                    {e}
                  </span>
                ))}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A graded sentence in the summary, with the server's grade. */
function SentenceReview({
  index,
  sentence,
}: {
  index: number;
  sentence: ListeningDictationSentenceResult;
}) {
  return (
    <li className="rounded-xl border border-line bg-white px-4 py-3">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-white",
            sentence.correct ? "bg-emerald-600" : "bg-red-500",
          )}
          aria-label={sentence.correct ? "Right" : "Not right"}
        >
          {sentence.correct ? <Check size={14} /> : <X size={14} />}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <MarkedSentence
            text={sentence.text}
            typed={sentence.typed}
            className="text-[15px] leading-relaxed"
          />
          <p className="text-[13px] text-ink-muted">
            <span className="font-semibold">You typed:</span>{" "}
            {sentence.typed || <em>nothing</em>}
          </p>
          <p className="text-[12.5px] text-ink-muted">
            Sentence {index + 1} · {sentence.correctWords}/{sentence.totalWords}{" "}
            words
            {sentence.replays > 0 &&
              ` · played again ${sentence.replays} ${sentence.replays === 1 ? "time" : "times"}`}
            {sentence.hintUsed && " · hint used"}
          </p>
        </div>
      </div>
    </li>
  );
}

/**
 * Dictation: real sentences of the video, heard one at a time and typed. A sentence plays when it comes up; the
 * student may play it again a few times (or slowly), ask for its first letters, then check it and see each word heard
 * or missed. At the end the server grades every sentence word by word and says what kind of mistakes were made.
 */
export function ListeningDictationWorkspace({
  dictation,
  onBackToLobby,
  onNewDictation,
}: ListeningDictationWorkspaceProps) {
  const queryClient = useQueryClient();
  const player = useYoutubeClip(dictation.videoId);
  const items = dictation.items;
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [text, setText] = useState("");
  const [replays, setReplays] = useState(0);
  const [hintShown, setHintShown] = useState(false);
  /** The sentences checked so far, by id. */
  const [done, setDone] = useState<Record<string, Typed>>({});
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const item = items[index];
  const checked = item ? done[item.id] : undefined;
  const finished = items.every((i) => done[i.id]);
  const replaysLeft = dictation.maxReplays - replays;

  const save = useMutation({
    mutationFn: (answers: ListeningDictationAnswer[]) =>
      aiPracticeApi.submitListeningDictation({
        videoId: dictation.videoId,
        token: dictation.token,
        answers,
      }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: RESULTS_KEY }),
  });
  // An expired token can never be saved: offering "save again" would only fail again.
  const saveExpired =
    save.isError && normalizeApiError(save.error).status === 404;

  const nextDictation = useMutation({
    mutationFn: () => aiPracticeApi.getListeningDictation(dictation.videoId),
    onSuccess: onNewDictation,
  });

  const focusInput = () =>
    window.setTimeout(() => inputRef.current?.focus(), 0);

  const play = (sentence = item, rate = 1) => {
    if (!sentence) return;
    player.setRate(rate);
    player.playClip(sentence.startSeconds, sentence.endSeconds);
  };

  /** Plays the sentence again: once checked it is free, before that it uses one of the replays. */
  const playAgain = (rate = 1) => {
    if (!checked) {
      if (replaysLeft <= 0) return;
      setReplays((n) => n + 1);
    }
    play(item, rate);
    inputRef.current?.focus();
  };

  const start = () => {
    setStarted(true);
    play();
    focusInput();
  };

  const check = () => {
    if (!item || checked || text.trim() === "") return;
    player.pause();
    const now = {
      ...done,
      [item.id]: { text: text.trim(), replays, hintUsed: hintShown },
    };
    setDone(now);
    // The whole dictation is saved as soon as its last sentence is checked.
    if (items.every((i) => now[i.id]))
      save.mutate(items.map((i) => ({ id: i.id, ...now[i.id] })));
  };

  const next = () => {
    const following = items[index + 1];
    if (!following) return;
    setIndex(index + 1);
    setText("");
    setReplays(0);
    setHintShown(false);
    play(following);
    focusInput();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (checked) next();
      else check();
    } else if (e.key === " " && e.ctrlKey) {
      e.preventDefault();
      playAgain();
    }
  };

  const steps: StepState[] = items.map((i, k) => {
    const typed = done[i.id];
    if (typed) return dictationMatches(i.text, typed.text) ? "first" : "miss";
    return k === index ? "current" : "todo";
  });

  const status = finished
    ? "Finished"
    : `Sentence ${index + 1} of ${items.length}`;

  const result = save.data;
  const share = result
    ? wordShare(result.correctWords, result.totalWords)
    : null;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      <ListeningHeader
        title={`Dictation · ${dictation.title}`}
        status={status}
        steps={steps}
        backButton={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={onBackToLobby}
            className="shrink-0 cursor-pointer font-semibold text-ink"
          >
            All videos
          </Button>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-6xl grid-cols-1 content-start gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-8 xl:max-w-[1400px] xl:gap-8">
          <div className="space-y-3 max-md:sticky max-md:top-0 max-md:z-20 max-md:-mx-4 max-md:bg-canvas max-md:px-4 max-md:pb-2 max-md:pt-1">
            {/* A press on the picture plays the sentence again; the video is never played freely here. */}
            <YoutubeClipPlayer
              player={player}
              onToggle={started && !finished ? () => playAgain() : undefined}
              controls={
                !checked && !finished ? (
                  <ListenOnlyCover started={started} />
                ) : undefined
              }
            />
            <p className="text-[13px] text-ink-muted max-md:hidden">
              {dictation.channelTitle} · Sentences picked for your level (
              {dictation.cefrLevel}).
            </p>
          </div>

          <div className="space-y-4">
            {!finished && item && (
              <section
                aria-label={`Sentence ${index + 1}`}
                className="space-y-4 rounded-2xl border border-line bg-white p-5 shadow-sm xl:p-6"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-bold text-ink">
                    Sentence {index + 1}
                    <span className="font-medium text-ink-muted">
                      {" "}
                      of {items.length}
                    </span>
                  </h2>
                  <span className="text-[13px] font-medium text-ink-muted">
                    {item.wordCount} words
                  </span>
                </div>

                {!started ? (
                  <div className="space-y-3">
                    <p className="text-[15px] text-ink-muted">
                      You will hear {items.length} sentences from this video,
                      one at a time. Type each one exactly as you hear it. You
                      can play each sentence again {dictation.maxReplays} times.
                    </p>
                    <Button
                      icon={Play}
                      onClick={start}
                      disabled={!player.ready}
                    >
                      {player.ready ? "Play sentence 1" : "Loading the video…"}
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        icon={RotateCcw}
                        onClick={() => playAgain()}
                        disabled={!checked && replaysLeft <= 0}
                      >
                        {checked
                          ? "Listen again"
                          : `Play again (${replaysLeft} left)`}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        icon={Snail}
                        onClick={() => playAgain(SLOW_RATE)}
                        disabled={!checked && replaysLeft <= 0}
                      >
                        Slow
                      </Button>
                      {!checked && (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Lightbulb}
                          onClick={() => {
                            setHintShown(true);
                            inputRef.current?.focus();
                          }}
                          disabled={hintShown}
                        >
                          First letters
                        </Button>
                      )}
                    </div>

                    {hintShown && !checked && (
                      <p
                        aria-label="Hint: the first letter of each word"
                        className="rounded-xl bg-amber-50 px-3 py-2 font-mono text-[15px] tracking-wide text-amber-950"
                      >
                        {dictationHint(item.text)}
                      </p>
                    )}

                    <label className="block space-y-1.5">
                      <span className="text-[13px] font-semibold text-ink">
                        Type what you hear
                      </span>
                      <textarea
                        ref={inputRef}
                        value={checked ? checked.text : text}
                        readOnly={Boolean(checked)}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={onKeyDown}
                        rows={2}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        autoComplete="off"
                        maxLength={400}
                        className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-[16px] leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-200 read-only:bg-surface-muted"
                        placeholder="Type the sentence…"
                      />
                      <span className="text-[12px] text-ink-muted">
                        Enter to {checked ? "go on" : "check"} · Ctrl + Space to
                        play again · Capitals and punctuation do not matter
                      </span>
                    </label>

                    {checked ? (
                      <div className="space-y-3" role="status">
                        <Verdict text={item.text} typed={checked.text} />
                        <MarkedSentence
                          text={item.text}
                          typed={checked.text}
                          className="rounded-xl bg-surface-muted px-3.5 py-3 text-[17px] leading-relaxed"
                        />
                        {index + 1 < items.length ? (
                          <Button icon={ArrowRight} onClick={next}>
                            Next sentence
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <Button
                        icon={Check}
                        onClick={check}
                        disabled={text.trim() === ""}
                      >
                        Check
                      </Button>
                    )}
                  </>
                )}
              </section>
            )}

            {finished && (
              <section
                aria-label="Your dictation"
                className="space-y-5 rounded-2xl border border-line bg-white p-5 shadow-sm xl:p-6"
              >
                <div className="flex items-center gap-4">
                  <div aria-hidden="true">
                    <DolphinMascot
                      size={72}
                      mood={share !== null && share >= 80 ? "excited" : "happy"}
                    />
                  </div>
                  <div>
                    {save.isPending && (
                      <p className="flex items-center gap-2 text-[15px] text-ink-muted">
                        <Loader2 size={16} className="animate-spin" /> Grading
                        your dictation…
                      </p>
                    )}
                    {result && (
                      <>
                        <p className="text-5xl font-bold tabular-nums leading-none tracking-tight text-ink">
                          {share}
                          <span className="text-2xl text-ink-muted">%</span>
                        </p>
                        <p className="mt-1.5 text-[15px] font-semibold text-ink">
                          {result.correctWords} of {result.totalWords} words ·{" "}
                          {result.correctSentences}/{result.totalSentences}{" "}
                          sentences right
                        </p>
                        <p className="text-[13px] text-ink-muted">
                          Best at this video:{" "}
                          {wordShare(
                            result.bestCorrectWords,
                            result.bestTotalWords,
                          )}
                          % in {result.attempts}{" "}
                          {result.attempts === 1 ? "try" : "tries"}
                        </p>
                      </>
                    )}
                  </div>
                </div>

                {save.isError && (
                  <div
                    role="alert"
                    className="flex flex-col items-start gap-2 text-[13px] text-red-700"
                  >
                    <p>
                      {getApiErrorMessage(
                        save.error,
                        "Your dictation could not be saved.",
                      )}
                    </p>
                    {!saveExpired && (
                      <Button
                        variant="outline"
                        size="sm"
                        icon={RotateCcw}
                        onClick={() =>
                          save.variables && save.mutate(save.variables)
                        }
                      >
                        Save my dictation again
                      </Button>
                    )}
                  </div>
                )}

                {result && (
                  <>
                    <div className="space-y-2">
                      <h3 className="text-base font-bold text-ink">
                        What to listen for
                      </h3>
                      <MistakeList result={result} />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-base font-bold text-ink">
                        Your sentences
                      </h3>
                      <ol className="grid gap-2">
                        {result.sentences.map((s, i) => (
                          <SentenceReview key={s.id} index={i} sentence={s} />
                        ))}
                      </ol>
                    </div>
                  </>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    icon={nextDictation.isPending ? Loader2 : RotateCcw}
                    disabled={nextDictation.isPending}
                    onClick={() => nextDictation.mutate()}
                    className="justify-center"
                  >
                    {nextDictation.isPending
                      ? "Picking sentences…"
                      : "Try again with other sentences"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={onBackToLobby}
                    className="justify-center"
                  >
                    Choose another video
                  </Button>
                </div>
                {nextDictation.isError && (
                  <p role="alert" className="text-[13px] text-red-700">
                    {getApiErrorMessage(
                      nextDictation.error,
                      "Could not pick new sentences. Try again.",
                    )}
                  </p>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Covers the picture while a sentence is being typed: many listening videos print what is said on screen (BBC's
 * Easy English does), which would give the sentence away. The sound still plays; the picture comes back once the
 * sentence is checked. Presses go through it to the player (they play the sentence again).
 */
function ListenOnlyCover({ started }: { started: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-brand-950 to-brand-800 p-4 text-center text-white">
      <Headphones size={36} aria-hidden className="opacity-90" />
      <p className="text-[15px] font-semibold">
        {started ? "Listen carefully" : "Sound only"}
      </p>
      <p className="max-w-xs text-[12.5px] text-white/75">
        The picture is hidden so on-screen text cannot give the sentence away.
        It comes back after you check.
      </p>
    </div>
  );
}

/** Right away after checking: right, or how many words were not. The saved grade is the server's. */
function Verdict({ text, typed }: { text: string; typed: string }) {
  const right = dictationMatches(text, typed);
  const mistakes = dictationMistakes(text, typed);
  const words = spokenWords(text).length;
  return (
    <p
      className={cn(
        "flex items-center gap-2 text-[15px] font-semibold",
        right ? "text-emerald-700" : "text-red-700",
      )}
    >
      {right ? <Check size={18} /> : <X size={18} />}
      {mistakes === 0
        ? "Perfect!"
        : right
          ? `Right, with ${mistakes} small ${mistakes === 1 ? "slip" : "slips"}.`
          : `${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"} in ${words} words.`}
    </p>
  );
}
