import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpenCheck,
  CloudRain,
  Coins,
  Gamepad2,
  Moon,
  NotebookPen,
  Rocket,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  Zap,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { VOCAB_KEY, vocabApi } from "./vocabApi";
import {
  stageBackground,
  stageOf,
  VOCAB_TIERS,
  type VocabStage,
} from "./vocabStages";
import type {
  VocabLessonSummary,
  VocabListSummary,
  VocabOverview,
} from "./vocabTypes";
import { OceanBubbles, VOCAB_CSS, VocabPhin, VocabStars } from "./VocabPhin";
import { VocabRulesGrid } from "./VocabRulesPanel";
import { VocabWalletProvider } from "./VocabWallet";

export default function VocabHubPage() {
  return (
    <VocabWalletProvider>
      <VocabHub />
    </VocabWalletProvider>
  );
}

function VocabHub() {
  const { t } = useTranslation("vocab");
  const { t: pondText } = useTranslation("pond");
  const overview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
  });

  if (overview.isPending) return <DolphinLoader label={t("loading")} />;
  if (overview.isError || !overview.data)
    return (
      <ErrorState
        error={{ message: t("loadError") }}
        onRetry={() => void overview.refetch()}
      />
    );
  const data = overview.data;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pb-28 lg:pb-24">
      <style>{VOCAB_CSS}</style>
      <Link
        to="/student/games"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {pondText("games.title")}
      </Link>
      <Hero data={data} />
      <section className="vocab-rise space-y-3" aria-labelledby="vocab-rules">
        <div>
          <h2 id="vocab-rules" className="text-xl font-black text-brand-950">
            {t("rules.title")}
          </h2>
          <p className="text-sm text-slate-500">{t("rules.intro")}</p>
        </div>
        <VocabRulesGrid rules={data.rules} />
      </section>

      {/* Word Quest Arcade Games Showcase */}
      <section className="vocab-rise relative overflow-hidden rounded-3xl border border-sky-400/30 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-xl">
        <div className="pointer-events-none absolute top-0 right-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-sky-500/15 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-0 -ml-16 -mb-16 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl" />

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-500/20 px-3 py-1 text-xs font-black text-sky-300">
              <Gamepad2 size={14} />
              <span>{t("arcade.badge")}</span>
            </div>
            <h2 className="m-0 text-xl font-black tracking-tight text-white sm:text-2xl">
              {t("arcade.title")}
            </h2>
            <p className="m-0 text-sm leading-relaxed text-slate-300">
              {t("arcade.description")}
            </p>
          </div>

          <div className="flex w-full shrink-0 flex-col sm:flex-row sm:items-center md:w-auto">
            <Link
              to="/student/ai/dictation"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-400 to-emerald-400 px-6 py-3.5 text-center text-sm font-black text-slate-950 shadow-lg shadow-sky-500/25 transition-all hover:from-sky-300 hover:to-emerald-300 active:scale-95 cursor-pointer"
            >
              <Gamepad2 size={18} />
              <span>{t("arcade.playNow")} →</span>
            </Link>
          </div>
        </div>

        <div className="relative z-10 mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4">
          <Link
            to="/student/ai/dictation?shooter=sound"
            className="flex items-center gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 transition-all hover:bg-amber-500/20"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-300">
              <Volume2 size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-white">
                  {t("arcade.modeSound")}
                </span>
                <span className="rounded bg-amber-400 px-1 text-[9px] font-black text-slate-950">
                  CORE
                </span>
              </div>
              <div className="truncate text-[10px] text-amber-200/80">Spelling Bee · 🎧</div>
            </div>
          </Link>

          <Link
            to="/student/ai/dictation?shooter=meaning"
            className="flex items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-2.5 transition-all hover:bg-emerald-500/20"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
              <CloudRain size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-white">
                  {t("arcade.modeMeaning")}
                </span>
                <span className="rounded bg-emerald-400 px-1 text-[9px] font-black text-slate-950">
                  CORE
                </span>
              </div>
              <div className="truncate text-[10px] text-emerald-200/80">Meaning Rain · 🧠</div>
            </div>
          </Link>

          <Link
            to="/student/ai/dictation?shooter=meteor"
            className="flex items-center gap-2.5 rounded-xl border border-orange-400/30 bg-orange-500/10 p-2.5 transition-all hover:bg-orange-500/20"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/20 text-orange-300">
              <Zap size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-white">
                  {t("arcade.modeMeteor")}
                </span>
                <span className="rounded bg-orange-400 px-1 text-[9px] font-black text-slate-950">
                  CORE
                </span>
              </div>
              <div className="truncate text-[10px] text-orange-200/80">Meteor Quiz · ⚡</div>
            </div>
          </Link>

          <Link
            to="/student/ai/dictation?shooter=word"
            className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 p-2.5 transition-all hover:bg-white/10"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-400">
              <Rocket size={16} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-white">
                {t("arcade.modeWord")}
              </div>
              <div className="truncate text-[10px] text-slate-400">Word Shooter · 🚀</div>
            </div>
          </Link>
        </div>
      </section>
      {VOCAB_TIERS.map(({ tier, lists }) => (
        <section
          key={tier}
          className="vocab-rise space-y-3"
          aria-labelledby={`tier-${tier}`}
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id={`tier-${tier}`}
                className="text-xl font-black text-brand-950"
              >
                {t(`tiers.${tier}.title`)}
              </h2>
              <p className="text-sm text-slate-500">
                {t(`tiers.${tier}.description`)}
              </p>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-500 shadow-sm">
              {t("stageRange", { from: lists[0], to: lists[lists.length - 1] })}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {lists.map((list) => (
              <StageCard
                key={list}
                summary={data.lists[list - 1]}
                stage={stageOf(list)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Hero({ data }: { data: VocabOverview }) {
  const { t } = useTranslation("vocab");
  const percent = Math.round(
    (data.wordsRemembered / Math.max(1, data.totalWords)) * 100,
  );
  const line =
    data.wordsSeen === 0
      ? t("phin.hubFirst")
      : data.coinsToday > 0
        ? t("phin.hubEarned", { coins: data.coinsToday })
        : t("phin.hubBack", { count: data.wordsRemembered });

  return (
    <header className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-brand-700 to-brand-600 p-6 text-white shadow-[0_18px_40px_rgba(8,46,79,.22)] sm:p-8">
      <OceanBubbles />
      <div className="relative grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-center">
        <div className="space-y-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5" /> {t("eyebrow")}
          </p>
          <h1 className="text-3xl font-black leading-tight sm:text-4xl">
            {t("title")}
          </h1>
          <p className="max-w-xl text-white/90">{t("subtitle")}</p>
          <VocabPhin
            text={line}
            mood={data.coinsToday > 0 ? "excited" : "happy"}
            size={92}
            className="max-w-xl"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat
            icon={<BookOpenCheck className="h-5 w-5" />}
            label={t("stats.remembered")}
            value={`${data.wordsRemembered}/${data.totalWords}`}
            sub={t("stats.percent", { percent })}
          />
          <Stat
            icon={<Coins className="h-5 w-5" />}
            label={t("stats.coinsToday")}
            value={`+${data.coinsToday}`}
            sub={t("stats.noDailyLimit")}
          />
          <Stat
            icon={<Timer className="h-5 w-5" />}
            label={t("stats.study")}
            value={t("stats.studyValue", {
              coins: data.rules.studyCoinsPerMinute,
            })}
            sub={t("stats.studyCap", {
              minutes: data.rules.maxStudyMinutesPerLessonPerDay,
            })}
          />
          <Stat
            icon={<Trophy className="h-5 w-5" />}
            label={t("stats.test")}
            value={t("stats.testValue", { coins: data.rules.maxTestCoins })}
            sub={t("stats.testRule", { coins: data.rules.coinsPerCorrect })}
          />
          <Link
            to="/student/vocab/notebook"
            className="col-span-2 flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-black text-sky-700 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"
          >
            <NotebookPen className="h-4 w-4" />{" "}
            {t("openNotebook", { count: data.wordsSeen })}
          </Link>
          {!data.hasDolphin && data.pendingCoins > 0 && (
            <Link
              to="/student/pond"
              className="col-span-2 rounded-2xl bg-amber-300 px-4 py-3 text-center text-sm font-bold text-amber-950 shadow"
            >
              {t("pendingNoDolphin", { coins: data.pendingCoins })}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl bg-white/15 p-3 backdrop-blur-sm ring-1 ring-white/25">
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white/80">
        {icon}
        {label}
      </div>
      <p className="mt-1 text-2xl font-black">{value}</p>
      <p className="text-xs text-white/80">{sub}</p>
    </div>
  );
}

function StageCard({
  summary,
  stage,
}: {
  summary: VocabListSummary;
  stage: VocabStage;
}) {
  const { t } = useTranslation("vocab");
  const navigate = useNavigate();
  const progress = Math.round(
    (summary.wordsRemembered / Math.max(1, summary.wordCount)) * 100,
  );
  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl bg-white shadow-[0_8px_24px_rgba(15,23,42,.08)] ring-1 ring-slate-100 transition hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(15,23,42,.14)]">
      <div
        className="relative flex h-32 items-end justify-between overflow-hidden bg-cover p-4 text-white transition-[background-size] duration-500"
        style={stageBackground(stage)}
      >
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-widest text-white/85">
            {t("stageLabel", { list: summary.list })}
          </p>
          <h3 className="text-lg font-black leading-tight drop-shadow-sm">
            {t(`stages.${summary.list}` as "stages.1")}
          </h3>
        </div>
        <VocabStars
          stars={Math.round(summary.stars / 3)}
          className="relative"
        />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <div className="flex justify-between text-xs font-semibold text-slate-500">
            <span>
              {t("rememberedOf", {
                count: summary.wordsRemembered,
                total: summary.wordCount,
              })}
            </span>
            <span>{summary.stars}/9 ★</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-500 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
        <p className="line-clamp-1 text-xs text-slate-400">
          {summary.previewWords.join(" · ")}
        </p>
        <div className="mt-auto grid grid-cols-3 gap-2">
          {summary.lessons.map((lesson) => (
            <LessonButton
              key={lesson.lesson}
              lesson={lesson}
              onOpen={() =>
                navigate(`/student/vocab/${lesson.list}/${lesson.lesson}`)
              }
            />
          ))}
        </div>
      </div>
    </article>
  );
}

function LessonButton({
  lesson,
  onOpen,
}: {
  lesson: VocabLessonSummary;
  onOpen: () => void;
}) {
  const { t } = useTranslation("vocab");
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex flex-col items-center gap-1 rounded-2xl border-2 px-1 py-2 text-xs font-bold transition hover:-translate-y-0.5",
        lesson.doneToday
          ? "border-indigo-100 bg-indigo-50 text-indigo-700"
          : "border-slate-100 bg-slate-50 text-slate-700 hover:bg-white",
      )}
      aria-label={t("lessonAria", {
        lesson: lesson.lesson,
        stars: lesson.stars,
      })}
    >
      <span>{t("lessonShort", { lesson: lesson.lesson })}</span>
      {lesson.doneToday ? (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[10px] font-semibold">
          <Moon className="h-3 w-3" /> {t("doneToday")}
        </span>
      ) : (
        <VocabStars stars={lesson.stars} size={12} />
      )}
    </button>
  );
}
