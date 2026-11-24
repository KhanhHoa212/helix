import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Coffee,
  Globe,
  GraduationCap,
  Loader2,
  Mic,
  Plane,
  RotateCcw,
  Search,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  DEFAULT_SCENARIOS,
  cefrDistance,
  recommendScenario,
  getLocalizedScenario,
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

/** What the learner has already done with one topic, from the latest of their calls. */
interface TopicProgress {
  state: "new" | "tried" | "active" | "done";
  score?: number | null;
}

function buildProgress(
  sessions: StudentAiPracticeSessionSummary[],
): Map<string, TopicProgress> {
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

function CategoryGlyph({
  category,
  size = 18,
  className,
}: {
  category?: string;
  size?: number;
  className?: string;
}) {
  if (category === "Travel") return <Plane size={size} className={className} />;
  if (category === "Workplace") return <Briefcase size={size} className={className} />;
  if (category === "Academic") return <GraduationCap size={size} className={className} />;
  if (category === "Social") return <Users size={size} className={className} />;
  return <Coffee size={size} className={className} />;
}

function getVoiceAccentBadge(
  voiceName: string | undefined,
  t: (key: string, def?: string) => string,
) {
  const us = t("studentHome:lobby.accentUS", "US Accent");
  const uk = t("studentHome:lobby.accentUK", "UK Accent");
  const au = t("studentHome:lobby.accentAU", "AU Accent");
  if (!voiceName) return { flag: "🇺🇸", label: us };
  if (voiceName.includes("GB") || voiceName.includes("UnitedKingdom")) {
    return { flag: "🇬🇧", label: uk };
  }
  if (voiceName.includes("AU") || voiceName.includes("Australia")) {
    return { flag: "🇦🇺", label: au };
  }
  return { flag: "🇺🇸", label: us };
}

function personaLine(scenario: AiScenarioPreset) {
  const name = scenario.characterName || scenario.aiRole;
  return name === scenario.aiRole
    ? scenario.aiRole
    : `${name} · ${scenario.aiRole}`;
}

export function AiTopicLobby({
  scenarios = DEFAULT_SCENARIOS,
  context,
  currentScenarioId,
  hasUserTurns = false,
  isLoadingSession = false,
  errorMessage = null,
  onStartSession,
  onNavigateToWorkout,
  onCancelChange,
}: AiTopicLobbyProps) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");

  const localizedScenarios = useMemo(
    () => scenarios.map((s) => getLocalizedScenario(s, isVi)),
    [scenarios, isVi],
  );

  const categories = useMemo(
    () => [
      { id: "All" as const, label: t("studentHome:lobby.catAll", "All Topics"), icon: Globe },
      { id: "Daily Life" as const, label: t("studentHome:lobby.catDailyLife", "Daily Life"), icon: Coffee },
      { id: "Travel" as const, label: t("studentHome:lobby.catTravel", "Travel & Hospitality"), icon: Plane },
      { id: "Workplace" as const, label: t("studentHome:lobby.catWorkplace", "Workplace & Career"), icon: Briefcase },
      { id: "Academic" as const, label: t("studentHome:lobby.catAcademic", "Academic & Study"), icon: GraduationCap },
      { id: "Social" as const, label: t("studentHome:lobby.catSocial", "Social & Friends"), icon: Users },
    ],
    [t],
  );

  const titleId = useId();
  const [activeTab, setActiveTab] = useState<"topics" | "history">("topics");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState<AiTopicCategory>("All");
  const [selectedCefr, setSelectedCefr] = useState<string>("All");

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
    () => recommendScenario(context, localizedScenarios, sessions),
    [context, localizedScenarios, sessions],
  );
  const progress = useMemo(() => buildProgress(sessions), [sessions]);

  const unfinished = useMemo(() => {
    if (currentScenarioId) return null;
    const session = sessions.find(
      (s) =>
        s.status === "Active" && localizedScenarios.some((x) => x.id === s.scenarioId),
    );
    if (!session) return null;
    return {
      session,
      scenario: localizedScenarios.find((x) => x.id === session.scenarioId)!,
    };
  }, [sessions, localizedScenarios, currentScenarioId]);

  const filteredScenarios = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return localizedScenarios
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
      .map((scenario, order) => ({ scenario, order }))
      .sort(
        (a, b) =>
          cefrDistance(context?.effectiveCefrLevel, a.scenario.cefrLevel) -
          cefrDistance(context?.effectiveCefrLevel, b.scenario.cefrLevel) ||
          a.order - b.order,
      )
      .map(({ scenario }) => scenario);
  }, [
    localizedScenarios,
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
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8 bg-slate-50/40">
      <div className="mx-auto max-w-6xl space-y-6 pb-12">
        {/* Header: Title and Primary Navigation */}
        <header className="relative flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1
              id={titleId}
              className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900"
            >
              {t("studentHome:lobby.title", "Speaking Practice")}
            </h1>
            <p className="mt-1 max-w-xl text-sm text-slate-600 leading-relaxed">
              {t(
                "studentHome:lobby.subtitle",
                "Practice realistic English conversations with AI partners and receive structured pronunciation and grammar coaching.",
              )}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Speaking sections"
            className="flex w-full gap-1 rounded-lg border border-slate-200 bg-slate-100/70 p-1 sm:w-auto"
          >
            {(
              [
                [
                  "topics",
                  t("studentHome:lobby.tabScenarios", "Roleplay Scenarios"),
                  localizedScenarios.length,
                ],
                [
                  "history",
                  t("studentHome:lobby.tabHistory", "Practice History"),
                  undefined,
                ],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:flex-initial",
                  activeTab === id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <span>{label}</span>
                {count !== undefined && (
                  <span className="rounded bg-slate-200/70 px-1.5 py-0.2 text-[11px] font-medium text-slate-600">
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
              className="absolute -top-1 right-0 grid size-8 cursor-pointer place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          )}
        </header>

        {errorMessage && (
          <div
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 shadow-2xs"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
            <span className="font-medium leading-relaxed">{errorMessage}</span>
          </div>
        )}

        {activeTab === "topics" && (
          <div className="space-y-6">
            {/* Featured Showcase: Recommended or In-Progress Session */}
            {showHero && (
              <section
                aria-label="Featured practice"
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
                  <RecommendedHeroCard
                    scenario={recommended}
                    reason={recommendation.reason}
                    isLoading={isLoadingSession}
                    onStart={() => handleSelectScenario(recommended)}
                  />
                )}
              </section>
            )}

            {/* Filter and Browse Section */}
            <section aria-label="Browse all topics" className="space-y-4">
              {/* Search Bar & Level Selector */}
              <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    aria-hidden
                  />
                  <label htmlFor={`${titleId}-search`} className="sr-only">
                    Search scenarios
                  </label>
                  <input
                    id={`${titleId}-search`}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t(
                      "studentHome:lobby.searchPlaceholder",
                      "Search by topic, AI role, or keywords…",
                    )}
                    className="h-9 sm:h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 shadow-2xs transition"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded text-slate-400 hover:text-slate-700"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Level selector */}
                <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/70 p-1">
                  {["All", "A1", "A2", "B1", "B2"].map((lvl) => {
                    const active = selectedCefr === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSelectedCefr(lvl)}
                        className={cn(
                          "h-7 sm:h-8 px-2.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap",
                          active
                            ? "bg-white text-slate-900 shadow-2xs font-semibold"
                            : "text-slate-600 hover:text-slate-900",
                        )}
                      >
                        {lvl === "All"
                          ? t("studentHome:lobby.allLevels", "All Levels")
                          : lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category Filter Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={cn(
                        "flex items-center gap-1.5 min-h-8 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                        active
                          ? "border border-brand-300 bg-brand-50 text-brand-700 shadow-2xs"
                          : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
                      )}
                    >
                      <CategoryGlyph
                        category={cat.id}
                        size={13}
                        className={active ? "text-brand-600" : "text-slate-400"}
                      />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>
                  {t("studentHome:lobby.showingCount", {
                    count: filteredScenarios.length,
                    item:
                      filteredScenarios.length === 1
                        ? t("studentHome:lobby.scenario_one", "scenario")
                        : t("studentHome:lobby.scenario_other", "scenarios"),
                    defaultValue: `Showing ${filteredScenarios.length} scenarios`,
                  })}
                </span>
                {statedLevel(context) && (
                  <span className="text-slate-600">
                    {t("studentHome:lobby.targetLevel", "Target level:")}{" "}
                    <strong className="font-semibold text-slate-900">
                      {statedLevel(context)}
                    </strong>
                  </span>
                )}
              </div>

              {/* Scenario Cards Grid */}
              {filteredScenarios.length === 0 ? (
                <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
                  <div className="mx-auto grid size-10 place-items-center rounded-lg bg-slate-100 text-slate-400">
                    <Search size={18} />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {t(
                      "studentHome:lobby.noMatchingTitle",
                      "No matching scenarios found",
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t(
                      "studentHome:lobby.noMatchingDesc",
                      "Try different keywords or clear your level and category filters.",
                    )}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("All");
                      setSelectedCefr("All");
                    }}
                    className="mt-1 text-xs"
                  >
                    {t("studentHome:lobby.resetFilters", "Reset all filters")}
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
            onPracticeMistakes={(sessionId) => onNavigateToWorkout?.(sessionId)}
            onContinue={(scenarioId) => {
              const scenario = localizedScenarios.find((x) => x.id === scenarioId);
              if (scenario) handleSelectScenario(scenario);
            }}
            canContinue={(scenarioId) =>
              !currentScenarioId &&
              localizedScenarios.some((x) => x.id === scenarioId)
            }
            onStartNewSession={() => setActiveTab("topics")}
          />
        )}
      </div>

      {/* Confirmation Dialog on switching scenario */}
      {pendingScenario && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${titleId}-switch`}
            className="w-full max-w-[420px] space-y-3.5 rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <h2
              id={`${titleId}-switch`}
              className="text-base font-bold text-slate-900"
            >
              {t("studentHome:lobby.switchTitle", {
                title: pendingScenario.title,
                defaultValue: `Switch to “${pendingScenario.title}”?`,
              })}
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600">
              {t(
                "studentHome:lobby.switchDesc",
                "Your active speaking session will end. All your turns and evaluated pronunciation scores are safely stored in your history.",
              )}
            </p>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPendingScenario(null)}
                disabled={isLoadingSession}
                className="text-xs"
              >
                {t("studentHome:lobby.cancel", "Cancel")}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmStart}
                disabled={isLoadingSession}
                className="text-xs font-semibold"
              >
                {isLoadingSession
                  ? t("studentHome:lobby.connecting", "Connecting…")
                  : t("studentHome:lobby.switchConfirm", "Switch scenario")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Featured Hero Recommendation Card */
function RecommendedHeroCard({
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
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const accent = getVoiceAccentBadge(scenario.voiceName, t);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
      <div className="flex flex-col justify-between h-full gap-4">
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
              {t("studentHome:lobby.recommendedBadge", "Recommended for you")}
            </span>
            <span className="text-xs text-slate-500">
              Level {scenario.cefrLevel} · {accent.flag} {accent.label}
            </span>
          </div>

          <div className="mt-3 flex items-start gap-3.5">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
              <CategoryGlyph category={scenario.category} size={20} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
                {scenario.title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t("studentHome:lobby.roleplayWith", {
                  persona: personaLine(scenario),
                  defaultValue: `Roleplay with ${personaLine(scenario)}`,
                })}
              </p>
            </div>
          </div>

          <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
            {reason || scenario.description}
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3.5">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Clock size={13} className="text-slate-400" />
            <span>{scenario.estimatedMinutes ?? 5} min</span>
            <span>·</span>
            <span>{scenario.category}</span>
          </div>

          <Button
            variant="primary"
            icon={isLoading ? Loader2 : ArrowRight}
            disabled={isLoading}
            onClick={onStart}
            className="rounded-lg text-xs font-semibold px-4 py-2"
          >
            {isLoading
              ? t("studentHome:lobby.starting", "Starting…")
              : t("studentHome:lobby.startRoleplay", "Start Roleplay")}
          </Button>
        </div>
      </div>
    </article>
  );
}

/** In-progress call resume card */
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
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const max = session.maxUserTurns ?? 0;
  const turns = Math.min(max || Infinity, Math.floor(session.turnsCount / 2));
  const goalsTotal = session.goalsTotal ?? 0;
  const accent = getVoiceAccentBadge(scenario.voiceName, t);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
      <div className="flex flex-col justify-between h-full gap-4">
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <span className="size-2 rounded-full bg-emerald-500" />
              <span>
                {t(
                  "studentHome:lobby.continueSession",
                  "Resume in-progress conversation",
                )}
              </span>
            </span>
            <span className="text-xs text-slate-500">
              Level {scenario.cefrLevel} · {accent.flag} {accent.label}
            </span>
          </div>

          <div className="mt-3 flex items-start gap-3.5">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
              <CategoryGlyph category={scenario.category} size={20} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
                {scenario.title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t("studentHome:lobby.roleplayWith", {
                  persona: personaLine(scenario),
                  defaultValue: `With ${personaLine(scenario)}`,
                })}
              </p>
            </div>
          </div>

          {max > 0 && (
            <div className="mt-3.5 space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${Math.min(100, (turns / max) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  Turn {turns} of {max}
                </span>
                {goalsTotal > 0 && (
                  <span className="text-emerald-700 font-medium">
                    {session.goalsDone ?? 0}/{goalsTotal} goals done
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 border-t border-slate-100 pt-3.5">
          <Button
            variant="primary"
            icon={Mic}
            disabled={disabled}
            onClick={onContinue}
            className="rounded-lg text-xs font-semibold px-4 py-2"
          >
            {t("studentHome:lobby.resumeCall", "Resume Call")}
          </Button>
          <Button
            variant="ghost"
            icon={RotateCcw}
            disabled={disabled}
            onClick={onStartOver}
            className="rounded-lg text-xs text-slate-500 hover:text-slate-800"
          >
            {t("studentHome:lobby.startOver", "Start over")}
          </Button>
        </div>
      </div>
    </article>
  );
}

/** Refined Scenario Card following Professional Minimalism */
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
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const accent = getVoiceAccentBadge(scenario.voiceName, t);
  const isCompleted = progress?.state === "done";
  const score = progress?.score;

  return (
    <article
      className={cn(
        "group relative flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors shadow-2xs",
        isCurrent
          ? "border-brand-500 ring-1 ring-brand-500"
          : "border-slate-200 hover:border-slate-300",
      )}
    >
      <div>
        {/* Top Metadata Row: clean inline metadata without excessive pills */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Level {scenario.cefrLevel} · {accent.flag} {accent.label}
          </span>
          {isCompleted && (
            <span className="flex items-center gap-1 font-medium text-emerald-700">
              <CheckCircle2 size={13} />
              <span>
                {score != null
                  ? `${score} pts`
                  : t("studentHome:lobby.completedBadge", "Completed")}
              </span>
            </span>
          )}
        </div>

        {/* Title & AI Role */}
        <div className="mt-3">
          <h3 className="text-base font-semibold text-slate-900 group-hover:text-brand-700 transition-colors">
            {scenario.title}
          </h3>
          <p className="text-xs text-slate-500 font-normal mt-0.5">
            {t("studentHome:lobby.roleplayWith", {
              persona: personaLine(scenario),
              defaultValue: `With ${personaLine(scenario)}`,
            })}
          </p>
        </div>

        {/* Description */}
        <p className="mt-2 text-sm text-slate-600 leading-normal line-clamp-2 min-h-[40px]">
          {scenario.description}
        </p>

        {/* Focus tags: subtle and unobtrusive */}
        {scenario.focusTags && scenario.focusTags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {scenario.focusTags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/70 px-1.5 py-0.5 rounded"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Card Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-400 font-normal">
          {scenario.estimatedMinutes ?? 5} min
        </span>

        <button
          type="button"
          disabled={disabled}
          onClick={onSelect}
          className={cn(
            "inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
            isCurrent
              ? "bg-brand-600 text-white hover:bg-brand-700"
              : isCompleted
                ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                : "bg-white border border-slate-200 text-slate-700 hover:border-brand-500 hover:text-brand-700",
          )}
        >
          <span>
            {isCurrent
              ? t("studentHome:lobby.resumeCall", "Resume")
              : isCompleted
                ? t("studentHome:lobby.startOver", "Practice again")
                : t("studentHome:lobby.startRoleplay", "Start")}
          </span>
          <ArrowRight
            size={13}
            className="text-slate-400 group-hover:translate-x-0.5 transition-transform"
          />
        </button>
      </div>
    </article>
  );
}
