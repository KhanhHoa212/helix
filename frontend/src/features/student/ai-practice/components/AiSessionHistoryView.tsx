import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Compass, MessagesSquare } from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { getLocalizedScenario } from "../data/scenarios";
import { findScenario, isFreeChat, scenarioDisplayTitle } from "../data/freeChat";
import { AiSessionDetailModal } from "./AiSessionDetailModal";
import type {
  StudentAiPracticeSessionSummary,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiSessionHistoryViewProps {
  onPracticeMistakes: (sessionId: number) => void;
  /** Pick an unfinished call up again. */
  onContinue?: (scenarioId: string) => void;
  /** Whether a call of this topic can be reopened from here. */
  canContinue?: (scenarioId: string) => boolean;
  onStartNewSession?: () => void;
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string, t: (key: string, def: string) => string) {
  const d = new Date(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(iso) === dayKey(now.toISOString())) {
    return t("studentHome:history.today", "Today");
  }
  if (dayKey(iso) === dayKey(yesterday.toISOString())) {
    return t("studentHome:history.yesterday", "Yesterday");
  }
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
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const rawPreset = findScenario(session.scenarioId);
  const preset = rawPreset ? getLocalizedScenario(rawPreset, isVi) : undefined;
  const time = new Date(session.createdAt).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const isActive = session.status === "Active";
  const isCompleted = session.status === "Completed";
  const max = session.maxUserTurns ?? 0;
  const turns = Math.min(max || Infinity, Math.floor(session.turnsCount / 2));
  const goalsTotal = session.goalsTotal ?? 0;
  const title = preset?.title || session.scenarioTitle;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-white p-4 sm:flex-nowrap">
      {preset?.avatarUrl ? (
        <img
          src={preset.avatarUrl}
          alt=""
          className="size-12 shrink-0 rounded-xl object-cover"
        />
      ) : isFreeChat(session.scenarioId) ? (
        <span
          aria-hidden
          className="grid size-12 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-700"
        >
          <MessagesSquare size={22} />
        </span>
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
          {title}
        </h3>
        <p className="truncate text-[13px] text-ink-muted">
          {preset?.characterName
            ? `${preset.characterName} · ${session.aiRole}`
            : session.aiRole}{" "}
          · {session.cefrLevel} · {time}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {isActive && (
            <Pill tone="active">
              {t("studentHome:history.filterActive", "In progress")}
            </Pill>
          )}
          {session.status === "Abandoned" && (
            <Pill>
              {t("studentHome:history.filterAbandoned", "Not finished")}
            </Pill>
          )}
          <Pill>
            {session.turnsCount > 1
              ? t("studentHome:history.turnsCount", "{{count}} turns", {
                  count: Math.floor(session.turnsCount / 2),
                })
              : t("studentHome:history.noTurnsYet", "No turns yet")}
          </Pill>
          {goalsTotal > 0 && (
            <Pill>
              {t(
                "studentHome:history.goalsDone",
                "{{done}} of {{total}} goals",
                {
                  done: session.goalsDone ?? 0,
                  total: goalsTotal,
                },
              )}
            </Pill>
          )}
        </div>
      </div>

      <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-end">
        {isActive && max > 0 && (
          <div className="w-28 shrink-0">
            <p className="text-[13px] text-ink-muted">
              {t("studentHome:history.turnOf", "Turn {{current}} of {{max}}", {
                current: turns,
                max,
              })}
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
            {t("studentHome:history.continue", "Continue")}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={onOpen}
          >
            {isCompleted
              ? t("studentHome:history.viewReport", "View report")
              : t("studentHome:history.view", "View")}
          </Button>
        )}
      </div>
    </li>
  );
}

export function AiSessionHistoryView({
  onPracticeMistakes,
  onContinue,
  canContinue,
  onStartNewSession,
}: AiSessionHistoryViewProps) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(
    null,
  );

  const filters = useMemo(
    () => [
      { value: "All", label: t("studentHome:history.filterAll", "All") },
      {
        value: "Completed",
        label: t("studentHome:history.filterCompleted", "Completed"),
      },
      {
        value: "Active",
        label: t("studentHome:history.filterActive", "In progress"),
      },
      {
        value: "Abandoned",
        label: t("studentHome:history.filterAbandoned", "Not finished"),
      },
    ],
    [t],
  );

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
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
      else result.push({ key, label: dayLabel(s.createdAt, t), items: [s] });
    }
    return result;
  }, [sessions, t]);

  const latestCompleted = sessions.find((s) => s.status === "Completed");

  const handleStatusChange = (status: string) => {
    setStatusFilter(status);
    setPage(1);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
      <section aria-label="Past calls" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {filters.map((filter) => {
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
            {data && t("studentHome:history.callsCount", "{{count}} calls", {
              count: data?.totalCount ?? 0,
            })}
            {isFetching && (
              <DolphinSpinner size={13} className="text-brand-600" />
            )}
          </p>
        </div>

        {isError ? (
          <div role="alert" className="space-y-3 py-12 text-center text-ink">
            <p>{t("studentHome:history.loadError")}</p>
            <Button variant="outline" onClick={() => void refetch()}>
              {t("common:actions.retry")}
            </Button>
          </div>
        ) : isLoading ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <DolphinSpinner size={30} className="text-brand-600" />
            <p className="text-sm text-ink-muted">
              {t("studentHome:history.loadingCalls", "Loading your calls…")}
            </p>
          </div>
        ) : sessions.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-dashed border-line-dark bg-white/70 p-12 text-center">
            <h3 className="text-base font-semibold text-ink">
              {statusFilter === "All"
                ? t("studentHome:history.noCallsYet", "No calls yet")
                : t("studentHome:history.nothingHere", "Nothing here")}
            </h3>
            <p className="mx-auto max-w-sm text-sm text-ink-muted">
              {statusFilter === "All"
                ? t(
                    "studentHome:history.noCallsDesc",
                    "Pick a topic and talk with the AI coach. Your calls and reports will show up here.",
                  )
                : t(
                    "studentHome:history.noFilterMatch",
                    "No calls match this filter.",
                  )}
            </p>
            {onStartNewSession && (
              <Button
                variant="primary"
                size="sm"
                icon={Compass}
                onClick={onStartNewSession}
              >
                {t("studentHome:history.browseTopics", "Browse topics")}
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
        {latestCompleted && (
          <section className="space-y-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="text-[15px] font-semibold text-ink">
              {t("studentHome:history.practiseNext", "Practise next")}
            </h2>
            <p className="text-sm text-ink-muted">
              {t(
                "studentHome:history.practiseMistakesDesc",
                "Turn the mistakes from your call “{{title}}” into short exercises.",
                {
                  title: scenarioDisplayTitle(
                    latestCompleted.scenarioId,
                    latestCompleted.scenarioTitle,
                    i18n.language.startsWith("vi"),
                  ),
                },
              )}
            </p>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => onPracticeMistakes(latestCompleted.id)}
            >
              {t("studentHome:history.practiseMistakes", "Practise mistakes")}
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setSelectedSessionId(latestCompleted.id)}
            >
              {t("studentHome:history.openReport", "Open report")}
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
