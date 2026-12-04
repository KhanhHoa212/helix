import { isMutableCatalogDraft } from "../review/catalogReviewModel";
import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { toast } from "@/shared/utils/toast";
import {
  catalogEntryCode,
  catalogEntryRecord,
} from "../directory/catalogDirectoryModel";
import type { CatalogEntryDto } from "../types/catalog";
import { StimulusAndQuestionViewer } from "./StimulusAndQuestionViewer";
import { CatalogQuestionNavigator } from "./CatalogQuestionNavigator";

export function CatalogEntryPreview({
  entry,
  initialQuestionId,
  onClose,
  onEdit,
  onUpdateDetailLabel,
  onResolveStudentReports,
}: {
  entry: CatalogEntryDto;
  initialQuestionId?: number;
  onClose: () => void;
  onEdit: (questionId?: number) => void;
  onUpdateDetailLabel?: (
    questionId: number,
    detailLabel: string | null,
  ) => Promise<void>;
  onResolveStudentReports?: (questionVersionId: number) => Promise<void>;
}) {
  const { t } = useTranslation();
  const questions =
    entry.entryKind === "questionSet" ? entry.set.questions : [entry.item];
  const [activeId, setActiveId] = useState(
    questions.find((q) => q.id === initialQuestionId)?.id ?? questions[0]?.id,
  );
  const [resolving, setResolving] = useState(false);
  const record = catalogEntryRecord(entry);
  const active = questions.find((q) => q.id === activeId) ?? questions[0];
  const reports = active?.studentReports ?? [];
  const resolve = async () => {
    if (!active || !onResolveStudentReports) return;
    setResolving(true);
    try {
      await onResolveStudentReports(active.id);
    } catch (error) {
      toast.error(getErrorMessage(normalizeApiError(error)));
    } finally {
      setResolving(false);
    }
  };
  return (
    <Modal
      open
      title={t(
        entry.entryKind === "questionSet"
          ? "assessments:directory.setDetails"
          : "assessments:directory.questionDetails",
      )}
      onClose={onClose}
      size="lg"
      dialogClassName="w-[min(1100px,100%)]"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common:actions.close")}
          </Button>
          <Button type="button" onClick={() => onEdit(activeId)}>
            {t(
              isMutableCatalogDraft(record)
                ? "common:actions.edit"
                : "assessments:reviewFlow.newDraft",
            )}
          </Button>
        </>
      }
    >
      <div className="assessments-stage-enter min-w-0 space-y-4">
        <dl className="grid grid-cols-1 gap-3 rounded-2xl border border-line bg-surface-muted/70 px-4 py-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-ink-subtle">
              {t(
                entry.entryKind === "questionSet"
                  ? "assessments:directory.setCode"
                  : "assessments:directory.questionCode",
              )}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums text-ink">
              {catalogEntryCode(entry)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-subtle">
              {t("assessments:directory.versionLabel")}
            </dt>
            <dd className="mt-1 font-semibold tabular-nums text-ink">
              {t("assessments:directory.versionNumber", {
                version: record.versionNumber,
              })}
            </dd>
          </div>
          {active?.selfStudyGenerated && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-ink-subtle">
                {t("assessments:catalog.filters.filterOriginLabel")}
              </dt>
              <dd className="mt-1 font-semibold text-ink">
                {t("assessments:catalog.studentReports.systemMade")}
              </dd>
            </div>
          )}
        </dl>
        {reports.length > 0 && (
          <section
            data-student-reports
            aria-labelledby="catalog-student-reports"
            className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/60 px-4 py-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3
                  id="catalog-student-reports"
                  className="text-sm font-bold text-rose-900"
                >
                  {t("assessments:catalog.studentReports.title")} ·{" "}
                  {reports.length}
                </h3>
                <p className="text-xs text-rose-900/80">
                  {t("assessments:catalog.studentReports.hint")}
                </p>
              </div>
              {onResolveStudentReports && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  isLoading={resolving}
                  onClick={() => void resolve()}
                >
                  {t("assessments:catalog.studentReports.resolve")}
                </Button>
              )}
            </div>
            <ul className="space-y-2">
              {reports.map((report) => (
                <li
                  key={report.id}
                  className="rounded-xl border border-rose-100 bg-surface px-3 py-2 text-sm"
                >
                  <p className="font-semibold text-ink">
                    {t(`selfStudy:report.reasons.${report.reason}`)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-ink-muted [overflow-wrap:anywhere]">
                    {report.note ||
                      t("assessments:catalog.studentReports.noNote")}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {entry.entryKind === "questionSet" && (
          <div className="rounded-2xl border border-line bg-surface p-2.5 shadow-2xs">
            <CatalogQuestionNavigator
              questions={questions.map((q, i) => ({
                key: String(q.id),
                number: i + 1,
                prompt: q.prompt,
                cefr: q.targetCefr,
                issueCount: q.linterIssues.filter(
                  (issue) => issue.severity === "blocker",
                ).length,
              }))}
              activeKey={String(activeId)}
              onSelect={(key) => setActiveId(Number(key))}
            />
          </div>
        )}
        <StimulusAndQuestionViewer
          key={activeId ?? entry.id}
          entry={entry}
          bankType={record.bankType}
          focusedQuestionId={activeId}
          onUpdateDetailLabel={onUpdateDetailLabel}
        />
      </div>
    </Modal>
  );
}
