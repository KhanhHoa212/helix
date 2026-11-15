import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  Compass,
  Filter,
  Globe,
  GraduationCap,
  History,
  Layers,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  DEFAULT_SCENARIOS,
  cefrDistance,
  recommendScenario,
} from "../data/scenarios";
import { AiSessionHistoryView } from "./AiSessionHistoryView";
import type {
  AiScenarioPreset,
  AiTopicCategory,
  StudentAiContextSummary,
} from "../types";

interface AiTopicLobbyProps {
  scenarios?: AiScenarioPreset[];
  context?: StudentAiContextSummary | null;
  currentScenarioId?: string;
  hasUserTurns?: boolean;
  isLoadingSession?: boolean;
  errorMessage?: string | null;
  onStartSession: (scenario: AiScenarioPreset) => void;
  onNavigateToWorkout?: (sessionId: number) => void;
  onCancelChange?: () => void;
}

const CATEGORIES: {
  id: AiTopicCategory;
  label: string;
  icon: typeof Compass;
}[] = [
  { id: "All", label: "All Topics", icon: Layers },
  { id: "Daily Life", label: "Daily Life", icon: Users },
  { id: "Travel", label: "Travel & Places", icon: Globe },
  { id: "Workplace", label: "Workplace & Career", icon: Briefcase },
  { id: "Academic", label: "Academic & Goals", icon: GraduationCap },
  { id: "Social", label: "Social & Hobbies", icon: BookOpen },
];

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

  // Recommendation engine
  const { data: recentSessions } = useQuery({
    queryKey: ["ai-practice", "sessions", "recent"],
    queryFn: () => aiPracticeApi.getSessions({ pageNumber: 1, pageSize: 100 }),
  });
  const recommendation = useMemo(
    () => recommendScenario(context, scenarios, recentSessions?.items),
    [context, scenarios, recentSessions?.items],
  );

  // Filtered scenarios
  const filteredScenarios = useMemo(() => {
    return (
      scenarios
        .filter((s) => {
          // Category filter
          if (selectedCategory !== "All" && s.category !== selectedCategory) {
            return false;
          }

          // CEFR level filter
          if (selectedCefr !== "All" && s.cefrLevel !== selectedCefr) {
            return false;
          }

          // Search keyword filter
          if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase().trim();
            const matchesTitle = s.title.toLowerCase().includes(query);
            const matchesRole = s.aiRole.toLowerCase().includes(query);
            const matchesDesc =
              s.description?.toLowerCase().includes(query) ?? false;
            const matchesTags =
              s.focusTags?.some((t) => t.toLowerCase().includes(query)) ??
              false;
            return matchesTitle || matchesRole || matchesDesc || matchesTags;
          }

          return true;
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

  const handleSelectScenario = (scenario: AiScenarioPreset) => {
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

    onStartSession(scenario);
  };

  const handleConfirmStart = () => {
    if (pendingScenario) {
      const target = pendingScenario;
      setPendingScenario(null);
      onStartSession(target);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-canvas px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl xl:max-w-7xl space-y-6 pb-12">
        {/* Top Header Card */}
        <div className="relative rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-50 text-brand-800">
                <MessageSquare size={14} />
              </span>
              <h2
                id={titleId}
                className="text-xl sm:text-2xl font-black text-ink"
              >
                AI Speaking Hub
              </h2>
            </div>
            <p className="text-xs text-ink-muted max-w-xl">
              Choose a real-world scenario to practice speaking reflex, or
              review past conversations and AI coaching feedback.
            </p>
          </div>

          {/* Close button if opened as modal/topic change */}
          {onCancelChange && (
            <button
              type="button"
              onClick={onCancelChange}
              disabled={isLoadingSession}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink cursor-pointer"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          )}

          {/* Tab Selector: Explore Topics vs Practice History */}
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-muted/60 p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab("topics")}
              className={cn(
                "flex-1 sm:flex-initial flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer",
                activeTab === "topics"
                  ? "bg-white text-brand-950 shadow-2xs border border-line"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <Compass
                size={14}
                className={activeTab === "topics" ? "text-brand-600" : ""}
              />
              <span>Explore Topics</span>
              <span className="rounded-full bg-brand-100 px-1.5 py-0.2 text-[10px] text-brand-900 font-extrabold">
                {scenarios.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={cn(
                "flex-1 sm:flex-initial flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer",
                activeTab === "history"
                  ? "bg-white text-brand-950 shadow-2xs border border-line"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <History
                size={14}
                className={activeTab === "history" ? "text-brand-600" : ""}
              />
              <span>Practice History</span>
            </button>
          </div>
        </div>

        {/* Error message banner */}
        {errorMessage && (
          <div
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"
            role="alert"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span className="leading-relaxed font-semibold">
              {errorMessage}
            </span>
          </div>
        )}

        {/* Tab 1: Explore Topics */}
        {activeTab === "topics" && (
          <div className="space-y-6">
            {/* Search & Filters Row */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {/* Search Bar */}
                <div className="relative flex-1">
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search topics, roles (e.g. Barista, Interviewer), or keywords..."
                    className="h-10 w-full rounded-xl border border-line bg-white pl-10 pr-4 text-xs text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 shadow-2xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Level Dropdown Filter */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-ink-muted flex items-center gap-1">
                    <Filter size={13} /> Level:
                  </span>
                  <select
                    value={selectedCefr}
                    onChange={(e) => setSelectedCefr(e.target.value)}
                    className="h-10 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 shadow-2xs cursor-pointer"
                  >
                    <option value="All">All Levels</option>
                    <option value="A1">A1 Beginner</option>
                    <option value="A2">A2 Elementary</option>
                    <option value="B1">B1 Intermediate</option>
                    <option value="B2">B2 Upper Intermediate</option>
                  </select>
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.id;
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={cn(
                        "flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                        active
                          ? "border-brand-600 bg-brand-50 text-brand-950 shadow-2xs"
                          : "border-line bg-white text-ink-muted hover:border-brand-200 hover:text-ink",
                      )}
                    >
                      <Icon
                        size={13}
                        className={active ? "text-brand-600" : ""}
                      />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Recommended Scenario Highlight Card */}
            {recommendation.recommendedScenario &&
              selectedCategory === "All" &&
              !searchQuery && (
                <div className="relative overflow-hidden rounded-2xl border border-emerald-300 bg-linear-to-r from-emerald-50/90 via-white to-brand-50/70 p-5 sm:p-6 shadow-xs">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="flex items-start gap-4 max-w-2xl">
                      {recommendation.recommendedScenario.avatarUrl && (
                        <div className="relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-300 shadow-md">
                          <img
                            src={recommendation.recommendedScenario.avatarUrl}
                            alt={
                              recommendation.recommendedScenario
                                .characterName ||
                              recommendation.recommendedScenario.aiRole
                            }
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}

                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-2xs">
                            <Sparkles size={12} /> RECOMMENDED FOR YOU
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 border border-emerald-200">
                            {recommendation.recommendedScenario.category ||
                              "General"}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold text-brand-900 border border-emerald-200">
                            {recommendation.recommendedScenario.cefrLevel}
                          </span>
                        </div>

                        <h3 className="text-lg sm:text-xl font-black text-slate-900">
                          {recommendation.recommendedScenario.title}
                        </h3>

                        <p className="text-xs text-slate-600 leading-relaxed font-medium">
                          {recommendation.reason ||
                            recommendation.recommendedScenario.description}
                        </p>

                        {/* Prompt preview */}
                        <div className="rounded-xl bg-white/80 border border-emerald-200/80 p-3 text-xs text-slate-700">
                          <span className="font-bold text-emerald-900 block mb-0.5">
                            {recommendation.recommendedScenario.characterName
                              ? `${recommendation.recommendedScenario.characterName} (${recommendation.recommendedScenario.aiRole})`
                              : recommendation.recommendedScenario.aiRole}{" "}
                            opens with:
                          </span>
                          <span className="italic">
                            &ldquo;
                            {recommendation.recommendedScenario.openingPrompt}
                            &rdquo;
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <Button
                        variant="primary"
                        size="lg"
                        icon={isLoadingSession ? Loader2 : MessageSquare}
                        disabled={isLoadingSession}
                        onClick={() =>
                          handleSelectScenario(
                            recommendation.recommendedScenario,
                          )
                        }
                        className="w-full md:w-auto font-black shadow-md cursor-pointer"
                      >
                        {isLoadingSession ? "Connecting..." : "Start Speaking"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

            {/* Topics Grid */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-ink-muted">
                <span>
                  Showing {filteredScenarios.length}{" "}
                  {filteredScenarios.length === 1 ? "scenario" : "scenarios"}
                </span>
              </div>

              {filteredScenarios.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-white/70 p-12 text-center space-y-2">
                  <Search size={28} className="text-ink-muted mx-auto" />
                  <p className="text-sm font-bold text-ink">
                    No matching topics found
                  </p>
                  <p className="text-xs text-ink-muted">
                    Try adjusting your search terms or clearing the level
                    filter.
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
                    Reset Filters
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredScenarios.map((scenario) => {
                    const isCurrent = scenario.id === currentScenarioId;

                    return (
                      <div
                        key={scenario.id}
                        className={cn(
                          "group flex flex-col justify-between rounded-2xl border p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md bg-white cursor-pointer",
                          isCurrent
                            ? "border-brand-600 ring-2 ring-brand-600/20"
                            : "border-line hover:border-brand-300",
                        )}
                        onClick={() => handleSelectScenario(scenario)}
                      >
                        <div className="space-y-3">
                          {/* Top Badges */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                              {scenario.category || "General"}
                            </span>

                            <div className="flex items-center gap-1.5">
                              {scenario.estimatedMinutes && (
                                <span className="text-[10px] text-ink-muted font-medium">
                                  ~{scenario.estimatedMinutes}m
                                </span>
                              )}
                              <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-extrabold text-brand-900 border border-brand-100">
                                {scenario.cefrLevel}
                              </span>
                            </div>
                          </div>

                          {/* Title & Character Header */}
                          <div className="flex items-start gap-3">
                            {scenario.avatarUrl && (
                              <img
                                src={scenario.avatarUrl}
                                alt={scenario.characterName || scenario.aiRole}
                                className="h-10 w-10 shrink-0 rounded-xl object-cover border border-brand-200 shadow-2xs group-hover:scale-105 transition-transform"
                              />
                            )}
                            <div className="space-y-0.5 min-w-0 flex-1">
                              <h4 className="text-base font-extrabold text-ink group-hover:text-brand-900 transition-colors line-clamp-1">
                                {scenario.title}
                              </h4>
                              <div className="flex items-center justify-between gap-1 text-xs text-ink-muted">
                                <p className="truncate">
                                  {scenario.characterName ? (
                                    <>
                                      <strong className="text-ink font-bold">
                                        {scenario.characterName}
                                      </strong>{" "}
                                      <span>({scenario.aiRole})</span>
                                    </>
                                  ) : (
                                    <>
                                      AI Partner:{" "}
                                      <strong className="text-ink">
                                        {scenario.aiRole}
                                      </strong>
                                    </>
                                  )}
                                </p>
                                {scenario.voiceName && (
                                  <span className="rounded bg-brand-50/80 px-1.5 py-0.5 text-[10px] font-bold text-brand-800 border border-brand-100 shrink-0">
                                    {scenario.voiceName
                                      .replace(/en-(US|GB|AU)-/, "")
                                      .replace("Neural", "")}{" "}
                                    (
                                    {scenario.voiceName.includes("GB")
                                      ? "UK"
                                      : scenario.voiceName.includes("AU")
                                        ? "AU"
                                        : "US"}
                                    )
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Description */}
                          {scenario.description && (
                            <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                              {scenario.description}
                            </p>
                          )}

                          {/* Opening line snippet */}
                          <div className="rounded-xl bg-surface-muted/60 border border-line/60 p-2.5 text-[11px] text-ink-muted">
                            <span className="font-semibold text-ink block mb-0.5">
                              Opening line:
                            </span>
                            <span className="italic line-clamp-2">
                              &ldquo;{scenario.openingPrompt}&rdquo;
                            </span>
                          </div>
                        </div>

                        {/* Action button */}
                        <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-brand-700">
                            {scenario.targetSkill}
                          </span>

                          <Button
                            variant={isCurrent ? "primary" : "secondary"}
                            size="sm"
                            disabled={isLoadingSession}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectScenario(scenario);
                            }}
                            className="font-bold text-xs"
                          >
                            {isCurrent ? "In Progress" : "Start Speaking"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Practice History */}
        {activeTab === "history" && (
          <AiSessionHistoryView
            onPracticeMistakes={(sessionId) => {
              if (onNavigateToWorkout) {
                onNavigateToWorkout(sessionId);
              }
            }}
            onStartNewSession={() => setActiveTab("topics")}
          />
        )}
      </div>

      {/* Confirmation Modal when changing topic during active conversation */}
      {pendingScenario && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[440px] rounded-2xl border border-line bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-extrabold text-ink">
              Start new session with &ldquo;{pendingScenario.title}&rdquo;?
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Switching topics will end your current conversation session. Your
              existing turns will be recorded in history.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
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
                className="font-bold"
              >
                {isLoadingSession ? "Connecting..." : "Switch Topic"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
