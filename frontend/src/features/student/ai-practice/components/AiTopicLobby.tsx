import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Loader2, Mic, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  DEFAULT_SCENARIOS,
  cefrDistance,
  recommendScenario,
} from "../data/scenarios";
import { AiSessionHistoryView } from "./AiSessionHistoryView";
import { statedLevel } from "../utils/studentLevel";
import type {
  AiScenarioPreset,
  AiTopicCategory,
  StudentAiContextSummary,
  StudentAiPracticeSessionSummary,
} from "../types";

type StartOptions = { forceNew?: boolean };

interface AiTopicLobbyProps {
  scenarios?: AiScenarioPreset[];
  context?: StudentAiContextSummary | null;
  currentScenarioId?: string;
  hasUserTurns?: boolean;
  isLoadingSession?: boolean;
  errorMessage?: string | null;
  onStartSession: (scenario: AiScenarioPreset, options?: StartOptions) => void;
  onNavigateToWorkout?: (sessionId: number) => void;
  onCancelChange?: () => void;
}

const CATEGORIES: { id: AiTopicCategory; label: string }[] = [
  { id: "All", label: "All" },
  { id: "Daily Life", label: "Daily life" },
  { id: "Travel", label: "Travel" },
  { id: "Workplace", label: "Work" },
  { id: "Academic", label: "Study" },
  { id: "Social", label: "Social" },
];

/** What the learner has already done with one topic, from the latest of their calls. */
interface TopicProgress {
  state: "new" | "tried" | "active" | "done";
  score?: number | null;
}

function buildProgress(
  sessions: StudentAiPracticeSessionSummary[],
): Map<string, TopicProgress> {
  // Newest first: the first completed call is the latest score; any active call wins.
  const map = new Map<string, TopicProgress>();
  for (const s of sessions) {
    const current = map.get(s.scenarioId);
    if (s.status === "Active") {
      if (current?.state !== "done") map.set(s.scenarioId, { state: "active" });
    } else if (s.status === "Completed") {
      if (!current || current.state !== "done") {
        map.set(s.scenarioId, { state: "done", score: s.overallScore });
      }
    } else if (!current) {
      map.set(s.scenarioId, { state: "tried" });
    }
  }
  return map;
}

function Portrait({
  scenario,
  className,
}: {
  scenario: AiScenarioPreset;
  className: string;
}) {
  const name = scenario.characterName || scenario.aiRole;
  return scenario.avatarUrl ? (
    <img
      src={scenario.avatarUrl}
      alt=""
      className={cn("shrink-0 object-cover", className)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center bg-brand-100 font-semibold text-brand-800",
        className,
      )}
    >
      {name.charAt(0)}
    </span>
  );
}

function LevelChip({ level }: { level: string }) {
  return (
    <span className="rounded-lg border border-brand-200 bg-brand-50 px-2 py-0.5 text-[13px] font-semibold text-brand-800">
      {level}
    </span>
  );
}

function StatusText({ progress }: { progress?: TopicProgress }) {
  switch (progress?.state) {
    case "active":
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-800">
          <span className="size-1.5 rounded-full bg-accent-600" aria-hidden />
          In progress
        </span>
      );
    case "done":
      return (
        <span className="text-[13px] font-medium text-emerald-700">
          Done{progress.score != null ? ` · ${progress.score}` : ""}
        </span>
      );
    case "tried":
      return (
        <span className="text-[13px] font-medium text-ink-muted">
          Tried once
        </span>
      );
    default:
      return (
        <span className="text-[13px] font-medium text-brand-700">New</span>
      );
  }
}

function personaLine(scenario: AiScenarioPreset) {
  return scenario.characterName
    ? `with ${scenario.characterName} · ${scenario.aiRole}`
    : `with ${scenario.aiRole}`;
}

export function AiTopicLobby({
  scenarios = DEFAULT_SCENARIOS,
  context,
  currentScenarioId,
  hasUserTurns = false,
  isLoadingSession = false,
  errorMessage,
  onStartSession,
  onNavigateToWorkout,
  onCancelChange,
}: AiTopicLobbyProps) {
  const titleId = useId();
  const [activeTab, setActiveTab] = useState<"topics" | "history">("topics");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState<AiTopicCategory>("All");
  const [selectedCefr, setSelectedCefr] = useState<string>("All");

  // Confirmation state when switching topic mid-session
  const [pendingScenario, setPendingScenario] =
    useState<AiScenarioPreset | null>(null);

  const { data: recentSessions } = useQuery({
    queryKey: ["ai-practice", "sessions", "recent"],
    queryFn: () => aiPracticeApi.getSessions({ pageNumber: 1, pageSize: 100 }),
  });
  const sessions = useMemo(
    () => recentSessions?.items ?? [],
    [recentSessions?.items],
  );

  const recommendation = useMemo(
    () => recommendScenario(context, scenarios, sessions),
    [context, scenarios, sessions],
  );
  const progress = useMemo(() => buildProgress(sessions), [sessions]);

  // The call the learner can pick up again (only on the main screen, not while a call is open).
  const unfinished = useMemo(() => {
    if (currentScenarioId) return null;
    const session = sessions.find(
      (s) =>
        s.status === "Active" && scenarios.some((x) => x.id === s.scenarioId),
    );
    if (!session) return null;
    return {
      session,
      scenario: scenarios.find((x) => x.id === session.scenarioId)!,
    };
  }, [sessions, scenarios, currentScenarioId]);

  const filteredScenarios = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return (
      scenarios
        .filter((s) => {
          if (selectedCategory !== "All" && s.category !== selectedCategory) {
            return false;
          }
          if (selectedCefr !== "All" && s.cefrLevel !== selectedCefr) {
            return false;
          }
          if (!query) return true;
          return (
            s.title.toLowerCase().includes(query) ||
            s.aiRole.toLowerCase().includes(query) ||
            (s.description?.toLowerCase().includes(query) ?? false) ||
            (s.focusTags?.some((t) => t.toLowerCase().includes(query)) ?? false)
          );
        })
        // CEFR ladder: the learner's own level first, then the nearest levels (stable within a level).
        .map((scenario, order) => ({ scenario, order }))
        .sort(
          (a, b) =>
            cefrDistance(context?.effectiveCefrLevel, a.scenario.cefrLevel) -
              cefrDistance(context?.effectiveCefrLevel, b.scenario.cefrLevel) ||
            a.order - b.order,
        )
        .map(({ scenario }) => scenario)
    );
  }, [
    scenarios,
    selectedCategory,
    selectedCefr,
    searchQuery,
    context?.effectiveCefrLevel,
  ]);

  const handleSelectScenario = (
    scenario: AiScenarioPreset,
    options?: StartOptions,
  ) => {
    if (isLoadingSession) return;

    if (currentScenarioId) {
      if (scenario.id === currentScenarioId) {
        onCancelChange?.();
        return;
      }
      if (hasUserTurns) {
        setPendingScenario(scenario);
        return;
      }
    }

    onStartSession(scenario, options);
  };

  const handleConfirmStart = () => {
    if (pendingScenario) {
      const target = pendingScenario;
      setPendingScenario(null);
      onStartSession(target);
    }
  };

  const recommended = recommendation.recommendedScenario;
  const showHero =
    activeTab === "topics" && selectedCategory === "All" && !searchQuery;
  const showRecommended =
    !unfinished || unfinished.scenario.id !== recommended.id;

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8 pb-12">
        <header className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1
              id={titleId}
              className="text-3xl font-bold tracking-tight text-ink"
            >
              Speaking
            </h1>
            <p className="mt-1 max-w-xl text-[15px] text-ink-muted">
              Talk with an AI partner in real situations and get feedback on
              grammar and pronunciation.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Speaking"
            className="flex w-full gap-0.5 rounded-xl border border-line bg-white p-1 sm:w-auto"
          >
            {(
              [
                ["topics", "Topics", scenarios.length],
                ["history", "History", undefined],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors sm:flex-initial",
                  activeTab === id
                    ? "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {label}
                {count !== undefined && (
                  <span className="rounded-full bg-slate-100 px-2 text-[13px] text-ink-muted">
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {onCancelChange && (
            <button
              type="button"
              onClick={onCancelChange}
              disabled={isLoadingSession}
              className="absolute -top-2 right-0 grid size-10 cursor-pointer place-items-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
              aria-label="Close"
            >
              <X size={20} />
            </button>
          )}
        </header>

        {errorMessage && (
          <div
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
            <span className="font-medium leading-relaxed">{errorMessage}</span>
          </div>
        )}

        {activeTab === "topics" && (
          <div className="space-y-8">
            {showHero && (
              <section
                aria-label="Start here"
                className={cn(
                  "grid gap-4",
                  unfinished && showRecommended && "lg:grid-cols-[1.25fr_1fr]",
                )}
              >
                {unfinished && (
                  <ContinueCard
                    scenario={unfinished.scenario}
                    session={unfinished.session}
                    disabled={isLoadingSession}
                    onContinue={() => handleSelectScenario(unfinished.scenario)}
                    onStartOver={() =>
                      handleSelectScenario(unfinished.scenario, {
                        forceNew: true,
                      })
                    }
                  />
                )}
                {showRecommended && (
                  <RecommendedCard
                    scenario={recommended}
                    reason={recommendation.reason}
                    isLoading={isLoadingSession}
                    onStart={() => handleSelectScenario(recommended)}
                  />
                )}
              </section>
            )}

            <section aria-label="All topics" className="space-y-4">
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    size={18}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
                    aria-hidden
                  />
                  <label htmlFor={`${titleId}-search`} className="sr-only">
                    Search topics
                  </label>
                  <input
                    id={`${titleId}-search`}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search topics, roles or keywords"
                    className="h-11 w-full rounded-xl border border-line-dark bg-white pl-11 pr-10 text-sm text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/25"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                <label className="sr-only" htmlFor={`${titleId}-level`}>
                  Level
                </label>
                <select
                  id={`${titleId}-level`}
                  value={selectedCefr}
                  onChange={(e) => setSelectedCefr(e.target.value)}
                  className="h-11 cursor-pointer rounded-xl border border-line-dark bg-white px-3 text-sm text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/25"
                >
                  <option value="All">All levels</option>
                  <option value="A1">A1 · Beginner</option>
                  <option value="A2">A2 · Elementary</option>
                  <option value="B1">B1 · Intermediate</option>
                  <option value="B2">B2 · Upper intermediate</option>
                </select>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={cn(
                        "min-h-9 cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                        active
                          ? "border-brand-800 bg-brand-800 text-white"
                          : "border-line bg-white text-ink-muted hover:border-brand-300 hover:text-ink",
                      )}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <p className="text-[13px] font-semibold text-ink-muted">
                {filteredScenarios.length}{" "}
                {filteredScenarios.length === 1
                  ? "conversation"
                  : "conversations"}
                {statedLevel(context)
                  ? ` · ${statedLevel(context)} first`
                  : ""}
              </p>

              {filteredScenarios.length === 0 ? (
                <div className="space-y-2 rounded-2xl border border-dashed border-line-dark bg-white/70 p-12 text-center">
                  <Search size={28} className="mx-auto text-ink-subtle" />
                  <p className="text-base font-semibold text-ink">
                    No matching topics
                  </p>
                  <p className="text-sm text-ink-muted">
                    Try different words or clear the level filter.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("All");
                      setSelectedCefr("All");
                    }}
                    className="mt-2"
                  >
                    Reset filters
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {filteredScenarios.map((scenario) => (
                    <ScenarioCard
                      key={scenario.id}
                      scenario={scenario}
                      progress={progress.get(scenario.id)}
                      isCurrent={scenario.id === currentScenarioId}
                      disabled={isLoadingSession}
                      onSelect={() => handleSelectScenario(scenario)}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "history" && (
          <AiSessionHistoryView
            context={context}
            onPracticeMistakes={(sessionId) => onNavigateToWorkout?.(sessionId)}
            onContinue={(scenarioId) => {
              const scenario = scenarios.find((x) => x.id === scenarioId);
              if (scenario) handleSelectScenario(scenario);
            }}
            canContinue={(scenarioId) =>
              !currentScenarioId && scenarios.some((x) => x.id === scenarioId)
            }
            onStartNewSession={() => setActiveTab("topics")}
          />
        )}
      </div>

      {pendingScenario && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${titleId}-switch`}
            className="w-full max-w-[440px] space-y-4 rounded-2xl border border-line bg-white p-6 shadow-md"
          >
            <h2
              id={`${titleId}-switch`}
              className="text-lg font-semibold text-ink"
            >
              Switch to &ldquo;{pendingScenario.title}&rdquo;?
            </h2>
            <p className="text-sm leading-relaxed text-ink-muted">
              Your current call ends here. What you said so far stays in your
              history.
            </p>
            <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPendingScenario(null)}
                disabled={isLoadingSession}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmStart}
                disabled={isLoadingSession}
              >
                {isLoadingSession ? "Connecting…" : "Switch topic"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ContinueCard({
  scenario,
  session,
  disabled,
  onContinue,
  onStartOver,
}: {
  scenario: AiScenarioPreset;
  session: StudentAiPracticeSessionSummary;
  disabled: boolean;
  onContinue: () => void;
  onStartOver: () => void;
}) {
  const max = session.maxUserTurns ?? 0;
  // The opening line is the AI's; after that each of the learner's turns adds two lines.
  const turns = Math.min(max || Infinity, Math.floor(session.turnsCount / 2));
  const goalsTotal = session.goalsTotal ?? 0;

  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:flex-row sm:items-center sm:gap-5">
      <Portrait
        scenario={scenario}
        className="size-20 rounded-2xl sm:size-24"
      />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-muted">
          <span className="size-2 rounded-full bg-accent-600" aria-hidden />
          Continue your call
        </p>
        <h2 className="mt-1 truncate text-xl font-semibold text-ink">
          {scenario.title}
        </h2>
        <p className="truncate text-sm text-ink-muted">
          {personaLine(scenario)}
        </p>
        {max > 0 && (
          <>
            <div
              role="progressbar"
              aria-label="Turns used"
              aria-valuenow={turns}
              aria-valuemin={0}
              aria-valuemax={max}
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className="h-full rounded-full bg-brand-600"
                style={{ width: `${Math.min(100, (turns / max) * 100)}%` }}
              />
            </div>
            <p className="mt-1.5 flex justify-between text-[13px] text-ink-muted">
              <span>
                Turn {turns} of {max}
              </span>
              {goalsTotal > 0 && (
                <span>
                  {session.goalsDone ?? 0} of {goalsTotal} goals
                </span>
              )}
            </p>
          </>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="primary"
            icon={Mic}
            disabled={disabled}
            onClick={onContinue}
          >
            Continue call
          </Button>
          <Button variant="ghost" disabled={disabled} onClick={onStartOver}>
            Start over
          </Button>
        </div>
      </div>
    </article>
  );
}

function RecommendedCard({
  scenario,
  reason,
  isLoading,
  onStart,
}: {
  scenario: AiScenarioPreset;
  reason?: string;
  isLoading: boolean;
  onStart: () => void;
}) {
  return (
    <article className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-line bg-white p-5">
      <div className="flex items-center gap-4">
        <Portrait scenario={scenario} className="size-16 rounded-2xl" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink-muted">
            Recommended for you
          </p>
          <h2 className="truncate text-lg font-semibold text-ink">
            {scenario.title}
          </h2>
          <p className="truncate text-sm text-ink-muted">
            {personaLine(scenario)}
          </p>
        </div>
      </div>
      <p className="text-sm text-ink-muted">{reason || scenario.description}</p>
      <div>
        <Button
          variant="outline"
          icon={isLoading ? Loader2 : ArrowRight}
          disabled={isLoading}
          onClick={onStart}
        >
          {isLoading ? "Connecting…" : "Start call"}
        </Button>
      </div>
    </article>
  );
}

function ScenarioCard({
  scenario,
  progress,
  isCurrent,
  disabled,
  onSelect,
}: {
  scenario: AiScenarioPreset;
  progress?: TopicProgress;
  isCurrent: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const label = isCurrent
    ? "Back to call"
    : progress?.state === "active"
      ? "Continue"
      : progress?.state === "done"
        ? "Again"
        : "Start";

  return (
    <article
      className={cn(
        "relative flex min-w-0 flex-col gap-3 rounded-2xl border bg-white p-4 transition-colors hover:border-brand-300",
        isCurrent ? "border-brand-600 ring-2 ring-brand-600/20" : "border-line",
      )}
    >
      <div className="flex items-center gap-3.5">
        <Portrait scenario={scenario} className="size-14 rounded-2xl" />
        <div className="min-w-0">
          <h3 className="truncate text-[17px] font-semibold leading-6 text-ink">
            {scenario.title}
          </h3>
          <p className="truncate text-sm text-ink-muted">
            {personaLine(scenario)}
          </p>
        </div>
      </div>

      <p className="line-clamp-2 min-h-10 text-sm text-ink-muted">
        {scenario.description}
      </p>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
        <span className="flex min-w-0 items-center gap-2">
          <LevelChip level={scenario.cefrLevel} />
          <StatusText progress={progress} />
          {scenario.estimatedMinutes && (
            <span className="text-[13px] text-ink-muted">
              · {scenario.estimatedMinutes} min
            </span>
          )}
        </span>
        <Button
          variant={isCurrent ? "primary" : "outline"}
          size="sm"
          disabled={disabled}
          onClick={onSelect}
          aria-label={`${label}: ${scenario.title}`}
          className="shrink-0 after:absolute after:inset-0 after:rounded-2xl after:content-['']"
        >
          {label}
        </Button>
      </div>
    </article>
  );
}
