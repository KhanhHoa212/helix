import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw, Trophy } from "lucide-react";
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
    <div data-pond-leaderboard-page className="pb-8 text-sm text-ink">
      <style>{POND_ART_CSS}</style>

      {/* Full-width compact header matching the rest of the student workspace */}
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <Link
            to="/student/pond"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className: "bg-surface hover:bg-surface-hover",
            })}
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden />
            {t("ranking.back")}
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="m-0 text-xl font-bold tracking-tight text-ink">
                {t("ranking.title")}
              </h1>
              {board.data?.me ? (
                <span
                  data-ranking-personal
                  className="inline-flex items-center gap-1 rounded-full border border-brand-500/35 bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700"
                >
                  <Trophy className="size-3.5 text-amber-500" aria-hidden />
                  {t("ranking.myRank", { rank: board.data.me.rank })}
                </span>
              ) : null}
            </div>
            <p className="m-0 mt-0.5 text-xs text-ink-muted">
              {t("ranking.description")}
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          disabled={board.isFetching}
          isLoading={board.isFetching}
          onClick={() => void board.refetch()}
          className="bg-surface hover:bg-surface-hover"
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
        <LeaderboardPanel board={board.data} />
      )}
    </div>
  );
}
