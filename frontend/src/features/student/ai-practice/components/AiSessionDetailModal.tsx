import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, X } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { getScenarioPersona } from "../data/scenarios";
import { findScenario, isFreeChat, scenarioDisplayTitle } from "../data/freeChat";
import { useAiSpeech } from "../hooks/useAiSpeech";
import { FixItView } from "./FixItView";
import { AiSessionReportBody, ReportTranscript } from "./AiSessionReportView";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiSessionDetailModalProps {
  sessionId: number | null;
  open: boolean;
  onClose: () => void;
  onPracticeMistakes: (sessionId: number) => void;
}

/**
 * A past call's report, in a large dialog. The content is the same report shown right after a
 * call (`AiSessionReportBody`); only the frame around it differs.
 */
export function AiSessionDetailModal({
  sessionId,
  open,
  onClose,
  onPracticeMistakes,
}: AiSessionDetailModalProps) {
  const { t, i18n } = useTranslation();
  const [isFixItOpen, setIsFixItOpen] = useState(false);
  const { speak, stop } = useAiSpeech();

  // A closed dialog stays mounted: a line it was reading must not go on behind it.
  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);

  const {
    data: session,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["ai-practice", "session-detail", sessionId],
    queryFn: () => aiPracticeApi.getSessionDetail(sessionId!),
    enabled: Boolean(sessionId && open),
  });

  // "Fix it" works from an old call too: its items come from the mistakes saved in the student's
  // memory, which keep their ids after the call.
  const { data: fixItItems = [] } = useQuery({
    queryKey: ["ai-practice", "fix-it", sessionId],
    queryFn: () => aiPracticeApi.getFixItItems(sessionId!),
    enabled: Boolean(sessionId && open && session?.summary),
  });

  if (!open || !sessionId) return null;

  const preset = findScenario(session?.scenarioId);
  const persona = getScenarioPersona(
    preset ?? (session ? { aiRole: session.aiRole } : null),
  );
  const title = session
    ? scenarioDisplayTitle(session.scenarioId, session.scenarioTitle, i18n.language.startsWith("vi")) || "Speaking call"
    : "Speaking call";
  const dateLabel = session?.createdAt
    ? new Date(session.createdAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : undefined;
  const speakHere = (text: string) =>
    speak(text, {
      cefrLevel: session?.cefrLevel,
      voiceName: preset?.voiceName,
    });

  const handleClose = () => {
    setIsFixItOpen(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={title}
      hideHeader
      onClose={handleClose}
      dialogClassName="w-[min(1180px,100%)] max-h-[calc(100dvh-24px)] rounded-2xl sm:max-h-[calc(100dvh-48px)]"
      contentClassName="p-0 bg-canvas"
    >
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-10 flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <p className="truncate text-[15px] font-semibold text-ink">
            {isFixItOpen
              ? `Fix it · ${title}`
              : t("studentHome:report.callReport", "Call report")}
          </p>
          <div className="flex items-center gap-2">
            {isFixItOpen && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsFixItOpen(false)}
              >
                {t("studentHome:report.backToReport", "Back to report")}
              </Button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close report"
              className="grid size-10 cursor-pointer place-items-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
        </header>

        {isLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-center">
            <DolphinSpinner size={30} className="text-brand-600" />
            <p className="text-sm text-ink-muted">
              {t("studentHome:report.loadingReport", "Loading your report…")}
            </p>
          </div>
        ) : error || !session ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-24 text-center">
            <AlertCircle size={30} className="text-rose-600" aria-hidden />
            <p className="text-base font-semibold text-ink">
              {t(
                "studentHome:report.loadReportError",
                "Could not load this report",
              )}
            </p>
            <p className="text-sm text-ink-muted">
              {t(
                "studentHome:report.loadReportErrorDesc",
                "It may have been removed, or you may not have access to it.",
              )}
            </p>
          </div>
        ) : isFixItOpen ? (
          <div className="relative h-[calc(100dvh-8rem)] min-h-96">
            <FixItView
              items={fixItItems}
              onSpeak={speakHere}
              onClose={() => setIsFixItOpen(false)}
            />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[1180px] flex-1 space-y-5 p-4 pb-8 sm:p-6">
            {session.summary ? (
              <AiSessionReportBody
                summary={session.summary}
                turns={session.turns}
                persona={persona}
                title={title}
                level={session.cefrLevel}
                isFreeChat={isFreeChat(session.scenarioId)}
                dateLabel={dateLabel}
                onSpeak={speakHere}
                fixItCount={fixItItems.length}
                onStartFixIt={() => setIsFixItOpen(true)}
                onPracticeMistakes={() => {
                  handleClose();
                  onPracticeMistakes(sessionId);
                }}
              />
            ) : (
              <>
                <section className="space-y-1.5 rounded-2xl border border-dashed border-line-dark bg-white p-6 text-center">
                  <p className="text-base font-semibold text-ink">
                    {t(
                      "studentHome:report.noReportTitle",
                      "This call has no report",
                    )}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {t(
                      "studentHome:report.noReportDesc",
                      "It was closed before it finished, so there are no scores. You can still read what was said.",
                    )}
                  </p>
                </section>
                <ReportTranscript
                  turns={session.turns}
                  persona={persona}
                  onSpeak={speakHere}
                />
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
