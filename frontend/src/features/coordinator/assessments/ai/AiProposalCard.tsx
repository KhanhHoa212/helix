import {
  AlertTriangle,
  Check,
  Edit3,
  FileText,
  Headphones,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { useCatalogLookups } from "../editor/CatalogLookupContext";
import { catalogSourceLocation } from "../directory/catalogLabels";
import type { CatalogQualityCheck } from "../api/catalogApi";
import {
  groupProposalIssues,
  isSaved,
  proposalApproval,
  proposalReviewIssues,
  proposalLevel,
  unconfirmedAiAnswerQuestions,
  type AiProposal,
  type AiRun,
} from "./aiWorkspaceModel";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";

export function AiProposalCard({
  run,
  proposal,
  number,
  busy,
  approving,
  onApprove,
  onSelect,
  onEdit,
  onRemove,
  onCitation,
  qualityCheck,
}: {
  run: AiRun;
  proposal: AiProposal;
  number: number;
  busy: boolean;
  approving: boolean;
  onApprove: () => void;
  onSelect: (selected: boolean) => void;
  onEdit: (field?: string) => void;
  onRemove: () => void;
  onCitation: (index: number) => void;
  qualityCheck?: CatalogQualityCheck;
}) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const p = proposal;
  const level = proposalLevel(p);
  const approved = proposalApproval(p) === "Approved";
  const checkFailed = qualityCheck?.executionStatus === "Failed";
  const blockers = proposalReviewIssues(
    p,
    lookups,
    qualityCheck?.executionStatus === "Succeeded" ? qualityCheck : undefined,
  ).filter((issue) => issue.severity === "blocker");
  const groupedBlockers = groupProposalIssues(
    blockers.filter((issue) => issue.code !== "AI_ANSWER_UNCONFIRMED"),
  );
  const infoWarnings = (p.warnings ?? []).filter(
    (w) =>
      w.startsWith("AI_SUGGESTED_") &&
      w !== "AI_SUGGESTED_ANSWER" &&
      w !== "AI_SUGGESTED_CEFR",
  );
  const alertWarnings = (p.warnings ?? []).filter(
    (w) => !w.startsWith("AI_SUGGESTED_"),
  );
  const completionByQuestion = new Map(
    (p.completion ?? []).map((note) => [note.questionIndex, note]),
  );
  const first = p.draft.questions[0];
  const labels =
    p.draft.kind === "questionSet"
      ? []
      : [first?.detailLabel?.trim() ?? ""].filter(Boolean);
  const aiBadge = (
    <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
      <Sparkles size={10} className="shrink-0" />
      {t("assessments:live.aiSuggestedBadge")}
    </span>
  );
  const renderQuestion = (question: typeof first, index: number) => {
    const completion = completionByQuestion.get(index);
    const answerSuggested = Boolean(
      completion?.filledFields.includes("answer"),
    );
    const explanationSuggested = Boolean(
      completion?.filledFields.includes("explanation"),
    );
    const cefrSuggested = Boolean(completion?.filledFields.includes("cefr"));
    const sourceKeyLabel =
      question.options
        .map((option, optIdx) =>
          option.isCorrect ? String.fromCharCode(65 + optIdx) : null,
        )
        .filter(Boolean)
        .join(", ") || "?";
    const aiKeyLabel =
      completion?.aiAnswerKeys
        ?.map((key) => {
          const idx = question.options.findIndex((o) => o.optionKey === key);
          return idx >= 0 ? String.fromCharCode(65 + idx) : key;
        })
        .join(", ") || "?";
    return (
      <section key={question.clientId} className="min-w-0 space-y-3">
        <h3
          data-ai-heading
          tabIndex={-1}
          className="whitespace-pre-wrap break-words text-sm font-semibold leading-6 text-slate-900"
        >
          {p.draft.kind === "questionSet" && (
            <span className="mr-2 text-sky-700">
              {t("assessments:authoring.questionNumber", { number: index + 1 })}
            </span>
          )}
          {question.prompt || t("assessments:aiWorkspace.untitled")}
        </h3>
        {p.draft.kind === "questionSet" && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span>
              {question.targetCefr ??
                t("assessments:aiWorkspace.incompleteLevel")}
              {question.detailLabel?.trim()
                ? ` · ${question.detailLabel.trim()}`
                : ""}
            </span>
            {cefrSuggested && aiBadge}
          </div>
        )}
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          {question.options.map((option, optionIndex) => {
            const isUnconfirmed = unconfirmedAiAnswerQuestions(p).includes(index);
            const isUnconfirmedAnswer = option.isCorrect && isUnconfirmed;
            return (
              <div
                key={option.optionKey}
                className={`flex min-w-0 rounded-lg border p-2.5 sm:px-3 text-sm leading-6 transition-all ${
                  isUnconfirmedAnswer
                    ? "flex-col gap-2 border-amber-300 bg-amber-50/60 text-amber-950 shadow-xs ring-1 ring-amber-200/60"
                    : `items-start gap-2 ${
                        option.isCorrect
                          ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                          : "border-slate-200 bg-slate-50/60 text-slate-700"
                      }`
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span className="shrink-0 font-semibold">
                    {String.fromCharCode(65 + optionIndex)}.
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                    {option.content}
                  </span>
                  {option.isCorrect && answerSuggested && aiBadge}
                  {option.isCorrect && !isUnconfirmedAnswer && (
                    <Check
                      aria-label={t("assessments:documentFlow.proposedAnswer")}
                      size={16}
                      className="mt-1 shrink-0 text-emerald-700"
                    />
                  )}
                </div>

                {isUnconfirmedAnswer && (
                  <div
                    role="group"
                    data-testid="ai-answer-confirmation"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/80 pt-2 text-xs text-amber-950"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-1.5">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <p className="min-w-0 text-[11px] leading-4 text-amber-900">
                        <span>
                          {t("assessments:live.errors.AI_ANSWER_UNCONFIRMED")}
                        </span>
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => store.confirmAiAnswers(run.id, p.id)}
                      className="h-7 shrink-0 rounded-lg border-emerald-300 bg-white px-2.5 text-xs font-semibold text-emerald-900 shadow-2xs hover:bg-emerald-50"
                    >
                      <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />
                      {t("assessments:live.confirmAiAnswers")}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!question.options.some((option) => option.isCorrect) && (
          <p className="text-xs text-amber-800">
            {t("assessments:documentFlow.missingAnswer")}
          </p>
        )}
        {completion?.sourceKeyDisagrees && (
          <details className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
            <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-amber-900">
              <AlertTriangle size={14} className="shrink-0 text-amber-600" />
              <span>
                {t("assessments:live.sourceKeyDisagreesSummary", {
                  source: sourceKeyLabel,
                  ai: aiKeyLabel,
                })}
              </span>
            </summary>
            {completion.rationale && (
              <p className="mt-1.5 whitespace-pre-wrap leading-5 text-amber-900">
                {completion.rationale}
              </p>
            )}
          </details>
        )}
        {question.explanation.rationale ? (
          <details
            className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2"
            open={question.explanation.rationale.length < 240}
          >
            <summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <span>{t("assessments:authoring.explanation")}</span>
              {explanationSuggested && aiBadge}
            </summary>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
              {question.explanation.rationale}
            </p>
          </details>
        ) : (
          <p className="text-xs text-slate-500">
            {t("assessments:documentFlow.missingExplanation")}
          </p>
        )}
      </section>
    );
  };
  return (
    <li
      data-ai-proposal={p.id}
      className={`min-w-0 rounded-xl border bg-white p-4 sm:p-5 ${p.selected ? "border-sky-300 ring-1 ring-sky-100" : "border-slate-200"}`}
    >
      <div className="mb-3 flex min-w-0 items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0"
          checked={p.selected}
          disabled={busy || approved}
          aria-label={t("assessments:aiWorkspace.selectProposal", { number })}
          onChange={(event) => onSelect(event.target.checked)}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              {t(
                p.draft.kind === "questionSet"
                  ? "assessments:reviewQueue.setNumber"
                  : "assessments:authoring.questionNumber",
                { number },
              )}
            </span>
            <span className="font-semibold text-slate-700">
              {t(`assessments:aiWorkspace.skill${p.draft.skillCode}`)}
            </span>
            <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-1 font-semibold text-sky-800">
              <span>
                {level === "mixed"
                  ? t("assessments:aiWorkspace.mixedLevels")
                  : (level ?? t("assessments:aiWorkspace.incompleteLevel"))}
              </span>
              {p.draft.kind === "question" &&
                completionByQuestion.get(0)?.filledFields.includes("cefr") &&
                aiBadge}
            </span>
            <span
              className={`rounded px-2 py-1 ${approved ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
            >
              {t(
                approved
                  ? "assessments:catalog.reviewStatus.Approved"
                  : "assessments:catalog.reviewStatus.Draft",
              )}
            </span>
            {isSaved(p) && !approved && (
              <span className="text-slate-500">
                {t("assessments:live.documentSaved")}
              </span>
            )}
            {!isSaved(p) && p.revision > 1 && (
              <span className="text-amber-800">
                {t("assessments:documentFlow.unsaved")}
              </span>
            )}
            {blockers.length > 0 && (
              <span className="text-amber-800">
                {t("assessments:aiWorkspace.blockerCount", {
                  count: blockers.length,
                })}
              </span>
            )}
          </div>
          {labels.length > 0 && (
            <p className="mt-2 break-words text-xs leading-5 text-slate-500">
              {labels.join(" \u00b7 ")}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
          aria-label={t("assessments:aiWorkspace.deleteProposal", { number })}
        >
          <Trash2 size={16} />
        </button>
      </div>
      {approved && (
        <p
          role="status"
          className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"
        >
          {t(
            p.draft.kind === "questionSet"
              ? "assessments:reviewQueue.approvedSet"
              : "assessments:reviewQueue.approvedQuestion",
            { number },
          )}
        </p>
      )}
      {p.approvalFailure && (
        <p
          role="alert"
          className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700"
        >
          {t(`assessments:live.errors.${p.approvalFailure}`, {
            defaultValue: t("assessments:live.errors.DEFAULT"),
          })}
        </p>
      )}
      {checkFailed && (
        <div
          role="alert"
          className="mb-3 space-y-1 rounded-lg bg-rose-50 p-3 text-sm leading-6 text-rose-900"
        >
          <p className="font-semibold">
            {t("assessments:reviewCheck.failedTitle")}
          </p>
          <p>
            {t(
              `assessments:live.errors.${qualityCheck.errorCode ?? "CATALOG_CHECK_FAILED"}`,
              {
                defaultValue: t("assessments:live.errors.CATALOG_CHECK_FAILED"),
              },
            )}
          </p>
          <p>{t("assessments:reviewCheck.failedHelp")}</p>
        </div>
      )}
      {groupedBlockers.length > 0 && (
        <ul className="mb-3 space-y-1 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900">
          {groupedBlockers.map((group) => (
            <li key={group.key}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onEdit(group.issue.field)}
                className="text-left underline decoration-amber-400 underline-offset-4 hover:text-amber-950 disabled:opacity-50"
              >
                {t(group.issue.i18nKey, {
                  ...group.issue.params,
                  defaultValue: t(
                    "assessments:authoring.validation.checkField",
                  ),
                })}
              </button>
              {group.count > 1 && (
                <span className="ml-1.5 font-semibold">
                  ·{" "}
                  {t("assessments:live.affectedQuestionsCount", {
                    count: group.count,
                  })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {alertWarnings.length > 0 && (
        <ul className="mb-3 space-y-1 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          {alertWarnings.map((warning) => (
            <li key={warning}>
              {t(`assessments:live.proposalWarnings.${warning}`, {
                defaultValue: t(
                  "assessments:live.proposalWarnings.checkContent",
                ),
              })}
            </li>
          ))}
        </ul>
      )}
      {infoWarnings.length > 0 && (
        <ul className="mb-3 space-y-1 rounded-lg border border-sky-200/70 bg-sky-50 p-3 text-xs leading-5 text-sky-900">
          {infoWarnings.map((warning) => (
            <li key={warning}>
              {t(`assessments:live.proposalWarnings.${warning}`, {
                defaultValue: t(
                  "assessments:live.proposalWarnings.checkContent",
                ),
              })}
            </li>
          ))}
        </ul>
      )}
      {p.draft.kind === "questionSet" && (
        <details className="mb-4 rounded-lg border border-slate-200 p-3">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
            {p.draft.skillCode === "Listening" ? (
              <Headphones size={16} />
            ) : (
              <FileText size={16} />
            )}
            {p.draft.title || t("assessments:aiWorkspace.untitled")}
          </summary>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">
            {p.draft.text || p.draft.transcript}
          </p>
          {p.draft.audio?.url && (
            <audio
              controls
              preload="none"
              src={p.draft.audio.url}
              className="mt-3 max-w-full"
            />
          )}
        </details>
      )}
      {first && renderQuestion(first, 0)}
      {p.draft.questions.length > 1 && (
        <details className="mt-4 border-t border-slate-100 pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-sky-700">
            {t("assessments:documentFlow.allQuestions", {
              count: p.draft.questions.length,
            })}
          </summary>
          <div className="mt-4 space-y-5">
            {p.draft.questions
              .slice(1)
              .map((question, index) => renderQuestion(question, index + 1))}
          </div>
        </details>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex min-w-0 flex-wrap gap-2">
          {p.references.map((reference, index) => {
            const name =
              run.sourceSnapshot.find(
                (source) => source.id === reference.sourceId,
              )?.name ?? "";
            return (
              <button
                key={`${reference.segmentId}:${index}`}
                type="button"
                onClick={() => onCitation(index)}
                title={`${name}\n${reference.quote}`}
                className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md bg-sky-50 px-2 py-1 text-xs text-sky-800 hover:bg-sky-100"
              >
                <FileText size={13} className="shrink-0" />
                <span className="max-w-48 truncate">{name}</span>
                <span className="shrink-0">
                  {"\u00b7 "}
                  {catalogSourceLocation(t, reference.location)}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={busy || (run.live && approved)}
          onClick={() => onEdit()}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:underline disabled:opacity-50"
        >
          <Edit3 size={15} />
          {t("assessments:documentFlow.editProposal")}
        </button>
        {!approved && (
          <Button
            size="sm"
            disabled={busy}
            isLoading={approving}
            aria-busy={approving}
            onClick={onApprove}
            data-ai-approve={p.id}
            aria-label={t(
              p.draft.kind === "questionSet"
                ? "assessments:reviewQueue.approveSetLabel"
                : "assessments:reviewQueue.approveQuestionLabel",
              { number, count: p.draft.questions.length },
            )}
          >
            {approving
              ? t("assessments:reviewQueue.checking")
              : checkFailed
                ? t("assessments:reviewCheck.retryApprove")
                : p.draft.kind === "questionSet"
                  ? t("assessments:reviewQueue.approveSet", {
                    count: p.draft.questions.length,
                  })
                  : t("assessments:reviewQueue.approve")}
          </Button>
        )}
      </div>
    </li>
  );
}
