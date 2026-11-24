import { isMutableCatalogDraft } from "../review/catalogReviewModel";
import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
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
}: {
  entry: CatalogEntryDto;
  initialQuestionId?: number;
  onClose: () => void;
  onEdit: (questionId?: number) => void;
  onUpdateDetailLabel?: (
    questionId: number,
    detailLabel: string | null,
  ) => Promise<void>;
}) {
  const { t } = useTranslation();
  const questions =
    entry.entryKind === "questionSet" ? entry.set.questions : [entry.item];
  const [activeId, setActiveId] = useState(
    questions.find((q) => q.id === initialQuestionId)?.id ?? questions[0]?.id,
  );
  const record = catalogEntryRecord(entry);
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
        </dl>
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
