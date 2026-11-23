import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Coins,
  Flame,
  Gamepad2,
  Keyboard,
  Star,
  Trophy,
} from "lucide-react";
import { Link } from "react-router-dom";
import { buttonClassName } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { VOCAB_KEY, vocabApi } from "../vocab/vocabApi";
import { dictationPracticeApi } from "../dictation-practice/api/dictationPracticeApi";
import { GameModeCardCover } from "../dictation-practice/components/GameModeCardCover";
import type { ShooterSubMode } from "../dictation-practice/utils/wordShooterTargets";

/** Typing games from the dictation arcade, in the order a learner meets them. */
const TYPING_GAMES = [
  {
    mode: "word",
    title: "games.typing.wordTitle",
    body: "games.typing.wordBody",
    reward: [15, 30],
  },
  {
    mode: "sound",
    title: "games.typing.soundTitle",
    body: "games.typing.soundBody",
    reward: [25, 40],
  },
  {
    mode: "meaning",
    title: "games.typing.meaningTitle",
    body: "games.typing.meaningBody",
    reward: [25, 40],
  },
  {
    mode: "meteor",
    title: "games.typing.meteorTitle",
    body: "games.typing.meteorBody",
    reward: [20, 40],
  },
] as const satisfies readonly {
  mode: ShooterSubMode;
  title: string;
  body: string;
  reward: readonly [number, number];
}[];

/** The games entry point. Existing lessons own study, grading and coin rewards. */
export default function StudentGamesPage() {
  const { t } = useTranslation("pond");
  const overview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
  });
  // Same query as the arcade lobby, so opening a game reuses the loaded decks and stats.
  const arcade = useQuery({
    queryKey: ["dictation-stages"],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStages({ pageSize: 50 }, { signal }),
  });
  const stats = arcade.data?.playerStats;
  return (
    <div data-student-games className="mx-auto max-w-6xl space-y-5 pb-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Gamepad2 className="size-5 text-brand-600" aria-hidden />
            {t("games.title")}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t("games.intro")}</p>
        </div>
        <Link
          to="/student/pond"
          className={buttonClassName({
            variant: "outline",
            size: "sm",
            className: "bg-white",
          })}
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("games.back")}
        </Link>
      </header>
      {overview.isPending ? (
        <DolphinLoader label={t("loading")} />
      ) : overview.isError || !overview.data ? (
        <ErrorState onRetry={() => void overview.refetch()} />
      ) : (
        <section
          aria-labelledby="word-quest-title"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
        >
          <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <div className="relative h-40 overflow-hidden bg-sky-100 md:h-full md:min-h-64">
              <img
                src="/vocab/stages/01.webp"
                alt=""
                className="size-full object-cover"
              />
              <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                <BookOpen className="size-4 text-brand-600" aria-hidden />
                {t("games.studyStep")}
              </span>
            </div>
            <div className="min-w-0 space-y-4 p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2
                    id="word-quest-title"
                    className="text-2xl font-bold text-slate-900"
                  >
                    {t("games.wordTitle")}
                  </h2>
                  <p className="mt-1 max-w-[48ch] text-sm leading-6 text-slate-600">
                    {t("games.wordBody")}
                  </p>
                </div>
                {overview.data.coinBalance !== null && (
                  <Link
                    to="/student/pond"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-amber-900"
                  >
                    <Coins className="size-4 text-amber-600" aria-hidden />
                    {t("games.coins", {
                      coins: overview.data.coinBalance.toLocaleString(),
                    })}
                  </Link>
                )}
              </div>
              <p className="text-xs font-medium text-slate-500">
                {t("games.progress", {
                  count: overview.data.wordsRemembered,
                  total: overview.data.totalWords,
                })}
              </p>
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
              <p className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
                {t("games.rewardHint")}
              </p>
            </div>
          </div>
        </section>
      )}

      <section aria-labelledby="typing-games-title" className="space-y-3 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="typing-games-title"
              className="flex items-center gap-2 text-lg font-bold text-slate-900"
            >
              <Keyboard className="size-5 text-brand-600" aria-hidden />
              {t("games.typing.title")}
            </h2>
            <p className="mt-1 max-w-[60ch] text-sm leading-6 text-slate-600">
              {t("games.typing.intro")}
            </p>
          </div>
          {stats && (
            <ul
              aria-label={t("games.typing.statsLabel")}
              className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700"
            >
              <li className="rounded-lg bg-brand-50 px-2.5 py-1.5 text-brand-800">
                {t("games.typing.level", { level: stats.level })}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                <Star
                  className="size-3.5 fill-amber-400 text-amber-500"
                  aria-hidden
                />
                {t("games.typing.stars", { count: stats.totalStars })}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                <Flame className="size-3.5 text-orange-500" aria-hidden />
                {t("games.typing.combo", { count: stats.bestCombo })}
              </li>
              <li className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
                <Trophy className="size-3.5 text-emerald-600" aria-hidden />
                {t("games.typing.cleared", { count: stats.stagesCleared })}
              </li>
            </ul>
          )}
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {TYPING_GAMES.map((game) => {
            const title = t(game.title);
            const href = `/student/games/arcade?shooter=${game.mode}`;
            return (
              <li
                key={game.mode}
                className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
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
                    <h3 className="text-base font-bold text-slate-900">
                      {title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {t(game.body)}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold tabular-nums text-amber-900">
                      <Coins className="size-3.5 text-amber-600" aria-hidden />
                      {t("games.typing.reward", {
                        min: game.reward[0],
                        max: game.reward[1],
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
