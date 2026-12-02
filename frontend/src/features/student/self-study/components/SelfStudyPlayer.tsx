import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Flame, Target } from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { ApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import type { ComboStep } from "../pages/SelfStudyPage";
import { isOffLevel } from "../types";
import type { SelfStudySession, StartSelfStudyInput } from "../types";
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
import { ReadingPassagePane } from "./ReadingPassagePane";
import { ReportQuestionDialog } from "./ReportQuestionDialog";
import { SessionResult } from "./SessionResult";

export const sessionKey = (sessionId: number) =>
  ["self-study", "session", sessionId] as const;

interface SelfStudyPlayerProps {
  sessionId: number;
  combo: ComboStep;
  onExit: () => void;
  onStart: (input: StartSelfStudyInput, step?: ComboStep) => void;
  isStarting: boolean;
}

export function SelfStudyPlayer({
  sessionId,
  combo,
  onExit,
  onStart,
  isStarting,
}: SelfStudyPlayerProps) {
  const session = useQuery({
    queryKey: sessionKey(sessionId),
    queryFn: () => selfStudyApi.getSession(sessionId),
  });

  if (session.isPending) return <LoadingState />;
  if (!session.data) {
    return (
      <ErrorState
        error={session.error}
        onRetry={() => void session.refetch()}
      />
    );
  }

  return (
    <SessionView
      // Another session starts clean: no position or half-chosen answer is carried over.
      key={session.data.id}
      session={session.data}
      combo={combo}
      onExit={onExit}
      onStart={onStart}
      isStarting={isStarting}
    />
  );
}

function SessionView({
  session,
  combo,
  onExit,
  onStart,
  isStarting,
}: Omit<SelfStudyPlayerProps, "sessionId"> & { session: SelfStudySession }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const items = session.items;
  const firstOpen = items.findIndex((item) => !item.answer);

  const [index, setIndex] = useState(Math.max(0, firstOpen));
  // A session opened after it ended shows the result first. One finished here keeps the last explanation on screen
  // until the student asks for the result.
  const [showResult, setShowResult] = useState(session.status !== "InProgress");
  const [chosen, setChosen] = useState<Record<number, string[]>>({});
  const [reportingId, setReportingId] = useState<number | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const item = items[Math.min(index, items.length - 1)];

  const store = (update: (current: SelfStudySession) => SelfStudySession) =>
    queryClient.setQueryData<SelfStudySession>(
      sessionKey(session.id),
      (current) => (current ? update(current) : current),
    );

  // What a finished session changes elsewhere: the suggestions, the history, the streak. The session itself is read again
  // for its outcome (the practice level depends on the student's history, which only the server knows).
  const refreshAfterEnd = () => {
    void queryClient.invalidateQueries({ queryKey: sessionKey(session.id) });
    void queryClient.invalidateQueries({
      queryKey: ["self-study", "overview"],
    });
    void queryClient.invalidateQueries({ queryKey: ["self-study", "history"] });
    void queryClient.invalidateQueries({
      queryKey: ["ai-practice", "context"],
    });
  };

  const answer = useMutation({
    mutationFn: ({ itemId, keys }: { itemId: number; keys: string[] }) =>
      selfStudyApi.answer(session.id, itemId, keys),
    onSuccess: (result) => {
      store((current) => ({
        ...current,
        status: result.status,
        answeredCount: result.answeredCount,
        correctCount: result.correctCount,
        endedAt: result.endedAt,
        items: current.items.map((entry) =>
          entry.id === result.item.id ? result.item : entry,
        ),
      }));
      if (result.status === "Completed") refreshAfterEnd();
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      // Answered or ended elsewhere (another tab): show what the server has.
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: sessionKey(session.id),
        });
      }
    },
  });

  const end = useMutation({
    mutationFn: () => selfStudyApi.complete(session.id),
    onSuccess: (ended) => {
      store(() => ended);
      setConfirmEnd(false);
      setShowResult(true);
      refreshAfterEnd();
    },
    onError: (error) => {
      setConfirmEnd(false);
      toast.error(getErrorMessage(error));
    },
  });

  const skill = t(`selfStudy:skills.${session.skill}`);
  const selected = item.answer?.selectedKeys ?? chosen[item.id] ?? [];
  const multiple = item.type === "MultipleChoice";
  const open = session.status === "InProgress";
  const isLast = index >= items.length - 1;

  const toggle = (key: string) =>
    setChosen((current) => {
      const before = current[item.id] ?? [];
      const next = !multiple
        ? [key]
        : before.includes(key)
          ? before.filter((value) => value !== key)
          : [...before, key];
      return { ...current, [item.id]: next };
    });

  const goNext = () => {
    if (!isLast) setIndex(index + 1);
    else if (open && firstOpen >= 0) setIndex(firstOpen);
    else setShowResult(true);
  };

  useQuestionKeyboardShortcuts({
    enabled: !showResult && !confirmEnd && reportingId === null && open,
    optionKeys: item.options.map((option) => option.key),
    answered: Boolean(item.answer),
    disabled: answer.isPending,
    canCheck: selected.length > 0,
    onSelectOption: toggle,
    onCheck: () => answer.mutate({ itemId: item.id, keys: selected }),
    onNext: goNext,
  });

  if (showResult) {
    return (
      <SessionResult
        session={session}
        combo={combo}
        isStarting={isStarting}
        onReview={(position) => {
          setIndex(position);
          setShowResult(false);
        }}
        onExit={onExit}
        onStart={onStart}
      />
    );
  }

  const phin = !item.answer
    ? {
        mood: "happy" as const,
        message: t("studentHome:practice.companionDefault"),
      }
    : item.answer.isCorrect
      ? {
          mood: "excited" as const,
          message: t("studentHome:practice.companionCorrect"),
        }
      : {
          mood: "worried" as const,
          message: t("studentHome:practice.companionWrong"),
        };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-sm font-extrabold text-sky-900">
            <Target size={15} className="text-sky-600" aria-hidden />
            {skill}
          </h1>
          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
            {t("selfStudy:level", { level: session.practiceLevel })}
          </span>
        </div>
        {open && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setConfirmEnd(true)}
          >
            {t("selfStudy:player.finishEarly")}
          </Button>
        )}
      </div>

      <div
        className={cn(
          "grid grid-cols-1 items-start gap-5",
          // Reading gives the passage and question most of the canvas, keeping Phin in a compact right rail on very wide screens.
          session.passage
            ? "2xl:grid-cols-[minmax(0,1fr)_292px]"
            : "lg:grid-cols-12",
        )}
      >
        <div
          className={
            session.passage
              ? "grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.16fr)_minmax(0,1fr)]"
              : "min-w-0 lg:col-span-8"
          }
        >
          {session.passage && (
            <ReadingPassagePane
              title={session.passage.title}
              text={session.passage.text}
              evidenceQuote={item.answer?.explanation.evidenceQuote}
              questionNumber={item.position}
            />
          )}

          <section className={cn(PRACTICE_CARD, "overflow-clip")}>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="space-y-2.5 border-b border-slate-100 pb-3.5">
                <StageHeader
                  current={item.position}
                  total={items.length}
                  subject={null}
                  answered={session.answeredCount}
                  correct={session.correctCount}
                />
                <ProgressSegments
                  segments={items.map((entry) => ({
                    id: entry.id,
                    state: entry.answer
                      ? entry.answer.isCorrect
                        ? "right"
                        : "wrong"
                      : chosen[entry.id]?.length
                        ? "chosen"
                        : "empty",
                  }))}
                  index={index}
                  onSelect={setIndex}
                />
                {(session.focusLabel ||
                  item.isReview ||
                  item.source === "AiDraft" ||
                  isOffLevel(item)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {session.focusLabel && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                        <Flame
                          size={13}
                          className="text-amber-600"
                          aria-hidden
                        />
                        {t("selfStudy:player.focus", {
                          label: session.focusLabel,
                        })}
                      </span>
                    )}
                    {item.isReview && (
                      <Badge tone="neutral">
                        {t("selfStudy:player.reviewBadge")}
                      </Badge>
                    )}
                    {isOffLevel(item) && (
                      <Badge tone="neutral">
                        {t("selfStudy:player.easierBadge", {
                          level: item.level,
                        })}
                      </Badge>
                    )}
                    {item.source === "AiDraft" && (
                      <Badge tone="warning">
                        {t("selfStudy:player.aiBadge")}
                      </Badge>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                {item.instructions && (
                  <p className="text-xs text-ink-muted">{item.instructions}</p>
                )}
                <h2 className="whitespace-pre-line text-lg font-bold leading-snug tracking-tight text-slate-900 sm:text-xl">
                  {item.prompt}
                </h2>
                {multiple && (
                  <p className="text-xs font-semibold text-ink-muted">
                    {t("selfStudy:player.chooseMany")}
                  </p>
                )}
              </div>

              <QuestionChoices
                label={item.prompt}
                options={item.options}
                multiple={multiple}
                selected={selected}
                correctKeys={item.answer?.correctKeys}
                disabled={!open || answer.isPending}
                maxCompactLength={session.passage ? 16 : 38}
                onToggle={toggle}
              />

              {item.answer && (
                <AnswerFeedback
                  isCorrect={item.answer.isCorrect}
                  rightAnswer={describeOptions(
                    item.options,
                    item.answer.correctKeys,
                  )}
                  rationale={item.answer.explanation.rationale}
                  evidenceQuote={item.answer.explanation.evidenceQuote}
                  commonMistakeNote={item.answer.explanation.commonMistakeNote}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-semibold text-slate-600">
                      {item.label &&
                        t("selfStudy:player.knowledgePoint", {
                          label: item.label,
                        })}
                    </span>
                    {item.reported ? (
                      <span className="text-xs font-semibold text-slate-600">
                        {t("selfStudy:player.reported")}
                      </span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Flag}
                        onClick={() => setReportingId(item.id)}
                      >
                        {t("selfStudy:player.report")}
                      </Button>
                    )}
                  </div>
                </AnswerFeedback>
              )}
            </div>

            <QuestionFooterBar
              canPrevious={index > 0}
              onPrevious={() => setIndex(index - 1)}
              showActionButton={!item.answer && open ? "check" : "next"}
              canCheck={selected.length > 0}
              isChecking={answer.isPending}
              onCheck={() => answer.mutate({ itemId: item.id, keys: selected })}
              nextLabel={
                isLast && (!open || firstOpen < 0)
                  ? t("selfStudy:player.seeResult")
                  : t("selfStudy:player.next")
              }
              onNext={goNext}
              hideShortcutHint={Boolean(session.passage)}
            />
          </section>
        </div>

        <CompanionRail
          className={
            session.passage
              ? "grid grid-cols-1 items-start gap-4 md:grid-cols-3 2xl:sticky 2xl:top-4 2xl:grid-cols-1"
              : "space-y-4 lg:sticky lg:top-4 lg:col-span-4"
          }
          mood={phin.mood}
          message={phin.message}
          tip={t(`selfStudy:tips.${session.skill}`)}
          progress={{
            correct: session.correctCount,
            answered: session.answeredCount,
            total: items.length,
            // The answers that decide whether the session counts, as the server marks them.
            scored: items.filter((entry) => entry.answer && entry.scored)
              .length,
          }}
        />
      </div>

      {reportingId !== null && (
        <ReportQuestionDialog
          itemId={reportingId}
          onClose={() => setReportingId(null)}
          onReported={(itemId) =>
            store((current) => ({
              ...current,
              items: current.items.map((entry) =>
                entry.id === itemId ? { ...entry, reported: true } : entry,
              ),
            }))
          }
        />
      )}

      <Modal
        open={confirmEnd}
        size="sm"
        title={t("selfStudy:player.finishTitle")}
        description={t("selfStudy:player.finishBody")}
        onClose={end.isPending ? undefined : () => setConfirmEnd(false)}
        footer={
          <>
            <Button
              variant="outline"
              disabled={end.isPending}
              onClick={() => setConfirmEnd(false)}
            >
              {t("selfStudy:player.keepGoing")}
            </Button>
            <Button isLoading={end.isPending} onClick={() => end.mutate()}>
              {t("selfStudy:player.finishEarly")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          {t("selfStudy:player.answeredSoFar", {
            answered: session.answeredCount,
            total: items.length,
          })}
        </p>
      </Modal>
    </div>
  );
}
