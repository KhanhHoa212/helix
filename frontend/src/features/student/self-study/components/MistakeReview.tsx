import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, Flame, RefreshCw, Target, Trophy } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { EmptyState, ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { toast } from "@/shared/utils/toast";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { formatMistakeTag } from "@/features/student/ai-practice/utils/formatMistake";
import type {
  AiReviewQuestion,
  WorkoutAnswerCheck,
  WorkoutMasteryUpdateSummary,
} from "@/features/student/ai-practice/types";
import { useMistakeWorkout } from "../hooks/useMistakeWorkout";
import { AnswerFeedback } from "./AnswerFeedback";
import { CompanionRail } from "./CompanionRail";
import {
  PRACTICE_CARD,
  ProgressSegments,
  QuestionFooterBar,
  StageHeader,
  useQuestionKeyboardShortcuts,
} from "./PracticeStage";
import { QuestionChoices, describeOptions } from "./QuestionChoices";

interface MistakeReviewProps {
  fromSessionId: number | null;
  /** A topic whose mistakes come first, when a "review this topic" suggestion opened the review. */
  topic?: string | null;
  onExit: () => void;
}

/**
 * A short quiz the AI writes from the student's recorded speaking mistakes. It only moves those mistakes toward
 * "mastered": the questions are not saved to the bank and do not count toward the profile. The browser never gets the
 * answers: the server checks each question, and the first option checked is the one that counts.
 */
export function MistakeReview({
  fromSessionId,
  topic = null,
  onExit,
}: MistakeReviewProps) {
  const { t, i18n } = useTranslation();
  const workout = useMistakeWorkout(fromSessionId, topic);
  const firstTopic = workout.firstTopic
    ? i18n.language.startsWith("vi")
      ? workout.firstTopic.nameVi
      : workout.firstTopic.nameEn
    : null;
  // A review opened from a speaking session goes back to it; any other goes back to the Learning Hub.
  const exitLabel = t(
    fromSessionId ? "selfStudy:backToSpeaking" : "selfStudy:backToHub",
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64 space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1 text-sm font-extrabold text-sky-900">
              <Target size={15} className="text-sky-600" aria-hidden />
              {t("selfStudy:review.title")}
            </h1>
            {fromSessionId && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                <Flame size={13} className="text-amber-600" aria-hidden />
                {t("selfStudy:review.fromSession")}
              </span>
            )}
          </div>
          {firstTopic && !workout.isGenerating && (
            <p className="text-sm font-semibold text-slate-800">
              {t("selfStudy:review.topicFirst", { topic: firstTopic })}
            </p>
          )}
          <p className="text-xs text-ink-muted sm:text-sm">
            {t("selfStudy:review.notScored")}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          disabled={workout.isGenerating}
          onClick={workout.askForNewSet}
        >
          {t("selfStudy:review.newSet")}
        </Button>
      </div>

      {workout.isGenerating ? (
        <div className={cn(PRACTICE_CARD, "p-12 text-center")}>
          <DolphinLoader compact label={t("selfStudy:review.loading")} />
        </div>
      ) : workout.error ? (
        <ErrorState error={workout.error} onRetry={workout.askForNewSet} />
      ) : workout.questions.length === 0 ? (
        <EmptyState
          title={t("selfStudy:review.emptyTitle")}
          description={t("selfStudy:review.emptyBody")}
          action={
            <Button variant="outline" onClick={onExit}>
              {exitLabel}
            </Button>
          }
        />
      ) : (
        <ReviewSet
          // A different set starts clean: no answer, position or result of the previous one is carried over.
          key={workout.setKey}
          questions={workout.questions}
          workoutToken={workout.workoutToken}
          onNewSet={workout.askForNewSet}
          onExit={onExit}
          exitLabel={exitLabel}
        />
      )}
    </div>
  );
}

function ReviewSet({
  questions,
  workoutToken,
  onNewSet,
  onExit,
  exitLabel,
}: {
  questions: AiReviewQuestion[];
  workoutToken: string | null;
  onNewSet: () => void;
  onExit: () => void;
  exitLabel: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Record<string, string>>({});
  // The server's check of each question answered so far.
  const [checks, setChecks] = useState<Record<string, WorkoutAnswerCheck>>({});
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [summary, setSummary] = useState<WorkoutMasteryUpdateSummary | null>(
    null,
  );

  const question = questions[Math.min(index, questions.length - 1)];
  const isRight = (entry: AiReviewQuestion) =>
    Boolean(checks[entry.id]?.isCorrect);
  const answeredCount = questions.filter((q) => checks[q.id]).length;
  const correct = questions.filter(isRight).length;
  const allChecked = questions.every((q) => checks[q.id]);

  const check = async () => {
    const entry = question;
    const optionId = picked[entry.id];
    if (!optionId || !workoutToken || checkingId) return;
    setCheckingId(entry.id);
    let result: WorkoutAnswerCheck;
    try {
      result = await aiPracticeApi.checkWorkoutAnswer(
        workoutToken,
        entry.id,
        optionId,
      );
    } catch (error) {
      toast.error(
        getErrorMessage(error as { message?: string; code?: string }),
      );
      return;
    } finally {
      setCheckingId(null);
    }
    // The server keeps the first option checked: show that one.
    setPicked((current) => ({ ...current, [entry.id]: result.chosenOptionId }));
    // Only one check runs at a time, so nothing else changed the checks while this one was on its way.
    const next = { ...checks, [entry.id]: result };
    setChecks(next);
    // The answers are sent once, when the last question of the set is checked. Only the chosen options go, with the set's
    // answer key: the server grades them itself.
    if (!questions.every((q) => next[q.id])) return;
    const answers = questions
      .filter((q) => q.mistakeId)
      .map((q) => ({ questionId: q.id, optionId: next[q.id].chosenOptionId }));
    if (answers.length === 0) return;
    try {
      setSummary(
        await aiPracticeApi.submitWorkoutResults(workoutToken, answers),
      );
      void queryClient.invalidateQueries({
        queryKey: ["ai-practice", "context"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["self-study", "overview"],
      });
    } catch (error) {
      toast.error(
        getErrorMessage(error as { message?: string; code?: string }),
      );
    }
  };

  const result = checks[question.id];
  const answered = Boolean(result);
  const isChecking = checkingId !== null;
  const selected = picked[question.id] ? [picked[question.id]] : [];
  const options = question.options.map((o) => ({
    key: o.id,
    content: o.content,
  }));
  const goNext = () => {
    if (index < questions.length - 1) setIndex(index + 1);
    else setShowResult(true);
  };

  useQuestionKeyboardShortcuts({
    enabled: !(showResult && allChecked),
    optionKeys: options.map((option) => option.key),
    answered,
    disabled: isChecking,
    canCheck: selected.length > 0,
    onSelectOption: (key) =>
      setPicked((current) => ({ ...current, [question.id]: key })),
    onCheck: () => void check(),
    onNext: goNext,
  });

  if (showResult && allChecked) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 rounded-[24px] border border-emerald-200 bg-gradient-to-b from-emerald-50/60 via-white to-white p-6 text-center shadow-sm sm:p-10">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25">
          <Trophy size={32} aria-hidden />
        </span>
        <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
          {t("selfStudy:review.score", {
            correct,
            total: questions.length,
          })}
        </h2>
        {summary && summary.newlyMasteredTags.length > 0 && (
          <div className="mx-auto max-w-md space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-sm font-bold text-emerald-950">
              {t("selfStudy:review.mastered")}
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {summary.newlyMasteredTags.map((tag) => (
                <Badge key={tag} tone="success">
                  {formatMistakeTag(tag)}
                </Badge>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <Button icon={RefreshCw} onClick={onNewSet}>
            {t("selfStudy:review.newSet")}
          </Button>
          <Button
            variant="outline"
            icon={Eye}
            onClick={() => {
              setIndex(0);
              setShowResult(false);
            }}
          >
            {t("selfStudy:review.lookAgain")}
          </Button>
          <Button variant="ghost" onClick={onExit}>
            {exitLabel}
          </Button>
        </div>
      </div>
    );
  }

  const phin = !answered
    ? {
        mood: "happy" as const,
        message: t("studentHome:practice.companionDefault"),
      }
    : isRight(question)
      ? {
          mood: "excited" as const,
          message: t("studentHome:practice.companionCorrect"),
        }
      : {
          mood: "worried" as const,
          message: t("studentHome:practice.companionWrong"),
        };

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <section
        className={cn(PRACTICE_CARD, "min-w-0 overflow-clip lg:col-span-8")}
      >
        <div className="space-y-4 p-4 sm:p-5">
          <div className="space-y-2.5 border-b border-slate-100 pb-3.5">
            <StageHeader
              current={index + 1}
              total={questions.length}
              subject={question.skillAreaName}
              answered={answeredCount}
              correct={correct}
            />
            <ProgressSegments
              segments={questions.map((entry) => ({
                id: entry.id,
                state: checks[entry.id]
                  ? isRight(entry)
                    ? "right"
                    : "wrong"
                  : picked[entry.id]
                    ? "chosen"
                    : "empty",
              }))}
              index={index}
              onSelect={setIndex}
            />
            {question.grammarRuleTag && (
              <div className="pt-0.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                  <Flame size={13} className="text-amber-600" aria-hidden />
                  {t("selfStudy:review.mistakeTag", {
                    rule: formatMistakeTag(question.grammarRuleTag),
                  })}
                </span>
              </div>
            )}
          </div>

          <h2 className="whitespace-pre-line text-lg font-bold leading-snug tracking-tight text-slate-900 sm:text-xl">
            {question.prompt}
          </h2>

          <QuestionChoices
            label={question.prompt}
            options={options}
            multiple={false}
            selected={selected}
            correctKeys={result ? result.acceptedAnswers : null}
            disabled={isChecking}
            onToggle={(key) =>
              setPicked((current) => ({ ...current, [question.id]: key }))
            }
          />

          {result && (
            <AnswerFeedback
              isCorrect={result.isCorrect}
              rightAnswer={describeOptions(options, result.acceptedAnswers)}
              rationale={result.explanation}
            />
          )}
        </div>

        <QuestionFooterBar
          canPrevious={index > 0}
          onPrevious={() => setIndex(index - 1)}
          showActionButton={!answered ? "check" : "next"}
          canCheck={selected.length > 0 && Boolean(workoutToken)}
          isChecking={isChecking}
          onCheck={() => void check()}
          nextLabel={
            index < questions.length - 1
              ? t("selfStudy:player.next")
              : t("selfStudy:player.seeResult")
          }
          onNext={goNext}
        />
      </section>

      <CompanionRail
        className="space-y-4 lg:sticky lg:top-4 lg:col-span-4"
        mood={phin.mood}
        message={phin.message}
        tip={t("studentHome:practice.workoutTip")}
        progress={{
          correct,
          answered: answeredCount,
          total: questions.length,
        }}
      />
    </div>
  );
}
