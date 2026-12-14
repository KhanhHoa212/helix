import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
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
import { QUIZ_COLUMNS } from "./practiceLayout";
import {
  readScriptMode,
  saveScriptMode,
  type ScriptMode,
} from "./listeningScript";
import { ScriptPanel } from "./ScriptPanel";
import { CheckMark } from "./CheckMark";
import { thumbnail } from "./listeningLobbyParts";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import {
  ListeningHeader,
  YoutubeClipPlayer,
  useYoutubeClip,
  type StepState,
} from "./YoutubeClipPlayer";
import {
  clearListeningProgress,
  saveListeningProgress,
  savePreviousQuestions,
  type ListeningAnswer,
  type ListeningResponse,
} from "./listeningProgress";
import {
  firstTryRight,
  isRevealed,
  previousLabel,
  rightInTheEnd,
  toResponseInput,
} from "./listeningAnswers";
import { QuestionAnswer } from "./ListeningAnswerInputs";

interface ListeningQuizWorkspaceProps {
  quiz: ListeningQuiz;
  /** Where the student stopped last time, when they continue an unfinished quiz. */
  resume?: { answers: Record<string, ListeningAnswer>; index: number } | null;
  /** Back to the video's screen, which shows the best score. Finishing the quiz goes there once the result is saved. */
  onBackToLobby: () => void;
}

/** "outro": every question is answered and the rest of the video plays until the student presses Finish. */
type Phase = "intro" | "watching" | "question" | "outro";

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
      return "Listen again, then fix the words in red.";
    case "dictation":
      return "Listen again, then fix your sentence.";
    case "order":
      return "Listen again, then put them in order.";
    default:
      return "Listen again, then try once more.";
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

/**
 * Replays the part of the video that answers the question. It has one place, beside the question on its right (under
 * it when the pane is too narrow), in every script mode and at every width, from the pause until the question is
 * settled; once the sentence opens, "Hear sentence" takes over. Its full name is for screen readers.
 */
function ReplayPartButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="outline"
      size="sm"
      icon={RotateCcw}
      onClick={onClick}
      aria-label="Replay this part"
      className="shrink-0 max-md:min-h-11"
    >
      Replay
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
function LockedEvidence({ waiting }: { waiting: boolean }) {
  return (
    <div className="flex h-full items-center gap-3 rounded-2xl border border-dashed border-line-dark bg-white/60 px-4 text-ink-muted">
      <Lock size={20} aria-hidden className="shrink-0" />
      <p className="min-w-0 flex-1 text-[15px]">
        {waiting
          ? "Answer to see what the speaker says."
          : "What the speaker says appears here after each answer."}
      </p>
    </div>
  );
}

/**
 * The video plays on the left. It stops by itself right after the part that answers each question, the
 * question appears on the right, and after answering the video goes on to the next question. A wrong first
 * answer gets one more try after listening again. Each answer says right or wrong at once, so there is no result
 * page: Finish saves the result and goes back to the video's screen, which shows the best score.
 *
 * The video's own timeline (the controls drawn over the picture) carries a numbered marker where each question
 * pauses it. Under the video sits the script: "Show script" runs it along with the video and keeps the part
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
    saveListeningProgress(userId, { quiz, answers, index });
  }, [userId, quiz, answers, index]);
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
      // Listening done today also ticks Listening in today's plan.
      void queryClient.invalidateQueries({
        queryKey: ["self-study", "daily-plan"],
      });
      // The video's screen shows the best score, from the results read again here.
      void queryClient.invalidateQueries({
        queryKey: ["ai-practice", "listening-quiz-results"],
      });
      onBackToLobby();
    },
    onError: (error) => {
      // An expired answer key cannot be graded any more: keeping the quiz to send again would not help.
      if (normalizeApiError(error).status === 404)
        clearListeningProgress(userId, quiz.videoId);
    },
  });
  /** The answer key expired (after a few hours): saving again cannot work, only a new quiz from the video's screen can. */
  const saveExpired =
    save.isError && normalizeApiError(save.error).status === 404;

  // The transcript runs under the video in "Show script" (it is cached on the server).
  const transcript = useQuery({
    queryKey: ["ai-practice", "video-transcript", quiz.videoId],
    queryFn: () => aiPracticeApi.getVideoTranscript(quiz.videoId),
    enabled: scriptMode === "follow",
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

  /**
   * Ends the quiz: the result is saved, then the student is back on the video's screen, where the best score shows.
   * Each answer has already said right or wrong, so there is no result page. The student decides when, so the video is
   * never cut short by itself. Pressing again after a failed save sends the same answers (the server saves them once).
   */
  const finish = () => {
    if (save.isPending) return;
    player.pause();
    // The next try at this video asks the AI to avoid these questions (and these sentences, for the kinds about words).
    savePreviousQuestions(userId, quiz.videoId, questions.map(previousLabel));
    submit();
  };

  const goOn = () => {
    const resumeAt = stopAt(index);
    if (isLast) {
      // After the last question the video keeps playing to its end; Finish saves the result whenever the student wants.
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
      : phase === "outro"
        ? "All questions answered"
        : `Question ${index + 1} of ${total}`;

  // The script runs over the part of the video the questions cover.
  const coveredSentences =
    transcript.data?.sentences.filter(
      (s) => s.startSeconds <= quiz.coveredUntilSeconds,
    ) ?? [];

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
    if (phase === "question") player.playClip(s.startSeconds, s.endSeconds);
    else player.playFrom(s.startSeconds);
  };

  const evidenceShown = phase === "question" && question && revealed;

  /** Said over the Finish button when the result could not be saved; pressing Finish again sends it again. */
  const saveProblem = save.isError ? (
    <p role="alert" className="w-full text-[13px] text-red-700">
      {saveExpired
        ? "These questions are too old to save. Go back to the video to start new ones."
        : `${getApiErrorMessage(save.error, "Your result could not be saved.")} Press Finish to try again.`}
    </p>
  ) : null;

  const feedbackTone = question
    ? firstTryRight(question, answer)
      ? "first"
      : rightInTheEnd(question, answer)
        ? "second"
        : "miss"
    : "first";

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* The quiz has its own Phin; the floating one would cover the answers on a phone. */}
      <PhinPageContextBridge
        data={{ key: "listening-quiz", hideDock: true }}
        syncKey="listening-quiz"
      />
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
            className="shrink-0 cursor-pointer font-semibold text-ink max-md:min-h-11"
          >
            All videos
          </Button>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden lg:[container-type:size]">
        <div
          className={cn(
            "mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] content-start gap-x-6 gap-y-4 px-4 pb-6 pt-0 max-md:pb-4 sm:px-6 lg:h-full lg:grid-rows-[minmax(0,1fr)] lg:pt-6 xl:max-w-[1400px] xl:gap-x-8 xl:gap-y-5 xl:pt-8 2xl:max-w-[1680px]",
            QUIZ_COLUMNS,
          )}
        >
          {/*
            The left column. On a phone both boxes vanish (display: contents), so the video and the parts
            under it are grid children and the video can stay pinned. On a wide screen the outer box is a
            size container and the inner one is as wide as the video can be while it and the reserved sentence
            place (10rem, which also holds "Replay this part", plus a 0.75rem gap, 10.75rem in all) all fit.
          */}
          <div className="max-lg:contents lg:col-start-1 lg:row-start-1 lg:min-h-0 lg:[container-type:size]">
            <div className="max-lg:contents lg:mx-auto lg:flex lg:w-[min(100cqw,calc((100cqh-13.5rem)*16/9))] lg:flex-col lg:gap-3">
              <div
                className={cn(
                  CAP,
                  "max-md:sticky max-md:top-0 max-md:z-20 max-md:-mx-4 max-md:w-auto max-md:bg-canvas max-md:px-4 max-md:pb-2 max-md:pt-3",
                )}
              >
                {/* The question markers sit on the video's own timeline, in the controls drawn over the picture. */}
                <YoutubeClipPlayer
                  player={player}
                  onToggle={
                    phase !== "intro"
                      ? togglePlay
                      : player.ready
                        ? start
                        : undefined
                  }
                  toggleLabel={phase === "intro" ? "Start" : undefined}
                  poster={thumbnail(quiz.videoId)}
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

              {/*
                The script has its place from the start. "Show script" runs it along with the video (the part that
                answers a question stays hidden until it is answered); "Hide script" keeps the sentence place locked and
                opens it with the answer. On a phone the hidden mode shows the sentence inside the pane instead.
              */}
              <ScriptPanel
                className="max-lg:order-last"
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
                    <LockedEvidence waiting={phase === "question"} />
                  )
                }
              />
            </div>
          </div>

          {/* The pane: Phin, the question, or the review. Its main button stays at the bottom. */}
          <section
            aria-label="Question"
            className="flex min-w-0 flex-col rounded-lg border border-line bg-white lg:col-start-2 lg:row-start-1 lg:min-h-0 lg:overflow-hidden"
          >
            <>
              <div className="flex-1 space-y-5 p-5 sm:p-6 lg:min-h-0 lg:overflow-y-auto xl:space-y-6 xl:p-8">
                {phase === "intro" && (
                  <div className="space-y-6">
                    <Phin
                      text={
                        resuming
                          ? `Welcome back! Let's continue from question ${index + 1} of ${total}.`
                          : `Hi! I will pause the video ${total} times to ask you a question${
                              quiz.coversWholeVideo
                                ? ""
                                : ` (about the first ${formatTime(quiz.coveredUntilSeconds)})`
                            }.`
                      }
                    />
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
                    text="That was the last question! Enjoy the rest of the video, then press Finish."
                  />
                )}

                {phase === "question" && question && (
                  <>
                    {/* The button sits level with the question's first line: the heading is 1.75rem high, the button 2.25rem. */}
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                      <h3 className="min-w-0 flex-1 basis-64 text-balance text-xl font-semibold leading-snug tracking-tight text-ink">
                        <span className="sr-only">
                          Question {index + 1} of {total}:{" "}
                        </span>
                        {question.question}
                      </h3>
                      {!revealed && (
                        <div className="md:-my-1">
                          <ReplayPartButton onClick={replayPart} />
                        </div>
                      )}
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
                      <div role="status" className="space-y-3">
                        <CheckMark right={false} tries={1} />
                        <p className="text-[15px] text-ink">
                          {secondTryLine(question)}
                        </p>
                      </div>
                    )}

                    {revealed && (
                      <div
                        role="status"
                        className={cn(
                          "flex items-start gap-3 rounded-lg p-3.5",
                          feedbackTone === "first" && "bg-emerald-50",
                          feedbackTone === "second" && "bg-emerald-50",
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
                              feedbackTone === "second" && "text-emerald-900",
                              feedbackTone === "miss" && "text-red-900",
                            )}
                          >
                            {feedbackTone === "miss" ? (
                              <X size={18} aria-hidden />
                            ) : (
                              <Check size={18} aria-hidden />
                            )}
                            {feedbackTone === "miss" ? "Incorrect" : "Correct!"}
                            {feedbackTone === "second" && (
                              <span className="font-medium opacity-80">
                                in 2 tries
                              </span>
                            )}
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

                    {/* On a wide screen the sentence sits under the video; here it follows the answer. "Show script" already shows it in the script. */}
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
                <div className="sticky bottom-0 rounded-b-lg border-t border-line bg-white/95 px-5 py-3 backdrop-blur sm:px-6">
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
                <div className="sticky bottom-0 flex flex-col gap-2 rounded-b-lg border-t border-line bg-white/95 px-5 py-3 backdrop-blur sm:flex-row sm:flex-wrap sm:px-6">
                  {saveProblem}
                  <Button
                    size="lg"
                    disabled={save.isPending}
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
                      icon={save.isPending ? Loader2 : Check}
                      disabled={save.isPending || saveExpired}
                      onClick={finish}
                      className="w-full justify-center sm:flex-1"
                    >
                      {save.isPending ? "Saving…" : "Finish"}
                    </Button>
                  )}
                </div>
              )}

              {phase === "outro" && (
                <div className="sticky bottom-0 flex flex-col gap-2 rounded-b-lg border-t border-line bg-white/95 px-5 py-3 backdrop-blur sm:px-6">
                  {saveProblem}
                  <Button
                    size="lg"
                    icon={save.isPending ? Loader2 : Check}
                    disabled={save.isPending || saveExpired}
                    onClick={finish}
                    className="w-full justify-center"
                  >
                    {save.isPending ? "Saving…" : "Finish"}
                  </Button>
                </div>
              )}
            </>
          </section>
        </div>
      </div>
    </div>
  );
}
