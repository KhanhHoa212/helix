import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Calendar,
  Compass,
  ExternalLink,
  Flame,
  History,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { AiSessionDetailModal } from "./AiSessionDetailModal";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiSessionHistoryViewProps {
  onPracticeMistakes: (sessionId: number) => void;
  onStartNewSession?: () => void;
}

export function AiSessionHistoryView({
  onPracticeMistakes,
  onStartNewSession,
}: AiSessionHistoryViewProps) {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["ai-practice", "sessions", page, statusFilter],
    queryFn: () =>
      aiPracticeApi.getSessions({
        pageNumber: page,
        pageSize: 6,
        status: statusFilter === "All" ? undefined : statusFilter,
      }),
  });

  const sessions = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  const handleStatusChange = (status: string) => {
    setStatusFilter(status);
    setPage(1);
  };

  const getStatusBadge = (status: string) => {
    switch (status.toLowerCase()) {
      case "completed":
        return <Badge tone="success">Completed</Badge>;
      case "active":
        return <Badge tone="warning">In Progress</Badge>;
      default:
        return <Badge tone="neutral">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters and Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Status Filters */}
        <div className="flex items-center gap-1.5 rounded-xl border border-line bg-white p-1 shadow-2xs">
          {["All", "Completed", "Active", "Abandoned"].map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => handleStatusChange(status)}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-bold transition cursor-pointer",
                  active
                    ? "bg-brand-50 text-brand-900 border border-brand-200"
                    : "text-ink-muted hover:text-ink hover:bg-surface-muted",
                )}
              >
                {status}
              </button>
            );
          })}
        </div>

        {/* Count badge & Quick return */}
        <div className="flex items-center gap-3">
          <div className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
            <History size={14} />
            <span>{data?.totalCount ?? 0} speaking sessions recorded</span>
            {isFetching && <DolphinSpinner size={12} className="text-brand-600" />}
          </div>
          {onStartNewSession && (
            <Button
              variant="outline"
              size="sm"
              icon={Compass}
              onClick={onStartNewSession}
              className="font-bold text-xs"
            >
              Explore Topics
            </Button>
          )}
        </div>
      </div>

      {/* Sessions Grid / List */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
          <DolphinSpinner size={32} className="text-brand-600" />
          <p className="text-xs font-bold text-ink-muted">Loading your past practice sessions...</p>
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white/70 p-12 text-center space-y-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700 mx-auto">
            <History size={24} />
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-extrabold text-ink">
              No speaking sessions found
            </h4>
            <p className="text-xs text-ink-muted max-w-sm mx-auto">
              {statusFilter === "All"
                ? "You haven't completed any speaking roleplays yet. Pick a scenario and speak with the AI coach!"
                : `No sessions found with status "${statusFilter}".`}
            </p>
          </div>
          {onStartNewSession && (
            <Button
              variant="primary"
              size="sm"
              icon={Sparkles}
              onClick={onStartNewSession}
              className="mt-2 font-bold"
            >
              Start Your First Conversation
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sessions.map((s) => {
            const dateStr = new Date(s.createdAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            const isCompleted = s.status.toLowerCase() === "completed";

            return (
              <div
                key={s.id}
                className="group flex flex-col justify-between rounded-2xl border border-line bg-white p-5 shadow-2xs hover:border-brand-300 hover:shadow-xs transition"
              >
                <div className="space-y-3">
                  {/* Card Header: Level & Status */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-extrabold text-brand-900 border border-brand-100">
                        {s.cefrLevel}
                      </span>
                      <span className="text-[11px] font-semibold text-ink-muted truncate max-w-[140px]">
                        {s.targetSkillName || "Speaking"}
                      </span>
                    </div>
                    {getStatusBadge(s.status)}
                  </div>

                  {/* Scenario Title & Role */}
                  <div>
                    <h4 className="text-base font-extrabold text-ink group-hover:text-brand-900 transition-colors line-clamp-1">
                      {s.scenarioTitle}
                    </h4>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Role: <strong>{s.aiRole}</strong>
                    </p>
                  </div>

                  {/* Metrics and Date row */}
                  <div className="flex items-center gap-4 text-xs text-ink-muted pt-1 border-t border-line/60">
                    <span className="flex items-center gap-1">
                      <Calendar size={13} /> {dateStr}
                    </span>
                    <span className="flex items-center gap-1">
                      <MessageSquare size={13} /> {s.turnsCount} turns
                    </span>
                  </div>
                </div>

                {/* Score & Action Buttons */}
                <div className="mt-4 pt-3 border-t border-line flex items-center justify-between gap-2">
                  <div>
                    {s.overallScore !== null && s.overallScore !== undefined ? (
                      <div className="flex items-baseline gap-1">
                        <span className="text-lg font-black text-ink">
                          {s.overallScore}
                        </span>
                        <span className="text-[11px] font-bold text-ink-muted">/100</span>
                      </div>
                    ) : (
                      <span className="text-xs text-ink-muted font-medium italic">Unscored</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {isCompleted && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Flame}
                        title="Practice mistakes from this session"
                        onClick={() => onPracticeMistakes(s.id)}
                        className="text-amber-800 hover:text-amber-950 font-bold text-xs"
                      >
                        <span className="max-sm:hidden">Workout</span>
                      </Button>
                    )}

                    <Button
                      variant="primary"
                      size="sm"
                      icon={ExternalLink}
                      onClick={() => setSelectedSessionId(s.id)}
                      className="font-bold text-xs"
                    >
                      View Report
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center pt-2">
          <Pagination
            page={page}
            totalPages={totalPages}
            onChange={(newPage) => setPage(newPage)}
          />
        </div>
      )}

      {/* Modal for detailed review */}
      <AiSessionDetailModal
        sessionId={selectedSessionId}
        open={Boolean(selectedSessionId)}
        onClose={() => setSelectedSessionId(null)}
        onPracticeMistakes={onPracticeMistakes}
        onReturnToTopics={
          onStartNewSession
            ? () => {
                setSelectedSessionId(null);
                onStartNewSession();
              }
            : undefined
        }
      />
    </div>
  );
}
