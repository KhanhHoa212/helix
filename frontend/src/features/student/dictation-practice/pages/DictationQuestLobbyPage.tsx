import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { Button, buttonClassName } from "@/components/ui";
import { VOCAB_KEY, vocabApi } from "@/features/student/vocab/vocabApi";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import {
  ArrowLeft,
  Coins,
  Flame,
  Gamepad2,
  Gauge,
  Headphones,
  PenLine,
  Play,
  Plus,
  Star,
  Trophy,
  Zap,
} from "lucide-react";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import { CustomGrammarDeckModal } from "../components/CustomGrammarDeckModal";
import { GameModeCardCover } from "../components/GameModeCardCover";
import { getStageIcon, isCustomStage } from "../utils/stagePresentation";
import { gameSfx } from "../utils/gameSfx";
import type { ShooterPace, ShooterSubMode } from "../utils/wordShooterTargets";
import type { PracticeStageDetail, PracticeStageSummary } from "../types";

const CEFR_BADGE_COLORS: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-800 border-emerald-300",
  A2: "bg-sky-100 text-sky-800 border-sky-300",
  B1: "bg-violet-100 text-violet-800 border-violet-300",
  B2: "bg-amber-100 text-amber-900 border-amber-300",
  C1: "bg-rose-100 text-rose-800 border-rose-300",
  C2: "bg-slate-800 text-white border-slate-900",
};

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
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [subMode, setSubMode] = useState<ShooterSubMode>(() =>
    parseShooterMode(searchParams.get("shooter")),
  );
  const [pace, setPace] = useState<ShooterPace>("normal");
  const [cefrFilter, setCefrFilter] = useState<string>("ALL");
  const [customModalOpen, setCustomModalOpen] = useState(false);

  const stagesQuery = useQuery({
    queryKey: ["dictation-stages"],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStages({ pageSize: 50 }, { signal }),
  });

  const vocabOverview = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: vocabApi.overview,
  });

  const { t: pondText } = useTranslation("pond");
  const coinBalance = vocabOverview.data?.coinBalance ?? null;

  const stats = stagesQuery.data?.playerStats;
  const availableDecks: PracticeStageSummary[] = useMemo(
    () => stagesQuery.data?.stages?.items ?? [],
    [stagesQuery.data],
  );

  const cefrLevels = useMemo(() => {
    const levels = Array.from(
      new Set(availableDecks.map((d) => d.cefrLevel).filter(Boolean)),
    );
    return levels;
  }, [availableDecks]);

  const filteredDecks = useMemo(() => {
    if (cefrFilter === "ALL") return availableDecks;
    return availableDecks.filter((d) => d.cefrLevel === cefrFilter);
  }, [availableDecks, cefrFilter]);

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
            <h1 className="text-xl font-bold text-[var(--blue-950)] m-0">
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
        <section className="rounded-[22px] border border-[var(--blue-100)] bg-white p-4 sm:p-5 text-[var(--blue-950)] shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-xl font-bold text-white shadow-xs">
                L{stats?.level ?? 1}
              </div>
              <div>
                <p className="text-xs font-bold text-brand-700 m-0">
                  {t("dictation.lobby.playerRankTitle")}
                </p>
                <h2 className="text-base sm:text-lg font-bold text-[var(--blue-950)] m-0">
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-amber-800 transition-all cursor-pointer"
                >
                  <Coins size={14} className="text-amber-600" />
                  <span>{t("dictation.victory.visitPond")}</span>
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Optional compact mode picker only when accessed standalone without a pre-selected mode */}
      {!modeLocked && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CORE_MODES.map(({ mode, titleKey, descKey }) => {
            const active = subMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setSubMode(mode)}
                className={`group flex flex-col overflow-hidden rounded-[22px] border-2 bg-white text-left shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] transition-all cursor-pointer ${
                  active
                    ? "border-brand-600 ring-2 ring-brand-500/20"
                    : "border-[var(--blue-100)] hover:border-brand-300"
                }`}
              >
                <div className="relative h-32 w-full overflow-hidden bg-slate-900">
                  <GameModeCardCover mode={mode} className="h-32" />
                </div>
                <div className="p-4">
                  <h3 className="text-sm font-bold text-[var(--blue-950)] m-0">
                    {t(titleKey)}
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted line-clamp-2 m-0">
                    {t(descKey)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Single-Step Setup Bar: Choose Difficulty + Filter Level */}
      <section className="rounded-[22px] border border-[var(--blue-100)] bg-white p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--blue-950)] m-0">
              {t("pond:games.typing.stepDeckTitle")}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5 m-0">
              {t("dictation.shooter.step2Desc")}
            </p>
          </div>

          {/* Difficulty Selector (Single Choice) */}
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
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    pace === opt
                      ? "bg-brand-600 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white"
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

        {/* Optional CEFR Level Filter Pills */}
        {cefrLevels.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCefrFilter("ALL")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                cefrFilter === "ALL"
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t("dictation.shooter.countMaxAll")} ({availableDecks.length})
            </button>
            {cefrLevels.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setCefrFilter(lvl)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  cefrFilter === lvl
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Topic Deck Grid: Click any deck to start playing immediately */}
      {stagesQuery.isLoading ? (
        <LoadingState label={t("dictation.arena.loadingStage")} />
      ) : stagesQuery.isError ? (
        <ErrorState
          error={
            stagesQuery.error as { message?: string; code?: string } | null
          }
          onRetry={() => void stagesQuery.refetch()}
        />
      ) : filteredDecks.length === 0 ? (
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredDecks.map((deck) => {
            const isCustom = isCustomStage(deck);
            const icon = getStageIcon(deck);
            const cefrClass =
              CEFR_BADGE_COLORS[deck.cefrLevel] ?? CEFR_BADGE_COLORS.A2;
            const bestStars = Math.max(
              deck.bestStarsListen,
              deck.bestStarsMeaning,
            );

            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => launchDeck(deck.id)}
                className={`group flex flex-col justify-between text-left rounded-[22px] border p-4 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] transition-all duration-150 cursor-pointer ${
                  isCustom
                    ? "border-brand-300 bg-brand-50/40 hover:border-brand-500 hover:-translate-y-0.5"
                    : "border-[var(--blue-100)] bg-white hover:border-brand-400 hover:-translate-y-0.5"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xl">{icon}</span>
                    <div className="flex items-center gap-1.5">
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

                  <h3 className="mt-2.5 text-sm font-bold text-slate-900 group-hover:text-brand-700 transition-colors m-0">
                    {deck.title}
                  </h3>
                  <p className="text-xs font-semibold text-brand-700 mt-0.5 mb-1">
                    {deck.topicTag}
                    {bestStars > 0 ? ` · ${"★".repeat(bestStars)}` : ""}
                  </p>
                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed m-0">
                    {deck.description}
                  </p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-brand-700">
                  <span className="inline-flex items-center gap-1.5">
                    <Play size={13} className="fill-brand-600 text-brand-600" />
                    {t("pond:games.typing.play")}
                  </span>
                  <span className="text-slate-400 font-semibold">
                    {t("dictation.shooter.estMinutes", {
                      mins: deck.estimatedMinutes,
                    })}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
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
