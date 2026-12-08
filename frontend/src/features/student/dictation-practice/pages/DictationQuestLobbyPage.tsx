import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { Button, buttonClassName } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { VOCAB_KEY, vocabApi } from "@/features/student/vocab/vocabApi";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  Flame,
  Gamepad2,
  Gauge,
  Headphones,
  History,
  Map,
  PenLine,
  Play,
  Plus,
  Search,
  Star,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import { CustomGrammarDeckModal } from "../components/CustomGrammarDeckModal";
import { DictationHistorySection } from "../components/DictationHistorySection";
import { GameModeCardCover } from "../components/GameModeCardCover";
import {
  getStageIcon,
  isCustomStage,
  isPersonalStarterStage,
  resolveStageGradeBand,
} from "../utils/stagePresentation";
import { gameSfx } from "../utils/gameSfx";
import type { ShooterPace, ShooterSubMode } from "../utils/wordShooterTargets";
import type { PracticeStageDetail, PracticeStageSummary } from "../types";

const CEFR_BADGE_COLORS: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-800 border-emerald-300",
  A2: "bg-sky-100 text-sky-800 border-sky-300",
  B1: "bg-cyan-100 text-cyan-800 border-cyan-300",
  B2: "bg-amber-100 text-amber-900 border-amber-300",
  C1: "bg-rose-100 text-rose-800 border-rose-300",
  C2: "bg-slate-800 text-white border-slate-900",
};

const CEFR_FILTER_OPTIONS = [
  "ALL",
  "A1",
  "A2",
  "B1",
  "B2",
  "C1",
  "C2",
] as const;
const SOURCE_FILTER_OPTIONS = ["ALL", "System", "AiGenerated"] as const;
const GRADE_BAND_FILTER_OPTIONS = ["ALL", "Cap1", "Cap2", "Cap3"] as const;
const DAILY_COIN_CAP = 40;

const CORE_MODES = [
  {
    mode: "sound",
    icon: Headphones,
    titleKey: "dictation.shooter.modeSoundLobbyTitle",
    descKey: "dictation.shooter.modeSoundLobbyDesc",
    badgeKey: "dictation.shooter.soundBadge",
  },
  {
    mode: "meaning",
    icon: PenLine,
    titleKey: "dictation.shooter.modeMeaningLobbyTitle",
    descKey: "dictation.shooter.modeMeaningLobbyDesc",
    badgeKey: "dictation.shooter.meaningBadge",
  },
  {
    mode: "meteor",
    icon: Zap,
    titleKey: "dictation.shooter.modeMeteorLobbyTitle",
    descKey: "dictation.shooter.modeMeteorLobbyDesc",
    badgeKey: "dictation.shooter.meteorBadge",
  },
] as const;

function parseShooterMode(raw: string | null): ShooterSubMode {
  if (raw === "sound" || raw === "meaning" || raw === "meteor") {
    return raw;
  }
  return "sound";
}

function parseGradeBandFilter(raw: string | null): string {
  const normalized = String(raw ?? "").trim();
  if (normalized === "Cap1" || normalized === "Cap2" || normalized === "Cap3") {
    return normalized;
  }
  return "ALL";
}

interface DictationQuestLobbyPageProps {
  onBackToHub?: () => void;
  embedded?: boolean;
  modeLocked?: boolean;
}

export default function DictationQuestLobbyPage({
  onBackToHub,
  embedded = false,
  modeLocked = false,
}: DictationQuestLobbyPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [subMode, setSubMode] = useState<ShooterSubMode>(() =>
    parseShooterMode(searchParams.get("shooter")),
  );
  const [pace, setPace] = useState<ShooterPace>("normal");
  const activeTab: "stages" | "history" =
    searchParams.get("tab") === "history" ? "history" : "stages";
  const [cefrFilter, setCefrFilter] = useState<string>("ALL");
  const [gradeBandFilter, setGradeBandFilter] = useState<string>(() =>
    parseGradeBandFilter(searchParams.get("grade")),
  );
  const [sourceFilter, setSourceFilter] = useState<string>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [customModalOpen, setCustomModalOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPageNumber(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const stagesQuery = useQuery({
    queryKey: [
      "dictation-stages",
      cefrFilter,
      gradeBandFilter,
      sourceFilter,
      debouncedSearch,
      pageNumber,
      pageSize,
    ],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStages(
        {
          cefrLevel: cefrFilter === "ALL" ? undefined : cefrFilter,
          gradeBand: gradeBandFilter === "ALL" ? undefined : gradeBandFilter,
          source: sourceFilter === "ALL" ? undefined : sourceFilter,
          search: debouncedSearch || undefined,
          pageNumber,
          pageSize,
        },
        { signal },
      ),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const vocabOverview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
    staleTime: 60_000,
  });

  const { t: pondText } = useTranslation("pond");
  const coinBalance = vocabOverview.data?.coinBalance ?? null;

  const stats = stagesQuery.data?.playerStats;
  const pagedStages = stagesQuery.data?.stages;
  const availableDecks: PracticeStageSummary[] = pagedStages?.items ?? [];

  const switchTab = (next: "stages" | "history") => {
    const nextParams = new URLSearchParams(searchParams);
    if (next === "history") nextParams.set("tab", "history");
    else nextParams.delete("tab");
    setSearchParams(nextParams, { replace: true });
  };

  const prefetchStage = (deckId: number) => {
    void queryClient.prefetchQuery({
      queryKey: ["dictation-stage", deckId],
      queryFn: ({ signal }) =>
        dictationPracticeApi.getStageDetail(deckId, { signal }),
      staleTime: 60_000,
    });
  };

  const launchDeck = (deckId: number) => {
    gameSfx.warmup();
    const query = new URLSearchParams({
      shooter: subMode,
      pace,
      style: "Challenge",
      shuffle: "true",
    });
    navigate(`/student/ai/dictation/${deckId}?${query.toString()}`);
  };

  const handleCustomDeckCreated = (deck: PracticeStageDetail) => {
    setCustomModalOpen(false);
    queryClient.setQueryData(["dictation-stage", deck.id], deck);
    void queryClient.invalidateQueries({ queryKey: ["dictation-stages"] });
    launchDeck(deck.id);
  };

  const activeModeTitleKey =
    subMode === "meaning"
      ? "dictation.shooter.modeMeaningLobbyTitle"
      : subMode === "meteor"
        ? "dictation.shooter.modeMeteorLobbyTitle"
        : "dictation.shooter.modeSoundLobbyTitle";

  return (
    <div
      className={embedded ? "space-y-5" : "mx-auto max-w-6xl space-y-5 pb-12"}
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {!embedded && (
            <button
              type="button"
              onClick={() =>
                onBackToHub ? onBackToHub() : navigate("/student/games")
              }
              className={buttonClassName({
                variant: "outline",
                size: "sm",
                className: "bg-white",
              })}
            >
              <ArrowLeft size={15} />
              {t("dictation.lobby.backToAiHub")}
            </button>
          )}
          <div>
            {!modeLocked && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                <Gamepad2 size={12} />
                {t("dictation.lobby.eyebrow")}
              </span>
            )}
            <h1 className="m-0 text-xl font-bold text-[var(--blue-950)]">
              {modeLocked
                ? t(activeModeTitleKey)
                : t("dictation.shooter.arcadeTitle")}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {coinBalance !== null && (
            <Link
              to="/student/pond"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-3 py-1.5 text-xs font-bold tabular-nums text-amber-900 transition-colors hover:bg-amber-100"
            >
              <Coins size={14} className="text-amber-600" />
              {pondText("games.coins", {
                coins: coinBalance.toLocaleString(),
              })}
            </Link>
          )}
          <Button
            variant="outline"
            size="sm"
            icon={Plus}
            onClick={() => setCustomModalOpen(true)}
            className="bg-white"
          >
            {t("dictation.shooter.openCustomModalBtn")}
          </Button>
        </div>
      </div>

      {/* Player Stats Strip (only shown when standalone) */}
      {!modeLocked && (
        <section className="rounded-[22px] border border-[var(--blue-100)] bg-white p-4 text-[var(--blue-950)] shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-center gap-3.5">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-xs">
                L{stats?.level ?? 1}
              </div>
              <div>
                <p className="m-0 text-xs font-bold text-brand-700">
                  {t("dictation.lobby.playerRankTitle")}
                </p>
                <h2 className="m-0 text-base font-bold text-[var(--blue-950)] sm:text-lg">
                  {t("dictation.shooter.arcadeHeroDesc")}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-3 py-1.5">
                <Star size={14} className="fill-amber-400 text-amber-500" />
                <span>
                  {t("dictation.shooter.starsCount", {
                    count: stats?.totalStars ?? 0,
                  })}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-3 py-1.5">
                <Flame size={14} className="text-orange-500" />
                <span>
                  {t("dictation.shooter.maxCombo", {
                    count: stats?.bestCombo ?? 0,
                  })}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-white px-3 py-1.5">
                <Trophy size={14} className="text-emerald-600" />
                <span>
                  {t("dictation.shooter.completedDecks", {
                    count: stats?.stagesCleared ?? 0,
                  })}
                </span>
              </span>
              {!embedded && (
                <Link
                  to="/student/pond"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-800 transition-all hover:bg-amber-100"
                >
                  <Coins size={14} className="text-amber-600" />
                  <span>{t("dictation.victory.visitPond")}</span>
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Lobby Section Tabs: Quest Stages | Game History */}
      <div
        role="tablist"
        className="inline-flex rounded-2xl border border-[var(--blue-100)] bg-white p-1 shadow-2xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stages"}
          onClick={() => switchTab("stages")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "stages"
              ? "bg-brand-600 text-white shadow-2xs"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <Map size={14} />
          {t("dictation.lobby.tabMap")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          onClick={() => switchTab("history")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "history"
              ? "bg-brand-600 text-white shadow-2xs"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          }`}
        >
          <History size={14} />
          {t("dictation.lobby.tabHistory")}
        </button>
      </div>

      {activeTab === "history" ? (
        <DictationHistorySection onSwitchToDecks={() => switchTab("stages")} />
      ) : (
        <>
          {/* Optional compact mode picker only when accessed standalone without a pre-selected mode */}
          {!modeLocked && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {CORE_MODES.map(({ mode, titleKey, descKey }) => {
                const active = subMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSubMode(mode)}
                    className={`group flex cursor-pointer flex-col overflow-hidden rounded-[22px] border-2 bg-white text-left shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] transition-all ${
                      active
                        ? "border-brand-600 ring-2 ring-brand-500/20"
                        : "border-[var(--blue-100)] hover:border-brand-300"
                    }`}
                  >
                    <div className="relative h-32 w-full overflow-hidden bg-slate-900">
                      <GameModeCardCover mode={mode} className="h-32" />
                    </div>
                    <div className="p-4">
                      <h3 className="m-0 text-sm font-bold text-[var(--blue-950)]">
                        {t(titleKey)}
                      </h3>
                      <p className="m-0 mt-1 line-clamp-2 text-xs text-ink-muted">
                        {t(descKey)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Setup Bar: Search + Difficulty + CEFR/Source Filters */}
          <section className="space-y-4 rounded-[22px] border border-[var(--blue-100)] bg-white p-4 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="m-0 text-base font-bold text-[var(--blue-950)]">
                  {t("pond:games.typing.stepDeckTitle")}
                </h2>
                <p className="m-0 mt-0.5 text-xs text-ink-muted">
                  {t("dictation.shooter.step2Desc")}
                </p>
              </div>

              {/* Difficulty Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Gauge size={14} className="text-brand-600" />
                  {t("dictation.shooter.speedLabel")}
                </span>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
                  {(["easy", "normal", "hard"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPace(opt)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                        pace === opt
                          ? "bg-brand-600 text-white shadow-2xs"
                          : "text-slate-600 hover:bg-white hover:text-slate-900"
                      }`}
                    >
                      {opt === "easy"
                        ? t("dictation.shooter.paceSlowLabel")
                        : opt === "normal"
                          ? t("dictation.shooter.paceNormalLabel")
                          : t("dictation.shooter.paceFastLabel")}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Grade Band Filter Row (Cap 1-2-3 Clean UI Chips) */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              {GRADE_BAND_FILTER_OPTIONS.map((band) => (
                <button
                  key={band}
                  type="button"
                  onClick={() => {
                    setGradeBandFilter(band);
                    setPageNumber(1);
                  }}
                  className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    gradeBandFilter === band
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {band === "ALL"
                    ? t("dictation.lobby.gradeAll")
                    : t(`dictation.lobby.grade${band}`)}
                </button>
              ))}
            </div>

            {/* Search & Filters */}
            <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t("dictation.lobby.searchPlaceholder")}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none transition focus:border-brand-400 focus:bg-white"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput("")}
                    aria-label={t("dictation.lobby.clearSearch")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {SOURCE_FILTER_OPTIONS.map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => {
                        setSourceFilter(src);
                        setPageNumber(1);
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        sourceFilter === src
                          ? "bg-brand-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {src === "ALL"
                        ? t("dictation.lobby.sourceAll")
                        : src === "System"
                          ? t("dictation.lobby.sourceSystem")
                          : t("dictation.shooter.customDeckTag")}
                    </button>
                  ))}
                </div>

                <span className="hidden h-4 w-px bg-slate-200 sm:inline-block" />

                <div className="flex flex-wrap items-center gap-1">
                  {CEFR_FILTER_OPTIONS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        setCefrFilter(lvl);
                        setPageNumber(1);
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        cefrFilter === lvl
                          ? "bg-brand-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {lvl === "ALL" ? t("dictation.lobby.allLevels") : lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Topic Deck Grid + Pagination */}
          {stagesQuery.isLoading ? (
            <LoadingState label={t("dictation.arena.loadingStage")} />
          ) : stagesQuery.isError ? (
            <ErrorState
              error={
                stagesQuery.error as { message?: string; code?: string } | null
              }
              onRetry={() => void stagesQuery.refetch()}
            />
          ) : availableDecks.length === 0 ? (
            <EmptyState
              title={t("dictation.lobby.emptyTitle")}
              description={t("dictation.lobby.emptyDesc")}
              action={
                <Button icon={Plus} onClick={() => setCustomModalOpen(true)}>
                  {t("dictation.shooter.openCustomModalBtn")}
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {availableDecks.map((deck) => {
                  const isStarter = isPersonalStarterStage(deck);
                  const isCustom = !isStarter && isCustomStage(deck);
                  const gradeBand = resolveStageGradeBand(deck);
                  const icon = getStageIcon(deck);
                  const cefrClass =
                    CEFR_BADGE_COLORS[deck.cefrLevel] ?? CEFR_BADGE_COLORS.A2;
                  const bestStars = Math.max(
                    deck.bestStarsListen,
                    deck.bestStarsMeaning,
                  );
                  const todayEarned = deck.todayCoinsEarned ?? 0;
                  const coinsDone = todayEarned >= DAILY_COIN_CAP;

                  return (
                    <button
                      key={deck.id}
                      type="button"
                      onMouseEnter={() => prefetchStage(deck.id)}
                      onFocus={() => prefetchStage(deck.id)}
                      onClick={() => launchDeck(deck.id)}
                      className={`group flex cursor-pointer flex-col justify-between rounded-[22px] border p-4 text-left shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ${
                        isStarter
                          ? "border-emerald-200 bg-emerald-50/35 hover:-translate-y-0.5 hover:border-emerald-400"
                          : isCustom
                            ? "border-brand-300 bg-brand-50/40 hover:-translate-y-0.5 hover:border-brand-500"
                            : "border-[var(--blue-100)] bg-white hover:-translate-y-0.5 hover:border-brand-400"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-2xl">{icon}</span>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isStarter && (
                              <span className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                {t("dictation.shooter.personalStarterTag")}
                              </span>
                            )}
                            {isCustom && (
                              <span className="rounded-lg bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                {t("dictation.shooter.customDeckTag")}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-bold ${cefrClass}`}
                            >
                              {deck.cefrLevel}
                            </span>
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {t("dictation.shooter.questionsCount", {
                                count: deck.itemCount,
                              })}
                            </span>
                          </div>
                        </div>

                        <h3 className="m-0 mt-2.5 text-sm font-bold text-slate-900 transition-colors group-hover:text-brand-700">
                          {deck.title}
                        </h3>
                        <p className="mb-1 mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-brand-700">
                          <span>{deck.topicTag}</span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                            {t(`dictation.lobby.gradeTag${gradeBand}`)}
                          </span>
                          {bestStars > 0 && (
                            <span className="text-amber-500">
                              {"★".repeat(bestStars)}
                            </span>
                          )}
                        </p>
                        <p className="m-0 line-clamp-2 text-xs leading-relaxed text-slate-500">
                          {deck.description}
                        </p>

                        <div className="mt-2.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              coinsDone
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : todayEarned > 0
                                  ? "border-sky-200 bg-sky-50 text-brand-800"
                                  : "border-amber-200/80 bg-amber-50 text-amber-900"
                            }`}
                          >
                            {coinsDone ? (
                              <CheckCircle2 size={12} />
                            ) : (
                              <Coins size={12} className="text-amber-600" />
                            )}
                            {coinsDone
                              ? t("dictation.lobby.todayCoinsFull")
                              : todayEarned > 0
                                ? t("dictation.lobby.todayCoinsPartial", {
                                    earned: todayEarned,
                                  })
                                : t("dictation.lobby.todayCoinsAvailable")}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs font-bold text-brand-700">
                        <span className="inline-flex items-center gap-1.5">
                          <Play
                            size={13}
                            className="fill-brand-600 text-brand-600"
                          />
                          {t("pond:games.typing.play")}
                        </span>
                        <span className="font-semibold text-slate-400">
                          {t("dictation.shooter.estMinutes", {
                            mins: deck.estimatedMinutes,
                          })}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {pagedStages && (
                <Pagination
                  page={pagedStages.pageNumber}
                  totalPages={pagedStages.totalPages}
                  totalCount={pagedStages.totalCount}
                  pageSize={pageSize}
                  onChange={setPageNumber}
                  onPageSizeChange={(next) => {
                    setPageSize(next);
                    setPageNumber(1);
                  }}
                />
              )}
            </div>
          )}
        </>
      )}

      {/* Manual Custom Deck Modal (no AI) */}
      <CustomGrammarDeckModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onCreated={handleCustomDeckCreated}
      />
    </div>
  );
}
