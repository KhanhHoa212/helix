import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { buttonClassName } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";

export function PondLeaderboardLink() {
  const { t } = useTranslation("pond");
  return (
    <Link
      data-pond-ranking
      to="/student/pond/leaderboard"
      className={buttonClassName({
        variant: "outline",
        size: "sm",
        className: "bg-surface hover:bg-surface-hover",
      })}
    >
      <Trophy className="size-4 shrink-0 text-amber-500" aria-hidden />
      {t("ranking.open")}
    </Link>
  );
}
