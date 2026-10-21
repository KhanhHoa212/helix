import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Calendar,
  Filter,
} from "lucide-react";
import type { Session, SessionStatus } from "@/features/sessions/types";
import type { PagedResponse } from "@/shared/types/api";
import { cn } from "@/shared/utils/cn";

export type WorkspaceViewMode = "assignments" | "session" | "materials";

function formatSlotDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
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
  selectedSession?: Session;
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
  selectedSession,
  onSelectSession,
  sessionStatusFilter,
  onStatusFilterChange,
  sessionPage,
  onSessionPageChange,
  isSlotsOpen = true,
  onToggleSlots,
}: ClassMasterPanelProps) {
  const sessions = sessionsData?.items || [];
  const totalPages = sessionsData?.totalPages || 1;
  const totalSessions = sessionsData?.totalCount ?? sessions.length;

  if (!isSlotsOpen) return null;

  return (
    <aside
      id="session-slots"
      className="absolute inset-y-0 left-0 z-30 w-56 border-r border-line bg-white flex flex-col min-h-0 select-none shadow-md lg:static lg:h-full lg:w-60 lg:shrink-0 lg:bg-canvas/80 lg:shadow-none"
    >
      {/* Panel Header */}
      <div className="px-2.5 py-2 border-b border-line flex items-center justify-between gap-1.5 shrink-0 bg-white">
        <div className="flex items-center gap-1.5">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-brand-50 text-brand-700">
            <Calendar className="w-3 h-3" />
          </div>
          <h2 className="text-xs font-bold text-ink">Slots</h2>
          <span className="text-[10px] font-semibold text-brand-700 bg-brand-50 px-1.5 py-0.2 rounded-full border border-brand-200/60">
            {totalSessions}
          </span>
        </div>

        {onToggleSlots && (
          <button
            type="button"
            onClick={() => onToggleSlots(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-muted hover:text-ink hover:bg-slate-100 transition-colors cursor-pointer"
            title="Collapse slots"
            aria-label="Collapse slots"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Filter Row */}
      <div className="px-2.5 py-1.5 border-b border-line bg-white/80 flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1 text-[11px] text-ink-muted font-medium">
          <Filter className="w-3 h-3 text-ink-muted" />
          <span>Status:</span>
        </div>
        <select
          value={sessionStatusFilter}
          onChange={(e) =>
            onStatusFilterChange(e.target.value as SessionStatus | "")
          }
          className="min-h-8 text-base md:text-[11px] font-medium text-ink bg-surface-muted border border-line rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-brand-500 cursor-pointer"
        >
          <option value="">All ({totalSessions})</option>
          <option value="Upcoming">Upcoming</option>
          <option value="Done">Done</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {/* Slots List (Compact layout, 10 slots per page) */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-1 min-h-0">
        {selectedSession &&
          selectedSession.id === selectedSessionId &&
          !sessions.some((session) => session.id === selectedSessionId) && (
            <button
              type="button"
              aria-current="true"
              onClick={() => onSelectSession(selectedSession.id)}
              className="mb-2 w-full rounded-lg border border-brand-300 bg-brand-50 px-2 py-2 text-left text-xs text-brand-950"
            >
              <span className="block font-semibold">Selected session</span>
              <span className="mt-1 block">
                {formatSlotDate(selectedSession.sessionDate)} ·{" "}
                {formatSlotTime(
                  selectedSession.startTime,
                  selectedSession.endTime,
                )}
              </span>
            </button>
          )}
        {loadingSessions ? (
          <div className="space-y-1.5 p-0.5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-9 rounded-lg bg-slate-100 animate-pulse border border-line/40"
              />
            ))}
          </div>
        ) : isSessionsError ? (
          <div className="p-2.5 text-center space-y-1.5 bg-rose-50/70 rounded-lg border border-rose-100 m-1">
            <div className="text-[11px] font-semibold text-rose-700">
              Unable to load slots
            </div>
            {onRetrySessions && (
              <button
                type="button"
                onClick={onRetrySessions}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Retry
              </button>
            )}
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-4 text-center text-xs text-ink-muted">
            No session slots found
          </div>
        ) : (
          sessions.map((session, index) => {
            const isSelected = selectedSessionId === session.id;
            // 10 items per page pagination numbering
            const slotNumber = (sessionPage - 1) * 10 + (index + 1);

            return (
              <button
                key={session.id}
                type="button"
                onClick={() => onSelectSession(session.id)}
                className={cn(
                  "w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg transition-all text-left border cursor-pointer",
                  isSelected
                    ? "bg-brand-50 text-brand-950 border-brand-300 shadow-2xs ring-1 ring-brand-300/80 font-medium"
                    : "border-line/75 bg-white hover:bg-slate-50 hover:border-slate-300 text-ink-muted hover:text-ink",
                )}
                title={session.title || `Slot #${slotNumber}`}
              >
                {/* Number Badge */}
                <div
                  className={cn(
                    "w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 transition-colors shadow-2xs",
                    isSelected
                      ? "bg-brand-700 text-white shadow-xs"
                      : "bg-surface-2 text-ink-muted border border-line",
                  )}
                >
                  #{slotNumber}
                </div>

                {/* Date & Time */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "text-[11px] font-semibold leading-tight truncate",
                        isSelected
                          ? "text-brand-950 font-bold"
                          : "text-slate-800",
                      )}
                    >
                      {formatSlotDate(session.sessionDate)}
                    </span>
                    <span
                      className={cn(
                        "text-[9px] font-medium px-1.5 py-0.2 rounded shrink-0",
                        session.status === "Done"
                          ? "bg-slate-100 text-slate-600 border border-slate-200"
                          : session.status === "Cancelled"
                            ? "bg-rose-50 text-rose-600 border border-rose-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200/80",
                      )}
                    >
                      {session.status}
                    </span>
                  </div>
                  <div className="text-[10px] text-ink-muted leading-tight truncate mt-0.5">
                    {formatSlotTime(session.startTime, session.endTime)}
                  </div>
                  {session.title && (
                    <div className="text-[9px] text-ink-muted truncate mt-0.5">
                      {session.title}
                    </div>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Bottom Pagination: Exactly 10 slots per page */}
      <div className="py-2 px-2.5 border-t border-line flex items-center justify-between text-xs text-ink-muted shrink-0 bg-white/90">
        <button
          type="button"
          disabled={sessionPage <= 1}
          onClick={() => onSessionPageChange(sessionPage - 1)}
          className="inline-flex min-h-8 items-center gap-0.5 px-2 py-0.5 rounded border border-line bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          title="Previous page"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-3 h-3" />
          <span>Prev</span>
        </button>

        <span className="text-[11px] font-medium text-slate-700">
          Page <strong className="font-bold text-ink">{sessionPage}</strong> of{" "}
          {totalPages}
        </span>

        <button
          type="button"
          disabled={sessionPage >= totalPages}
          onClick={() => onSessionPageChange(sessionPage + 1)}
          className="inline-flex min-h-8 items-center gap-0.5 px-2 py-0.5 rounded border border-line bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          title="Next page"
          aria-label="Next page"
        >
          <span>Next</span>
          <ChevronRight className="w-3 h-3" />
        </button>
      </div>
    </aside>
  );
}
