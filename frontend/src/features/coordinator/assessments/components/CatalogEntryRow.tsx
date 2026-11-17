import {
  catalogApprovalStatus,
  isCatalogDraft,
  isMutableCatalogDraft,
} from "../review/catalogReviewModel";
import { Archive, Check, Edit3, Eye, ShieldCheck, Trash2 } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import {
  catalogEntryCode,
  catalogEntryRecord,
  type CatalogSearchMatch,
} from "../directory/catalogDirectoryModel";
import { currentCatalogReviewIssues } from "../preview/catalogPreviewStore";
import type { CatalogEntryDto } from "../types/catalog";
import { useCatalogLookups } from "../editor/CatalogLookupContext";
import { InlineDetailLabelEditor } from "./InlineDetailLabelEditor";
import { SkillBadge } from "./SkillBadge";

export function CatalogEntryRow({
  entry,
  selected,
  highlighted,
  match,
  onPreview,
  onEdit,
  onSelect,
  onApprove,
  onDelete,
  onArchive,
  onUpdateDetailLabel,
}: {
  entry: CatalogEntryDto;
  selected: boolean;
  highlighted: boolean;
  match?: CatalogSearchMatch;
  onPreview: (questionId?: number) => void;
  onEdit: (questionId?: number) => void;
  onSelect: () => void;
  onApprove: () => void;
  onDelete: () => void;
  onArchive: () => void;
  onUpdateDetailLabel?: (
    questionId: number,
    detailLabel: string | null,
  ) => Promise<void>;
}) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const record = catalogEntryRecord(entry),
    code = catalogEntryCode(entry),
    isSet = entry.entryKind === "questionSet";
  const levels = [
    ...new Set(
      isSet
        ? entry.set.questions.map((q) => q.targetCefr)
        : [entry.item.targetCefr],
    ),
  ];
  const level = levels.length === 1 ? levels[0] : null;
  const detailLabels = [
    ...new Set(
      (isSet ? entry.set.questions : [entry.item])
        .map((q) => q.detailLabel?.trim())
        .filter((label): label is string => Boolean(label)),
    ),
  ];
  const title = isSet ? entry.set.title : entry.item.prompt;
  const previewQuestion = isSet
    ? (entry.set.questions.find((q) => q.id === match?.questionId) ??
      entry.set.questions[0])
    : entry.item;
  const previewQuestionNumber =
    isSet && previewQuestion
      ? entry.set.questions.findIndex((q) => q.id === previewQuestion.id) + 1
      : null;
  const actionable = isCatalogDraft(record.reviewStatus);
  const issues = actionable ? currentCatalogReviewIssues(entry, lookups) : [];
  const blocker = issues.find((i) => i.severity === "blocker");
  const blockerReason = blocker
    ? t(blocker.i18nKey, {
        defaultValue: t("assessments:authoring.validation.checkField"),
        ...blocker.params,
      })
    : "";
  const canApprove = actionable && !blocker;
  return (
    <article
      data-catalog-entry={entry.id}
      tabIndex={-1}
      aria-label={t("assessments:directory.recordIdentity", {
        code,
        version: record.versionNumber,
      })}
      className={`min-w-0 rounded-xl border bg-white p-3.5 transition-colors ${highlighted ? "border-sky-400 ring-1 ring-sky-200" : selected ? "border-indigo-400" : "border-slate-200"}`}
    >
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3">
        <input
          type="checkbox"
          checked={selected}
          disabled={record.reviewStatus === "Retired"}
          onChange={onSelect}
          aria-label={t("assessments:directory.selectEntry", { code })}
          className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300"
        />
        <div
          data-catalog-card-header
          className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
            <span
              data-catalog-classification
              className="inline-flex min-w-0 flex-wrap items-center gap-1.5 [overflow-wrap:anywhere]"
            >
              <SkillBadge skill={record.skillCode} />
              {isSet && detailLabels.length > 0 && (
                <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  {detailLabels.join(" · ")}
                </span>
              )}
              {!isSet &&
                (onUpdateDetailLabel ? (
                  <InlineDetailLabelEditor
                    compact
                    questionId={entry.item.questionId}
                    skillCode={entry.item.skillCode}
                    value={entry.item.detailLabel}
                    disabled={record.reviewStatus === "Retired"}
                    onSave={onUpdateDetailLabel}
                  />
                ) : detailLabels.length > 0 ? (
                  <span
                    data-question-detail-label={entry.item.questionId}
                    className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  >
                    {detailLabels.join(" · ")}
                  </span>
                ) : null)}
            </span>
            {isSet && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                {t("assessments:directory.setQuestionCount", {
                  count: entry.set.questions.length,
                })}
              </span>
            )}
            {level && (
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-800">
                {level}
              </span>
            )}
            {levels.length > 1 && (
              <span className="rounded-md bg-indigo-50/70 px-2 py-0.5 text-indigo-700">
                {t("assessments:authoring.mixedLevels")}
              </span>
            )}
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${record.reviewStatus === "Approved" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
            >
              {t(
                record.reviewStatus === "Retired"
                  ? "assessments:reviewFlow.archived"
                  : catalogApprovalStatus(record.reviewStatus) === "Approved"
                    ? "assessments:catalog.reviewStatus.Approved"
                    : "assessments:catalog.reviewStatus.Draft",
              )}
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onPreview(match?.questionId)}
              aria-label={t("assessments:directory.previewEntry", { code })}
              title={t("assessments:directory.quickPreview")}
              className="rounded-lg p-2 text-slate-500 hover:bg-sky-50 hover:text-sky-800"
            >
              <Eye size={16} />
            </button>
            <button
              type="button"
              onClick={() => onEdit(match?.questionId)}
              aria-label={t(
                isMutableCatalogDraft(record)
                  ? "common:actions.edit"
                  : "assessments:reviewFlow.newDraft",
              )}
              title={t(
                isMutableCatalogDraft(record)
                  ? "common:actions.edit"
                  : "assessments:reviewFlow.newDraft",
              )}
              className="rounded-lg p-2 text-slate-500 hover:bg-sky-50 hover:text-sky-800"
            >
              <Edit3 size={16} />
            </button>
            {actionable && (
              <button
                type="button"
                onClick={onApprove}
                disabled={!canApprove}
                aria-label={t("assessments:catalog.actions.approveItem")}
                title={
                  blocker
                    ? t("assessments:authoring.reviewBlockedItem", {
                        reason: blockerReason,
                      })
                    : t("assessments:catalog.actions.approveItem")
                }
                className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-300"
              >
                <ShieldCheck size={16} />
              </button>
            )}
            {!lookups.live &&
              record.reviewStatus !== "Retired" &&
              !isMutableCatalogDraft(record) && (
                <button
                  type="button"
                  onClick={onArchive}
                  aria-label={t("assessments:reviewFlow.archiveAction")}
                  title={t("assessments:reviewFlow.archiveAction")}
                  className="rounded-lg p-2 text-slate-500 hover:bg-amber-50 hover:text-amber-800"
                >
                  <Archive size={16} />
                </button>
              )}
            {(lookups.live || isMutableCatalogDraft(record)) && (
              <button
                type="button"
                onClick={onDelete}
                aria-label={t(
                  lookups.live
                    ? "common:actions.delete"
                    : "assessments:catalog.actions.deleteDraft",
                )}
                title={t(
                  lookups.live
                    ? "common:actions.delete"
                    : "assessments:catalog.actions.deleteDraft",
                )}
                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>
        <div data-catalog-card-content className="col-start-2 mt-1.5 min-w-0">
          <button
            type="button"
            data-catalog-card-title
            className="w-full break-words text-left text-sm font-semibold leading-6 text-slate-900 hover:text-sky-800 hover:underline"
            onClick={() => onPreview(match?.questionId)}
          >
            {title.trim() ||
              t(
                isSet
                  ? "assessments:catalog.table.untitledPassage"
                  : "assessments:catalog.table.emptyPrompt",
              )}
          </button>
          {blocker && (
            <p className="mt-1 text-xs leading-5 text-amber-800">
              {t("assessments:authoring.reviewBlockedItem", {
                reason: blockerReason,
              })}
            </p>
          )}
          {previewQuestion && (
            <div className="mt-3 space-y-2">
              {isSet && (
                <p className="text-sm leading-6 text-slate-800 [overflow-wrap:anywhere]">
                  <span className="mr-1.5 font-semibold text-sky-800">
                    {t("assessments:catalog.editor.questionNumber", {
                      number: previewQuestionNumber,
                    })}
                    :
                  </span>
                  {previewQuestion.prompt.trim() ||
                    t("assessments:catalog.table.emptyPrompt")}
                </p>
              )}
              {previewQuestion.options.length ? (
                <ul
                  aria-label={t("assessments:directory.answerOptions")}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                >
                  {[...previewQuestion.options]
                    .sort((a, b) => a.displayOrder - b.displayOrder)
                    .map((option) => (
                      <li
                        key={option.optionKey}
                        data-catalog-answer
                        data-correct={option.isCorrect}
                        style={{ wordBreak: "break-word", overflowWrap: "anywhere" }}
                        className={`flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-xs leading-5 ${option.isCorrect ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-slate-200 bg-slate-50/60 text-slate-700"}`}
                      >
                        <span className="shrink-0 font-semibold">
                          {option.optionKey}.
                        </span>
                        <span
                          style={{ wordBreak: "break-word", overflowWrap: "anywhere" }}
                          className="min-w-0 flex-1 whitespace-pre-wrap"
                        >
                          {option.content ||
                            t("assessments:directory.emptyAnswer")}
                        </span>
                        {option.isCorrect && (
                          <>
                            <Check
                              size={15}
                              aria-hidden="true"
                              className="mt-0.5 shrink-0 text-emerald-700"
                            />
                            <span className="sr-only">
                              {t("assessments:directory.correctAnswer")}
                            </span>
                          </>
                        )}
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  {t("assessments:directory.noAnswerOptions")}
                </p>
              )}
            </div>
          )}
          {isSet && (
            <button
              type="button"
              onClick={() => onPreview()}
              className="mt-2 text-xs font-semibold text-sky-700 hover:underline"
            >
              {t("assessments:directory.viewSetQuestions", {
                count: entry.set.questions.length,
              })}
            </button>
          )}
          {match?.matched && match.excerpt && (
            <div className="mt-2 rounded-lg bg-sky-50/70 px-2.5 py-2 text-xs leading-5 text-slate-700">
              <span className="font-semibold text-sky-900">
                {match.questionNumber
                  ? t("assessments:directory.matchQuestion", {
                      number: match.questionNumber,
                    })
                  : t(`assessments:directory.matchField.${match.field}`)}
                :{" "}
              </span>
              <span className="break-words">
                {match.field === "code" ? code : match.excerpt}
              </span>
              {isSet && match.questionId != null && (
                <button
                  type="button"
                  onClick={() => onEdit(match.questionId)}
                  className="ml-2 font-semibold text-sky-800 underline"
                >
                  {t("assessments:directory.openMatchedQuestion", {
                    number: match.questionNumber,
                  })}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
