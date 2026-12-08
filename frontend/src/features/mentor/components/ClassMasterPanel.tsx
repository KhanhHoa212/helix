import { useTranslation } from "@/shared/i18n";
import { mentorText } from "@/features/mentor/i18n";
import { Fragment, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, Check } from "lucide-react";
import type { Session, SessionStatus } from "@/features/sessions/types";
import type { PagedResponse } from "@/shared/types/api";
import { cn } from "@/shared/utils/cn";
import { sessionPhase } from "../utils/sessionWorkflow";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";

export type WorkspaceViewMode =
  | "assignments"
  | "session"
  | "materials"
  | "results"
  | "messages";

function formatShortDayMonth(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return dateStr;
}

function formatMonthYear(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function formatSlotStart(startTime?: string): string {
  if (!startTime) return "";
  return startTime.slice(0, 5);
}

export interface ClassMasterPanelProps {
  sessionsData?: PagedResponse<Session>;
  completedCount?: number;
  totalCount?: number;
  now: number;
  loadingSessions: boolean;
  isSessionsError?: boolean;
  onRetrySessions?: () => void;
  selectedSessionId: number | null;
  onSelectSession: (sessionId: number) => void;
  sessionStatusFilter: SessionStatus | "";
  onStatusFilterChange: (status: SessionStatus | "") => void;
  sessionPage: number;
  onSessionPageChange: (page: number) => void;
  isSlotsOpen?: boolean;
  onToggleSlots?: (open?: boolean) => void;
}

export function ClassMasterPanel({
  sessionsData,
  completedCount = 0,
  totalCount = 0,
  now,
  loadingSessions,
  isSessionsError = false,
  onRetrySessions,
  selectedSessionId,
  onSelectSession,
  sessionStatusFilter,
  onStatusFilterChange,
  sessionPage,
  onSessionPageChange,
  isSlotsOpen = true,
  onToggleSlots,
}: ClassMasterPanelProps) {
  useTranslation("mentor");
  const sessions = sessionsData?.items || [];
  const totalPages = sessionsData?.totalPages || 1;
  const panelRef = useRef<HTMLElement>(null);
  const isMobile = useMediaQuery("(max-width: 899px)");

  useEffect(() => {
    if (!isSlotsOpen || !isMobile) return;
    const previousFocus = document.activeElement;
    const panel = panelRef.current;
    panel?.querySelector<HTMLButtonElement>("button")?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onToggleSlots?.(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (
        previousFocus instanceof HTMLElement &&
        previousFocus !== document.body &&
        previousFocus.isConnected
      )
        previousFocus.focus();
      else
        document
          .querySelector<HTMLButtonElement>(
            'button[aria-controls="session-slots"]',
          )
          ?.focus();
    };
  }, [isSlotsOpen, isMobile, onToggleSlots]);

  if (!isSlotsOpen) return null;

  const progress = Math.round((completedCount / Math.max(1, totalCount)) * 100);

  const renderSlot = (session: Session, slotNumber?: number) => {
    const selected = selectedSessionId === session.id;
    const ended = sessionPhase(session, now) === "after";
    const slotLabel = slotNumber
      ? mentorText("slotNumberHash", { number: slotNumber })
      : formatShortDayMonth(session.sessionDate);

    return (
      <button
        key={session.id}
        data-session-id={session.id}
        type="button"
        aria-current={selected ? "true" : undefined}
        title={session.title || slotLabel}
        onClick={() => onSelectSession(session.id)}
        className={cn(
          "relative flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors",
          selected
            ? "border-line-dark bg-surface-muted/80 text-ink before:absolute before:bottom-2.5 before:left-1 before:top-2.5 before:w-1 before:rounded-full before:bg-brand-600"
            : "border-transparent text-ink-muted hover:bg-surface-hover/70 hover:text-ink",
        )}
      >
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
            ended
              ? "bg-emerald-600 text-white"
              : selected
                ? "border-2 border-ink bg-surface font-bold text-ink"
                : "border border-line-dark bg-surface text-ink-muted",
          )}
        >
          {ended ? (
            <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
          ) : (
            (slotNumber ?? "•")
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-sm leading-tight",
              selected ? "font-bold text-ink" : "font-semibold text-ink",
            )}
          >
            {slotLabel}
          </span>
          <span className="mt-0.5 block truncate text-xs leading-tight tabular-nums text-ink-muted">
            {formatShortDayMonth(session.sessionDate)} ·{" "}
            {formatSlotStart(session.startTime)}
          </span>
        </span>
      </button>
    );
  };

  return (
    <aside
      ref={panelRef}
      id="session-slots"
      aria-label={mentorText("lessonSlots")}
      className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line bg-surface min-[900px]:w-64"
    >
      {/* Top header synced with Student Session Rail */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-4">
        <h2 className="m-0 text-sm font-bold text-ink">
          {mentorText("slots")}
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tabular-nums text-ink-muted">
            {completedCount}/{totalCount}
          </span>
          {onToggleSlots && (
            <button
              type="button"
              onClick={() => onToggleSlots(false)}
              className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
              title={mentorText("collapseSlots")}
              aria-label={mentorText("collapseSlots")}
            >
              <ChevronLeft className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Clean progress bar + segmented status filter */}
      <div className="space-y-3 px-4 pb-3">
        <div
          role="progressbar"
          aria-label={mentorText("workflowClassProgress")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
        >
          <div
            className="h-full rounded-full bg-brand-600 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          role="group"
          aria-label={mentorText("slotStatus")}
          className="grid grid-cols-3 gap-0.5 rounded-xl bg-surface-muted p-1"
        >
          {(
            [
              ["", "workflowAll"],
              ["Done", "workflowPast"],
              ["Upcoming", "workflowUpcoming"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={sessionStatusFilter === value}
              onClick={() => onStatusFilterChange(value)}
              className={cn(
                "min-h-8 rounded-lg px-1.5 text-xs transition-colors",
                sessionStatusFilter === value
                  ? "bg-surface font-semibold text-ink shadow-xs"
                  : "font-medium text-ink-muted hover:text-ink",
              )}
            >
              {mentorText(label)}
            </button>
          ))}
        </div>
      </div>

      {/* Session timeline items */}
      <div className="space-y-1 px-2.5 pb-4">
        {loadingSessions ? (
          <div
            role="status"
            aria-label={mentorText("loadingSlots2")}
            className="space-y-2 px-1.5"
          >
            {[1, 2, 3, 4, 5, 6].map((number) => (
              <div
                key={number}
                className="h-12 animate-pulse rounded-xl bg-surface-muted"
              />
            ))}
          </div>
        ) : isSessionsError ? (
          <div role="alert" className="space-y-3 p-4 text-center text-sm">
            <p className="text-ink-muted">{mentorText("unableToLoadSlots")}</p>
            {onRetrySessions && (
              <button
                type="button"
                onClick={onRetrySessions}
                className="inline-flex min-h-10 items-center gap-2 text-brand-700 hover:underline"
              >
                <RotateCcw className="size-4" />
                {mentorText("retry")}
              </button>
            )}
          </div>
        ) : sessions.length === 0 ? (
          <p className="p-4 text-center text-sm text-ink-muted">
            {mentorText("noSessionSlotsFound")}
          </p>
        ) : (
          sessions.map((session, index) => {
            const month = session.sessionDate.slice(0, 7);
            const startsMonth =
              index === 0 ||
              sessions[index - 1].sessionDate.slice(0, 7) !== month;
            return (
              <Fragment key={session.id}>
                {startsMonth && (
                  <h3 className="m-0 px-2 pb-1 pt-2.5 text-xs font-semibold tabular-nums text-ink-subtle">
                    {formatMonthYear(session.sessionDate)}
                  </h3>
                )}
                {renderSlot(
                  session,
                  session.classSessionNumber ??
                    (sessionStatusFilter
                      ? undefined
                      : (sessionPage - 1) * 10 + index + 1),
                )}
              </Fragment>
            );
          })
        )}
      </div>

      {totalPages > 1 && (
        <nav
          aria-label={mentorText("slotPages")}
          className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-xs text-ink-muted"
        >
          <button
            type="button"
            disabled={sessionPage <= 1 || loadingSessions}
            onClick={() => onSessionPageChange(sessionPage - 1)}
            className="inline-flex size-8 items-center justify-center rounded-xl border border-line bg-surface transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={mentorText("previousPage")}
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="tabular-nums">
            {sessionPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={sessionPage >= totalPages || loadingSessions}
            onClick={() => onSessionPageChange(sessionPage + 1)}
            className="inline-flex size-8 items-center justify-center rounded-xl border border-line bg-surface transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={mentorText("nextPage")}
          >
            <ChevronRight className="size-4" />
          </button>
        </nav>
      )}
    </aside>
  );
}
