import { AlertTriangle, Check } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import {
  unconfirmedAiAnswerQuestions,
  type AiProposal,
  type AiRun,
} from "./aiWorkspaceModel";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";

/**
 * Concise single-line confirmation bar for AI-suggested answer keys.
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
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/75 px-3.5 py-2 text-xs text-amber-950 sm:flex-nowrap"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        <p className="min-w-0 truncate font-medium text-amber-900">
          <span>{t("assessments:aiWorkspace.shortConfirm")}</span>
          {pending.length > 1 && (
            <span className="ml-1.5 font-bold tabular-nums text-amber-800">
              · {pending.length}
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
        className="h-7 shrink-0 rounded-lg border-emerald-300 bg-white px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
      >
        <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />
        {t("assessments:aiWorkspace.shortConfirmBtn")}
      </Button>
    </div>
  );
}
