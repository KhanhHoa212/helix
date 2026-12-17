import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Info,
  Target,
  X,
} from "lucide-react";
import type { StudentAiContextSummary } from "../types";

interface AiContextPopoverProps {
  context: StudentAiContextSummary | null;
  error?: boolean;
  onRetry?: () => void;
  isOpen: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLButtonElement | null>;
}

export function AiContextPopover({
  context,
  error,
  onRetry,
  isOpen,
  onClose,
  anchorRef,
}: AiContextPopoverProps) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);

  // Esc key & click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        anchorRef?.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target as Node) &&
        anchorRef?.current &&
        !anchorRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose, anchorRef]);

  if (!isOpen) return null;

  const displayGoals = context?.learningGoals.slice(0, 2) ?? [];
  const displayWeaknesses = context?.activeWeaknesses.slice(0, 2) ?? [];
  const remainingWeaknessesCount =
    (context?.activeWeaknesses.length ?? 0) - displayWeaknesses.length;

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label={t("studentHome:aiContext.regionLabel")}
      className="absolute right-4 top-14 mt-2 w-[calc(100vw-32px)] sm:w-[340px] rounded-xl border border-line bg-white p-4 shadow-md z-40 transition-all duration-150"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-line">
        <div className="flex items-center gap-1.5">
          <Info size={16} className="text-brand-800" />
          <h4 className="text-xs font-bold text-brand-950 uppercase tracking-wide">
            {t("studentHome:aiContext.title")}
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid h-6 w-6 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer"
          aria-label={t("studentHome:aiContext.close")}
        >
          <X size={14} />
        </button>
      </div>

      <div className="space-y-3 pt-3 text-xs">
        {error ? (
          <div role="alert" className="space-y-2 text-ink">
            <p>{t("studentHome:hub.contextErrorTitle")}</p>
            <button type="button" onClick={onRetry} className="font-semibold underline">
              {t("common:actions.retry")}
            </button>
          </div>
        ) : context ? (
          <>
            {/* Current Level */}
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">
                {t("studentHome:aiContext.levelLabel")}
              </span>
              <span className="rounded-md border border-brand-100 bg-brand-50 px-2 py-0.5 font-bold text-brand-900">
                {context.placementLevel ??
                  t("studentHome:hub.levelNotMeasured")}
              </span>
            </div>

            {/* Priority Skill */}
            {context.weakestSkill && (
              <div className="rounded-lg border border-brand-100 bg-brand-50/50 p-2.5">
                <div className="flex items-center gap-1.5 font-bold text-brand-900">
                  <AlertTriangle size={13} className="text-accent-600" />
                  <span>
                    {t("studentHome:aiContext.priority", {
                      skill: context.weakestSkill.name,
                      percent: context.weakestSkill.percent,
                    })}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  {t("studentHome:aiContext.adaptBody")}
                </p>
              </div>
            )}

            {/* Learning Goals */}
            {displayGoals.length > 0 && (
              <div className="space-y-1">
                <span className="flex items-center gap-1 font-semibold text-ink-muted text-[11px]">
                  <Compass size={12} className="text-brand-700" />
                  {t("studentHome:aiContext.learningGoals")}
                </span>
                <div className="flex flex-wrap gap-1">
                  {displayGoals.map((goal, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-line bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-brand-950"
                    >
                      {goal}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Tracked Weaknesses */}
            {displayWeaknesses.length > 0 && (
              <div className="space-y-1 border-t border-line pt-2.5">
                <span className="flex items-center gap-1 font-semibold text-ink-subtle text-[10px] uppercase tracking-wider">
                  <Target size={11} className="text-accent-600" />
                  {t("studentHome:aiContext.trackedWeaknesses")}
                </span>
                <ul className="space-y-1 text-[11px] text-ink-muted">
                  {displayWeaknesses.map((item, idx) => (
                    <li key={idx} className="line-clamp-1">
                      • {item}
                    </li>
                  ))}
                  {remainingWeaknessesCount > 0 && (
                    <li className="text-[10px] text-ink-subtle">
                      {t("studentHome:aiContext.moreAreas", {
                        count: remainingWeaknessesCount,
                      })}
                    </li>
                  )}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="leading-relaxed text-ink-muted">
            {t("common:states.loading")}
          </p>
        )}

        {/* Link to view Learning Profile */}
        <div className="border-t border-line pt-2.5 text-center">
          <Link
            to="/student/proficiency"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:text-brand-900 hover:underline"
          >
            <span>{t("studentHome:aiContext.viewProfile")}</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}
