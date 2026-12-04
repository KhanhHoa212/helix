import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  Briefcase,
  CheckCircle2,
  Clock,
  Coffee,
  Drama,
  Globe,
  GraduationCap,
  History,
  Loader2,
  Mic,
  Plane,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  DEFAULT_SCENARIOS,
  recommendScenario,
  getLocalizedScenario,
} from "../data/scenarios";
import { FREE_CHAT_SCENARIO, isFreeChat } from "../data/freeChat";
import { AiSessionHistoryView } from "./AiSessionHistoryView";
import { FreeChatPanel } from "./FreeChatPanel";
import type {
  AiScenarioPreset,
  AiTopicCategory,
  StudentAiContextSummary,
  StudentAiPracticeSessionSummary,
} from "../types";

type StartOptions = { forceNew?: boolean };

export type LobbyTab = "topics" | "free" | "history";

interface AiTopicLobbyProps {
  /** The tab shown first (default: the topics). Leaving a free speaking conversation reopens the free tab. */
  initialTab?: LobbyTab;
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

const CATEGORIES: { id: AiTopicCategory; icon: LucideIcon }[] = [
  { id: "All", icon: Globe },
  { id: "Daily Life", icon: Coffee },
  { id: "Travel", icon: Plane },
  { id: "Workplace", icon: Briefcase },
  { id: "Academic", icon: GraduationCap },
  { id: "Social", icon: Users },
];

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
  if (category === "Workplace")
    return <Briefcase size={size} className={className} />;
  if (category === "Academic")
    return <GraduationCap size={size} className={className} />;
  if (category === "Social") return <Users size={size} className={className} />;
  return <Coffee size={size} className={className} />;
}

function getVoiceAccentKey(voiceName?: string): "us" | "uk" | "au" {
  if (!voiceName) return "us";
  if (voiceName.includes("GB") || voiceName.includes("UnitedKingdom")) return "uk";
  if (voiceName.includes("AU") || voiceName.includes("Australia")) return "au";
  return "us";
}

function formatRecommendationReason(
  reason: string | undefined,
  scenario: AiScenarioPreset,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (!reason) return scenario.description || "";
  if (reason.includes("completed every")) {
    return t("studentHome:roleplay.hero.reasons.completedAll");
  }
  if (reason.includes("started this topic but did not finish")) {
    return t("studentHome:roleplay.hero.reasons.resumeUnfinished");
  }
  if (reason.includes("not tried yet")) {
    return t("studentHome:roleplay.hero.reasons.newTopic");
  }
  return scenario.description || reason;
}

function personaLine(scenario: AiScenarioPreset) {
  const name = scenario.characterName || scenario.aiRole;
  return name === scenario.aiRole
    ? scenario.aiRole
    : `${name} · ${scenario.aiRole}`;
}

export function AiTopicLobby({
  initialTab = "topics",
  scenarios: rawScenarios = DEFAULT_SCENARIOS,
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
  // Scenario titles and descriptions follow the UI language.
  const scenarios = useMemo(
    () => rawScenarios.map((s) => getLocalizedScenario(s, isVi)),
    [rawScenarios, isVi],
  );
  const titleId = useId();
  const [activeTab, setActiveTab] = useState<LobbyTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState<AiTopicCategory>("All");

  const [pendingScenario, setPendingScenario] = useState<{
    scenario: AiScenarioPreset;
    options?: StartOptions;
  } | null>(null);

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

  // The learner's unfinished free chat (it is not a topic, so the topic list never offers it).
  const unfinishedFreeChat = useMemo(
    () =>
      currentScenarioId
        ? null
        : (sessions.find(
            (s) => s.status === "Active" && isFreeChat(s.scenarioId),
          ) ?? null),
    [sessions, currentScenarioId],
  );
  const freeChat = useMemo(
    () => getLocalizedScenario(FREE_CHAT_SCENARIO, isVi),
    [isVi],
  );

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
    return scenarios
      .filter((s) => {
        if (selectedCategory !== "All" && s.category !== selectedCategory) {
          return false;
        }
        if (!query) return true;
        return (
          s.title.toLowerCase().includes(query) ||
          s.aiRole.toLowerCase().includes(query) ||
          (s.description?.toLowerCase().includes(query) ?? false) ||
          (s.focusTags?.some((tag) => tag.toLowerCase().includes(query)) ??
            false)
        );
      })
  }, [scenarios, selectedCategory, searchQuery]);

  const handleSelectScenario = (
    scenario: AiScenarioPreset,
    options?: StartOptions,
  ) => {
    if (isLoadingSession) return;

    if (currentScenarioId) {
      // Choosing the topic you are already in just closes the list; a new free chat (forceNew) is a real change.
      if (scenario.id === currentScenarioId && !options?.forceNew) {
        onCancelChange?.();
        return;
      }
      if (hasUserTurns) {
        setPendingScenario({ scenario, options });
        return;
      }
    }

    onStartSession(scenario, options);
  };

  // The free chat tab hands over a preset in English; the call uses it in the UI language like the topics.
  const handleStartFreeChat = (
    scenario: AiScenarioPreset,
    options?: StartOptions,
  ) =>
    handleSelectScenario(
      { ...scenario, title: freeChat.title, description: freeChat.description },
      options,
    );

  const handleConfirmStart = () => {
    if (pendingScenario) {
      const { scenario, options } = pendingScenario;
      setPendingScenario(null);
      onStartSession(scenario, options);
    }
  };

  const recommended = recommendation.recommendedScenario;
  const showHero =
    activeTab === "topics" && selectedCategory === "All" && !searchQuery;
  const showRecommended =
    !unfinished || unfinished.scenario.id !== recommended.id;

  return (
    <div className="w-full px-[clamp(16px,2.5vw,48px)] py-6 sm:py-8 bg-canvas">
      <div className="mx-auto w-full max-w-[1480px] space-y-6 pb-12">
        {/* Header: Title and Primary Navigation */}
        <header className="relative flex flex-wrap items-end justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-900 shadow-2xs">
              <Mic size={13} className="text-sky-600" aria-hidden />
              <span>{t("studentHome:roleplay.headerTitle")}</span>
            </div>
            <h1
              id={titleId}
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900"
            >
              {t("studentHome:roleplay.title")}
            </h1>
            <p className="max-w-2xl text-xs sm:text-sm text-slate-600 leading-relaxed">
              {t("studentHome:roleplay.subtitle")}
            </p>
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

        {/* The three modes of AI Speaking, side by side and equally prominent. */}
        <div
          role="tablist"
          aria-label={t("studentHome:roleplay.title")}
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {(
            [
              {
                id: "topics",
                icon: Drama,
                label: t("studentHome:roleplay.tabScenarios"),
                desc: t("studentHome:roleplay.tabScenariosDesc"),
                count: scenarios.length,
                tone: "sky",
              },
              {
                id: "free",
                icon: AudioLines,
                label: t("studentHome:freeChat.tab"),
                desc: t("studentHome:freeChat.tabDesc"),
                count: undefined,
                tone: "indigo",
              },
              {
                id: "history",
                icon: History,
                label: t("studentHome:roleplay.tabHistory"),
                desc: t("studentHome:roleplay.tabHistoryDesc"),
                count: undefined,
                tone: "emerald",
              },
            ] as const
          ).map(({ id, icon: Icon, label, desc, count, tone }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "group flex cursor-pointer items-center gap-3.5 rounded-2xl border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                  tone === "sky" && "focus-visible:ring-sky-500",
                  tone === "indigo" && "focus-visible:ring-indigo-500",
                  tone === "emerald" && "focus-visible:ring-emerald-500",
                  selected
                    ? cn(
                        "bg-white shadow-md",
                        tone === "sky" && "border-sky-500 ring-4 ring-sky-100",
                        tone === "indigo" && "border-indigo-500 ring-4 ring-indigo-100",
                        tone === "emerald" && "border-emerald-500 ring-4 ring-emerald-100",
                      )
                    : "border-slate-200 bg-white/70 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-sm",
                )}
              >
                <span
                  className={cn(
                    "grid size-12 shrink-0 place-items-center rounded-xl transition-colors",
                    tone === "sky" &&
                      (selected ? "bg-sky-600 text-white" : "bg-sky-50 text-sky-700 group-hover:bg-sky-100"),
                    tone === "indigo" &&
                      (selected ? "bg-indigo-600 text-white" : "bg-indigo-50 text-indigo-700 group-hover:bg-indigo-100"),
                    tone === "emerald" &&
                      (selected ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100"),
                  )}
                >
                  <Icon size={24} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900 sm:text-base">{label}</span>
                    {count !== undefined && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
                        {count}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-slate-600">{desc}</span>
                </span>
              </button>
            );
          })}
        </div>


        {errorMessage && (
          <div
            className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 shadow-2xs"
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
                  "grid gap-5",
                  unfinished && showRecommended && "lg:grid-cols-12",
                )}
              >
                {unfinished && (
                  <div className={cn(showRecommended ? "lg:col-span-6" : "w-full")}>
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
                  </div>
                )}
                {showRecommended && (
                  <div className={cn(unfinished ? "lg:col-span-6" : "w-full")}>
                    <RecommendedHeroCard
                      scenario={recommended}
                      reason={recommendation.reason}
                      isLoading={isLoadingSession}
                      onStart={() => handleSelectScenario(recommended)}
                    />
                  </div>
                )}
              </section>
            )}

            {/* Filter and Browse Section */}
            <section aria-label="Browse all topics" className="space-y-4">
              {/* Search Bar & Level Selector */}
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    aria-hidden
                  />
                  <label htmlFor={`${titleId}-search`} className="sr-only">
                    {t("studentHome:roleplay.searchPlaceholder")}
                  </label>
                  <input
                    id={`${titleId}-search`}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("studentHome:roleplay.searchPlaceholder")}
                    className="h-10 w-full rounded-xl border border-slate-200/90 bg-white pl-10 pr-9 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 shadow-2xs transition"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label={t("studentHome:roleplay.clearSearch")}
                      className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Category Filter Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.id;
                  const labelKey = `studentHome:roleplay.categories.${cat.id}` as const;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={cn(
                        "flex items-center gap-2 min-h-9 cursor-pointer whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all shadow-2xs",
                        active
                          ? "border border-brand-300 bg-brand-50 text-brand-700 shadow-xs ring-1 ring-brand-500/10"
                          : "border border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:bg-slate-50",
                      )}
                    >
                      <CategoryGlyph
                        category={cat.id}
                        size={14}
                        className={active ? "text-brand-600" : "text-slate-400"}
                      />
                      <span>{t(labelKey)}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>
                  {t("studentHome:roleplay.showingCount", {
                    count: filteredScenarios.length,
                  })}
                </span>
                {context?.speakingLevel && (
                  <span className="text-slate-600">
                    {t("studentHome:roleplay.speakingLevel")}{" "}
                    <strong className="font-bold text-slate-900">
                      {context.speakingLevel}
                    </strong>
                  </span>
                )}
              </div>

              {/* Scenario Cards Grid */}
              {filteredScenarios.length === 0 ? (
                <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-2xs max-w-md mx-auto my-8">
                  <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                    <Search size={20} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-bold text-slate-900">
                      {t("studentHome:roleplay.empty.title")}
                    </p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                      {t("studentHome:roleplay.empty.description")}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("All");
                    }}
                    className="mt-2 text-xs font-bold rounded-xl"
                  >
                    {t("studentHome:roleplay.empty.resetFilters")}
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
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

        {activeTab === "free" && (
          <FreeChatPanel
            unfinished={unfinishedFreeChat}
            isCurrent={currentScenarioId === FREE_CHAT_SCENARIO.id}
            isLoading={isLoadingSession}
            onStart={handleStartFreeChat}
          />
        )}

        {activeTab === "history" && (
          <AiSessionHistoryView
            onPracticeMistakes={(sessionId) => onNavigateToWorkout?.(sessionId)}
            onContinue={(scenarioId) => {
              if (isFreeChat(scenarioId)) {
                handleStartFreeChat(FREE_CHAT_SCENARIO);
                return;
              }
              const scenario = scenarios.find((x) => x.id === scenarioId);
              if (scenario) handleSelectScenario(scenario);
            }}
            canContinue={(scenarioId) =>
              !currentScenarioId &&
              (isFreeChat(scenarioId) || scenarios.some((x) => x.id === scenarioId))
            }
            onStartNewSession={() => setActiveTab("topics")}
          />
        )}
      </div>

      {/* Confirmation Dialog on switching scenario */}
      {pendingScenario && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${titleId}-switch`}
            className="w-full max-w-[420px] space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2
              id={`${titleId}-switch`}
              className="text-base font-bold text-slate-900"
            >
              {t("studentHome:roleplay.switchDialog.title", {
                title: pendingScenario.scenario.title,
              })}
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600">
              {t("studentHome:roleplay.switchDialog.description")}
            </p>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPendingScenario(null)}
                disabled={isLoadingSession}
                className="text-xs rounded-xl"
              >
                {t("studentHome:roleplay.switchDialog.cancel")}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmStart}
                disabled={isLoadingSession}
                className="text-xs font-bold rounded-xl shadow-xs"
              >
                {isLoadingSession
                  ? t("studentHome:roleplay.switchDialog.connecting")
                  : t("studentHome:roleplay.switchDialog.confirm")}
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
  const { t } = useTranslation();
  const accentKey = getVoiceAccentKey(scenario.voiceName);
  const accentLabel = t(`studentHome:roleplay.accents.${accentKey}`);
  const localizedReason = formatRecommendationReason(reason, scenario, t);

  return (
    <article className="rounded-[22px] border border-sky-200/80 bg-gradient-to-br from-white via-sky-50/40 to-indigo-50/25 p-5 sm:p-6 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_10px_24px_rgb(8,46,79,0.05)] h-full flex flex-col justify-between gap-4">
      <div className="space-y-4">
        {/* Top Badges */}
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-brand-700 bg-brand-50 px-2.5 py-0.5 rounded-full border border-brand-200/60">
            <Sparkles size={12} className="text-amber-500" aria-hidden />
            <span>{t("studentHome:roleplay.hero.recommendedForYou")}</span>
          </span>
          <span className="text-xs font-bold text-slate-600 bg-white/80 px-2.5 py-0.5 rounded-full border border-slate-200/70 shadow-2xs">
            {accentLabel}
          </span>
        </div>

        {/* Persona Header with Avatar Thumbnail */}
        <div className="flex items-center gap-3.5 sm:gap-4">
          {scenario.avatarUrl ? (
            <img
              src={scenario.avatarUrl}
              alt={scenario.characterName || scenario.title}
              className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl object-cover border-2 border-white shadow-sm ring-1 ring-sky-900/10 shrink-0"
              width={72}
              height={72}
            />
          ) : (
            <div className="grid w-16 h-16 sm:w-18 sm:h-18 shrink-0 place-items-center rounded-2xl bg-sky-100 text-sky-800 shadow-2xs">
              <CategoryGlyph category={scenario.category} size={24} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
              {scenario.title}
            </h2>
            <p className="text-xs font-semibold text-brand-800 mt-1">
              {t("studentHome:roleplay.hero.roleplayWith", {
                persona: personaLine(scenario),
              })}
            </p>
          </div>
        </div>

        {/* Reason / Description */}
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2 min-h-[38px]">
          {localizedReason}
        </p>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-4 border-t border-slate-200/60 pt-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Clock size={13} className="text-slate-400" aria-hidden />
          <span>
            {t("studentHome:roleplay.hero.estimatedMinutes", {
              count: scenario.estimatedMinutes ?? 5,
            })}
          </span>
          {scenario.category && (
            <>
              <span>·</span>
              <span>{t(`studentHome:roleplay.categories.${scenario.category}`)}</span>
            </>
          )}
        </div>

        <Button
          variant="primary"
          icon={isLoading ? Loader2 : ArrowRight}
          disabled={isLoading}
          onClick={onStart}
          className="rounded-xl text-xs font-bold px-4 py-2 shadow-xs cursor-pointer"
        >
          {isLoading
            ? t("studentHome:roleplay.hero.starting")
            : t("studentHome:roleplay.hero.startRoleplay")}
        </Button>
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
  const { t } = useTranslation();
  const max = session.maxUserTurns ?? 0;
  const turns = Math.min(max || Infinity, Math.floor(session.turnsCount / 2));
  const goalsTotal = session.goalsTotal ?? 0;
  const accentKey = getVoiceAccentKey(scenario.voiceName);
  const accentLabel = t(`studentHome:roleplay.accents.${accentKey}`);

  return (
    <article className="rounded-[22px] border border-emerald-200/80 bg-gradient-to-br from-white via-emerald-50/30 to-teal-50/20 p-5 sm:p-6 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_10px_24px_rgb(8,46,79,0.05)] h-full flex flex-col justify-between gap-4">
      <div className="space-y-4">
        {/* Top Badges */}
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>{t("studentHome:roleplay.hero.sessionInProgress")}</span>
          </span>
          <span className="text-xs font-bold text-slate-600 bg-white/80 px-2.5 py-0.5 rounded-full border border-slate-200/70 shadow-2xs">
            {accentLabel}
          </span>
        </div>

        {/* Persona Header with Avatar Thumbnail */}
        <div className="flex items-center gap-3.5 sm:gap-4">
          {scenario.avatarUrl ? (
            <img
              src={scenario.avatarUrl}
              alt={scenario.characterName || scenario.title}
              className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl object-cover border-2 border-white shadow-sm ring-1 ring-emerald-900/10 shrink-0"
              width={72}
              height={72}
            />
          ) : (
            <div className="grid w-16 h-16 sm:w-18 sm:h-18 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 shadow-2xs">
              <CategoryGlyph category={scenario.category} size={24} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
              {scenario.title}
            </h2>
            <p className="text-xs font-semibold text-emerald-800 mt-1">
              {t("studentHome:roleplay.card.withPersona", {
                persona: personaLine(scenario),
              })}
            </p>
          </div>
        </div>

        {/* Progress Bar & Goal Count */}
        {max > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200/50">
              <div
                className="h-full rounded-full bg-emerald-500 shadow-2xs transition-all duration-300"
                style={{ width: `${Math.min(100, (turns / max) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-semibold text-slate-600">
              <span>
                {t("studentHome:roleplay.hero.turnProgress", { turns, max })}
              </span>
              {goalsTotal > 0 && (
                <span className="text-emerald-700 font-bold">
                  {t("studentHome:roleplay.hero.goalsProgress", {
                    done: session.goalsDone ?? 0,
                    total: goalsTotal,
                  })}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer Buttons */}
      <div className="flex items-center gap-3 border-t border-slate-200/60 pt-3.5">
        <Button
          variant="primary"
          icon={Mic}
          disabled={disabled}
          onClick={onContinue}
          className="rounded-xl text-xs font-bold px-4 py-2 shadow-xs cursor-pointer"
        >
          {t("studentHome:roleplay.hero.resumeSpeaking")}
        </Button>
        <Button
          variant="ghost"
          icon={RotateCcw}
          disabled={disabled}
          onClick={onStartOver}
          className="rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          {t("studentHome:roleplay.hero.startOver")}
        </Button>
      </div>
    </article>
  );
}

/** Refined Scenario Card following Bento Persona Aesthetics */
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
  const { t } = useTranslation();
  const accentKey = getVoiceAccentKey(scenario.voiceName);
  const accentLabel = t(`studentHome:roleplay.accents.${accentKey}`);
  const isCompleted = progress?.state === "done";
  const score = progress?.score;

  return (
    <article
      className={cn(
        "group relative flex flex-col justify-between rounded-[22px] border bg-white p-5 sm:p-5.5 transition-all duration-200 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_10px_24px_rgb(8,46,79,0.05)] hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgb(8,46,79,0.08),0_16px_36px_rgb(8,46,79,0.08)]",
        isCurrent
          ? "border-brand-500 ring-2 ring-brand-500/20"
          : "border-[var(--blue-100)] hover:border-brand-300",
      )}
    >
      <div className="space-y-3.5">
        {/* Top Metadata Row: Level badge & Completion state */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="font-semibold text-slate-600 bg-slate-50 px-2.5 py-0.5 rounded-full border border-slate-200/70">
            {accentLabel}
          </span>
          {isCompleted && (
            <span className="flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <CheckCircle2 size={13} aria-hidden />
              <span>
                {score != null
                  ? t("studentHome:roleplay.card.scorePts", { score })
                  : t("studentHome:roleplay.card.completed")}
              </span>
            </span>
          )}
        </div>

        {/* Persona Header with Avatar */}
        <div className="flex items-center gap-3">
          {scenario.avatarUrl ? (
            <img
              src={scenario.avatarUrl}
              alt={scenario.characterName || scenario.title}
              className="w-12 h-12 rounded-2xl object-cover border border-slate-200/80 shadow-2xs shrink-0"
              width={48}
              height={48}
            />
          ) : (
            <div className="grid w-12 h-12 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-600 shadow-2xs">
              <CategoryGlyph category={scenario.category} size={20} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors leading-snug">
              {scenario.title}
            </h3>
            <p className="text-xs font-medium text-slate-500 mt-0.5">
              {t("studentHome:roleplay.card.withPersona", {
                persona: personaLine(scenario),
              })}
            </p>
          </div>
        </div>

        {/* Description */}
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2 min-h-[38px]">
          {scenario.description}
        </p>

        {/* Focus tags: Clean pills without old hashtags */}
        {scenario.focusTags && scenario.focusTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {scenario.focusTags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="text-[11px] font-semibold text-slate-600 bg-slate-50 border border-slate-200/70 px-2 py-0.5 rounded-lg"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Card Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-400 font-medium">
          {t("studentHome:roleplay.card.estimatedMinutes", {
            count: scenario.estimatedMinutes ?? 5,
          })}
        </span>

        <button
          type="button"
          disabled={disabled}
          onClick={onSelect}
          className={cn(
            "inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer shadow-2xs",
            isCurrent
              ? "bg-brand-600 text-white hover:bg-brand-700"
              : isCompleted
                ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                : "bg-brand-50 border border-brand-200 text-brand-700 hover:bg-brand-100/80 hover:text-brand-900",
          )}
        >
          <span>
            {isCurrent
              ? t("studentHome:roleplay.card.resume")
              : isCompleted
                ? t("studentHome:roleplay.card.practiceAgain")
                : t("studentHome:roleplay.card.start")}
          </span>
          <ArrowRight
            size={13}
            className="text-current group-hover:translate-x-0.5 transition-transform"
            aria-hidden
          />
        </button>
      </div>
    </article>
  );
}
