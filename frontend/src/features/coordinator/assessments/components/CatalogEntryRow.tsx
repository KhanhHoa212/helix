import {
  catalogApprovalStatus,
  isCatalogDraft,
  isMutableCatalogDraft,
} from "../review/catalogReviewModel";
import { Archive, Check, Edit3, Eye, ShieldCheck, Trash2 } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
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
  const approved = catalogApprovalStatus(record.reviewStatus) === "Approved";
  const members = isSet ? entry.set.questions : [entry.item];
  const systemMade = members.some((q) => q.selfStudyGenerated);
  const reportCount = members.reduce(
    (sum, q) => sum + (q.studentReports?.length ?? 0),
    0,
  );

  return (
    <article
      data-catalog-entry={entry.id}
      tabIndex={-1}
      aria-label={t("assessments:directory.recordIdentity", {
        code,
        version: record.versionNumber,
      })}
      className={cn(
        "min-w-0 rounded-2xl border bg-surface p-4 transition-all duration-150",
        highlighted
          ? "border-brand-500 ring-1 ring-brand-200 shadow-sm"
          : selected
            ? "border-brand-400 bg-brand-50/20"
            : "border-line hover:border-brand-300/80 hover:shadow-2xs",
      )}
    >
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3">
        <input
          type="checkbox"
          checked={selected}
          disabled={record.reviewStatus === "Retired"}
          onChange={onSelect}
          aria-label={t("assessments:directory.selectEntry", { code })}
          className="mt-1 h-4 w-4 shrink-0 rounded border-line-dark accent-brand-600"
        />
        <div
          data-catalog-card-header
          className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
            <span
              data-catalog-classification
              className="inline-flex min-w-0 flex-wrap items-center gap-1.5 [overflow-wrap:anywhere]"
            >
              <SkillBadge skill={record.skillCode} />
              {isSet && detailLabels.length > 0 && (
                <span className="inline-flex items-center rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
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
                    className="inline-flex items-center rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-muted"
                  >
                    {detailLabels.join(" · ")}
                  </span>
                ) : null)}
            </span>
            {isSet && (
              <span className="rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-muted">
                {t("assessments:directory.setQuestionCount", {
                  count: entry.set.questions.length,
                })}
              </span>
            )}
            {level && (
              <span className="rounded-full border border-brand-200/80 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-800">
                {level}
              </span>
            )}
            {levels.length > 1 && (
              <span className="rounded-full border border-brand-200/70 bg-brand-50/70 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                {t("assessments:authoring.mixedLevels")}
              </span>
            )}
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                record.reviewStatus === "Retired"
                  ? "border-line bg-surface-muted text-ink-subtle"
                  : approved
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800",
              )}
            >
              {t(
                record.reviewStatus === "Retired"
                  ? "assessments:reviewFlow.archived"
                  : approved
                    ? "assessments:catalog.reviewStatus.Approved"
                    : "assessments:catalog.reviewStatus.Draft",
              )}
            </span>
            {systemMade && (
              <span
                data-system-made
                className="rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted"
              >
                {t("assessments:catalog.studentReports.systemMade")}
              </span>
            )}
            {reportCount > 0 && (
              <span
                data-student-report-count
                className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800"
              >
                {t("assessments:catalog.studentReports.count", {
                  count: reportCount,
                })}
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onPreview(match?.questionId)}
              aria-label={t("assessments:directory.previewEntry", { code })}
              title={t("assessments:directory.quickPreview")}
              className="rounded-lg p-2 text-ink-subtle transition-colors duration-150 hover:bg-brand-50 hover:text-brand-700"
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
              className="rounded-lg p-2 text-ink-subtle transition-colors duration-150 hover:bg-brand-50 hover:text-brand-700"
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
                className="rounded-lg p-2 text-emerald-700 transition-colors duration-150 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-300"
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
                  className="rounded-lg p-2 text-ink-subtle transition-colors duration-150 hover:bg-amber-50 hover:text-amber-800"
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
                className="rounded-lg p-2 text-ink-subtle transition-colors duration-150 hover:bg-rose-500/10 hover:text-rose-700"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>
        <div data-catalog-card-content className="col-start-2 mt-2 min-w-0">
          <button
            type="button"
            data-catalog-card-title
            className="w-full break-words text-left text-sm font-semibold leading-6 text-ink transition-colors hover:text-brand-700"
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
            <p className="mt-1.5 inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs leading-5 text-amber-800">
              {t("assessments:authoring.reviewBlockedItem", {
                reason: blockerReason,
              })}
            </p>
          )}
          {previewQuestion && (
            <div className="mt-3 space-y-2">
              {isSet && (
                <p className="text-sm leading-6 text-ink [overflow-wrap:anywhere]">
                  <span className="mr-1.5 font-semibold text-brand-700">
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
                        style={{
                          wordBreak: "break-word",
                          overflowWrap: "anywhere",
                        }}
                        className={cn(
                          "flex min-w-0 items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5 transition-colors",
                          option.isCorrect
                            ? "border-emerald-200/90 bg-emerald-50/70 text-emerald-950"
                            : "border-line bg-surface-muted/60 text-ink-muted",
                        )}
                      >
                        <span
                          className={cn(
                            "shrink-0 font-bold",
                            option.isCorrect
                              ? "text-emerald-800"
                              : "text-ink-subtle",
                          )}
                        >
                          {option.optionKey}.
                        </span>
                        <span
                          style={{
                            wordBreak: "break-word",
                            overflowWrap: "anywhere",
                          }}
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
                <p className="text-xs text-ink-subtle">
                  {t("assessments:directory.noAnswerOptions")}
                </p>
              )}
            </div>
          )}
          {isSet && (
            <button
              type="button"
              onClick={() => onPreview()}
              className="mt-2.5 text-xs font-semibold text-brand-700 transition-colors hover:text-brand-800 hover:underline"
            >
              {t("assessments:directory.viewSetQuestions", {
                count: entry.set.questions.length,
              })}
            </button>
          )}
          {match?.matched && match.excerpt && (
            <div className="mt-2.5 rounded-xl border border-brand-100 bg-brand-50/60 px-3 py-2 text-xs leading-5 text-ink-muted">
              <span className="font-semibold text-brand-900">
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
                  className="ml-2 font-semibold text-brand-700 underline hover:text-brand-800"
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
