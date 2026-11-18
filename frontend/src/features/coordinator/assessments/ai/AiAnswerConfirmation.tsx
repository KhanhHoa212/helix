import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import {
  unconfirmedAiAnswerQuestions,
  type AiProposal,
  type AiRun,
} from "./aiWorkspaceModel";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";

/**
 * Shown while a proposal still carries an answer key the AI chose, because the source gave none.
 * Approval stays blocked until the Coordinator confirms it here or picks the correct answer themselves.
 */
export function AiAnswerConfirmation({
  run,
  proposal,
  disabled,
}: {
  run: AiRun;
  proposal: AiProposal;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const pending = unconfirmedAiAnswerQuestions(proposal);
  if (!pending.length) return null;
  return (
    <div
      role="group"
      data-testid="ai-answer-confirmation"
      className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950 shadow-2xs"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
        <p className="min-w-0 font-medium leading-5">
          <span>{t("assessments:live.errors.AI_ANSWER_UNCONFIRMED")}</span>
          {pending.length > 1 && (
            <span className="ml-1.5 font-bold text-amber-800">
              · {t("assessments:live.affectedQuestionsCount", { count: pending.length })}
            </span>
          )}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={() => store.confirmAiAnswers(run.id, proposal.id)}
        className="shrink-0 h-7.5 px-3 rounded-lg border-amber-300 bg-white font-semibold text-amber-950 hover:bg-amber-100/70 shadow-2xs text-xs"
      >
        <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
        {t("assessments:live.confirmAiAnswers")}
      </Button>
    </div>
  );
}
