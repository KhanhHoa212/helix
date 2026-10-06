import {
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui";

export function OverviewHeader({
  userName,
  asOf,
  attentionCount,
  sessionsToday,
  refreshing,
  onRefresh,
  onCreateProgram,
}: {
  userName?: string;
  asOf?: string;
  attentionCount: number;
  sessionsToday: number;
  refreshing: boolean;
  onRefresh: () => void;
  onCreateProgram?: () => void;
}) {
  const firstName = userName ? userName.trim().split(" ").pop() : "";

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const hasIssues = attentionCount > 0;

  return (
    <div className="rounded-[22px] border border-slate-200/90 bg-gradient-to-r from-white via-slate-50/50 to-blue-50/30 p-5 shadow-[0_4px_24px_rgb(6,43,74,0.03)] sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Greeting & Operational Pulse */}
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-brand-950 sm:text-3xl">
              {greeting}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50/80 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
              <Sparkles size={12} className="text-amber-500" />
              <span>Academic Coordinator</span>
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs sm:text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <span className="relative flex h-2 w-2">
                <span
                  className={`absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping ${
                    sessionsToday > 0 ? "bg-emerald-400" : "bg-sky-400"
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    sessionsToday > 0 ? "bg-emerald-500" : "bg-sky-500"
                  }`}
                />
              </span>
              {sessionsToday > 0
                ? `${sessionsToday} ${sessionsToday === 1 ? "session" : "sessions"} running today`
                : "No sessions scheduled today"}
            </span>

            <span className="text-slate-300">·</span>

            {hasIssues ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 bg-amber-50/80 border border-amber-200/80 rounded-full px-2.5 py-0.5 text-xs">
                <AlertTriangle size={13} className="text-amber-600" />
                <span>
                  {attentionCount}{" "}
                  {attentionCount === 1 ? "issue requires" : "issues require"}{" "}
                  setup attention
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 bg-emerald-50/80 border border-emerald-200/80 rounded-full px-2.5 py-0.5 text-xs">
                <CheckCircle2 size={13} className="text-emerald-600" />
                <span>All active classes are ready for delivery</span>
              </span>
            )}
          </div>
        </div>

        {/* Right: Actions Cluster */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 self-start lg:self-center">
          {/* Live Vietnam Time Pill */}
          <div className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs">
            <Clock size={13} className="text-slate-400" />
            <span className="tabular-nums">
              {new Intl.DateTimeFormat("en-GB", {
                timeZone: "Asia/Ho_Chi_Minh",
                hour: "2-digit",
                minute: "2-digit",
              }).format(asOf ? new Date(asOf) : new Date())}{" "}
              (VN · UTC+7)
            </span>
          </div>

          {/* Refresh Button */}
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            disabled={refreshing}
            onClick={onRefresh}
            className={`rounded-xl border-slate-200 bg-white shadow-2xs hover:border-brand-300 hover:bg-slate-50 ${
              refreshing ? "opacity-75" : ""
            }`}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>

          {/* Primary Create Button */}
          {onCreateProgram && (
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={onCreateProgram}
              className="rounded-xl shadow-xs transition hover:shadow-md"
            >
              <span>Create Program</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
