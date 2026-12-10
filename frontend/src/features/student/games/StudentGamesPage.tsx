import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Coins,
  Flame,
  Gamepad2,
  History,
  Keyboard,
  RefreshCw,
  Star,
  Trophy,
} from "lucide-react";
import { Link } from "react-router-dom";
import { buttonClassName } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { VOCAB_KEY, vocabApi } from "../vocab/vocabApi";
import { dictationPracticeApi } from "../dictation-practice/api/dictationPracticeApi";
import { GameModeCardCover } from "../dictation-practice/components/GameModeCardCover";
import type { ShooterSubMode } from "../dictation-practice/utils/wordShooterTargets";

/** The 3 core typing games with custom artwork, in the order a learner meets them. */
const TYPING_GAMES = [
  {
    mode: "sound",
    title: "games.typing.soundTitle",
    body: "games.typing.soundBody",
    maxCoins: 40,
  },
  {
    mode: "meaning",
    title: "games.typing.meaningTitle",
    body: "games.typing.meaningBody",
    maxCoins: 40,
  },
  {
    mode: "meteor",
    title: "games.typing.meteorTitle",
    body: "games.typing.meteorBody",
    maxCoins: 40,
  },
] as const satisfies readonly {
  mode: ShooterSubMode;
  title: string;
  body: string;
  maxCoins: number;
}[];

/** The games entry point. Existing lessons own study, grading and coin rewards. */
export default function StudentGamesPage() {
  const { t } = useTranslation("pond");
  const { t: tMain } = useTranslation();
  const overview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
    staleTime: 60_000,
  });
  // Match the default lobby queryKey so opening a typing game reuses the cached first page and stats immediately.
  const arcade = useQuery({
    queryKey: ["dictation-stages", "ALL", "ALL", "ALL", "", 1, 10],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStages(
        { pageNumber: 1, pageSize: 10 },
        { signal },
      ),
    staleTime: 60_000,
  });
  const stats = arcade.data?.playerStats;
  const totalWords = overview.data?.totalWords ?? 0;
  const wordsRemembered = overview.data?.wordsRemembered ?? 0;
  const wordProgressPct =
    totalWords > 0
      ? Math.min(100, Math.round((wordsRemembered / totalWords) * 100))
      : 0;
  const wordProgressBarWidth =
    wordsRemembered > 0 ? Math.max(4, wordProgressPct) : 0;
  return (
    <div data-student-games className="mx-auto max-w-6xl space-y-5 pb-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[var(--blue-950)]">
            <Gamepad2 className="size-5 text-brand-600" aria-hidden />
            {t("games.title")}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{t("games.intro")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {overview.data?.coinBalance !== null &&
            overview.data?.coinBalance !== undefined && (
              <Link
                to="/student/pond"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-3 py-1.5 text-xs font-bold tabular-nums text-amber-900 transition-colors hover:bg-amber-100"
              >
                <Coins className="size-3.5 text-amber-600" aria-hidden />
                {t("games.coins", {
                  coins: overview.data.coinBalance.toLocaleString(),
                })}
              </Link>
            )}
          <Link
            to="/student/games/arcade?tab=history"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className:
                "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]",
            })}
          >
            <History className="size-4" aria-hidden />
            {t("games.typing.history")}
          </Link>
          <Link
            to="/student/pond"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className:
                "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]",
            })}
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t("games.back")}
          </Link>
        </div>
      </header>
      <section
        aria-labelledby="word-quest-title"
        className="overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-card)]"
      >
        <div className="grid md:grid-cols-3">
          <div className="relative h-44 overflow-hidden bg-sky-100 md:col-span-1 md:h-full md:min-h-[212px]">
            <img
              src="/assets/games/word-quest.webp"
              alt=""
              decoding="async"
              fetchPriority="high"
              className="size-full object-cover"
            />
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs">
              <BookOpen className="size-4 text-brand-600" aria-hidden />
              {t("games.studyStep")}
            </span>
          </div>
          <div className="flex min-w-0 flex-col justify-between gap-3.5 p-4 sm:p-5 md:col-span-2">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2
                  id="word-quest-title"
                  className="text-xl font-bold text-[var(--blue-950)] sm:text-2xl"
                >
                  {t("games.wordTitle")}
                </h2>
                <span className="shrink-0 rounded-xl border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800">
                  {t("games.vocabMode")}
                </span>
              </div>
              <p className="mt-1 max-w-[54ch] text-sm leading-6 text-ink-muted">
                {t("games.wordBody")}
              </p>
            </div>
            {overview.isPending ? (
              <div
                aria-label={t("loading")}
                className="flex items-center gap-3"
              >
                <div className="h-2 w-full max-w-[260px] animate-pulse rounded-full bg-[var(--blue-100)]" />
                <div className="h-3.5 w-32 animate-pulse rounded bg-[var(--blue-100)]" />
              </div>
            ) : overview.isError || !overview.data ? (
              <button
                type="button"
                onClick={() => void overview.refetch()}
                className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
              >
                <RefreshCw className="size-3.5" aria-hidden />
                {t("games.progress", { count: 0, total: 0 })}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="progressbar"
                  aria-label={t("games.progress", {
                    count: wordsRemembered,
                    total: totalWords,
                  })}
                  aria-valuemin={0}
                  aria-valuemax={totalWords}
                  aria-valuenow={wordsRemembered}
                  className="h-2 w-full max-w-[260px] overflow-hidden rounded-full bg-[var(--blue-100)]"
                >
                  <div
                    className="h-full rounded-full bg-brand-600 transition-[width] duration-300"
                    style={{ width: `${wordProgressBarWidth}%` }}
                  />
                </div>
                <p className="text-xs font-semibold tabular-nums text-ink-muted">
                  {t("games.progress", {
                    count: wordsRemembered,
                    total: totalWords,
                  })}
                </p>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--blue-100)] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/student/vocab"
                  className={buttonClassName({ size: "sm" })}
                >
                  {t("games.study")}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  to="/student/vocab/notebook"
                  className={buttonClassName({
                    size: "sm",
                    variant: "outline",
                  })}
                >
                  {t("games.review")}
                </Link>
              </div>
              <p className="text-xs leading-5 text-ink-muted">
                {t("games.rewardHint")}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="typing-games-title" className="space-y-3 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="typing-games-title"
              className="flex items-center gap-2 text-lg font-bold text-[var(--blue-950)]"
            >
              <Keyboard className="size-5 text-brand-600" aria-hidden />
              {t("games.typing.title")}
            </h2>
            <p className="mt-1 max-w-[60ch] text-sm leading-6 text-ink-muted">
              {t("games.typing.intro")}
            </p>
          </div>
          {stats && (
            <ul
              aria-label={t("games.typing.statsLabel")}
              className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700"
            >
              <li className="rounded-xl border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-brand-800">
                {t("games.typing.level", { level: stats.level })}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-2.5 py-1.5">
                <Star
                  className="size-3.5 fill-amber-400 text-amber-500"
                  aria-hidden
                />
                {t("games.typing.stars", { count: stats.totalStars })}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-2.5 py-1.5">
                <Flame className="size-3.5 text-orange-500" aria-hidden />
                {t("games.typing.combo", { count: stats.bestCombo })}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-2.5 py-1.5">
                <Trophy className="size-3.5 text-emerald-600" aria-hidden />
                {t("games.typing.cleared", { count: stats.stagesCleared })}
              </li>
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["Cap1", "Cap2", "Cap3"] as const).map((band) => (
            <Link
              key={band}
              to={`/student/games/arcade?grade=${band}`}
              className="inline-flex items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] transition-colors hover:border-brand-400 hover:bg-[var(--surface-hover)]"
            >
              {tMain(`dictation.lobby.grade${band}`)}
            </Link>
          ))}
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {TYPING_GAMES.map((game) => {
            const title = t(game.title);
            const href = `/student/games/arcade?shooter=${game.mode}`;
            return (
              <li
                key={game.mode}
                className="flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300"
              >
                {/* The cover repeats the play link for pointer users; keyboard users reach the button. */}
                <Link
                  to={href}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="group block"
                >
                  <GameModeCardCover mode={game.mode} className="h-36" />
                </Link>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div>
                    <h3 className="text-base font-bold text-[var(--blue-950)]">
                      {title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-ink-muted">
                      {t(game.body)}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-900">
                      <Coins className="size-3.5 text-amber-600" aria-hidden />
                      {t("games.typing.reward", {
                        max: game.maxCoins,
                      })}
                    </span>
                    <Link
                      to={href}
                      aria-label={t("games.typing.playGame", { game: title })}
                      className={buttonClassName({ size: "sm" })}
                    >
                      {t("games.typing.play")}
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {arcade.isError && (
          <p role="status" className="text-xs text-slate-500">
            {t("games.typing.statsUnavailable")}
          </p>
        )}
      </section>
    </div>
  );
}
