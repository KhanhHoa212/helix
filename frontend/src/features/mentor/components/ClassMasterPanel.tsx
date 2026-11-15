import { getLocale, useTranslation } from "@/shared/i18n";

import { mentorText } from "@/features/mentor/i18n";

import { useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
  Calendar,
} from "lucide-react";
import type { Session, SessionStatus } from "@/features/sessions/types";
import type { PagedResponse } from "@/shared/types/api";
import { cn } from "@/shared/utils/cn";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";

export type WorkspaceViewMode = "assignments" | "session" | "materials";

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
  const isMobile = useMediaQuery("(max-width: 1023px)");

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

  const renderSlot = (session: Session, slotNumber?: number) => {
    const isSelected = selectedSessionId === session.id;
    return (
      <button
        key={session.id}
        type="button"
        aria-current={isSelected ? "true" : undefined}
        onClick={() => onSelectSession(session.id)}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors",
          isSelected
            ? "bg-brand-50 text-ink"
            : "text-ink-muted hover:bg-slate-100",
        )}
        title={
          session.title ||
          (slotNumber
            ? mentorText("slotNumberHash", { number: slotNumber })
            : formatSlotDate(session.sessionDate))
        }
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-xs tabular-nums text-ink-muted">
          {slotNumber ? (
            String(slotNumber).padStart(2, "0")
          ) : (
            <Calendar aria-hidden="true" className="size-4" />
          )}
        </span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span
            className={cn(
              "text-sm",
              isSelected ? "font-semibold" : "font-medium",
            )}
          >
            {formatSlotDate(session.sessionDate)}
          </span>
          <span className="whitespace-nowrap text-xs text-ink-muted">
            {session.status === "Upcoming"
              ? formatSlotTime(session.startTime, session.endTime)
              : session.status === "Done"
                ? mentorText("completed")
                : mentorText("cancelled")}
          </span>
        </span>
        <Check
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-brand-700",
            !isSelected && "invisible",
          )}
        />
      </button>
    );
  };

  return (
    <aside
      ref={panelRef}
      id="session-slots"
      aria-label={mentorText("lessonSlots")}
      className="flex w-full shrink-0 flex-col self-start rounded-2xl bg-white lg:w-60"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-5">
        <h2 className="text-base font-semibold text-ink">
          {mentorText("lessonSlots")}
        </h2>
        {onToggleSlots && (
          <button
            type="button"
            onClick={() => onToggleSlots(false)}
            className="inline-flex size-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
            title={mentorText("collapseSlots")}
            aria-label={mentorText("collapseSlots")}
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
      </div>
      <div className="px-4 pb-3">
        <label className="sr-only" htmlFor="slot-status-filter">
          {mentorText("slotStatus")}{" "}
        </label>
        <select
          id="slot-status-filter"
          value={sessionStatusFilter}
          onChange={(event) =>
            onStatusFilterChange(event.target.value as SessionStatus | "")
          }
          className="min-h-11 w-full cursor-pointer rounded-xl border border-line-dark bg-white px-3 text-base text-ink-muted md:min-h-10 md:text-sm"
        >
          <option value="">{mentorText("allSlots")}</option>
          <option value="Upcoming">{mentorText("upcoming")}</option>
          <option value="Done">{mentorText("completed")}</option>
        </select>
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
          sessions.map((session, index) =>
            renderSlot(
              session,
              session.classSessionNumber ??
                (sessionStatusFilter
                  ? undefined
                  : (sessionPage - 1) * 10 + index + 1),
            ),
          )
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
