import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Clock3,
  Coins,
  Moon,
  Play,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { speak } from "./speech";
import { VOCAB_KEY, vocabApi } from "./vocabApi";
import { nextLesson, stageBackground, stageOf } from "./vocabStages";
import type {
  VocabLesson,
  VocabStudyState,
  VocabTestResult,
  VocabWord,
} from "./vocabTypes";
import { Highlighted, VOCAB_CSS, VocabPhin, VocabStars } from "./VocabPhin";
import { VocabResult, VocabTestRunner } from "./VocabTest";
import { VocabRulesButton } from "./VocabRulesPanel";
import { useVocabWallet, VocabWalletProvider } from "./VocabWallet";

type Step = "intro" | "learn" | "test" | "result";

/** Heartbeats only while the learner keeps touching the cards. */
const PING_EVERY_MS = 15_000;

/** Keyed by lesson so moving to the next lesson starts fresh at the intro. */
export default function VocabLessonPage() {
  const params = useParams();
  return (
    <VocabWalletProvider>
      <LessonView key={`${params.list}-${params.lesson}`} />
    </VocabWalletProvider>
  );
}

function LessonView() {
  const { t } = useTranslation("vocab");
  const params = useParams();
  const list = Number(params.list);
  const lessonNo = Number(params.lesson);
  const valid =
    Number.isInteger(list) &&
    list >= 1 &&
    list <= 23 &&
    Number.isInteger(lessonNo) &&
    lessonNo >= 1 &&
    lessonNo <= 3;
  const lesson = useQuery({
    queryKey: [...VOCAB_KEY, "lesson", list, lessonNo],
    queryFn: () => vocabApi.lesson(list, lessonNo),
    enabled: valid,
  });
  const [step, setStep] = useState<Step>("intro");
  const [result, setResult] = useState<VocabTestResult | null>(null);
  const queryClient = useQueryClient();

  if (!valid) return <ErrorState error={{ message: t("lessonNotFound") }} />;
  if (lesson.isPending) return <DolphinLoader label={t("loadingLesson")} />;
  if (lesson.isError || !lesson.data)
    return (
      <ErrorState
        error={{ message: t("loadError") }}
        onRetry={() => void lesson.refetch()}
      />
    );
  const data = lesson.data;
  const stage = stageOf(list);

  const finished = (r: VocabTestResult) => {
    setResult(r);
    setStep("result");
    void queryClient.invalidateQueries({ queryKey: VOCAB_KEY });
    void queryClient.invalidateQueries({ queryKey: ["student-pond"] });
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-28 lg:pb-24">
      <style>{VOCAB_CSS}</style>
      <div
        className="relative flex min-h-[132px] flex-wrap items-end justify-between gap-3 overflow-hidden rounded-[22px] bg-cover px-5 py-4 text-white shadow-lg"
        style={stageBackground(stage)}
      >
        <Link
          to="/student/vocab"
          className="relative inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-bold hover:bg-white/30"
        >
          <ArrowLeft className="h-4 w-4" /> {t("backToMap")}
        </Link>
        <VocabRulesButton className="relative inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-bold text-white hover:bg-white/30" />
        <div className="relative text-right">
          <p className="text-xs font-bold uppercase tracking-widest text-white/85">
            {t("stageLabel", { list })} ·{" "}
            {t("lessonShort", { lesson: lessonNo })}
          </p>
          <h1 className="text-xl font-black">
            {t(`stages.${list}` as "stages.1")}
          </h1>
        </div>
      </div>

      {data.summary.doneToday && step !== "result" ? (
        <RestScreen lesson={data} />
      ) : step === "intro" ? (
        <Intro
          lesson={data}
          onLearn={() => setStep("learn")}
          onTest={() => setStep("test")}
        />
      ) : step === "learn" ? (
        <StudyDeck lesson={data} onDone={() => setStep("test")} />
      ) : step === "test" ? (
        <VocabTestRunner
          list={list}
          lesson={lessonNo}
          onFinished={finished}
          onExit={() => setStep("intro")}
        />
      ) : result ? (
        <VocabResult
          result={result}
          onRetry={() => {
            setResult(null);
            setStep("learn");
          }}
        />
      ) : null}
    </div>
  );
}

function Intro({
  lesson,
  onLearn,
  onTest,
}: {
  lesson: VocabLesson;
  onLearn: () => void;
  onTest: () => void;
}) {
  const { t } = useTranslation("vocab");
  const studiedBefore =
    lesson.summary.bestCorrect > 0 ||
    lesson.words.some((w) => w.correctCount + w.wrongCount > 0);
  return (
    <section className="vocab-rise space-y-5 rounded-[22px] border border-[var(--blue-100)] bg-white p-5 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:p-7">
      <VocabPhin
        text={
          studiedBefore
            ? t("phin.introAgain", { stars: lesson.summary.stars })
            : t("phin.introNew", { count: lesson.words.length })
        }
        mood="happy"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        {lesson.words.map((w, i) => (
          <button
            key={w.key}
            type="button"
            onClick={() => speak(w.word)}
            className="vocab-rise flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-left transition hover:border-sky-200 hover:bg-sky-50"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <span className="min-w-0">
              <span className="block font-black text-brand-950">{w.word}</span>
              <span className="block truncate text-xs text-slate-500">
                {w.vi}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {w.remembered && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  {t("remembered")}
                </span>
              )}
              <Volume2 className="h-4 w-4 text-sky-500" />
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <span className="inline-flex items-center gap-2 font-semibold">
          <Coins className="h-4 w-4" /> {t("introCoins")}
        </span>
        <VocabStars stars={lesson.summary.stars} />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onTest}
          className="rounded-2xl border-2 border-slate-200 px-5 py-3 font-bold text-slate-700 hover:bg-slate-50"
        >
          {t("skipToTest")}
        </button>
        <button
          type="button"
          onClick={onLearn}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-600 px-6 py-3 font-black text-white shadow-[0_6px_0_#0c4a7a] transition active:translate-y-1 active:shadow-none hover:bg-brand-500"
        >
          <Play className="h-4 w-4" /> {t("startLearning")}
        </button>
      </div>
    </section>
  );
}

function RestScreen({ lesson }: { lesson: VocabLesson }) {
  const { t } = useTranslation("vocab");
  const navigate = useNavigate();
  const next = nextLesson(lesson.list, lesson.lesson);
  return (
    <section className="vocab-rise space-y-5 rounded-[22px] border border-[var(--blue-100)] bg-gradient-to-b from-brand-50 to-white p-6 text-center shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
      <VocabPhin
        text={t("phin.rest")}
        mood="sleepy"
        layout="stack"
        size={120}
      />
      <p className="inline-flex items-center gap-2 rounded-full bg-brand-100 px-4 py-1.5 text-sm font-bold text-brand-800">
        <Moon className="h-4 w-4" /> {t("restBadge")}
      </p>
      <div className="grid gap-2 text-left sm:grid-cols-2">
        {lesson.words.map((w) => (
          <div key={w.key} className="rounded-2xl bg-white px-4 py-3 shadow-sm">
            <p className="font-black text-brand-950">
              {w.word}{" "}
              <span className="text-xs font-normal text-slate-400">
                {w.ipa}
              </span>
            </p>
            <p className="text-sm text-slate-600">{w.vi}</p>
          </div>
        ))}
      </div>
      {next && (
        <button
          type="button"
          onClick={() => navigate(`/student/vocab/${next.list}/${next.lesson}`)}
          className="rounded-2xl bg-brand-600 px-6 py-3 font-black text-white shadow-[0_6px_0_#0c4a7a] active:translate-y-1 active:shadow-none"
        >
          {t("nextLesson")}
        </button>
      )}
    </section>
  );
}

const TIP_KEYS = ["phin.tip1", "phin.tip2", "phin.tip3", "phin.tip4"] as const;

function StudyDeck({
  lesson,
  onDone,
}: {
  lesson: VocabLesson;
  onDone: () => void;
}) {
  const { t } = useTranslation("vocab");
  const [queue, setQueue] = useState<VocabWord[]>(lesson.words);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [study, setStudy] = useState<VocabStudyState | null>(null);
  const [tip, setTip] = useState(0);
  const interacted = useRef(false);
  const lastPing = useRef(0);
  const sessionId = useRef<string | null>(null);
  const sessionCoins = useRef(0);
  const pingPending = useRef(false);
  const mounted = useRef(false);
  const coinChip = useRef<HTMLSpanElement>(null);
  const celebrate = useVocabWallet();

  useEffect(() => {
    mounted.current = true;
    let active = true;
    vocabApi.startStudy(lesson.list, lesson.lesson).then(
      (state) => {
        if (!active) return;
        sessionId.current = state.sessionId;
        sessionCoins.current = state.sessionCoins;
        lastPing.current = Date.now();
        setStudy(state);
      },
      (error) => toast.error(normalizeApiError(error).message),
    );
    return () => {
      active = false;
      mounted.current = false;
      sessionId.current = null;
    };
  }, [lesson.list, lesson.lesson]);

  const ping = useCallback(async () => {
    if (!sessionId.current || !interacted.current || pingPending.current)
      return;
    pingPending.current = true;
    interacted.current = false;
    lastPing.current = Date.now();
    try {
      const state = await vocabApi.ping(sessionId.current);
      if (!mounted.current) return;
      const gained = state.sessionCoins - sessionCoins.current;
      sessionCoins.current = state.sessionCoins;
      setStudy(state);
      // Keep wallet side effects outside React state updaters, which StrictMode may replay.
      if (gained > 0)
        celebrate({
          amount: gained,
          origin: coinChip.current,
          balance: state.coinBalance,
          pending: state.pendingCoins,
        });
    } catch {
      // Study keeps working offline; the next heartbeat will catch up within the limits.
    } finally {
      pingPending.current = false;
    }
  }, [celebrate]);

  useEffect(() => {
    const timer = window.setInterval(() => void ping(), PING_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [ping]);

  const touch = () => {
    interacted.current = true;
    if (Date.now() - lastPing.current >= PING_EVERY_MS) void ping();
  };

  const card = queue[0];
  const total = lesson.words.length;

  useEffect(() => {
    if (card && !flipped) speak(card.word);
  }, [card, flipped]);

  if (!card) {
    return (
      <section className="vocab-pop space-y-5 rounded-[22px] border border-[var(--blue-100)] bg-white p-6 text-center shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
        <VocabPhin
          text={t("phin.deckDone")}
          mood="excited"
          layout="stack"
          size={120}
        />
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              setQueue(lesson.words);
              setKnown(0);
              touch();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 px-5 py-3 font-bold text-slate-700"
          >
            <RotateCcw className="h-4 w-4" /> {t("studyAgain")}
          </button>
          <button
            type="button"
            onClick={() => {
              void ping();
              onDone();
            }}
            className="rounded-2xl bg-emerald-500 px-6 py-3 font-black text-white shadow-[0_6px_0_#047857] active:translate-y-1 active:shadow-none"
          >
            {t("takeTest")}
          </button>
        </div>
      </section>
    );
  }

  const answer = (remember: boolean) => {
    touch();
    setFlipped(false);
    setTip((n) => (n + 1) % TIP_KEYS.length);
    window.setTimeout(() => {
      setQueue((q) => (remember ? q.slice(1) : [...q.slice(1), q[0]]));
      if (remember) setKnown((k) => k + 1);
    }, 180);
  };

  const minutes = Math.floor((study?.activeSeconds ?? 0) / 60);
  const seconds = (study?.activeSeconds ?? 0) % 60;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-100">
        <div className="flex-1">
          <div className="flex justify-between text-xs font-bold text-slate-500">
            <span>{t("deckProgress", { known, total })}</span>
            <span className="inline-flex items-center gap-1">
              <Clock3 className="h-3.5 w-3.5" />
              {t("activeTime", {
                minutes,
                seconds: String(seconds).padStart(2, "0"),
              })}
            </span>
          </div>
          <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-500 transition-all duration-500"
              style={{ width: `${(known / total) * 100}%` }}
            />
          </div>
        </div>
        <span
          ref={coinChip}
          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800"
        >
          <Coins className="h-3.5 w-3.5" /> +{study?.sessionCoins ?? 0}
        </span>
        {study && study.minutesLeftToday === 0 && (
          <span className="text-xs text-slate-400">{t("studyCapReached")}</span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <div
          className="vocab-card h-[360px] sm:h-[380px]"
          onPointerMove={() => {
            interacted.current = true;
          }}
        >
          <div
            className="vocab-card-inner h-full w-full"
            data-flipped={flipped}
          >
            <button
              type="button"
              onClick={() => {
                setFlipped(true);
                touch();
              }}
              className="vocab-face vocab-face-front flex flex-col items-center justify-center gap-3 rounded-[28px] bg-gradient-to-br from-white to-sky-50 p-6 shadow-[0_14px_40px_rgba(14,116,144,.18)] ring-1 ring-sky-100"
              aria-label={t("flipCard")}
            >
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700">
                {card.type}
              </span>
              <span className="text-4xl font-black text-brand-950 sm:text-5xl">
                {card.word}
              </span>
              <span className="text-lg text-slate-500">{card.ipa}</span>
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  speak(card.word);
                  touch();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    speak(card.word);
                    touch();
                  }
                }}
                className="mt-2 inline-flex items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-sm font-bold text-white shadow hover:bg-sky-400"
              >
                <Volume2 className="h-4 w-4" /> {t("listen")}
              </span>
              <span className="mt-4 text-xs font-semibold text-slate-400">
                {t("tapToFlip")}
              </span>
            </button>
            <div className="vocab-face vocab-face-back flex flex-col gap-3 overflow-y-auto rounded-[28px] bg-white p-6 text-left shadow-[0_14px_40px_rgba(14,116,144,.18)] ring-1 ring-emerald-100">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-2xl font-black text-brand-950">
                    {card.word}{" "}
                    <span className="text-sm font-semibold text-slate-400">
                      {card.ipa}
                    </span>
                  </p>
                  <p className="text-lg font-bold text-emerald-700">
                    {card.vi}
                  </p>
                  <p className="text-sm italic text-slate-500">{card.en}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    speak(card.word);
                    touch();
                  }}
                  className="rounded-full bg-sky-100 p-2 text-sky-600"
                  aria-label={t("listen")}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
              <ul className="space-y-2">
                {card.examples.slice(0, 2).map((ex, i) => (
                  <li key={i} className="rounded-2xl bg-slate-50 p-3 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        speak(ex.en, 0.95);
                        touch();
                      }}
                      className="text-left text-slate-800 hover:text-sky-700"
                    >
                      <Highlighted text={ex.en} word={card.word} />
                    </button>
                    <p className="mt-1 text-slate-500">{ex.vi}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => answer(false)}
                  className="rounded-2xl border-2 border-rose-200 bg-rose-50 py-3 font-black text-rose-600 hover:bg-rose-100"
                >
                  {t("notYet")}
                </button>
                <button
                  type="button"
                  onClick={() => answer(true)}
                  className="rounded-2xl bg-emerald-500 py-3 font-black text-white shadow-[0_5px_0_#047857] active:translate-y-1 active:shadow-none"
                >
                  {t("gotIt")}
                </button>
              </div>
            </div>
          </div>
        </div>
        <aside className="flex flex-col gap-3 lg:order-first lg:sticky lg:top-24 lg:self-start">
          <VocabPhin
            text={t(TIP_KEYS[tip])}
            mood="happy"
            layout="stack"
            size={84}
          />
          <p
            className={cn(
              "rounded-2xl bg-sky-50 px-4 py-3 text-xs leading-relaxed text-sky-800",
            )}
          >
            {t("studyRule")}
          </p>
        </aside>
      </div>
    </section>
  );
}
