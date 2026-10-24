import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Info,
  Sparkles,
  X,
} from "lucide-react";
import type { StudentAiContextSummary } from "../types";

interface AiContextPopoverProps {
  context: StudentAiContextSummary | null;
  isOpen: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLButtonElement | null>;
}

export function AiContextPopover({
  context,
  isOpen,
  onClose,
  anchorRef,
}: AiContextPopoverProps) {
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
      aria-label="Personalized AI Context"
      className="absolute right-4 top-14 mt-2 w-[calc(100vw-32px)] sm:w-[340px] rounded-xl border border-line bg-white p-4 shadow-md z-40 transition-all duration-150"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-line">
        <div className="flex items-center gap-1.5">
          <Info size={16} className="text-brand-800" />
          <h4 className="text-xs font-bold text-brand-950 uppercase tracking-wide">
            Your AI Context
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid h-6 w-6 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer"
          aria-label="Close AI Context"
        >
          <X size={14} />
        </button>
      </div>

      <div className="space-y-3 pt-3 text-xs">
        {context ? (
          <>
            {/* Current Level */}
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">Level:</span>
              <span className="rounded-md border border-brand-100 bg-brand-50 px-2 py-0.5 font-bold text-brand-900">
                {context.effectiveCefrLevel} · {context.effectiveCourseLevel}
              </span>
            </div>

            {/* Priority Skill */}
            {context.weakestSkill && (
              <div className="rounded-lg border border-brand-100 bg-brand-50/50 p-2.5">
                <div className="flex items-center gap-1.5 font-bold text-brand-900">
                  <AlertTriangle size={13} className="text-accent-600" />
                  <span>
                    Priority: {context.weakestSkill.name} (
                    {context.weakestSkill.percent}%)
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  AI adjusts speaking pace and sentence patterns to help you
                  practice this skill.
                </p>
              </div>
            )}

            {/* Learning Goals */}
            {displayGoals.length > 0 && (
              <div className="space-y-1">
                <span className="flex items-center gap-1 font-semibold text-ink-muted text-[11px]">
                  <Compass size={12} className="text-brand-700" />
                  Learning Goals:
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
                  <Sparkles size={11} className="text-accent-600" />
                  Tracked Weaknesses:
                </span>
                <ul className="space-y-1 text-[11px] text-ink-muted">
                  {displayWeaknesses.map((item, idx) => (
                    <li key={idx} className="line-clamp-1">
                      • {item}
                    </li>
                  ))}
                  {remainingWeaknessesCount > 0 && (
                    <li className="text-[10px] text-ink-subtle">
                      +{remainingWeaknessesCount} more areas to note
                    </li>
                  )}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="leading-relaxed text-ink-muted">
            Personalization is not available yet. Complete your learning profile
            or a placement test so AI can adapt to your level.
          </p>
        )}

        {/* Link to view Learning Profile */}
        <div className="border-t border-line pt-2.5 text-center">
          <Link
            to="/student/learning-profile"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:text-brand-900 hover:underline"
          >
            <span>View Learning Profile</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}
