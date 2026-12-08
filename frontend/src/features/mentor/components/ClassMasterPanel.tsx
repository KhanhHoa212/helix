import { getLocale, useTranslation } from "@/shared/i18n";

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

function formatSlotDate(dateStr?: string): string {
  if (!dateStr) return "";
  const date = new Date(`${dateStr}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? dateStr
    : date.toLocaleDateString(getLocale(), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
}

function formatSlotTime(startTime?: string, endTime?: string): string {
  if (!startTime) return "";
  const s = startTime.slice(0, 5);
  const e = endTime ? endTime.slice(0, 5) : "";
  return e ? `${s}–${e}` : s;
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
    return (
      <button
        key={session.id}
        data-session-id={session.id}
        type="button"
        aria-current={selected ? "true" : undefined}
        title={
          session.title ||
          (slotNumber
            ? mentorText("slotNumberHash", { number: slotNumber })
            : formatSlotDate(session.sessionDate))
        }
        onClick={() => onSelectSession(session.id)}
        className={cn(
          "flex min-h-10 w-full items-center gap-2 rounded-xl border border-transparent px-2 py-1 text-left transition-colors",
          selected
            ? "border-brand-100 bg-brand-50 text-ink"
            : "text-ink-muted hover:bg-slate-50",
        )}
      >
        <span
          className={cn(
            "grid size-4 shrink-0 place-items-center rounded-full",
            ended
              ? "bg-emerald-600 text-white"
              : selected
                ? "border-2 border-brand-500 ring-2 ring-brand-100"
                : "border border-slate-300 bg-white",
          )}
        >
          {ended && <Check className="size-3" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block text-xs leading-4",
              selected && "font-semibold",
            )}
          >
            {formatSlotDate(session.sessionDate)}
          </span>
          <span className="mt-0.5 block text-[10px] leading-3 text-ink-muted">
            {mentorText("workflowSlotTime", {
              number: slotNumber ?? "—",
              time: formatSlotTime(session.startTime, session.endTime),
            })}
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
      className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line/70 bg-white min-[900px]:w-52"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-3">
        <h2 className="text-sm font-semibold text-ink">
          {mentorText("lessonSlots")}
        </h2>
        {onToggleSlots && (
          <button
            type="button"
            onClick={() => onToggleSlots(false)}
            className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
            title={mentorText("collapseSlots")}
            aria-label={mentorText("collapseSlots")}
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
      </div>
      <div className="px-4 pb-3">
        <div className="mb-1 flex justify-between gap-2 text-[10px] text-ink-muted">
          <span>
            {mentorText("workflowProgress", {
              done: completedCount,
              total: totalCount,
            })}
          </span>
          <span>{progress}%</span>
        </div>
        <div
          role="progressbar"
          aria-label={mentorText("workflowClassProgress")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full rounded-full bg-brand-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          role="group"
          aria-label={mentorText("slotStatus")}
          className="mt-2 flex rounded-lg bg-slate-50 p-0.5"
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
                "min-h-8 flex-1 rounded-md px-1 text-[11px] font-medium",
                sessionStatusFilter === value
                  ? "bg-white text-brand-800 shadow-sm"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {mentorText(label)}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1 px-2 pb-4">
        {loadingSessions ? (
          <div
            role="status"
            aria-label={mentorText("loadingSlots2")}
            className="space-y-2 px-2"
          >
            {[1, 2, 3, 4, 5, 6].map((number) => (
              <div
                key={number}
                className="h-16 animate-pulse rounded-xl bg-slate-100"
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
                {mentorText("retry")}{" "}
              </button>
            )}
          </div>
        ) : sessions.length === 0 ? (
          <p className="p-4 text-center text-sm text-ink-muted">
            {mentorText("noSessionSlotsFound")}{" "}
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
                  <h3 className="px-2 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                    {new Date(
                      `${session.sessionDate}T00:00:00Z`,
                    ).toLocaleDateString(getLocale(), {
                      month: "long",
                      timeZone: "UTC",
                    })}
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
          className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-ink-muted"
        >
          <button
            type="button"
            disabled={sessionPage <= 1 || loadingSessions}
            onClick={() => onSessionPageChange(sessionPage - 1)}
            className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-white hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={mentorText("previousPage")}
          >
            <ChevronLeft className="size-4" />
          </button>
          <span>
            {mentorText("page")} {sessionPage} {mentorText("of")} {totalPages}
          </span>
          <button
            type="button"
            disabled={sessionPage >= totalPages || loadingSessions}
            onClick={() => onSessionPageChange(sessionPage + 1)}
            className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-white hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={mentorText("nextPage")}
          >
            <ChevronRight className="size-4" />
          </button>
        </nav>
      )}
    </aside>
  );
}
