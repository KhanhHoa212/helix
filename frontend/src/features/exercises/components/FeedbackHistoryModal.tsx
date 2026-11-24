import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Modal, Button, Badge } from "@/components/ui";
import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import type {
  FeedbackVersion,
  QuestionExplanationContent,
} from "@/features/exercises/types";
import { History, Calendar, User, Sparkles, CheckCircle2, XCircle } from "lucide-react";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { useTranslation, getLocale } from "@/shared/i18n";

interface FeedbackHistoryModalProps {
  assignmentId: number;
  questionId: string;
  isOpen: boolean;
  onClose: () => void;
}

function parseFeedbackContent(raw: string): QuestionExplanationContent | null {
  try {
    const parsed = JSON.parse(raw) as Partial<QuestionExplanationContent> | null;
    if (parsed && typeof parsed === "object" && typeof parsed.explanation === "string") {
      return parsed as QuestionExplanationContent;
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeComparableContent(raw: string): string {
  const parsed = parseFeedbackContent(raw);
  if (!parsed) return raw.trim();

  const wrongEntries = parsed.incorrectOptionExplanations
    ? Object.entries(parsed.incorrectOptionExplanations)
        .filter(([, value]) => Boolean(value?.trim()))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => [key, value.trim()])
    : [];

  return JSON.stringify({
    explanation: parsed.explanation.trim(),
    incorrectOptionExplanations: wrongEntries,
    relatedKnowledge: parsed.relatedKnowledge?.trim() ?? null,
    commonMisconceptions: parsed.commonMisconceptions?.trim() ?? null,
    scoringGuide: parsed.scoringGuide?.trim() ?? null,
  });
}

export const FeedbackHistoryModal: React.FC<FeedbackHistoryModalProps> = ({
  assignmentId,
  questionId,
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const {
    data: versions = [],
    isLoading: loading,
    error,
  } = useQuery<FeedbackVersion[]>({
    queryKey: ["feedback-history", assignmentId, questionId],
    queryFn: ({ signal }) =>
      aiFeedbackApi.getHistory(assignmentId, questionId, signal),
    enabled: isOpen,
  });

  const errorMessage =
    error instanceof Error
      ? error.message
      : error
        ? t("aiFeedback.loadError", { error: "Network error" })
        : null;

  const getStatusBadge = (changeType: FeedbackVersion["changeType"]) => {
    switch (changeType) {
      case "Approved":
        return {
          label: t("aiFeedback.versionApproved"),
          tone: "success" as const,
          borderColor: "border-l-emerald-500",
        };
      case "AiGenerated":
        return {
          label: t("aiFeedback.versionAiGenerated"),
          tone: "info" as const,
          borderColor: "border-l-brand-500",
        };
      case "NeedsReview":
        return {
          label: t("aiFeedback.versionNeedsReview"),
          tone: "warning" as const,
          borderColor: "border-l-amber-500",
        };
      case "Rejected":
        return {
          label: t("aiFeedback.versionRejected"),
          tone: "danger" as const,
          borderColor: "border-l-rose-500",
        };
      default:
        return {
          label: t("aiFeedback.versionManual"),
          tone: "neutral" as const,
          borderColor: "border-l-slate-400",
        };
    }
  };

  const renderActorInfo = (ver: FeedbackVersion) => {
    if (ver.changeType === "AiGenerated") {
      return (
        <div className="flex items-center gap-1.5 text-xs font-medium text-brand-700 bg-brand-50/70 border border-brand-200/60 rounded-md px-2 py-0.5">
          <Sparkles size={12} className="text-brand-600 shrink-0" />
          <span>
            {t("aiFeedback.actorAiGenerated", {
              name: ver.changedByName || t("common:roles.Mentor"),
            })}
          </span>
        </div>
      );
    }

    if (ver.changeType === "Approved") {
      return (
        <div className="flex items-center gap-1.5 text-xs text-emerald-800 bg-emerald-50/70 border border-emerald-200/60 rounded-md px-2 py-0.5">
          <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
          <span>
            {t("aiFeedback.actorApproved", {
              name: ver.changedByName || t("common:roles.Mentor"),
            })}
          </span>
        </div>
      );
    }

    if (ver.changeType === "Rejected") {
      return (
        <div className="flex items-center gap-1.5 text-xs text-rose-800 bg-rose-50/70 border border-rose-200/60 rounded-md px-2 py-0.5">
          <XCircle size={12} className="text-rose-600 shrink-0" />
          <span>
            {t("aiFeedback.actorRejected", {
              name: ver.changedByName || t("common:roles.Mentor"),
            })}
          </span>
        </div>
      );
    }

    if (ver.changedByName) {
      return (
        <div className="flex items-center gap-1.5 text-xs text-ink-muted">
          <User size={12} className="shrink-0" />
          <span>{t("aiFeedback.actorEdited", { name: ver.changedByName })}</span>
        </div>
      );
    }

    return null;
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <History size={18} className="text-brand-600" />
          <span>{t("aiFeedback.historyModalTitle", { id: questionId })}</span>
        </div>
      }
    >
      <div className="space-y-4 max-h-[65vh] overflow-y-auto p-1">
        {loading ? (
          <div className="flex items-center justify-center p-8 text-ink-muted">
            <DolphinSpinner size={24} className="text-brand-600 mr-2" />
            <span>{t("aiFeedback.loadingHistory")}</span>
          </div>
        ) : errorMessage ? (
          <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {errorMessage}
          </p>
        ) : versions.length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-muted">
            {t("aiFeedback.noHistory")}
          </p>
        ) : (
          <div className="space-y-3">
            {versions.map((ver, index) => {
              const prevVersion = index > 0 ? versions[index - 1] : null;
              const isUnchangedContent =
                prevVersion !== null &&
                normalizeComparableContent(ver.contentJson) ===
                  normalizeComparableContent(prevVersion.contentJson);
              const parsed = isUnchangedContent
                ? null
                : parseFeedbackContent(ver.contentJson);
              const wrongEntries = parsed?.incorrectOptionExplanations
                ? Object.entries(parsed.incorrectOptionExplanations).filter(
                    ([, exp]) => Boolean(exp?.trim()),
                  )
                : [];
              const statusMeta = getStatusBadge(ver.changeType);

              return (
                <div
                  key={ver.versionNumber}
                  className={`rounded-xl border border-line bg-surface p-4 text-sm space-y-2.5 border-l-4 ${statusMeta.borderColor}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">
                        v{ver.versionNumber}
                      </span>
                      <Badge tone={statusMeta.tone}>
                        {statusMeta.label}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Calendar size={13} />
                      <span>{new Date(ver.createdAt).toLocaleString(getLocale())}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {renderActorInfo(ver)}
                  </div>

                  {ver.changeNote && (
                    <p className="text-xs italic text-ink-muted">
                      {ver.changeNote === "Feedback approved by mentor"
                        ? t("aiFeedback.noteApproved")
                        : t("aiFeedback.note", { note: ver.changeNote })}
                    </p>
                  )}

                  {isUnchangedContent && prevVersion ? (
                    <p className="rounded-lg border border-line/70 bg-surface-muted/60 px-3 py-2 text-xs text-ink-muted">
                      {t("aiFeedback.statusChangedUnchanged", {
                        status: statusMeta.label,
                        version: prevVersion.versionNumber,
                      })}
                    </p>
                  ) : parsed ? (
                    <div className="mt-2 rounded-lg bg-surface-muted p-3 text-xs space-y-2 border border-line/50">
                      <p className="text-ink leading-relaxed">
                        <strong className="font-semibold text-emerald-800">
                          {t("aiFeedback.explanationTitle")}:{" "}
                        </strong>
                        {parsed.explanation}
                      </p>
                      {wrongEntries.length > 0 && (
                        <div className="space-y-1 border-t border-line/60 pt-2 text-ink-muted">
                          <span className="block text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-1">
                            {t("aiFeedback.wrongOptionsTitle")}
                          </span>
                          <ul className="space-y-1">
                            {wrongEntries.map(([optKey, optExp]) => (
                              <li key={optKey} className="flex items-start gap-1.5">
                                <span className="font-semibold text-ink shrink-0">
                                  {t("aiFeedback.optionLabel", { key: optKey })}:
                                </span>
                                <span>{optExp}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 rounded-lg bg-surface-muted p-2.5 font-mono text-xs text-ink-muted max-h-32 overflow-y-auto whitespace-pre-wrap">
                      {ver.contentJson}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-line">
          <Button variant="secondary" onClick={onClose}>
            {t("aiFeedback.close")}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
