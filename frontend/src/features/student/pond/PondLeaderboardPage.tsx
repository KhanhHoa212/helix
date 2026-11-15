import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui";
import { EmptyState, ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { LeaderboardPanel } from "./PondPanels";
import { POND_ART_CSS } from "./PondArt";
import { usePondLeaderboard } from "./usePond";

export default function PondLeaderboardPage() {
  const { t } = useTranslation("pond");
  const board = usePondLeaderboard();
  return (
    <div data-pond-leaderboard-page className="pb-8 text-sm">
      <div className="mx-auto max-w-4xl">
        <style>{POND_ART_CSS}</style>
        <Link
          to="/student/pond"
          className={buttonClassName({
            variant: "outline",
            size: "sm",
            className: "mb-5 bg-white hover:bg-slate-100",
          })}
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {t("ranking.back")}
        </Link>
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink">{t("ranking.title")}</h1>
            <p className="mt-2 max-w-xl text-pretty text-sm leading-6 text-ink-muted">
              {t("ranking.description")}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            disabled={board.isFetching}
            isLoading={board.isFetching}
            onClick={() => void board.refetch()}
            className="bg-white hover:bg-slate-100"
          >
            {t("ranking.refresh")}
          </Button>
        </header>
        {board.isPending ? (
          <div className="grid min-h-72 place-items-center">
            <DolphinLoader label={t("boardLoading")} />
          </div>
        ) : board.isError ? (
          <ErrorState onRetry={() => void board.refetch()} />
        ) : !board.data?.top.length ? (
          <EmptyState
            title={t("ranking.empty")}
            description={t("ranking.emptyBody")}
          />
        ) : (
          <>
            {board.data.me && (
              <p
                data-ranking-personal
                className="mb-3 text-sm font-semibold text-blue-800"
              >
                {t("ranking.myRank", { rank: board.data.me.rank })}
              </p>
            )}
            <LeaderboardPanel board={board.data} />
          </>
        )}
      </div>
    </div>
  );
}
