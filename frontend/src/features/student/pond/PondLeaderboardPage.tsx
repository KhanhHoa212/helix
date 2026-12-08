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
    <div data-pond-leaderboard-page className="w-full pb-8 text-sm">
      <div className="w-full space-y-5">
        <style>{POND_ART_CSS}</style>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/student/pond"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className:
                "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]",
            })}
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden />
            {t("ranking.back")}
          </Link>
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            disabled={board.isFetching}
            isLoading={board.isFetching}
            onClick={() => void board.refetch()}
            className="border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]"
          >
            {t("ranking.refresh")}
          </Button>
        </div>
        <header className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-[var(--ink)] sm:text-2xl">
              {t("ranking.title")}
            </h1>
            <p className="mt-1.5 max-w-prose text-pretty text-sm leading-6 text-[var(--ink-2)]">
              {t("ranking.description")}
            </p>
          </div>
          {board.data?.me && (
            <div
              data-ranking-personal
              className="flex items-center gap-3 rounded-xl border border-[var(--blue-200)] bg-[var(--surface-2)] px-4 py-2.5 text-sm font-semibold text-[var(--blue-700)]"
            >
              <span>{t("ranking.myRank", { rank: board.data.me.rank })}</span>
              <span className="text-xs font-bold text-[var(--ink-2)]">
                · {board.data.me.dolphinName}
              </span>
            </div>
          )}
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
    </div>
  );
}
