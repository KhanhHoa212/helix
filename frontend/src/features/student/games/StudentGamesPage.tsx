import { ArrowLeft, Gamepad2 } from "lucide-react";
import { Link } from "react-router-dom";
import { buttonClassName } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import DictationQuestLobbyPage from "@/features/student/dictation-practice/pages/DictationQuestLobbyPage";

/** Unified games & arcade page linked from Dolphin Pond. */
export default function StudentGamesPage() {
  const { t } = useTranslation("pond");
  return (
    <div data-student-games className="mx-auto max-w-6xl space-y-6 pb-10">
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

      <DictationQuestLobbyPage embedded />
    </div>
  );
}
