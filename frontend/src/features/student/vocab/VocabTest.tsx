import {
  CheckCircle2,
  Coins,
  Headphones,
  Lightbulb,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { speak } from "./speech";
import { vocabApi } from "./vocabApi";
import type {
  VocabAnswerResult,
  VocabQuestion,
  VocabTest,
  VocabTestResult,
} from "./vocabTypes";
import { VocabPhin, VocabStars } from "./VocabPhin";
import { useVocabWallet } from "./VocabWallet";
import { nextLesson } from "./vocabStages";

const PRAISE = [
  "phin.praise1",
  "phin.praise2",
  "phin.praise3",
  "phin.praise4",
  "phin.praise5",
] as const;
const COMFORT = [
  "phin.comfort1",
  "phin.comfort2",
  "phin.comfort3",
  "phin.comfort4",
] as const;

export function VocabTestRunner({
  list,
  lesson,
  onFinished,
  onExit,
}: {
  list: number;
  lesson: number;
  onFinished: (result: VocabTestResult) => void;
  onExit: () => void;
}) {
  const { t } = useTranslation("vocab");
  const [test, setTest] = useState<VocabTest | null>(null);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [feedback, setFeedback] = useState<VocabAnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [streak, setStreak] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    vocabApi.startTest(list, lesson).then(setTest, (error) => {
      toast.error(normalizeApiError(error).message);
      onExit();
    });
  }, [list, lesson, onExit]);

  const question = test?.questions[index];

  useEffect(() => {
    if (question?.kind === "listen" && question.speak) speak(question.speak);
  }, [question]);

  if (!test || !question)
    return <DolphinLoader compact label={t("buildingTest")} />;

  const total = test.questions.length;
  const canCheck =
    question.kind === "spell" ? typed.trim().length > 0 : choice !== null;

  const check = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canCheck || busy || feedback) return;
    setBusy(true);
    try {
      const result = await vocabApi.answer(
        test.attemptId,
        question.id,
        question.kind === "spell" ? null : choice,
        question.kind === "spell" ? typed : null,
      );
      setFeedback(result);
      setStreak((s) => (result.correct ? s + 1 : 0));
      speak(result.word.word);
    } catch (error) {
      toast.error(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (index + 1 < total) {
      setIndex(index + 1);
      setChoice(null);
      setTyped("");
      setFeedback(null);
      setShowHint(false);
      return;
    }
    setBusy(true);
    try {
      onFinished(await vocabApi.finish(test.attemptId));
    } catch (error) {
      toast.error(normalizeApiError(error).message);
      setBusy(false);
    }
  };

  const phinLine = feedback
    ? feedback.correct
      ? streak >= 3
        ? t("phin.streak", { count: streak })
        : t(PRAISE[(index + streak) % PRAISE.length])
      : t(COMFORT[index % COMFORT.length])
    : t(`phin.ask.${question.kind}`);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          className="rounded-full p-2 text-slate-400 hover:bg-slate-100"
          aria-label={t("quitTest")}
        >
          <X className="h-5 w-5" />
        </button>
        <div className="h-4 flex-1 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{
              width: `${((index + (feedback ? 1 : 0)) / total) * 100}%`,
            }}
          />
        </div>
        <span className="text-sm font-black text-slate-500">
          {index + 1}/{total}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <div className="lg:hidden">
          <VocabPhin
            text={phinLine}
            mood={
              feedback ? (feedback.correct ? "excited" : "worried") : "happy"
            }
            size={56}
          />
        </div>
        <div className="hidden lg:block">
          <VocabPhin
            text={phinLine}
            mood={
              feedback ? (feedback.correct ? "excited" : "worried") : "happy"
            }
            layout="stack"
            size={96}
            className="lg:sticky lg:top-24 lg:self-start"
          />
        </div>
        <form
          onSubmit={check}
          className={cn(
            "vocab-rise rounded-[22px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:p-7",
            feedback && !feedback.correct && "vocab-shake",
          )}
          key={question.id}
        >
          <p className="text-xs font-black uppercase tracking-widest text-sky-600">
            {t(`kinds.${question.kind}`)}
          </p>
          <QuestionPrompt
            question={question}
            showHint={showHint}
            onHint={() => setShowHint(true)}
          />

          {question.kind === "spell" ? (
            <input
              autoFocus
              value={typed}
              disabled={!!feedback}
              onChange={(e) => setTyped(e.target.value)}
              maxLength={60}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={t("typeHere")}
              className={cn(
                "mt-5 w-full rounded-2xl border-2 px-4 py-4 text-center text-2xl font-black tracking-wide outline-none transition",
                feedback
                  ? feedback.correct
                    ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                    : "border-rose-300 bg-rose-50 text-rose-600"
                  : "border-slate-200 focus:border-sky-400",
              )}
            />
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {question.options.map((option, i) => {
                const isCorrect = feedback?.correctOption === i;
                const isWrongPick =
                  feedback && !feedback.correct && choice === i;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!!feedback}
                    onClick={() => setChoice(i)}
                    className={cn(
                      "flex min-h-[64px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left font-semibold transition",
                      !feedback &&
                        (choice === i
                          ? "border-sky-400 bg-sky-50 text-sky-900 shadow-[0_4px_0_#7dd3fc]"
                          : "border-slate-200 bg-white text-slate-700 shadow-[0_4px_0_#e2e8f0] hover:bg-slate-50"),
                      isCorrect &&
                        "border-emerald-400 bg-emerald-50 text-emerald-800",
                      isWrongPick && "border-rose-300 bg-rose-50 text-rose-700",
                      feedback && !isCorrect && !isWrongPick && "opacity-50",
                    )}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 border-current text-xs font-black">
                      {i + 1}
                    </span>
                    <span className="line-clamp-3">{option}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!feedback && (
            <button
              type="submit"
              disabled={!canCheck || busy}
              className="mt-6 w-full rounded-2xl bg-emerald-500 py-4 text-lg font-black text-white shadow-[0_6px_0_#047857] transition active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              {t("check")}
            </button>
          )}
        </form>
      </div>

      {feedback && (
        <div
          className={cn(
            "vocab-rise sticky bottom-3 z-10 flex flex-col gap-3 rounded-[22px] p-4 shadow-xl max-md:bottom-[calc(65px+env(safe-area-inset-bottom)+8px)] sm:flex-row sm:items-center sm:justify-between",
            feedback.correct
              ? "bg-emerald-100 text-emerald-900"
              : "bg-rose-100 text-rose-900",
          )}
        >
          <div className="flex items-start gap-3">
            {feedback.correct ? (
              <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="h-8 w-8 shrink-0 text-rose-500" />
            )}
            <div>
              <p className="text-lg font-black">
                {feedback.correct ? t("correct") : t("incorrect")}
              </p>
              <p className="text-sm">
                <button
                  type="button"
                  onClick={() => speak(feedback.word.word)}
                  className="inline-flex items-center gap-1 font-black underline decoration-dotted"
                >
                  {feedback.word.word} <Volume2 className="h-3.5 w-3.5" />
                </button>{" "}
                <span className="opacity-70">{feedback.word.ipa}</span> ·{" "}
                {feedback.word.vi}
              </p>
            </div>
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => void next()}
            disabled={busy}
            className={cn(
              "rounded-2xl px-8 py-3 font-black text-white transition active:translate-y-1 active:shadow-none",
              feedback.correct
                ? "bg-emerald-500 shadow-[0_5px_0_#047857]"
                : "bg-rose-500 shadow-[0_5px_0_#be123c]",
            )}
          >
            {index + 1 < total ? t("continue") : t("seeResult")}
          </button>
        </div>
      )}
    </section>
  );
}

function QuestionPrompt({
  question,
  showHint,
  onHint,
}: {
  question: VocabQuestion;
  showHint: boolean;
  onHint: () => void;
}) {
  const { t } = useTranslation("vocab");
  switch (question.kind) {
    case "meaning":
      return (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h2 className="text-4xl font-black text-brand-950">
            {question.prompt}
          </h2>
          <span className="text-lg text-slate-400">{question.hint}</span>
          <button
            type="button"
            onClick={() => speak(question.prompt ?? "")}
            className="rounded-full bg-sky-100 p-2.5 text-sky-600"
            aria-label={t("listen")}
          >
            <Volume2 className="h-5 w-5" />
          </button>
        </div>
      );
    case "listen":
      return (
        <div className="mt-4 flex items-center gap-4">
          <button
            type="button"
            onClick={() => speak(question.speak ?? "")}
            className="grid h-20 w-20 place-items-center rounded-[22px] bg-brand-600 text-white shadow-[0_6px_0_#0c4a7a] transition hover:bg-brand-500 active:translate-y-1 active:shadow-none"
            aria-label={t("listen")}
          >
            <Headphones className="h-9 w-9" />
          </button>
          <button
            type="button"
            onClick={() => speak(question.speak ?? "", 0.6)}
            className="rounded-2xl border-2 border-slate-200 px-3 py-2 text-sm font-bold text-slate-600"
          >
            {t("slower")}
          </button>
        </div>
      );
    case "word":
      return (
        <div className="mt-3">
          <h2 className="text-2xl font-black leading-snug text-brand-950">
            {question.prompt}
          </h2>
          <span className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-500">
            {question.hint}
          </span>
        </div>
      );
    case "cloze":
      return (
        <div className="mt-3 space-y-2">
          <h2 className="text-xl font-bold leading-relaxed text-brand-950">
            {(question.sentence ?? "").split("_____").map((part, i, all) => (
              <span key={i}>
                {part}
                {i < all.length - 1 && (
                  <span className="mx-1 inline-block min-w-[90px] border-b-4 border-dashed border-sky-400 align-bottom" />
                )}
              </span>
            ))}
          </h2>
          {showHint ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {question.sentenceVi}
            </p>
          ) : (
            <button
              type="button"
              onClick={onHint}
              className="inline-flex items-center gap-1 text-sm font-bold text-amber-600"
            >
              <Lightbulb className="h-4 w-4" /> {t("showTranslation")}
            </button>
          )}
        </div>
      );
    case "spell":
      return (
        <div className="mt-3 space-y-2">
          <h2 className="text-2xl font-black leading-snug text-brand-950">
            {question.prompt}
          </h2>
          <p className="font-mono text-2xl tracking-[0.2em] text-sky-600">
            {question.hint}
          </p>
        </div>
      );
  }
}

export function VocabResult({
  result,
  onRetry,
}: {
  result: VocabTestResult;
  onRetry: () => void;
}) {
  const { t } = useTranslation("vocab");
  const navigate = useNavigate();
  const next = nextLesson(result.list, result.lesson);
  const celebrate = useVocabWallet();
  const coinBadge = useRef<HTMLParagraphElement>(null);
  const paidOut = useRef(false);
  useEffect(() => {
    if (paidOut.current || result.earnedCoins <= 0) return;
    const timer = window.setTimeout(() => {
      paidOut.current = true;
      celebrate({
        amount: result.earnedCoins,
        origin: coinBadge.current,
        balance: result.coinBalance,
        pending: result.pendingCoins,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [celebrate, result]);
  const percent = Math.round(
    (result.correct / Math.max(1, result.total)) * 100,
  );
  const line = result.perfect
    ? t("phin.resultPerfect")
    : result.passed
      ? t("phin.resultPassed", { correct: result.correct, total: result.total })
      : t("phin.resultTryAgain");

  const coinNote = result.tooFast
    ? t("coinNotes.tooFast")
    : result.expired
      ? t("coinNotes.expired")
      : result.earnedCoins === 0 && result.coinsAlreadyToday > 0
        ? t("coinNotes.noImprovement", { coins: result.coinsAlreadyToday })
        : result.earnedCoins > 0 && result.coinsAlreadyToday > 0
          ? t("coinNotes.topUp", { coins: result.earnedCoins })
          : result.coinBalance !== null && result.creditedCoins > 0
            ? t("coinNotes.credited", { balance: result.coinBalance })
            : result.earnedCoins > 0
              ? t("coinNotes.pending")
              : t("coinNotes.none");

  return (
    <section className="vocab-pop space-y-5">
      <div className="relative overflow-hidden rounded-[22px] border border-[var(--blue-100)] bg-gradient-to-b from-brand-50 to-white p-6 text-center shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
        <VocabPhin
          text={line}
          mood={result.passed ? "excited" : "worried"}
          layout="stack"
          size={130}
        />
        <div className="mt-5 flex flex-wrap items-center justify-center gap-6">
          <ScoreRing
            percent={percent}
            label={`${result.correct}/${result.total}`}
          />
          <div className="space-y-2 text-left">
            <VocabStars stars={result.stars} size={34} className="vocab-pop" />
            <p
              ref={coinBadge}
              className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-xl font-black text-amber-950 shadow-[0_5px_0_#b45309]"
            >
              <Coins className="h-5 w-5" /> +{result.earnedCoins}
            </p>
            <p className="max-w-xs text-sm text-slate-600">{coinNote}</p>
            {result.doneForToday && (
              <p className="text-sm font-bold text-brand-700">
                {t("lockedTomorrow")}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-[22px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
        <h3 className="mb-3 font-black text-brand-950">{t("reviewTitle")}</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {result.review.map((item) => (
            <li
              key={item.questionId}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-3 py-2.5",
                item.correct ? "bg-emerald-50" : "bg-rose-50",
              )}
            >
              {item.correct ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
              ) : (
                <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
              )}
              <button
                type="button"
                onClick={() => speak(item.word.word)}
                className="min-w-0 flex-1 text-left"
              >
                <span className="font-black text-brand-950">
                  {item.word.word}
                </span>{" "}
                <span className="text-xs text-slate-400">{item.word.ipa}</span>
                <span className="block truncate text-sm text-slate-600">
                  {item.word.vi}
                </span>
              </button>
              {item.word.remembered && (
                <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  {t("remembered")}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Link
          to="/student/pond"
          className="rounded-2xl border-2 border-amber-200 bg-amber-50 px-5 py-3 text-center font-bold text-amber-800"
        >
          {t("feedPhin")}
        </Link>
        {!result.doneForToday && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-2xl border-2 border-slate-200 px-5 py-3 font-bold text-slate-700"
          >
            {t("practiceAgain")}
          </button>
        )}
        {next ? (
          <button
            type="button"
            onClick={() =>
              navigate(`/student/vocab/${next.list}/${next.lesson}`)
            }
            className="rounded-2xl bg-brand-600 px-6 py-3 font-black text-white shadow-[0_6px_0_#0c4a7a] active:translate-y-1 active:shadow-none"
          >
            {t("nextLesson")}
          </button>
        ) : (
          <Link
            to="/student/vocab"
            className="rounded-2xl bg-brand-600 px-6 py-3 text-center font-black text-white"
          >
            {t("backToMap")}
          </Link>
        )}
      </div>
    </section>
  );
}

function ScoreRing({ percent, label }: { percent: number; label: string }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg
      width="140"
      height="140"
      viewBox="0 0 140 140"
      role="img"
      aria-label={label}
    >
      <circle
        cx="70"
        cy="70"
        r={radius}
        fill="none"
        stroke="#e2e8f0"
        strokeWidth="14"
      />
      <circle
        cx="70"
        cy="70"
        r={radius}
        fill="none"
        stroke={
          percent === 100 ? "#f59e0b" : percent >= 80 ? "#10b981" : "#38bdf8"
        }
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - percent / 100)}
        transform="rotate(-90 70 70)"
        style={{ transition: "stroke-dashoffset 1s ease-out" }}
      />
      <text
        x="70"
        y="78"
        textAnchor="middle"
        className="fill-brand-950"
        style={{ font: "900 28px system-ui" }}
      >
        {label}
      </text>
    </svg>
  );
}
