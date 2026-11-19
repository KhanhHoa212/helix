import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, BookOpen, Coins, Gamepad2 } from "lucide-react";
import { Link } from "react-router-dom";
import { buttonClassName } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { VOCAB_KEY, vocabApi } from "../vocab/vocabApi";

/** The games entry point. Existing lessons own study, grading and coin rewards. */
export default function StudentGamesPage() {
  const { t } = useTranslation("pond");
  const overview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
  });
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
    </div>
  );
}
