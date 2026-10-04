import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import type { ClassRecord } from "@/features/coordinator/types";
import type { Session, SessionStatus } from "@/features/sessions/types";
import type { PagedResponse } from "@/shared/types/api";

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

interface ClassMasterPanelProps {
  classPage: number;
  classTotalPages: number;
  classCount: number;
  onClassPageChange: (page: number) => void;
  classes: ClassRecord[];
  currentClass: ClassRecord | null;
  onSelectClass: (classId: number) => void;
  activeView: WorkspaceViewMode;
  onSelectView: (mode: WorkspaceViewMode) => void;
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
  assignmentCount?: number;
  needsGradingCount?: number;
  materialCount?: number;
}

export function ClassMasterPanel({
  classPage,
  classTotalPages,
  classCount,
  onClassPageChange,
  classes,
  currentClass,
  onSelectClass,
  activeView,
  sessionsData,
  loadingSessions,
  isSessionsError = false,
  onRetrySessions,
  selectedSessionId,
  onSelectSession,
  sessionPage,
  onSessionPageChange,
}: ClassMasterPanelProps) {
  const sessions = sessionsData?.items || [];
  const totalPages = sessionsData?.totalPages || 1;
  const totalSessions = sessionsData?.totalCount ?? sessions.length;

  return (
    <div className="flex h-full border-r border-slate-200/80 bg-white shrink-0 select-none">
      {/* ========================================================= */}
      {/* COLUMN 1: Classes (approx. 130px - 144px width)           */}
      {/* ========================================================= */}
      <aside className="w-32 lg:w-36 h-full flex flex-col border-r border-slate-200/80 bg-white shrink-0 overflow-hidden">
        {/* Header: "Classes" + "1 class" */}
        <div className="px-3 py-3 border-b border-slate-100 flex items-baseline justify-between gap-1 shrink-0">
          <h2 className="text-sm font-extrabold text-slate-900 tracking-tight">
            Classes
          </h2>
          <span className="text-[11px] text-slate-400 font-medium">
            {classCount} {classCount === 1 ? "class" : "classes"}
          </span>
        </div>

        {/* Classes List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {classes.length === 0 ? (
            <div className="p-3 text-center text-xs text-slate-400">
              No classes
            </div>
          ) : (
            classes.map((c) => {
              const isSelected = currentClass?.id === c.id;

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectClass(c.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all text-left truncate ${
                    isSelected
                      ? "border border-slate-300 bg-slate-50/90 text-slate-900 shadow-2xs font-extrabold ring-1 ring-slate-200/70"
                      : "border border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                  title={`${c.name} • ${c.courseName || ""}`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      c.status === "InProgress"
                        ? "bg-emerald-500 ring-2 ring-emerald-100"
                        : c.status === "Upcoming"
                          ? "bg-amber-500"
                          : "bg-slate-400"
                    }`}
                  />
                  <span className="truncate">{c.name}</span>
                </button>
              );
            })
          )}
        </div>
        {classTotalPages > 1 && (
          <nav
            aria-label="Class pages"
            className="flex items-center justify-between gap-1 border-t border-slate-100 p-2 text-xs"
          >
            <button
              type="button"
              aria-label="Previous classes"
              disabled={classPage <= 1}
              onClick={() => onClassPageChange(classPage - 1)}
              className="p-2 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span>
              {classPage}/{classTotalPages}
            </span>
            <button
              type="button"
              aria-label="Next classes"
              disabled={classPage >= classTotalPages}
              onClick={() => onClassPageChange(classPage + 1)}
              className="p-2 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </nav>
        )}
      </aside>

      {/* ========================================================= */}
      {/* COLUMN 2: Slots (Sessions - approx. 176px - 192px width)  */}
      {/* ========================================================= */}
      <aside className="w-44 lg:w-48 h-full flex flex-col bg-white shrink-0 overflow-hidden">
        {/* Header: "Slots" + "10 sessions" */}
        <div className="px-3 py-3 border-b border-slate-100 flex items-baseline justify-between gap-1 shrink-0">
          <h2 className="text-sm font-extrabold text-slate-900 tracking-tight">
            Slots
          </h2>
          <span className="text-[11px] text-slate-400 font-medium">
            {totalSessions} {totalSessions === 1 ? "session" : "sessions"}
          </span>
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingSessions ? (
            <div className="space-y-1.5 p-1">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-11 rounded-xl bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : isSessionsError ? (
            <div className="p-3 text-center space-y-1.5">
              <div className="text-[11px] font-bold text-red-600">
                Failed to load slots
              </div>
              {onRetrySessions && (
                <button
                  type="button"
                  onClick={onRetrySessions}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 underline"
                >
                  <RotateCcw className="w-3 h-3" /> Retry
                </button>
              )}
            </div>
          ) : sessions.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-400">
              No slots scheduled
            </div>
          ) : (
            sessions.map((session, index) => {
              const isSelected =
                activeView === "session" && selectedSessionId === session.id;
              const slotNumber = (sessionPage - 1) * 20 + (index + 1);

              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onSelectSession(session.id)}
                  className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl transition-all text-left ${
                    isSelected
                      ? "bg-slate-100/90 text-slate-900 border border-slate-200/80 shadow-2xs font-semibold"
                      : "border border-transparent hover:bg-slate-50 text-slate-700"
                  }`}
                  title={session.title || `Slot #${slotNumber}`}
                >
                  {/* Badge: Vibrant Orange for active, clean soft grey for inactive */}
                  <div
                    className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? "bg-orange-600 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {slotNumber}
                  </div>

                  {/* Date & Time */}
                  <div className="flex flex-col min-w-0">
                    <span
                      className={`text-[11px] font-bold leading-tight truncate ${
                        isSelected ? "text-slate-900" : "text-slate-800"
                      }`}
                    >
                      {formatSlotDate(session.sessionDate)}
                    </span>
                    <span className="text-[10px] font-medium text-slate-400 leading-tight truncate mt-0.5">
                      {formatSlotTime(session.startTime, session.endTime)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Bottom Footer: Compact Pagination < 1 / 1 > [ All ] */}
        <div className="mt-auto pt-2 pb-2 px-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={sessionPage <= 1}
              onClick={() => onSessionPageChange(sessionPage - 1)}
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-30 disabled:pointer-events-none transition-colors"
              title="Previous page"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-bold text-slate-600 px-1">
              {sessionPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={sessionPage >= totalPages}
              onClick={() => onSessionPageChange(sessionPage + 1)}
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-30 disabled:pointer-events-none transition-colors"
              title="Next page"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSessionPageChange(1)}
            className="px-2 py-0.5 rounded border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            First
          </button>
        </div>
      </aside>
    </div>
  );
}
