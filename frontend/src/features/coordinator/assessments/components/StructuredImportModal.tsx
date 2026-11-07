import { useMemo, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import type {
  CatalogBankType,
  CatalogQuestionDraftPayload,
} from "../types/catalog";

export interface StructuredImportModalProps {
  open: boolean;
  bankType: CatalogBankType;
  isImporting?: boolean;
  onClose: () => void;
  onImport: (
    fileName: string,
    rows: CatalogQuestionDraftPayload[],
    commitMode: "saveDrafts" | "fastApprove",
  ) => void | Promise<void>;
}

function createSampleStructuredRows(
  bankType: CatalogBankType,
): CatalogQuestionDraftPayload[] {
  return [
    {
      bankType,
      skillAreaId: 1,
      skillCode: "Grammar",
      groupKey: "GRM-MODAL",
      type: "SingleChoice",
      prompt:
        "Students ___ wear their Hope School ID badge when borrowing laptops from the IT Helpdesk.",
      maxPoints: 1,
      targetCefr: "A2",
      primaryObjectiveId: 103,
      secondaryObjectiveIds: [],
      topicIds: [1],
      options: [
        { optionKey: "A", content: "must", displayOrder: 1, isCorrect: true },
        { optionKey: "B", content: "might", displayOrder: 2, isCorrect: false },
        { optionKey: "C", content: "would", displayOrder: 3, isCorrect: false },
        { optionKey: "D", content: "could", displayOrder: 4, isCorrect: false },
      ],
      explanation: {
        rationale:
          "'Must' expresses a mandatory school rule when borrowing equipment.",
        evidenceQuote: "wear their Hope School ID badge when borrowing laptops",
      },
      originKind: "Import",
    },
    {
      bankType,
      skillAreaId: 2,
      skillCode: "Vocabulary",
      groupKey: "TOP-WORK",
      type: "SingleChoice",
      prompt:
        "All summer internship ___ should attach a short cover letter explaining their career goals.",
      maxPoints: 1,
      targetCefr: "B2",
      primaryObjectiveId: 203,
      secondaryObjectiveIds: [],
      topicIds: [5],
      options: [
        {
          optionKey: "A",
          content: "applicants",
          displayOrder: 1,
          isCorrect: true,
        },
        {
          optionKey: "B",
          content: "appliances",
          displayOrder: 2,
          isCorrect: false,
        },
        {
          optionKey: "C",
          content: "applications",
          displayOrder: 3,
          isCorrect: false,
        },
        {
          optionKey: "D",
          content: "appointments",
          displayOrder: 4,
          isCorrect: false,
        },
      ],
      explanation: {
        rationale:
          "People who apply for an internship and attach a cover letter are 'applicants'.",
        evidenceQuote:
          "attach a short cover letter explaining their career goals",
      },
      originKind: "Import",
    },
  ];
}

const SAMPLE_FILE_NAME = "HELIX_Sample_Questions.json";

export function StructuredImportModal({
  open,
  bankType,
  isImporting = false,
  onClose,
  onImport,
}: StructuredImportModalProps) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const locked = useRef(false);
  const busy = pending || isImporting;
  const rows = useMemo(
    () => (loaded ? createSampleStructuredRows(bankType) : []),
    [loaded, bankType],
  );
  async function importRows(mode: "saveDrafts" | "fastApprove") {
    if (locked.current || busy || !rows.length) return;
    locked.current = true;
    setPending(true);
    setError(false);
    try {
      await onImport(SAMPLE_FILE_NAME, rows, mode);
    } catch {
      setError(true);
    } finally {
      locked.current = false;
      setPending(false);
    }
  }
  return (
    <Modal
      open={open}
      title={t("assessments:catalog.structuredImport.modalTitle")}
      description={t("assessments:catalog.structuredImport.modalSubtitle")}
      onClose={busy ? undefined : onClose}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !rows.length}
            onClick={() => void importRows("saveDrafts")}
          >
            {t("assessments:catalog.structuredImport.saveImportDraftsBtn", {
              count: rows.length,
            })}
          </Button>
          <Button
            size="sm"
            disabled={busy || !rows.length}
            onClick={() => void importRows("fastApprove")}
          >
            <ShieldCheck size={16} />
            {t("assessments:catalog.structuredImport.fastApproveImportBtn", {
              count: rows.length,
            })}
          </Button>
        </>
      }
    >
      <div className="space-y-5 text-sm">
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
            {t("assessments:authoring.saveError")}
          </p>
        )}
        <p className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 leading-6 text-indigo-900">
          {t("assessments:catalog.structuredImport.sampleHelp")}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 p-4">
          <div className="flex min-w-0 items-center gap-2 text-slate-800">
            <FileSpreadsheet size={20} className="shrink-0 text-emerald-700" />
            <span className="break-all font-semibold">{SAMPLE_FILE_NAME}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || loaded}
            onClick={() => setLoaded(true)}
          >
            {t(
              loaded
                ? "assessments:catalog.structuredImport.sampleLoaded"
                : "assessments:catalog.structuredImport.loadSampleBatchBtn",
            )}
          </Button>
        </div>
        {loaded && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 font-semibold text-slate-800">
              <CheckCircle2 size={16} className="text-emerald-700" />
              {t("assessments:catalog.structuredImport.previewRowsTitle", {
                count: rows.length,
              })}
            </p>
            {rows.map((row, index) => (
              <div
                key={index}
                className="space-y-2 rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-sky-50 px-2 py-1 font-semibold text-sky-800">
                    {t(`assessments:catalog.skillName.${row.skillCode}`)}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-1 text-slate-700">
                    {row.targetCefr}
                  </span>
                </div>
                <p className="font-semibold leading-6 text-slate-900">
                  {row.prompt}
                </p>
                <p className="text-sm leading-6 text-emerald-800">
                  {row.explanation.rationale}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
