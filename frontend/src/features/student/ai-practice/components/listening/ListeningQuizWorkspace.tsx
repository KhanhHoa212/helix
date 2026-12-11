import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { PhinBubble } from "@/pages/shared/welcome/PhinBubble";
import { normalizeApiError } from "@/shared/api/apiError";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import type {
  ListeningQuiz,
  ListeningQuizQuestion,
} from "../../types/listening";
import { VideoControls } from "./VideoControls";
import {
  questionIndexOf,
  readScriptMode,
  saveScriptMode,
  type ScriptMode,
} from "./listeningScript";
import { ScriptPanel } from "./ScriptPanel";
import {
  ClipDock,
  ListeningHeader,
  YoutubeClipPlayer,
  useYoutubeClip,
  type StepState,
} from "./YoutubeClipPlayer";
import {
  clearListeningProgress,
  readPreviousQuestions,
  saveListeningProgress,
  savePreviousQuestions,
  type ListeningAnswer,
  type ListeningResponse,
} from "./listeningProgress";
import {
  correctAnswerText,
  firstTryRight,
  hasSecondTry,
  isChoice,
  isRevealed,
  kindLabel,
  kindsLine,
  previousLabel,
  responseText,
  reviewTitle,
  rightInTheEnd,
  toResponseInput,
} from "./listeningAnswers";
import { QuestionAnswer } from "./ListeningAnswerInputs";

interface ListeningQuizWorkspaceProps {
  quiz: ListeningQuiz;
  /** Where the student stopped last time, when they continue an unfinished quiz. */
  resume?: { answers: Record<string, ListeningAnswer>; index: number } | null;
  onBackToLobby: () => void;
  /** "Try again" got a new quiz for this video (new questions): the page opens it in place of this one. */
  onNewQuiz: (quiz: ListeningQuiz) => void;
}

/** "outro": every question is answered and the rest of the video plays until the student presses Finish. */
type Phase = "intro" | "watching" | "question" | "outro" | "finished";

/** The first choice, and a second one only when the first was wrong. */
type Answer = ListeningAnswer;

/** How long "Replay this part" goes back at most, so a replay stays short. */
const MAX_REPLAY_SECONDS = 30;

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
};

/** What to do after a wrong first try, for each kind of question. */
const secondTryLine = (q: ListeningQuizQuestion) => {
  switch (q.kind) {
    case "gap_fill":
      return "Not quite. Listen to this part again, then fix what is marked in red.";
    case "dictation":
      return "Not quite. Listen to this part again, then fix your sentence.";
    case "order":
      return "Not quite. Listen to this part again, then put them in order once more.";
    default:
      return "Not quite. Listen to this part again, then try once more.";
  }
};

const LABEL =
  "text-[12px] font-bold uppercase tracking-[0.08em] text-ink-muted";

/** The part of the page that stays in view as the student answers: a pinned picture on a phone. */
const CAP = "w-full md:mx-auto md:max-w-xl lg:mx-0 lg:max-w-none";

/** Phin and a speech bubble, the voice of the quiz. */
function Phin({
  text,
  mood = "happy",
  swim = false,
  size = 88,
}: {
  text: string;
  mood?: PhinMood;
  swim?: boolean;
  size?: number;
}) {
  return (
    <div className="flex items-center gap-3">
      <div aria-hidden="true" className="shrink-0">
        <DolphinMascot size={size} mood={mood} swim={swim} />
      </div>
      <PhinBubble
        key={text}
        text={text}
        tail="left"
        className="min-w-0 flex-1"
      />
    </div>
  );
}

/** Replays the part of the video that answers the question. It lives in the sentence place while that is locked; once the sentence opens, hearing it is the one button. */
function ReplayPartButton({
  onClick,
  emphasize,
}: {
  onClick: () => void;
  emphasize?: boolean;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      icon={RotateCcw}
      onClick={onClick}
      className={cn("shrink-0", emphasize && "ring-4 ring-brand-200")}
    >
      Replay this part
    </Button>
  );
}

/** What the speaker says in the sentence that answers a question, with a button to hear just that sentence. */
function EvidenceCard({
  question,
  onListen,
  className,
}: {
  question: ListeningQuizQuestion;
  onListen: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-brand-300 bg-white p-4",
        className,
      )}
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className={cn(LABEL, "flex items-center gap-2")}>
          What the speaker says
          <time className="rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-bold normal-case tracking-normal tabular-nums text-brand-800">
            {formatTime(question.startSeconds)}
          </time>
        </h4>
        <Button
          variant="outline"
          size="sm"
          icon={Volume2}
          onClick={onListen}
          className="-mr-1 shrink-0"
        >
          Hear sentence
        </Button>
      </div>
      <blockquote className="text-base font-medium leading-relaxed text-ink xl:text-[17px]">
        “{question.evidenceText}”
      </blockquote>
    </div>
  );
}

/** The same place before the answer: reserved, so nothing jumps or gets cut when the sentence appears. */
function LockedEvidence({
  waiting,
  onReplay,
  emphasizeReplay,
}: {
  waiting: boolean;
  onReplay?: () => void;
  emphasizeReplay?: boolean;
}) {
  return (
    <div className="flex h-full items-center gap-3 rounded-2xl border border-dashed border-line-dark bg-white/60 px-4 text-ink-muted">
      <Lock size={20} aria-hidden className="shrink-0" />
      <p className="min-w-0 flex-1 text-[15px]">
        {waiting
          ? "Answer to see what the speaker says."
          : "What the speaker says appears here after each answer."}
      </p>
      {waiting && onReplay && (
        <ReplayPartButton onClick={onReplay} emphasize={emphasizeReplay} />
      )}
    </div>
  );
}

/** How the questions ended up, as one bar and its key: the result at a glance. */
function ResultBar({
  first,
  second,
  missed,
}: {
  first: number;
  second: number;
  missed: number;
}) {
  const parts = [
    { count: first, label: "first try", tone: "bg-emerald-500" },
    { count: second, label: "second try", tone: "bg-amber-500" },
    { count: missed, label: "missed", tone: "bg-red-500" },
  ];
  return (
    <div className="w-full space-y-2">
      <div
        aria-hidden="true"
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-line"
      >
        {parts
          .filter((p) => p.count > 0)
          .map((p) => (
            <span
              key={p.label}
              className={p.tone}
              style={{ flexGrow: p.count }}
            />
          ))}
      </div>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] font-semibold text-ink">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn("size-2.5 rounded-full", p.tone)}
            />
            {p.count} {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The video plays on the left. It stops by itself right after the part that answers each question, the
 * question appears on the right, and after answering the video goes on to the next question. A wrong first
 * answer gets one more try after listening again. At the end the result is saved, and the questions and the
 * whole transcript can be reviewed and replayed.
 *
 * The video's own timeline (the controls drawn over the picture) carries a numbered marker where each question
 * pauses it. Under the video sits the script: "Follow script" runs it along with the video and keeps the part
 * that answers a question hidden until the student has answered it (right, or both tries used); "Hide script"
 * shows nothing until then.
 *
 * On a wide screen the page does not scroll. The left column is one box whose height is known, and the
 * video takes whatever is left under the reserved script place, so the script never gets cut off. Only the
 * right pane scrolls. Narrower screens stack the parts, and on a phone the video stays pinned while the
 * student answers.
 */
export function ListeningQuizWorkspace({
  quiz,
  resume = null,
  onBackToLobby,
  onNewQuiz,
}: ListeningQuizWorkspaceProps) {
  const queryClient = useQueryClient();
  const userId = useAuth().user?.id;
  const questions = quiz.questions;
  const total = questions.length;
  const [phase, setPhase] = useState<Phase>("intro");
  const [index, setIndex] = useState(resume?.index ?? 0);
  const [answers, setAnswers] = useState<Record<string, Answer>>(
    resume?.answers ?? {},
  );
  /** Coming back to an unfinished quiz: the intro offers to continue from where the student stopped. */
  const resuming = phase === "intro" && index > 0;

  // An unfinished quiz is kept in this browser so the student can continue it later. It is dropped only once the
  // result is saved (see `save`): if saving fails, the answers are still there to send again.
  useEffect(() => {
    if (phase !== "finished")
      saveListeningProgress(userId, { quiz, answers, index });
  }, [userId, quiz, answers, index, phase]);
  /** Which questions are opened for review at the end. A question that was missed starts open. */
  const [reviewOpen, setReviewOpen] = useState<Record<string, boolean>>({});
  const [tab, setTab] = useState<"review" | "transcript">("review");
  /** The review lists only what needs another look, unless the student asks for every question. */
  const [showAll, setShowAll] = useState(false);
  const [fullTranscript, setFullTranscript] = useState(false);
  /** The question whose sentence is marked in the transcript. */
  const [focusQ, setFocusQ] = useState<number | null>(null);
  /** Follow the script while watching (its answer parts stay hidden), or hide it until each answer. Remembered per browser. */
  const [scriptMode, setScriptMode] = useState<ScriptMode>(readScriptMode);
  const changeScriptMode = (mode: ScriptMode) => {
    setScriptMode(mode);
    saveScriptMode(mode);
  };
  const save = useMutation({
    mutationFn: aiPracticeApi.submitListeningQuizAttempt,
    onSuccess: () => {
      clearListeningProgress(userId, quiz.videoId);
      // A finished quiz counts as a study day on the Hub's streak / week.
      void queryClient.invalidateQueries({
        queryKey: ["ai-practice", "context"],
      });
      return queryClient.invalidateQueries({
        queryKey: ["ai-practice", "listening-quiz-results"],
      });
    },
    onError: (error) => {
      // An expired answer key cannot be graded any more: keeping the quiz to send again would not help.
      if (normalizeApiError(error).status === 404)
        clearListeningProgress(userId, quiz.videoId);
    },
  });
  /** The answer key expired (after a few hours): saving again cannot work, only new questions can. */
  const saveExpired =
    save.isError && normalizeApiError(save.error).status === 404;

  /**
   * "Try again" asks the AI for new questions (it avoids the ones just asked): answering the same questions again would
   * only measure what the student remembers. Passed to `mutate`, so a student who left meanwhile is not taken back.
   */
  const nextQuiz = useMutation({
    mutationFn: () =>
      aiPracticeApi.getListeningQuiz(
        quiz.videoId,
        readPreviousQuestions(userId, quiz.videoId),
      ),
    onSuccess: () =>
      // Opening a video counts as a visit, like a start from the lobby.
      queryClient.invalidateQueries({
        queryKey: ["ai-practice", "listening-quiz-results"],
      }),
  });
  const tryAgain = () => nextQuiz.mutate(undefined, { onSuccess: onNewQuiz });

  // The transcript runs under the video in "Follow script" and is read at the end (it is cached on the server).
  const transcript = useQuery({
    queryKey: ["ai-practice", "video-transcript", quiz.videoId],
    queryFn: () => aiPracticeApi.getVideoTranscript(quiz.videoId),
    enabled: phase === "finished" || scriptMode === "follow",
    staleTime: 60 * 60 * 1000,
  });

  // The video stops exactly where the sentence that answers question i ends.
  const stopAt = (i: number) => questions[i].endSeconds;
  // A replay starts where the previous question stopped (or 30 s before the stop, if shorter).
  const replayFrom = (i: number) =>
    Math.max(i > 0 ? stopAt(i - 1) : 0, stopAt(i) - MAX_REPLAY_SECONDS);

  const player = useYoutubeClip(quiz.videoId, {
    // While watching, the video pauses by itself at the end of the answer, and the question appears.
    stopAt: phase === "watching" && index < total ? stopAt(index) : null,
    onStopped: () => setPhase("question"),
  });

  const question = questions[index];
  const answer = question ? answers[question.id] : undefined;
  const revealed = question ? isRevealed(question, answer) : false;
  const secondChance =
    question !== undefined && answer !== undefined && !revealed;
  const isLast = index === total - 1;
  const firstTryCount = questions.filter((q) =>
    firstTryRight(q, answers[q.id]),
  ).length;
  const finalCount = questions.filter((q) =>
    rightInTheEnd(q, answers[q.id]),
  ).length;
  const secondTryCount = finalCount - firstTryCount;
  const missedCount = total - finalCount;

  // "Show in transcript" switches tabs, then brings the sentence into view.
  useEffect(() => {
    if (tab === "transcript" && focusQ !== null) {
      document
        .getElementById(`read-q${focusQ}`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [tab, focusQ, transcript.data]);

  const stepStates: StepState[] = questions.map((q, i) => {
    const a = answers[q.id];
    if (isRevealed(q, a)) {
      return firstTryRight(q, a)
        ? "first"
        : rightInTheEnd(q, a)
          ? "second"
          : "miss";
    }
    return i === index && (phase === "watching" || phase === "question")
      ? "current"
      : "todo";
  });

  const start = () => {
    setPhase("watching");
    // Continuing plays from where the previous question stopped, so the next pause is this question's.
    player.playFrom(index > 0 ? stopAt(index - 1) : 0);
  };

  /** A try at the question on screen: the first, or the second after a wrong first one. */
  const answerWith = (response: ListeningResponse) => {
    if (!question || revealed) return;
    setAnswers((prev) => {
      const current = prev[question.id];
      return {
        ...prev,
        [question.id]: current
          ? { ...current, second: response }
          : { first: response },
      };
    });
  };

  /** Sends the answers to be graded and saved. Sending the same quiz again is safe: the server saves it once. */
  const submit = () =>
    save.mutate({
      videoId: quiz.videoId,
      quizToken: quiz.quizToken,
      answers: questions.flatMap((q) => {
        const a = answers[q.id];
        if (!a) return [];
        return [
          {
            questionId: q.id,
            first: toResponseInput(q, a.first),
            second:
              a.second === undefined ? null : toResponseInput(q, a.second),
          },
        ];
      }),
    });

  /** Ends the quiz: the result is saved and shown. The student decides when, so the video is never cut short by itself. */
  const finish = () => {
    player.pause();
    setPhase("finished");
    // The next try at this video asks the AI to avoid these questions (and these sentences, for the kinds about words).
    savePreviousQuestions(userId, quiz.videoId, questions.map(previousLabel));
    submit();
  };

  const goOn = () => {
    const resumeAt = stopAt(index);
    if (isLast) {
      // After the last question the video keeps playing to its end; Finish shows the result whenever the student wants.
      setPhase("outro");
      player.playFrom(resumeAt);
      return;
    }
    setIndex(index + 1);
    setPhase("watching");
    player.playFrom(resumeAt);
  };

  const status =
    phase === "intro"
      ? `${total} questions`
      : phase === "finished"
        ? "Results"
        : phase === "outro"
          ? "All questions answered"
          : `Question ${index + 1} of ${total}`;

  // Sentences that answer a question are marked in the transcript.
  // A sentence belongs to a question when it starts inside that question's evidence (one to three sentences).
  const questionOf = (s: { startSeconds: number }) => {
    const i = questionIndexOf(s, questions);
    return i < 0 ? undefined : i + 1;
  };
  // The transcript starts with just the sentences that answer a question; the whole of it is one tap away.
  const coveredSentences =
    transcript.data?.sentences.filter(
      (s) => s.startSeconds <= quiz.coveredUntilSeconds,
    ) ?? [];
  const markedSentences = coveredSentences.filter(
    (s) => questionOf(s) !== undefined,
  );
  const canCollapse =
    markedSentences.length > 0 &&
    markedSentences.length < coveredSentences.length;
  const readSentences =
    canCollapse && !fullTranscript ? markedSentences : coveredSentences;

  const needsReview = questions.filter((q) => !firstTryRight(q, answers[q.id]));
  const listAll = showAll || needsReview.length === 0;
  const reviewList = listAll ? questions : needsReview;

  const replayPart = () => player.playClip(replayFrom(index), stopAt(index));

  const listenToAnswer = (q: ListeningQuizQuestion) =>
    player.playClip(q.startSeconds, q.endSeconds);

  // The part that answers a question stays out of the live script until that question has been answered
  // (right, or both tries used), the same moment the sentence card opens.
  const scriptHides = useCallback(
    (questionIndex: number) => {
      const q = questions[questionIndex];
      return q !== undefined && !isRevealed(q, answers[q.id]);
    },
    [questions, answers],
  );

  /**
   * The furthest the timeline may be moved. While watching, the part that answers the pending question must be
   * listened to, so it cannot be skipped; once the video has paused at the question, its own part has been heard.
   */
  const waitingAt =
    phase === "watching"
      ? questions[index].startSeconds
      : phase === "question"
        ? stopAt(index)
        : null;

  /**
   * Play or pause. Paused at a question, playing means hearing that part again: carrying on from there would run
   * past the question, and the video only continues with "Continue the video".
   */
  const togglePlay = () => {
    if (phase === "intro") return;
    if (player.isPlaying()) player.pause();
    else if (phase === "question") replayPart();
    else player.resume();
  };

  /** The timeline: move the video, but never past the pending question. Before the video starts, nothing moves. */
  const seekTo = (seconds: number) => {
    if (phase === "intro") return;
    if (phase === "question") player.playClip(seconds, stopAt(index));
    else player.playFrom(seconds);
  };

  /** A question marker: play that part again. While watching, the video then carries on to the pending question. */
  const playMarker = (i: number) => {
    const q = questions[i];
    if (phase === "question") player.playClip(q.startSeconds, q.endSeconds);
    else player.playFrom(q.startSeconds);
  };

  /** A line of the script: hear it again. */
  const playLine = (s: { startSeconds: number; endSeconds: number }) => {
    if (phase === "question" || phase === "finished")
      player.playClip(s.startSeconds, s.endSeconds);
    else player.playFrom(s.startSeconds);
  };

  const finished = phase === "finished";
  const evidenceShown = phase === "question" && question && revealed;

  // A wrong first answer gets a second try, except on a true/false question of an older quiz (see hasSecondTry).
  const anySecondTry = questions.some(hasSecondTry);
  const anyOneTry = questions.some((q) => !hasSecondTry(q));
  const triesLine = !anyOneTry
    ? "Get one wrong? Listen to that part again and try once more."
    : !anySecondTry
      ? "True or false gets one try, so listen closely."
      : "Get a question wrong? Listen to that part again and try once more. True or false gets one try.";
  const mixLine = kindsLine(questions);

  const feedbackTone = question
    ? firstTryRight(question, answer)
      ? "first"
      : rightInTheEnd(question, answer)
        ? "second"
        : "miss"
    : "first";

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      <ListeningHeader
        title={quiz.title}
        status={status}
        steps={stepStates}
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

      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div
          className={cn(
            "mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] content-start gap-x-6 gap-y-4 px-4 pb-6 pt-0 max-md:pb-4 sm:px-6 lg:h-full lg:grid-rows-[minmax(0,1fr)] lg:pt-6 xl:max-w-[1400px] xl:gap-x-8 xl:gap-y-5 xl:pt-8 2xl:max-w-[1680px]",
            finished
              ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
              : "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] 2xl:grid-cols-[minmax(0,13fr)_minmax(0,8fr)]",
          )}
        >
          {/*
            The left column. On a phone both boxes vanish (display: contents), so the video and the parts
            under it are grid children and the video can stay pinned. On a wide screen the outer box is a
            size container and the inner one is as wide as the video can be while it and the reserved sentence
            place (10rem, which also holds "Replay this part", plus a 0.75rem gap, 10.75rem in all) all fit.
          */}
          <div
            className={cn(
              "max-lg:contents lg:col-start-1 lg:row-start-1 lg:min-h-0",
              finished ? "lg:overflow-y-auto" : "lg:[container-type:size]",
            )}
          >
            <div
              className={cn(
                "max-lg:contents lg:flex lg:flex-col lg:gap-3",
                finished
                  ? "lg:w-full lg:gap-4"
                  : "lg:mx-auto lg:w-[min(100cqw,calc((100cqh-13.5rem)*16/9))]",
              )}
            >
              <div
                className={cn(
                  CAP,
                  finished && "lg:mx-auto lg:max-w-[19rem]",
                  "max-md:sticky max-md:top-0 max-md:z-20 max-md:-mx-4 max-md:w-auto max-md:bg-canvas max-md:px-4 max-md:pb-2 max-md:pt-3",
                )}
              >
                {/* The question markers sit on the video's own timeline, in the controls drawn over the picture. */}
                <YoutubeClipPlayer
                  player={player}
                  onToggle={phase === "intro" ? undefined : togglePlay}
                  controls={
                    <VideoControls
                      player={player}
                      steps={stepStates}
                      stops={questions.map((q) => q.endSeconds)}
                      fallbackDuration={quiz.coveredUntilSeconds}
                      seekLimit={waitingAt}
                      enabled={phase !== "intro"}
                      onToggle={togglePlay}
                      onSeek={seekTo}
                      onMarker={playMarker}
                    />
                  }
                />
              </div>

              {finished && (
                <div
                  role="status"
                  className={cn(
                    CAP,
                    "flex flex-col items-center gap-3 rounded-2xl border border-line bg-white p-5 text-center shadow-sm lg:order-first xl:p-6",
                  )}
                >
                  <div aria-hidden="true">
                    <DolphinMascot
                      size={76}
                      mood={
                        finalCount >= Math.ceil(total * 0.7)
                          ? "excited"
                          : "happy"
                      }
                    />
                  </div>
                  <div>
                    <p className="text-5xl font-bold tabular-nums leading-none tracking-tight text-ink xl:text-6xl">
                      {finalCount}
                      <span className="text-ink-muted">/{total}</span>
                    </p>
                    <p className="mt-1.5 text-[15px] font-semibold text-ink">
                      {firstTryCount === total
                        ? "Perfect listening!"
                        : finalCount >= Math.ceil(total * 0.7)
                          ? "Nice listening!"
                          : "Good effort. Take a look at the questions."}
                    </p>
                  </div>
                  <ResultBar
                    first={firstTryCount}
                    second={secondTryCount}
                    missed={missedCount}
                  />
                  {save.isPending && (
                    <p className="text-[13px] text-ink-muted">
                      Saving your result…
                    </p>
                  )}
                  {save.isError && (
                    <div
                      role="alert"
                      className="flex flex-col items-center gap-2 text-[13px] text-red-700"
                    >
                      <p>
                        {getApiErrorMessage(
                          save.error,
                          "Your result could not be saved.",
                        )}
                      </p>
                      {!saveExpired && (
                        <Button
                          variant="outline"
                          size="sm"
                          icon={RotateCcw}
                          onClick={submit}
                        >
                          Save my result again
                        </Button>
                      )}
                    </div>
                  )}
                  {save.data && (
                    <p className="text-[13px] text-ink-muted">
                      {/* The best try may have had another number of questions: its own total goes with it. */}
                      Best first-try score: {save.data.bestFirstTryCorrect}/
                      {save.data.bestTotalQuestions ?? total} in{" "}
                      {save.data.attempts}{" "}
                      {save.data.attempts === 1 ? "try" : "tries"}
                    </p>
                  )}
                  <div className="grid w-full gap-2">
                    <Button
                      icon={nextQuiz.isPending ? Loader2 : RotateCcw}
                      disabled={nextQuiz.isPending}
                      onClick={tryAgain}
                      className="justify-center"
                    >
                      {nextQuiz.isPending
                        ? "Writing new questions…"
                        : "Try again with new questions"}
                    </Button>
                    {nextQuiz.isError && (
                      <p role="alert" className="text-[13px] text-red-700">
                        {getApiErrorMessage(
                          nextQuiz.error,
                          "Could not write new questions. Try again.",
                        )}
                      </p>
                    )}
                    <Button
                      variant="outline"
                      onClick={onBackToLobby}
                      className="justify-center"
                    >
                      Choose another video
                    </Button>
                  </div>
                </div>
              )}

              {/* On a phone the replay button sits under the pinned video; wide screens put it in the sentence place below. */}
              {!finished && phase === "question" && answer === undefined && (
                <div className={cn(CAP, "lg:hidden")}>
                  <ClipDock>
                    <ReplayPartButton
                      onClick={replayPart}
                      emphasize={secondChance}
                    />
                  </ClipDock>
                </div>
              )}

              {/*
                The script has its place from the start. "Follow script" runs it along with the video (the part that
                answers a question stays hidden until it is answered); "Hide script" keeps the sentence place locked and
                opens it with the answer. On a phone the hidden mode shows the sentence inside the pane instead.
              */}
              {!finished && (
                <ScriptPanel
                  mode={scriptMode}
                  onModeChange={changeScriptMode}
                  player={player}
                  sentences={transcript.data ? coveredSentences : undefined}
                  loading={transcript.isLoading}
                  failed={transcript.isError}
                  questions={questions}
                  isHidden={scriptHides}
                  initialReached={index > 0 ? stopAt(index - 1) : 0}
                  started={phase !== "intro"}
                  onLine={playLine}
                  hiddenModeBody={
                    evidenceShown ? (
                      <EvidenceCard
                        question={question}
                        onListen={() => listenToAnswer(question)}
                        className="h-full overflow-y-auto"
                      />
                    ) : (
                      <LockedEvidence
                        waiting={phase === "question"}
                        onReplay={replayPart}
                        emphasizeReplay={secondChance}
                      />
                    )
                  }
                />
              )}
            </div>
          </div>

          {/* The pane: Phin, the question, or the review. Its main button stays at the bottom. */}
          <section
            aria-label={finished ? "Review" : "Question"}
            className="flex min-w-0 flex-col rounded-2xl border border-line bg-white shadow-sm lg:col-start-2 lg:row-start-1 lg:min-h-0 lg:overflow-hidden"
          >
            {finished ? (
              <>
                <div className="flex flex-wrap items-center gap-x-2 border-b border-line px-4 pt-2 sm:px-6">
                  <div
                    role="tablist"
                    aria-label="Review"
                    className="flex gap-1"
                  >
                    {(
                      [
                        ["review", "Review"],
                        ["transcript", "Transcript"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        onClick={() => setTab(id)}
                        className={cn(
                          "-mb-px min-h-11 cursor-pointer border-b-2 px-3 text-sm font-semibold transition-colors",
                          tab === id
                            ? "border-brand-600 text-ink"
                            : "border-transparent text-ink-muted hover:text-ink",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {tab === "review" && needsReview.length > 0 && (
                    <div className="ml-auto flex gap-1.5 pb-2">
                      {[
                        {
                          all: false,
                          label: `Needs review · ${needsReview.length}`,
                        },
                        { all: true, label: `All · ${total}` },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          aria-pressed={listAll === chip.all}
                          onClick={() => setShowAll(chip.all)}
                          className={cn(
                            "min-h-8 cursor-pointer rounded-full border px-3 text-[13px] font-semibold transition-colors",
                            listAll === chip.all
                              ? "border-brand-200 bg-brand-50 text-brand-800"
                              : "border-line bg-white text-ink-muted hover:text-ink",
                          )}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="min-h-0 flex-1 p-4 sm:p-6 lg:overflow-y-auto">
                  {tab === "review" && (
                    <>
                      <ol className="divide-y divide-line">
                        {reviewList.map((q) => {
                          const i = questions.indexOf(q);
                          const a = answers[q.id];
                          const first = firstTryRight(q, a);
                          const final = rightInTheEnd(q, a);
                          // A missed question starts open: that is the one worth reading about.
                          const open = reviewOpen[q.id] ?? !final;
                          const tries = [a?.first, a?.second]
                            .filter(
                              (r): r is ListeningResponse => r !== undefined,
                            )
                            .map((r) => responseText(q, r));
                          return (
                            <li key={q.id}>
                              <button
                                type="button"
                                aria-expanded={open}
                                aria-controls={`review-${q.id}`}
                                onClick={() =>
                                  setReviewOpen((prev) => ({
                                    ...prev,
                                    [q.id]: !open,
                                  }))
                                }
                                className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg py-3 text-left text-sm text-ink transition-colors hover:bg-surface-muted"
                              >
                                <span
                                  className={cn(
                                    "grid size-6 shrink-0 place-items-center rounded-full text-white",
                                    first
                                      ? "bg-emerald-600"
                                      : final
                                        ? "bg-amber-600"
                                        : "bg-red-600",
                                  )}
                                >
                                  {first ? (
                                    <Check
                                      size={13}
                                      strokeWidth={3}
                                      aria-label="Right on the first try"
                                    />
                                  ) : final ? (
                                    <RotateCcw
                                      size={12}
                                      strokeWidth={3}
                                      aria-label="Right on the second try"
                                    />
                                  ) : (
                                    <X
                                      size={13}
                                      strokeWidth={3}
                                      aria-label="Missed"
                                    />
                                  )}
                                </span>
                                <span className="line-clamp-2 min-w-0 flex-1">
                                  {i + 1}. {reviewTitle(q)}
                                </span>
                                {!first && (
                                  <span
                                    className={cn(
                                      "shrink-0 text-[13px] font-semibold",
                                      final ? "text-amber-800" : "text-red-700",
                                    )}
                                  >
                                    {final ? "2nd try" : "Missed"}
                                  </span>
                                )}
                                <ChevronDown
                                  size={18}
                                  aria-hidden
                                  className={cn(
                                    "shrink-0 text-ink-muted transition-transform",
                                    open && "rotate-180",
                                  )}
                                />
                              </button>

                              {open && (
                                <div
                                  id={`review-${q.id}`}
                                  className="mb-3 ml-9 space-y-3 rounded-xl bg-surface-muted p-3.5"
                                >
                                  <div className="space-y-0.5">
                                    <h4 className={LABEL}>
                                      {q.kind === "order"
                                        ? "Order they were said"
                                        : "Correct answer"}
                                    </h4>
                                    {q.kind === "order" ? (
                                      <ol className="space-y-0.5 text-[15px] font-semibold text-ink">
                                        {(q.correctOrder ?? []).map(
                                          (item, place) => (
                                            <li key={item}>
                                              {place + 1}. {q.options[item]}
                                            </li>
                                          ),
                                        )}
                                      </ol>
                                    ) : (
                                      <p className="text-[15px] font-semibold text-ink">
                                        {correctAnswerText(q)}
                                      </p>
                                    )}
                                  </div>
                                  {!first && tries.length > 0 && (
                                    <div className="space-y-0.5">
                                      <h4 className={LABEL}>
                                        {isChoice(q)
                                          ? "You chose"
                                          : q.kind === "order"
                                            ? "Your order"
                                            : "You typed"}
                                      </h4>
                                      <ul className="space-y-0.5 text-sm text-ink-muted">
                                        {tries.map((line, k) => (
                                          <li key={k}>
                                            {tries.length > 1 &&
                                              `${k === 0 ? "1st" : "2nd"} try: `}
                                            {line}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                  <p
                                    lang="vi"
                                    className="text-[15px] leading-relaxed text-ink"
                                  >
                                    {q.explanation}
                                  </p>
                                  <blockquote className="flex items-baseline gap-2.5 text-[15px] font-medium text-ink">
                                    <time className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-xs font-bold tabular-nums text-brand-800">
                                      {formatTime(q.startSeconds)}
                                    </time>
                                    <span>“{q.evidenceText}”</span>
                                  </blockquote>
                                  <div className="-ml-3 flex flex-wrap gap-1">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      icon={Volume2}
                                      onClick={() => listenToAnswer(q)}
                                    >
                                      Hear sentence
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      icon={FileText}
                                      onClick={() => {
                                        setFocusQ(i + 1);
                                        setTab("transcript");
                                      }}
                                    >
                                      Show in transcript
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                      {!listAll && firstTryCount > 0 && (
                        <p className="pt-3 text-center text-[13px] text-ink-muted">
                          {firstTryCount} right on the first try{" "}
                          {firstTryCount === 1 ? "is" : "are"} hidden. Choose
                          “All” to see {firstTryCount === 1 ? "it" : "them"}.
                        </p>
                      )}
                    </>
                  )}

                  {tab === "transcript" && (
                    <div className="space-y-3">
                      <p className="text-sm text-ink-muted">
                        Tap a sentence to hear it again.
                        {canCollapse && !fullTranscript
                          ? " These are the sentences that answer a question."
                          : " Sentences with a question are marked."}
                      </p>
                      {transcript.isLoading && (
                        <p className="text-sm text-ink-muted">
                          Loading the transcript…
                        </p>
                      )}
                      {transcript.isError && (
                        <p className="text-sm text-ink-muted">
                          The transcript could not be loaded.
                        </p>
                      )}
                      {transcript.data && (
                        <ol className="space-y-1">
                          {readSentences.map((s) => {
                            const asked = questionOf(s);
                            const opensWindow =
                              asked !== undefined &&
                              Math.abs(
                                s.startSeconds -
                                  questions[asked - 1].startSeconds,
                              ) < 0.05;
                            return (
                              <li key={s.id}>
                                <button
                                  type="button"
                                  id={
                                    opensWindow ? `read-q${asked}` : undefined
                                  }
                                  onClick={() =>
                                    player.playClip(
                                      s.startSeconds,
                                      s.endSeconds,
                                    )
                                  }
                                  className={cn(
                                    "flex w-full cursor-pointer items-start gap-3 rounded-lg px-3 py-2 text-left text-[15px] text-ink transition-colors hover:bg-brand-50 xl:text-base",
                                    asked && "bg-surface-muted",
                                    asked !== undefined &&
                                      asked === focusQ &&
                                      "bg-brand-50 ring-2 ring-brand-400",
                                  )}
                                >
                                  <span className="w-10 shrink-0 pt-0.5 text-[13px] tabular-nums text-ink-muted">
                                    {formatTime(s.startSeconds)}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    {s.text}
                                  </span>
                                  {asked && (
                                    <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[12px] font-semibold text-brand-800">
                                      Q{asked}
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                      {transcript.data && canCollapse && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setFullTranscript((open) => !open)}
                          aria-expanded={fullTranscript}
                        >
                          {fullTranscript
                            ? "Show only the question sentences"
                            : `Show the full transcript (${coveredSentences.length} sentences)`}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex-1 space-y-5 p-5 sm:p-6 lg:min-h-0 lg:overflow-y-auto xl:space-y-6 xl:p-8">
                  {phase === "intro" && (
                    <div className="space-y-6">
                      <Phin
                        text={
                          resuming
                            ? `Welcome back! Let's continue from question ${index + 1} of ${total}.`
                            : `Hi! Watch this video with me. I will pause it ${total} times to ask you a question${
                                quiz.coversWholeVideo
                                  ? ""
                                  : ` (about the first ${formatTime(quiz.coveredUntilSeconds)})`
                              }.`
                        }
                      />
                      <ol className="space-y-3.5">
                        {[
                          "The video pauses right after the part that answers each question. The yellow dots on the video's timeline show where.",
                          ...(mixLine ? [mixLine] : []),
                          scriptMode === "follow"
                            ? "The script follows the video. The part that answers a question stays hidden until you answer it."
                            : "The script is hidden while you listen. What the speaker says appears after you answer.",
                          triesLine,
                          "At the end, review your answers and read the transcript.",
                        ].map((line, i) => (
                          <li
                            key={line}
                            className="flex items-start gap-3 text-[15px] text-ink xl:text-[17px]"
                          >
                            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-800">
                              {i + 1}
                            </span>
                            {line}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {phase === "watching" && (
                    <Phin
                      swim
                      text={`Listen carefully. Question ${index + 1} of ${total} is coming up.`}
                    />
                  )}

                  {phase === "outro" && (
                    <Phin
                      swim
                      mood="excited"
                      text="That was the last question! Enjoy the rest of the video, then press Finish to see your results."
                    />
                  )}

                  {phase === "question" && question && (
                    <>
                      <div className="space-y-2">
                        <p className={LABEL}>
                          Question {index + 1} of {total} ·{" "}
                          {kindLabel(question)}
                        </p>
                        <h3 className="text-xl font-semibold leading-snug tracking-tight text-ink xl:text-2xl">
                          {question.question}
                        </h3>
                      </div>

                      {/* A new key for the second try, so typed drafts start again from the first try. */}
                      <QuestionAnswer
                        key={`${question.id}:${answer === undefined ? 1 : 2}`}
                        question={question}
                        answer={answer}
                        revealed={revealed}
                        onAnswer={answerWith}
                      />

                      {secondChance && (
                        <div
                          role="status"
                          className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4"
                        >
                          <p className="text-[15px] font-semibold text-amber-950">
                            {secondTryLine(question)}
                          </p>
                          {/* On a wide screen the ringed button under the video does this. */}
                          <Button
                            variant="outline"
                            icon={RotateCcw}
                            onClick={replayPart}
                            className="lg:hidden"
                          >
                            Replay this part
                          </Button>
                        </div>
                      )}

                      {revealed && (
                        <div
                          role="status"
                          className={cn(
                            "flex items-start gap-3 rounded-2xl p-3.5",
                            feedbackTone === "first" && "bg-emerald-50",
                            feedbackTone === "second" && "bg-amber-50",
                            feedbackTone === "miss" && "bg-red-50",
                          )}
                        >
                          <div aria-hidden="true" className="shrink-0">
                            <DolphinMascot
                              size={56}
                              mood={
                                feedbackTone === "first"
                                  ? "excited"
                                  : feedbackTone === "second"
                                    ? "happy"
                                    : "worried"
                              }
                            />
                          </div>
                          <div className="min-w-0 space-y-1 pt-0.5">
                            <p
                              className={cn(
                                "flex items-center gap-2 text-[15px] font-bold",
                                feedbackTone === "first" && "text-emerald-900",
                                feedbackTone === "second" && "text-amber-900",
                                feedbackTone === "miss" && "text-red-900",
                              )}
                            >
                              {feedbackTone === "first" ? (
                                <Check size={18} aria-hidden />
                              ) : feedbackTone === "second" ? (
                                <RotateCcw size={16} aria-hidden />
                              ) : (
                                <X size={18} aria-hidden />
                              )}
                              {feedbackTone === "first"
                                ? "Correct · first try"
                                : feedbackTone === "second"
                                  ? "Correct on the second try"
                                  : "Not this time"}
                            </p>
                            <p
                              lang="vi"
                              className="text-[15px] leading-relaxed text-ink"
                            >
                              {question.explanation}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* On a wide screen the sentence sits under the video; here it follows the answer. "Follow script" already shows it in the script. */}
                      {evidenceShown && scriptMode === "hide" && (
                        <div className="lg:hidden">
                          <EvidenceCard
                            question={question}
                            onListen={() => listenToAnswer(question)}
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>

                {phase === "intro" && (
                  <div className="sticky bottom-0 rounded-b-2xl border-t border-line bg-white/95 px-5 py-3 shadow-[0_-10px_14px_-10px_rgba(8,46,79,0.16)] backdrop-blur sm:px-6">
                    <Button
                      icon={Play}
                      size="lg"
                      disabled={!player.ready}
                      onClick={start}
                      className="w-full justify-center"
                    >
                      {!player.ready
                        ? "Loading video…"
                        : resuming
                          ? `Continue from question ${index + 1}`
                          : "Start"}
                    </Button>
                  </div>
                )}

                {phase === "question" && revealed && (
                  <div className="sticky bottom-0 flex flex-col gap-2 rounded-b-2xl border-t border-line bg-white/95 px-5 py-3 shadow-[0_-10px_14px_-10px_rgba(8,46,79,0.16)] backdrop-blur sm:flex-row sm:px-6">
                    <Button
                      size="lg"
                      onClick={goOn}
                      trailingIcon={<ArrowRight size={17} aria-hidden />}
                      className="w-full justify-center"
                    >
                      Continue the video
                    </Button>
                    {isLast && (
                      <Button
                        size="lg"
                        variant="outline"
                        icon={Check}
                        onClick={finish}
                        className="w-full justify-center"
                      >
                        Finish
                      </Button>
                    )}
                  </div>
                )}

                {phase === "outro" && (
                  <div className="sticky bottom-0 rounded-b-2xl border-t border-line bg-white/95 px-5 py-3 shadow-[0_-10px_14px_-10px_rgba(8,46,79,0.16)] backdrop-blur sm:px-6">
                    <Button
                      size="lg"
                      icon={Check}
                      onClick={finish}
                      className="w-full justify-center"
                    >
                      Finish and see results
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
