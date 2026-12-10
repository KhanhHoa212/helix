import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { buttonClassName } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import DictationQuestLobbyPage from "@/features/student/dictation-practice/pages/DictationQuestLobbyPage";

/** A typing game chosen on the Arcade page: pick a topic deck and difficulty, then play. */
export default function StudentArcadePlayPage() {
  const { t } = useTranslation("pond");
  return (
    <div data-student-arcade className="mx-auto max-w-6xl space-y-5 pb-10">
      <Link
        to="/student/games"
        className={buttonClassName({
          variant: "outline",
          size: "sm",
          className:
            "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-hover)]",
        })}
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("games.typing.backToArcade")}
      </Link>
      <DictationQuestLobbyPage embedded modeLocked />
    </div>
  );
}
