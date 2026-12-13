import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Play,
  RotateCcw,
  Snail,
  X,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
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
} from "./YoutubeClipPlayer";
import { markHeardWords } from "./listeningText";
import { DICTATION_COLUMNS } from "./practiceLayout";
import { CheckMark } from "./CheckMark";
import { thumbnail } from "./listeningLobbyParts";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import {
  clearDictationProgress,
  dictationCategory,
  dictationSolved,
  readDictationProgress,
  revealAfterTry,
  saveDictationProgress,
  sentenceParts,
  wordShare,
  type DictationTyped,
} from "./listeningDictation";

const RESULTS_KEY = ["ai-practice", "listening-quiz-results"] as const;

/** The slow button plays the sentence at this speed. */
const SLOW_RATE = 0.75;

/**
 * A sentence may be played again as often as the student likes. The count is only recorded with the typing, and the
 * server takes at most this many.
 */
const MAX_RECORDED_REPLAYS = 100;

interface ListeningDictationWorkspaceProps {
  dictation: ListeningDictation;
  onBackToLobby: () => void;
  /** The script of the same video was started again: the page shows the new dictation instead. */
  onNewDictation: (dictation: ListeningDictation) => void;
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

/**
 * The sentence after a try that is not right yet: the words the student got (and the hint word, marked) in place,
 * every other word a blank as long as it.
 */
function RevealedSentence({
  text,
  shown,
  hint,
}: {
  text: string;
  shown: number[];
  hint: number;
}) {
  return (
    <p className="rounded-lg bg-surface-muted px-3.5 py-3 text-[18px] leading-loose text-ink">
      {sentenceParts(text, shown).map((part, i) =>
        part.word === undefined ? (
          <span key={i}>{part.text}</span>
        ) : part.hidden ? (
          <span key={i} className="font-mono tracking-wider text-ink-subtle">
            <span aria-hidden>{part.text}</span>
            <span className="sr-only">(hidden word)</span>
          </span>
        ) : (
          <span
            key={i}
            className={cn(
              "rounded px-0.5",
              part.word === hint && "bg-amber-100 font-semibold text-amber-950",
            )}
          >
            {part.text}
            {part.word === hint && <span className="sr-only"> (new word)</span>}
          </span>
        ),
      )}
    </p>
  );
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

/** The graded sentences in the summary: those with mistakes, or all of them on request. */
function SentenceReviews({ result }: { result: ListeningDictationResult }) {
  const [showAll, setShowAll] = useState(false);
  const wrong = result.sentences.filter((s) => !s.correct).length;
  const shown = result.sentences
    .map((sentence, index) => ({ sentence, index }))
    .filter(({ sentence }) => showAll || !sentence.correct);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-ink">
          {showAll ? "Your script" : "Sentences to listen to again"}
        </h3>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="cursor-pointer text-[13px] font-semibold text-brand-700 hover:underline"
        >
          {showAll
            ? "Only sentences with mistakes"
            : `Show all ${result.sentences.length} sentences`}
        </button>
      </div>
      {!showAll && wrong === 0 ? (
        <p className="text-[13px] text-ink-muted">Every sentence was right.</p>
      ) : (
        <ol className="grid gap-2">
          {shown.map(({ sentence, index }) => (
            <SentenceReview
              key={sentence.id}
              index={index}
              sentence={sentence}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Dictation: the whole script of the video, heard one sentence at a time and typed. A sentence plays when it comes up;
 * the student may play it again as often as they like (or slowly), ask for its first letters, then check it and see each word
 * heard or missed. The work is kept in the browser until the end, when the server grades every sentence word by word
 * and says what kind of mistakes were made.
 */
export function ListeningDictationWorkspace({
  dictation,
  onBackToLobby,
  onNewDictation,
}: ListeningDictationWorkspaceProps) {
  const queryClient = useQueryClient();
  const userId = useAuth().user?.id;
  const player = useYoutubeClip(dictation.videoId);
  const items = dictation.items;
  // Where the student stopped last time in this dictation, if they did.
  const [kept] = useState(() => {
    const progress = readDictationProgress(userId, dictation.videoId);
    return progress?.dictation.dictationId === dictation.dictationId
      ? progress
      : null;
  });
  // A dictation carried on starts at the first sentence not done yet; with every sentence tried, at the last one,
  // which must still be typed right before the dictation is saved.
  const [index, setIndex] = useState(() => {
    const first = items.findIndex((i) => !kept?.done[i.id]);
    return first >= 0 ? first : Math.max(0, items.length - 1);
  });
  const [started, setStarted] = useState(false);
  const [text, setText] = useState("");
  const [replays, setReplays] = useState(0);
  /** Slow is on: every play of a sentence (the first, again, the next one) is at the slow speed, until it is off. */
  const [slow, setSlow] = useState(false);
  /** The sentence is typed right: the student may go on. */
  const [solved, setSolved] = useState(false);
  /** Checks of this sentence so far. */
  const [tries, setTries] = useState(0);
  /** The student is typing again after a check: the result and its hint have done their job and go until the next check. */
  const [typingAgain, setTypingAgain] = useState(false);
  /** After a wrong try: the words of the sentence shown, and the one given as a hint last time (-1 for none). */
  const [shownWords, setShownWords] = useState<number[]>([]);
  const [hintWord, setHintWord] = useState(-1);
  /** Every sentence typed right: the dictation is saved and the summary shows. */
  const [complete, setComplete] = useState(false);
  /** The sentences checked so far, by id. */
  const [done, setDone] = useState<Record<string, DictationTyped>>(
    kept?.done ?? {},
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const item = items[index];
  const checked = item ? done[item.id] : undefined;
  const doneCount = items.filter((i) => done[i.id]).length;
  const finished = complete;

  // A whole script takes a while: once a sentence is done, keep the work in this browser until it is saved.
  useEffect(() => {
    if (!finished && doneCount > 0)
      saveDictationProgress(userId, { dictation, done });
  }, [userId, dictation, done, finished, doneCount]);

  const save = useMutation({
    mutationFn: (answers: ListeningDictationAnswer[]) =>
      aiPracticeApi.submitListeningDictation({
        videoId: dictation.videoId,
        dictationId: dictation.dictationId,
        answers,
      }),
    onSuccess: () => {
      clearDictationProgress(userId, dictation.videoId);
      void queryClient.invalidateQueries({ queryKey: RESULTS_KEY });
    },
  });
  // A video gone from the library can never be saved: offering "save again" would only fail again.
  const saveExpired =
    save.isError && normalizeApiError(save.error).status === 404;

  const nextDictation = useMutation({
    mutationFn: () => aiPracticeApi.getListeningDictation(dictation.videoId),
    onSuccess: onNewDictation,
  });

  const focusInput = () =>
    window.setTimeout(() => inputRef.current?.focus(), 0);

  /** Back to the typing, with the cursor at the end, so the student goes on from there (after the new text is drawn). */
  const caretToEnd = () =>
    window.setTimeout(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
      input.scrollTop = input.scrollHeight;
    }, 0);

  /** Plays one sentence, at the slow speed while Slow is on. */
  const play = (sentence = item) => {
    if (!sentence) return;
    player.setRate(slow ? SLOW_RATE : 1);
    player.playClip(sentence.startSeconds, sentence.endSeconds);
  };

  /** Plays the sentence again, as often as wanted. Plays before the first check are counted with the typing. */
  const playAgain = () => {
    if (!checked) setReplays((n) => Math.min(n + 1, MAX_RECORDED_REPLAYS));
    play(item);
    inputRef.current?.focus();
  };

  /** Slow on or off. A sentence playing now changes speed at once (it still stops at its end). */
  const toggleSlow = () => {
    const next = !slow;
    setSlow(next);
    player.setRate(next ? SLOW_RATE : 1);
    inputRef.current?.focus();
  };

  const start = () => {
    setStarted(true);
    play();
    focusInput();
  };

  /**
   * Checks the sentence. The first try is the one graded (kept and saved); a try that is not right shows the words
   * the student got plus one more, and they type it again until it is right.
   */
  const check = () => {
    if (!item || solved || text.trim() === "") return;
    player.pause();
    const typed = text.trim();
    const now = done[item.id]
      ? done
      : {
          ...done,
          [item.id]: { text: typed, replays, hintUsed: false },
        };
    if (now !== done) setDone(now);
    setTries((n) => n + 1);
    setTypingAgain(false);
    if (dictationSolved(item.text, typed)) {
      setSolved(true);
      setHintWord(-1);
      // The whole dictation is saved once its last sentence is typed right.
      if (items.every((i) => now[i.id])) {
        setComplete(true);
        save.mutate(items.map((i) => ({ id: i.id, ...now[i.id] })));
      }
      return;
    }
    const reveal = revealAfterTry(item.text, typed, shownWords);
    setShownWords(reveal.shown);
    setHintWord(reveal.hint);
    // One space after the last word, so the student only types the next word.
    setText(`${typed} `);
    caretToEnd();
  };

  const next = () => {
    const following = items[index + 1];
    if (!following) return;
    setIndex(index + 1);
    setText("");
    setReplays(0);
    setSolved(false);
    setTries(0);
    setShownWords([]);
    setHintWord(-1);
    play(following);
    focusInput();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (solved) next();
      else check();
    } else if (e.key === " " && e.ctrlKey) {
      e.preventDefault();
      playAgain();
    }
  };

  const status = finished
    ? "Finished"
    : `Sentence ${index + 1} of ${items.length}`;

  const result = save.data;
  const share = result
    ? wordShare(result.correctWords, result.totalWords)
    : null;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* A focused activity: the floating Phin would cover its buttons on a phone. */}
      <PhinPageContextBridge
        data={{ key: "listening-dictation", hideDock: true }}
        syncKey="listening-dictation"
      />
      <ListeningHeader
        title={`Dictation · ${dictation.title}`}
        status={status}
        progress={doneCount / items.length}
        backButton={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={onBackToLobby}
            className="shrink-0 cursor-pointer font-semibold text-ink max-md:min-h-11"
          >
            All videos
          </Button>
        }
      />

      {/* A size container on a wide screen, so the video can be as big as fits the height (see below). */}
      <div className="min-h-0 flex-1 overflow-y-auto lg:[container-type:size]">
        <div
          className={cn(
            "mx-auto grid max-w-6xl grid-cols-1 content-start gap-4 px-4 pb-5 pt-0 sm:px-6 md:pt-5 lg:gap-x-6 lg:py-6 xl:max-w-[1400px] xl:gap-x-8 xl:py-8 2xl:max-w-[1680px]",
            DICTATION_COLUMNS,
          )}
        >
          {/*
            The video takes the row's width, but never more than fits the height (padding 2rem above and below), so the
            whole sentence work stays in one screen.
          */}
          <div className="max-md:sticky max-md:top-0 max-md:z-20 max-md:-mx-4 max-md:bg-canvas max-md:px-4 max-md:pb-2 max-md:pt-3 lg:sticky lg:top-6 lg:self-start xl:top-8">
            <div className="lg:mx-auto lg:w-[min(100%,calc((100cqh-4.5rem)*16/9))]">
              {/* A press on the picture starts, then plays the sentence again; the video is never played freely here. */}
              <YoutubeClipPlayer
                player={player}
                onToggle={
                  finished
                    ? undefined
                    : started
                      ? () => playAgain()
                      : player.ready
                        ? start
                        : undefined
                }
                toggleLabel={
                  started
                    ? "Play the sentence again"
                    : `Play sentence ${index + 1}`
                }
                poster={thumbnail(dictation.videoId)}
              />
            </div>
          </div>

          <div className="space-y-4">
            {!finished && item && (
              <section
                aria-label={`Sentence ${index + 1}`}
                className="space-y-4 rounded-lg border border-line bg-white p-5 xl:p-6"
              >
                {/* The header already shows "Sentence 1 of 3" to the eye. */}
                <h2 className="sr-only">
                  Sentence {index + 1} of {items.length}
                </h2>

                {!started ? (
                  <div className="space-y-3">
                    <p className="text-[15px] text-ink-muted">
                      {doneCount > 0
                        ? `Welcome back! ${doneCount} of ${items.length} done.`
                        : `Listen and type each sentence. ${item.wordCount} words in this one.`}
                    </p>
                    <Button
                      icon={Play}
                      onClick={start}
                      disabled={!player.ready}
                    >
                      {player.ready
                        ? `Play sentence ${index + 1}`
                        : "Loading the video…"}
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
                      >
                        Play again
                      </Button>
                      <Button
                        variant={slow ? "primary" : "outline"}
                        size="sm"
                        icon={Snail}
                        aria-pressed={slow}
                        onClick={toggleSlow}
                      >
                        Slow
                        {slow && (
                          <span className="tabular-nums font-medium opacity-90">
                            {SLOW_RATE}×
                          </span>
                        )}
                      </Button>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="flex items-baseline justify-between gap-2 text-[13px]">
                        <span className="font-semibold text-ink">
                          Type what you hear
                        </span>
                        <span className="tabular-nums text-ink-muted">
                          {item.wordCount} words
                        </span>
                      </span>
                      <textarea
                        ref={inputRef}
                        value={text}
                        readOnly={solved}
                        onChange={(e) => {
                          setText(e.target.value);
                          setTypingAgain(true);
                        }}
                        onKeyDown={onKeyDown}
                        rows={2}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        autoComplete="off"
                        maxLength={600}
                        className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-[16px] leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-200 read-only:bg-surface-muted"
                        placeholder="Type the sentence…"
                      />
                    </label>

                    {solved ? (
                      <div className="space-y-3" role="status">
                        <CheckMark right tries={tries} />
                        <p className="rounded-lg bg-surface-muted px-3.5 py-3 text-[18px] leading-loose text-emerald-800">
                          {item.text}
                        </p>
                        {index + 1 < items.length ? (
                          <Button icon={ArrowRight} onClick={next}>
                            Next sentence
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <>
                        {tries > 0 && !typingAgain && (
                          <div className="space-y-3" role="status">
                            <CheckMark
                              key={tries}
                              right={false}
                              tries={tries}
                            />
                            {/* Said to screen readers only: on screen, the sentence with its blanks says it. */}
                            <p className="sr-only">
                              Your right words are shown
                              {hintWord >= 0
                                ? ". Type the marked word to see the next one"
                                : ""}
                              .
                            </p>
                            <RevealedSentence
                              text={item.text}
                              shown={shownWords}
                              hint={hintWord}
                            />
                          </div>
                        )}
                        <Button
                          icon={Check}
                          onClick={check}
                          disabled={text.trim() === ""}
                        >
                          {tries > 0 ? "Check again" : "Check"}
                        </Button>
                      </>
                    )}
                  </>
                )}
              </section>
            )}

            {finished && (
              <section
                aria-label="Your dictation"
                className="space-y-5 rounded-lg border border-line bg-white p-5 xl:p-6"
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
                    <SentenceReviews result={result} />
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
                      ? "Starting…"
                      : "Type the script again"}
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
                      "Could not start again. Try again.",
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
