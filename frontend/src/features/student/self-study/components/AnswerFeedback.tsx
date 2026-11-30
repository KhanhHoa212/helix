import type { ReactNode } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";

interface AnswerFeedbackProps {
  isCorrect: boolean;
  /** The right option(s), shown when the answer was wrong. */
  rightAnswer: string;
  rationale?: string | null;
  evidenceQuote?: string | null;
  commonMistakeNote?: string | null;
  children?: ReactNode;
}

/** The verdict and explanation shown right after an answer is checked. */
export function AnswerFeedback({
  isCorrect,
  rightAnswer,
  rationale,
  evidenceQuote,
  commonMistakeNote,
  children,
}: AnswerFeedbackProps) {
  const { t } = useTranslation();
  const Icon = isCorrect ? CheckCircle2 : XCircle;

  return (
    <div
      role="status"
      className={cn(
        "space-y-1.5 rounded-2xl border p-3.5 text-sm sm:p-4",
        isCorrect
          ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
          : "border-rose-200 bg-rose-50/80 text-rose-950",
      )}
    >
      <p className="flex items-center gap-2 font-extrabold">
        <Icon
          size={18}
          className={cn(
            "shrink-0",
            isCorrect ? "text-emerald-600" : "text-rose-600",
          )}
          aria-hidden
        />
        {isCorrect
          ? t("selfStudy:player.correct")
          : t("selfStudy:player.incorrect")}
      </p>
      {!isCorrect && (
        <p className="font-semibold">
          {t("selfStudy:player.rightAnswer", { answer: rightAnswer })}
        </p>
      )}
      <p className="leading-relaxed text-slate-700">
        {rationale || t("selfStudy:player.noExplanation")}
      </p>
      {evidenceQuote && (
        <p className="leading-relaxed text-slate-700">
          <span className="font-bold">{t("selfStudy:player.evidence")} </span>
          <q>{evidenceQuote}</q>
        </p>
      )}
      {commonMistakeNote && (
        <p className="leading-relaxed text-slate-700">
          <span className="font-bold">
            {t("selfStudy:player.commonMistake")}{" "}
          </span>
          {commonMistakeNote}
        </p>
      )}
      {children}
    </div>
  );
}
