import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Modal, Button, Badge } from "@/components/ui";
import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import type {
  FeedbackVersion,
  QuestionExplanationContent,
} from "@/features/exercises/types";
import { History, Calendar, User } from "lucide-react";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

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
        ? "Failed to load version history."
        : null;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <History size={18} className="text-brand-600" />
          <span>Version History — Question {questionId}</span>
        </div>
      }
    >
      <div className="space-y-4 max-h-[60vh] overflow-y-auto p-1">
        {loading ? (
          <div className="flex items-center justify-center p-8 text-ink-muted">
            <DolphinSpinner size={24} className="text-brand-600 mr-2" />
            <span>Loading history...</span>
          </div>
        ) : errorMessage ? (
          <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {errorMessage}
          </p>
        ) : versions.length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-muted">
            No previous versions recorded.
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

              return (
                <div
                  key={ver.versionNumber}
                  className="rounded-xl border border-line bg-surface p-4 text-sm space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">
                        v{ver.versionNumber}
                      </span>
                      <Badge
                        tone={
                          ver.changeType === "Approved"
                            ? "success"
                            : ver.changeType === "Rejected"
                              ? "danger"
                              : ver.changeType === "NeedsReview"
                                ? "warning"
                                : "info"
                        }
                      >
                        {ver.changeType}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Calendar size={13} />
                      <span>{new Date(ver.createdAt).toLocaleString()}</span>
                    </div>
                  </div>

                  {ver.changedByName && (
                    <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <User size={13} />
                      <span>By: {ver.changedByName}</span>
                    </div>
                  )}

                  {ver.changeNote && (
                    <p className="text-xs italic text-ink-muted">
                      Note: {ver.changeNote}
                    </p>
                  )}

                  {isUnchangedContent && prevVersion ? (
                    <p className="rounded-lg border border-line/70 bg-surface-muted/60 px-3 py-2 text-xs text-ink-muted">
                      Status changed to <strong>{ver.changeType}</strong> — content unchanged from v{prevVersion.versionNumber}.
                    </p>
                  ) : parsed ? (
                    <div className="mt-2 rounded-lg bg-surface-muted p-3 text-xs space-y-2">
                      <p className="text-ink leading-relaxed">
                        <strong className="font-semibold">Explanation: </strong>
                        {parsed.explanation}
                      </p>
                      {wrongEntries.length > 0 && (
                        <ul className="space-y-1 border-t border-line/60 pt-2 text-ink-muted">
                          {wrongEntries.map(([optKey, optExp]) => (
                            <li key={optKey}>
                              <strong className="font-semibold text-ink">
                                Option {optKey}:{" "}
                              </strong>
                              <span>{optExp}</span>
                            </li>
                          ))}
                        </ul>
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
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
