import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Compass, Flame } from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { DEFAULT_SCENARIOS } from "../data/scenarios";
import { AiSessionDetailModal } from "./AiSessionDetailModal";
import type {
  StudentAiContextSummary,
  StudentAiPracticeSessionSummary,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiSessionHistoryViewProps {
  context?: StudentAiContextSummary | null;
  onPracticeMistakes: (sessionId: number) => void;
  /** Pick an unfinished call up again. */
  onContinue?: (scenarioId: string) => void;
  /** Whether a call of this topic can be reopened from here. */
  canContinue?: (scenarioId: string) => boolean;
  onStartNewSession?: () => void;
}

const FILTERS: { value: string; label: string }[] = [
  { value: "All", label: "All" },
  { value: "Completed", label: "Completed" },
  { value: "Active", label: "In progress" },
  { value: "Abandoned", label: "Not finished" },
];

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(iso) === dayKey(now.toISOString())) return "Today";
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function ScoreRing({ score }: { score: number }) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const tone =
    score >= 80
      ? "stroke-emerald-600"
      : score >= 60
        ? "stroke-brand-600"
        : "stroke-accent-600";
  return (
    <div
      role="img"
      aria-label={`Score ${score} out of 100`}
      className="relative size-[52px] shrink-0"
    >
      <svg width="52" height="52" viewBox="0 0 52 52" className="-rotate-90">
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          strokeWidth="5"
          className="stroke-slate-200"
        />
        <circle
          cx="26"
          cy="26"
          r={radius}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          className={tone}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.min(100, score) / 100)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[15px] font-bold text-ink">
        {score}
      </span>
    </div>
  );
}

function Pill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "active";
}) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[13px] font-medium",
        tone === "active"
          ? "bg-accent-100 text-accent-800"
          : "bg-slate-100 text-ink-muted",
      )}
    >
      {children}
    </span>
  );
}

function SessionRow({
  session,
  canContinue,
  onOpen,
  onContinue,
}: {
  session: StudentAiPracticeSessionSummary;
  canContinue: boolean;
  onOpen: () => void;
  onContinue: () => void;
}) {
  const preset = DEFAULT_SCENARIOS.find((s) => s.id === session.scenarioId);
  const time = new Date(session.createdAt).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const isActive = session.status === "Active";
  const isCompleted = session.status === "Completed";
  const max = session.maxUserTurns ?? 0;
  const turns = Math.min(max || Infinity, Math.floor(session.turnsCount / 2));
  const goalsTotal = session.goalsTotal ?? 0;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-white p-4 sm:flex-nowrap">
      {preset?.avatarUrl ? (
        <img
          src={preset.avatarUrl}
          alt=""
          className="size-12 shrink-0 rounded-xl object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-100 text-lg font-semibold text-brand-800"
        >
          {session.aiRole.charAt(0)}
        </span>
      )}

      {/* On a phone the info takes the full row (beside the portrait) and the actions wrap below. */}
      <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-0">
        <h3 className="truncate text-base font-semibold text-ink">
          {session.scenarioTitle}
        </h3>
        <p className="truncate text-[13px] text-ink-muted">
          {preset?.characterName
            ? `${preset.characterName} · ${session.aiRole}`
            : session.aiRole}{" "}
          · {session.cefrLevel} · {time}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {isActive && <Pill tone="active">In progress</Pill>}
          {session.status === "Abandoned" && <Pill>Not finished</Pill>}
          <Pill>
            {session.turnsCount > 1
              ? `${Math.floor(session.turnsCount / 2)} ${Math.floor(session.turnsCount / 2) === 1 ? "turn" : "turns"}`
              : "No turns yet"}
          </Pill>
          {goalsTotal > 0 && (
            <Pill>
              {session.goalsDone ?? 0} of {goalsTotal} goals
            </Pill>
          )}
        </div>
      </div>

      <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-end">
        {isActive && max > 0 && (
          <div className="w-28 shrink-0">
            <p className="text-[13px] text-ink-muted">
              Turn {turns} of {max}
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-accent-600"
                style={{ width: `${Math.min(100, (turns / max) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {isCompleted && session.overallScore != null && (
          <ScoreRing score={session.overallScore} />
        )}

        {isActive && canContinue ? (
          <Button
            variant="primary"
            size="sm"
            className="ml-auto"
            onClick={onContinue}
          >
            Continue
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={onOpen}
          >
            {isCompleted ? "View report" : "View"}
          </Button>
        )}
      </div>
    </li>
  );
}

export function AiSessionHistoryView({
  context,
  onPracticeMistakes,
  onContinue,
  canContinue,
  onStartNewSession,
}: AiSessionHistoryViewProps) {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(
    null,
  );

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["ai-practice", "sessions", page, statusFilter],
    queryFn: () =>
      aiPracticeApi.getSessions({
        pageNumber: page,
        pageSize: 8,
        status: statusFilter === "All" ? undefined : statusFilter,
      }),
  });

  const sessions = useMemo(() => data?.items ?? [], [data?.items]);
  const totalPages = data?.totalPages ?? 1;

  // Sessions arrive newest first: keep that order, grouped by day.
  const groups = useMemo(() => {
    const result: { key: string; label: string; items: typeof sessions }[] = [];
    for (const s of sessions) {
      const key = dayKey(s.createdAt);
      const last = result[result.length - 1];
      if (last?.key === key) last.items.push(s);
      else result.push({ key, label: dayLabel(s.createdAt), items: [s] });
    }
    return result;
  }, [sessions]);

  const latestCompleted = sessions.find((s) => s.status === "Completed");
  const weekDays = new Set(context?.weeklyActiveDays ?? []);
  const today = (new Date().getDay() + 6) % 7;
  const streak = context?.streakDays ?? 0;

  const handleStatusChange = (status: string) => {
    setStatusFilter(status);
    setPage(1);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
      <section aria-label="Past calls" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((filter) => {
              const active = statusFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleStatusChange(filter.value)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                    active
                      ? "border-brand-800 bg-brand-800 text-white"
                      : "border-line bg-white text-ink-muted hover:border-brand-300 hover:text-ink",
                  )}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
          <p
            className="flex items-center gap-2 text-[13px] text-ink-muted"
            aria-live="polite"
          >
            {data?.totalCount ?? 0} calls
            {isFetching && (
              <DolphinSpinner size={13} className="text-brand-600" />
            )}
          </p>
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <DolphinSpinner size={30} className="text-brand-600" />
            <p className="text-sm text-ink-muted">Loading your calls…</p>
          </div>
        ) : sessions.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-dashed border-line-dark bg-white/70 p-12 text-center">
            <h3 className="text-base font-semibold text-ink">
              {statusFilter === "All" ? "No calls yet" : "Nothing here"}
            </h3>
            <p className="mx-auto max-w-sm text-sm text-ink-muted">
              {statusFilter === "All"
                ? "Pick a topic and talk with the AI coach. Your calls and reports will show up here."
                : "No calls match this filter."}
            </p>
            {onStartNewSession && (
              <Button
                variant="primary"
                size="sm"
                icon={Compass}
                onClick={onStartNewSession}
              >
                Browse topics
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <div key={group.key}>
                <h2 className="mb-2.5 text-[13px] font-semibold text-ink-muted">
                  {group.label}
                </h2>
                <ul className="space-y-2.5">
                  {group.items.map((s) => (
                    <SessionRow
                      key={s.id}
                      session={s}
                      canContinue={canContinue?.(s.scenarioId) ?? false}
                      onOpen={() => setSelectedSessionId(s.id)}
                      onContinue={() => onContinue?.(s.scenarioId)}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex justify-center pt-2">
            <Pagination
              page={page}
              totalPages={totalPages}
              onChange={(newPage) => setPage(newPage)}
            />
          </div>
        )}
      </section>

      <aside className="space-y-4">
        <section className="space-y-3 rounded-2xl border border-line bg-white p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Flame size={17} className="text-accent-600" aria-hidden />
            This week
          </h2>
          <ol className="flex justify-between gap-1">
            {DAY_LABELS.map((label, idx) => {
              const done = weekDays.has(idx);
              return (
                <li key={idx} className="flex flex-col items-center gap-1.5">
                  <span className="text-[13px] text-ink-muted" aria-hidden>
                    {label}
                  </span>
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-xl",
                      done
                        ? "bg-brand-600 text-white"
                        : idx === today
                          ? "bg-accent-100 ring-2 ring-accent-600"
                          : "bg-slate-100",
                    )}
                  >
                    {done && <Check size={14} strokeWidth={3} aria-hidden />}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="text-[13px] text-ink-muted">
            {streak > 0 ? `${streak}-day streak` : "No streak yet"} ·{" "}
            {weekDays.size} {weekDays.size === 1 ? "day" : "days"} practised
          </p>
        </section>

        {latestCompleted && (
          <section className="space-y-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="text-[15px] font-semibold text-ink">
              Practise next
            </h2>
            <p className="text-sm text-ink-muted">
              Turn the mistakes from your call &ldquo;
              {latestCompleted.scenarioTitle}&rdquo; into short exercises.
            </p>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => onPracticeMistakes(latestCompleted.id)}
            >
              Practise mistakes
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setSelectedSessionId(latestCompleted.id)}
            >
              Open report
            </Button>
          </section>
        )}
      </aside>

      <AiSessionDetailModal
        sessionId={selectedSessionId}
        open={Boolean(selectedSessionId)}
        onClose={() => setSelectedSessionId(null)}
        onPracticeMistakes={onPracticeMistakes}
      />
    </div>
  );
}
