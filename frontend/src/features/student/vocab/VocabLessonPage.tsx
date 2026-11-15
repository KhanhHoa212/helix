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
import { buttonClassName } from "@/components/ui";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { speak } from "./speech";
import { VOCAB_KEY, vocabApi } from "./vocabApi";
import { nextLesson, stageNumber, stageOf } from "./vocabStages";
import type {
  VocabLesson,
  VocabStudyState,
  VocabTestResult,
  VocabWord,
} from "./vocabTypes";
import { Highlighted, VOCAB_CSS, VocabPhin, VocabStars } from "./VocabPhin";
import { VocabResult, VocabTestRunner } from "./VocabTest";
import { VocabRulesButton } from "./VocabRulesPanel";
import { TierArt } from "./VocabArt";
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
      <header className="relative overflow-hidden rounded-xl border border-line bg-white px-5 py-4">
        <TierArt
          tier={stage.tier}
          className="pointer-events-none absolute -bottom-2 right-36 hidden h-20 w-40 text-brand-900 opacity-20 md:block"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              to="/student/vocab"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> {t("backToMap")}
            </Link>
            <p className="mt-2 text-xs font-semibold tabular-nums text-ink-subtle">
              {t("stageLabel", { list: stageNumber(list) })} ·{" "}
              {t("lessonShort", { lesson: lessonNo })}
            </p>
            <h1 className="text-xl font-bold text-ink">
              {t(`stages.${list}` as "stages.1")}
            </h1>
          </div>
          <VocabRulesButton
            className={buttonClassName({ variant: "secondary", size: "sm" })}
          />
        </div>
      </header>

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
    <section className="vocab-rise space-y-5 rounded-xl bg-white p-5 shadow-sm sm:p-7">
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
            className="vocab-rise flex items-center justify-between gap-3 rounded-lg border border-line bg-slate-50 px-4 py-3 text-left transition hover:border-brand-200 hover:bg-brand-50"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <span className="min-w-0">
              <span className="block font-bold text-ink">{w.word}</span>
              <span className="block truncate text-xs text-ink-subtle">
                {w.vi}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {w.remembered && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  {t("remembered")}
                </span>
              )}
              <Volume2 className="h-4 w-4 text-brand-600" />
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <span className="inline-flex items-center gap-2 font-semibold">
          <Coins className="h-4 w-4" /> {t("introCoins")}
        </span>
        <VocabStars stars={lesson.summary.stars} />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onTest}
          className="rounded-lg border border-line-dark px-5 py-3 font-bold text-ink-muted hover:bg-slate-50"
        >
          {t("skipToTest")}
        </button>
        <button
          type="button"
          onClick={onLearn}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-6 py-3 font-bold text-white transition hover:bg-sky-400 hover:bg-brand-700"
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
    <section className="vocab-rise space-y-5 rounded-xl border border-line bg-white p-6 text-center">
      <VocabPhin
        text={t("phin.rest")}
        mood="sleepy"
        layout="stack"
        size={120}
      />
      <p className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-1.5 text-sm font-bold text-ink-muted">
        <Moon className="h-4 w-4" /> {t("restBadge")}
      </p>
      <div className="grid gap-2 text-left sm:grid-cols-2">
        {lesson.words.map((w) => (
          <div key={w.key} className="rounded-lg bg-white px-4 py-3 shadow-sm">
            <p className="font-bold text-ink">
              {w.word}{" "}
              <span className="text-xs font-normal text-ink-subtle">
                {w.ipa}
              </span>
            </p>
            <p className="text-sm text-ink-muted">{w.vi}</p>
          </div>
        ))}
      </div>
      {next && (
        <button
          type="button"
          onClick={() => navigate(`/student/vocab/${next.list}/${next.lesson}`)}
          className="rounded-lg bg-brand-600 px-6 py-3 font-bold text-white hover:bg-brand-700"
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
  const coinChip = useRef<HTMLSpanElement>(null);
  const celebrate = useVocabWallet();

  useEffect(() => {
    let active = true;
    vocabApi.startStudy(lesson.list, lesson.lesson).then(
      (state) => {
        if (!active) return;
        sessionId.current = state.sessionId;
        lastPing.current = Date.now();
        setStudy(state);
      },
      (error) => toast.error(normalizeApiError(error).message),
    );
    return () => {
      active = false;
    };
  }, [lesson.list, lesson.lesson]);

  const ping = useCallback(async () => {
    if (!sessionId.current || !interacted.current) return;
    interacted.current = false;
    lastPing.current = Date.now();
    try {
      const state = await vocabApi.ping(sessionId.current);
      setStudy((previous) => {
        const gained = state.sessionCoins - (previous?.sessionCoins ?? 0);
        if (gained > 0)
          celebrate({
            amount: gained,
            origin: coinChip.current,
            balance: state.coinBalance,
            pending: state.pendingCoins,
          });
        return state;
      });
    } catch {
      // Study keeps working offline; the next heartbeat will catch up within the limits.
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
      <section className="vocab-pop space-y-5 rounded-xl bg-white p-6 text-center shadow-sm">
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
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-line-dark px-5 py-3 font-bold text-ink-muted"
          >
            <RotateCcw className="h-4 w-4" /> {t("studyAgain")}
          </button>
          <button
            type="button"
            onClick={() => {
              void ping();
              onDone();
            }}
            className="rounded-lg bg-brand-600 px-6 py-3 font-bold text-white hover:bg-brand-700"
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
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white px-4 py-3 shadow-sm">
        <div className="flex-1">
          <div className="flex justify-between text-xs font-bold text-ink-subtle">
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
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${(known / total) * 100}%` }}
            />
          </div>
        </div>
        <span
          ref={coinChip}
          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800"
        >
          <Coins className="h-3.5 w-3.5" /> +{study?.sessionCoins ?? 0}
        </span>
        {study && study.minutesLeftToday === 0 && (
          <span className="text-xs text-ink-subtle">
            {t("studyCapReached")}
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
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
              className="vocab-face vocab-face-front flex flex-col items-center justify-center gap-3 rounded-xl border border-line bg-white p-6 shadow-sm"
              aria-label={t("flipCard")}
            >
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
                {card.type}
              </span>
              <span className="text-4xl font-bold text-ink sm:text-5xl">
                {card.word}
              </span>
              <span className="text-lg text-ink-subtle">{card.ipa}</span>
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
                className="mt-2 inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-sky-400 hover:bg-brand-700"
              >
                <Volume2 className="h-4 w-4" /> {t("listen")}
              </span>
              <span className="mt-4 text-xs font-semibold text-ink-subtle">
                {t("tapToFlip")}
              </span>
            </button>
            <div className="vocab-face vocab-face-back flex flex-col gap-3 overflow-y-auto rounded-xl bg-white p-6 text-left shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-2xl font-bold text-ink">
                    {card.word}{" "}
                    <span className="text-sm font-semibold text-ink-subtle">
                      {card.ipa}
                    </span>
                  </p>
                  <p className="text-lg font-bold text-emerald-700">
                    {card.vi}
                  </p>
                  <p className="text-sm italic text-ink-subtle">{card.en}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    speak(card.word);
                    touch();
                  }}
                  className="rounded-full bg-brand-50 p-2 text-brand-600"
                  aria-label={t("listen")}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
              <ul className="space-y-2">
                {card.examples.slice(0, 2).map((ex, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 p-3 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        speak(ex.en, 0.95);
                        touch();
                      }}
                      className="text-left text-ink hover:text-brand-700"
                    >
                      <Highlighted text={ex.en} word={card.word} />
                    </button>
                    <p className="mt-1 text-ink-subtle">{ex.vi}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => answer(false)}
                  className="rounded-lg border border-red-200 bg-red-50 py-3 font-bold text-red-700 hover:bg-red-50"
                >
                  {t("notYet")}
                </button>
                <button
                  type="button"
                  onClick={() => answer(true)}
                  className="rounded-lg bg-brand-600 py-3 font-bold text-white hover:bg-brand-700"
                >
                  {t("gotIt")}
                </button>
              </div>
            </div>
          </div>
        </div>
        <aside className="flex flex-col gap-3">
          <VocabPhin
            text={t(TIP_KEYS[tip])}
            mood="happy"
            layout="stack"
            size={84}
          />
          <p
            className={cn(
              "rounded-lg bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-800",
            )}
          >
            {t("studyRule")}
          </p>
        </aside>
      </div>
    </section>
  );
}
