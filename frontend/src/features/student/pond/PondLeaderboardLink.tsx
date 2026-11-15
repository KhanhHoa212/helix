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
        className: "bg-white hover:bg-slate-100",
      })}
    >
      <Trophy className="size-4 shrink-0" aria-hidden />
      {t("ranking.open")}
    </Link>
  );
}
