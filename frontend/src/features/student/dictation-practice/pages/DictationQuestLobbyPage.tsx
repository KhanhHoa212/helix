import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { Button } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CloudRain,
  Coins,
  Crosshair,
  Fish,
  Flame,
  Gamepad2,
  Gauge,
  Headphones,
  Heart,
  Infinity as InfinityIcon,
  PenLine,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
  Wand2,
  Zap,
} from "lucide-react";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import { AiQuestGeneratorModal } from "../components/AiQuestGeneratorModal";
import { CustomGrammarDeckModal } from "../components/CustomGrammarDeckModal";
import { GameModeCardCover } from "../components/GameModeCardCover";
import { getStageIcon, isCustomStage } from "../utils/stagePresentation";
import type { ShooterPace, ShooterSubMode } from "../utils/wordShooterTargets";
import type {
  DictationPlayStyle,
  PracticeStageDetail,
  PracticeStageSummary,
} from "../types";

const CEFR_BADGE_COLORS: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-800 border-emerald-300",
  A2: "bg-sky-100 text-sky-800 border-sky-300",
  B1: "bg-violet-100 text-violet-800 border-violet-300",
  B2: "bg-amber-100 text-amber-900 border-amber-300",
  C1: "bg-rose-100 text-rose-800 border-rose-300",
  C2: "bg-slate-800 text-white border-slate-900",
};

interface DictationQuestLobbyPageProps {
  defaultCefr?: string;
  onBackToHub?: () => void;
}

export default function DictationQuestLobbyPage({
  defaultCefr = "A2",
  onBackToHub,
}: DictationQuestLobbyPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Wizard state: 1. Mode selection -> 2. Topic deck selection -> 3. Difficulty & launch
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [subMode, setSubMode] = useState<ShooterSubMode>("sound");
  const [selectedDeckId, setSelectedDeckId] = useState<number | null>(null);
  const [pace, setPace] = useState<ShooterPace>("normal");
  const [playStyle, setPlayStyle] = useState<DictationPlayStyle>("Challenge");
  const [targetCount, setTargetCount] = useState<number>(10);
  const [isShuffled, setIsShuffled] = useState<boolean>(true);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);

  const stagesQuery = useQuery({
    queryKey: ["dictation-stages"],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStages({ pageSize: 50 }, { signal }),
  });

  const stats = stagesQuery.data?.playerStats;
  const availableDecks: PracticeStageSummary[] = useMemo(
    () => stagesQuery.data?.stages?.items ?? [],
    [stagesQuery.data],
  );

  const selectedDeck: PracticeStageSummary | null = useMemo(() => {
    if (availableDecks.length === 0) return null;
    if (selectedDeckId !== null) {
      const matched = availableDecks.find((d) => d.id === selectedDeckId);
      if (matched) return matched;
    }
    return availableDecks[0] ?? null;
  }, [availableDecks, selectedDeckId]);

  const handleLaunchGame = () => {
    if (!selectedDeck) return;
    const query = new URLSearchParams({
      shooter: subMode,
      pace,
      style: playStyle,
      shuffle: String(isShuffled),
      ...(targetCount > 0 ? { count: String(targetCount) } : {}),
    });
    navigate(`/student/ai/dictation/${selectedDeck.id}?${query.toString()}`);
  };

  const handleDeckCreated = (deck: PracticeStageDetail) => {
    setAiModalOpen(false);
    setCustomModalOpen(false);
    setSelectedDeckId(deck.id);
    queryClient.setQueryData(["dictation-stage", deck.id], deck);
    void queryClient.invalidateQueries({ queryKey: ["dictation-stages"] });
    setCurrentStep(3);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              onBackToHub ? onBackToHub() : navigate("/student/ai")
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50 shadow-2xs cursor-pointer"
          >
            <ArrowLeft size={15} />
            {t("dictation.lobby.backToAiHub")}
          </button>
          <div>
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-brand-700">
              <Gamepad2 size={12} />
              {t("dictation.lobby.eyebrow")}
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 m-0">
              {t("dictation.shooter.arcadeTitle")}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            icon={Plus}
            onClick={() => setCustomModalOpen(true)}
            className="border-indigo-300 text-indigo-700 hover:bg-indigo-50 shadow-2xs"
          >
            {t("dictation.shooter.openCustomModalBtn")}
          </Button>

          <Button
            icon={Wand2}
            onClick={() => setAiModalOpen(true)}
            className="bg-gradient-to-r from-violet-600 to-brand-600 shadow-sm"
          >
            {t("dictation.lobby.createAiQuest")}
          </Button>
        </div>
      </div>

      {/* Quick Player Stats Banner */}
      <section className="rounded-3xl border border-slate-200/80 bg-gradient-to-br from-slate-900 via-brand-950 to-indigo-950 p-5 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-xl font-black text-white shadow-md">
              L{stats?.level ?? 1}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-sky-300 m-0">
                {t("dictation.lobby.playerRankTitle")}
              </p>
              <h2 className="text-base sm:text-lg font-black text-white m-0">
                {t("dictation.shooter.arcadeHeroDesc")}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-200">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5">
              <Star size={14} className="fill-amber-400 text-amber-300" />
              <span>
                {t("dictation.shooter.starsCount", {
                  count: stats?.totalStars ?? 0,
                })}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5">
              <Flame size={14} className="text-orange-400" />
              <span>
                {t("dictation.shooter.maxCombo", {
                  count: stats?.bestCombo ?? 0,
                })}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5">
              <Trophy size={14} className="text-emerald-400" />
              <span>
                {t("dictation.shooter.completedDecks", {
                  count: stats?.stagesCleared ?? 0,
                })}
              </span>
            </span>
            <Link
              to="/student/pond"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 px-3 py-1.5 text-amber-300 transition-all cursor-pointer"
            >
              <Coins size={14} className="text-amber-400" />
              <span>{t("dictation.victory.visitPond")}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Step Progress Navigation Bar */}
      <nav
        aria-label="Arcade wizard steps"
        className="grid grid-cols-3 gap-2 sm:gap-3 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs"
      >
        <button
          type="button"
          onClick={() => setCurrentStep(1)}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-black transition-all cursor-pointer ${
            currentStep === 1
              ? "bg-slate-900 text-white shadow-sm"
              : currentStep > 1
                ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                : "text-slate-400"
          }`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[10px]">
            {currentStep > 1 ? "✓" : "1"}
          </span>
          <span className="truncate">{t("dictation.shooter.step1Nav")}</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentStep(2)}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-black transition-all cursor-pointer ${
            currentStep === 2
              ? "bg-slate-900 text-white shadow-sm"
              : currentStep > 2
                ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[10px]">
            {currentStep > 2 ? "✓" : "2"}
          </span>
          <span className="truncate">{t("dictation.shooter.step2Nav")}</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentStep(3)}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-black transition-all cursor-pointer ${
            currentStep === 3
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[10px]">
            3
          </span>
          <span className="truncate">{t("dictation.shooter.step3Nav")}</span>
        </button>
      </nav>

      {/* ================= STEP 1: CHOOSE SHOOTER MODE ================= */}
      {currentStep === 1 && (
        <section className="space-y-7 sm:space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
            <div className="flex items-center gap-3">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 m-0">
                {t("dictation.shooter.step1Title")}
              </h2>
              <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-black text-white shadow-xs">
                {t("dictation.shooter.catalogBadge")}
              </span>
            </div>
            <span className="rounded-full bg-brand-50 border border-brand-200 px-3.5 py-1.5 text-xs font-extrabold text-brand-700 shadow-2xs">
              {t("dictation.shooter.step1Hint")}
            </span>
          </div>

          {/* Daily Pet Quests Banner - Pet Training Core Trio */}
          <div className="relative overflow-hidden rounded-3xl border border-sky-400/30 bg-gradient-to-r from-slate-950 via-sky-950/80 to-indigo-950 p-6 sm:p-7 text-white shadow-lg">
            <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 sm:gap-6">
              <div className="space-y-2.5 max-w-2xl">
                <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/20 border border-amber-400/40 px-3.5 py-1 text-xs font-black text-amber-300">
                  <Coins size={14} className="text-amber-400" />
                  <span>{t("dictation.shooter.petTrioTitle")}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 m-0 leading-relaxed">
                  {t("dictation.shooter.petTrioDesc")}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1.5 text-xs font-bold text-slate-300">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-400/30 px-3 py-1 text-amber-300">
                    {t("dictation.shooter.corePillarSound")} ·{" "}
                    {t("dictation.shooter.coinRewardSound")}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400/15 border border-emerald-400/30 px-3 py-1 text-emerald-300">
                    {t("dictation.shooter.corePillarMeaning")} ·{" "}
                    {t("dictation.shooter.coinRewardMeaning")}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-orange-400/15 border border-orange-400/30 px-3 py-1 text-orange-300">
                    {t("dictation.shooter.corePillarMeteor")} ·{" "}
                    {t("dictation.shooter.coinRewardMeteor")}
                  </span>
                </div>
              </div>
              <Link
                to="/student/pond"
                className="shrink-0 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 px-5 py-3 text-xs sm:text-sm font-black text-slate-950 shadow-md transition-all active:scale-95 cursor-pointer"
              >
                <Fish size={16} />
                <span>{t("dictation.shooter.petTrioCta")} →</span>
              </Link>
            </div>
          </div>

          {/* Core 3 Games Grid: Spacious 3-Column Layout */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {/* Core 1: Spelling Bee (Sound / Listening) */}
            <div
              onClick={() => {
                setSubMode("sound");
                setCurrentStep(2);
              }}
              className={`group flex flex-col justify-between overflow-hidden rounded-3xl border-2 transition-all duration-300 cursor-pointer ${
                subMode === "sound"
                  ? "border-amber-400 bg-slate-950 shadow-2xl ring-4 ring-amber-400/30 -translate-y-1.5"
                  : "border-slate-800/80 bg-slate-950/95 hover:border-slate-600 hover:shadow-xl hover:-translate-y-1"
              }`}
            >
              <div className="relative h-50 sm:h-54 w-full overflow-hidden bg-slate-900">
                <GameModeCardCover mode="sound" />
                <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-10">
                  <span className="rounded-lg bg-amber-500/90 backdrop-blur-xs px-2.5 py-1 text-[11px] font-black text-slate-950 shadow-xs">
                    {t("dictation.shooter.coreBadge")}
                  </span>
                  <span className="rounded-lg bg-slate-950/80 backdrop-blur-xs border border-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 shadow-xs">
                    {t("dictation.shooter.soloBadge")}
                  </span>
                </div>
                {subMode === "sound" && (
                  <div className="absolute top-3.5 left-3.5 z-10">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] px-2.5 py-1 shadow-md">
                      <CheckCircle2 size={13} />{" "}
                      {t("dictation.shooter.activeTag")}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between flex-1 p-6 space-y-4 bg-gradient-to-b from-slate-900 to-slate-950 text-white">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
                      <Volume2 size={16} />
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white m-0 tracking-tight group-hover:text-amber-300 transition-colors">
                      {t("dictation.shooter.modeSoundLobbyTitle")}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="rounded-lg bg-amber-400/15 border border-amber-400/30 px-2.5 py-1 text-xs font-black text-amber-300">
                      {t("dictation.shooter.coinRewardSound")}
                    </span>
                    <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300">
                      {t("dictation.shooter.corePillarSound")}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed m-0 line-clamp-2">
                    {t("dictation.shooter.modeSoundLobbyDesc")}
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSubMode("sound");
                      setCurrentStep(2);
                    }}
                    className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md bg-amber-400 hover:bg-amber-300 text-slate-950 active:scale-95"
                  >
                    <span>{t("dictation.shooter.playNowBtn")}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Core 2: Meaning Rain (Semantics) */}
            <div
              onClick={() => {
                setSubMode("meaning");
                setCurrentStep(2);
              }}
              className={`group flex flex-col justify-between overflow-hidden rounded-3xl border-2 transition-all duration-300 cursor-pointer ${
                subMode === "meaning"
                  ? "border-emerald-400 bg-slate-950 shadow-2xl ring-4 ring-emerald-400/30 -translate-y-1.5"
                  : "border-slate-800/80 bg-slate-950/95 hover:border-slate-600 hover:shadow-xl hover:-translate-y-1"
              }`}
            >
              <div className="relative h-50 sm:h-54 w-full overflow-hidden bg-slate-900">
                <GameModeCardCover mode="meaning" />
                <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-10">
                  <span className="rounded-lg bg-emerald-500/90 backdrop-blur-xs px-2.5 py-1 text-[11px] font-black text-slate-950 shadow-xs">
                    {t("dictation.shooter.coreBadge")}
                  </span>
                  <span className="rounded-lg bg-slate-950/80 backdrop-blur-xs border border-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 shadow-xs">
                    {t("dictation.shooter.soloBadge")}
                  </span>
                </div>
                {subMode === "meaning" && (
                  <div className="absolute top-3.5 left-3.5 z-10">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 text-slate-950 font-black text-[11px] px-2.5 py-1 shadow-md">
                      <CheckCircle2 size={13} />{" "}
                      {t("dictation.shooter.activeTag")}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between flex-1 p-6 space-y-4 bg-gradient-to-b from-slate-900 to-slate-950 text-white">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400">
                      <CloudRain size={16} />
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white m-0 tracking-tight group-hover:text-emerald-300 transition-colors">
                      {t("dictation.shooter.modeMeaningLobbyTitle")}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="rounded-lg bg-emerald-400/15 border border-emerald-400/30 px-2.5 py-1 text-xs font-black text-emerald-300">
                      {t("dictation.shooter.coinRewardMeaning")}
                    </span>
                    <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300">
                      {t("dictation.shooter.corePillarMeaning")}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed m-0 line-clamp-2">
                    {t("dictation.shooter.modeMeaningLobbyDesc")}
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSubMode("meaning");
                      setCurrentStep(2);
                    }}
                    className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 active:scale-95"
                  >
                    <span>{t("dictation.shooter.playNowBtn")}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Core 3: Meteor Quiz (Fast Reflex 1-2-3-4) */}
            <div
              onClick={() => {
                setSubMode("meteor");
                setCurrentStep(2);
              }}
              className={`group flex flex-col justify-between overflow-hidden rounded-3xl border-2 transition-all duration-300 cursor-pointer ${
                subMode === "meteor"
                  ? "border-orange-400 bg-slate-950 shadow-2xl ring-4 ring-orange-400/30 -translate-y-1.5"
                  : "border-slate-800/80 bg-slate-950/95 hover:border-slate-600 hover:shadow-xl hover:-translate-y-1"
              }`}
            >
              <div className="relative h-50 sm:h-54 w-full overflow-hidden bg-slate-900">
                <GameModeCardCover mode="meteor" />
                <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-10">
                  <span className="rounded-lg bg-orange-500/90 backdrop-blur-xs px-2.5 py-1 text-[11px] font-black text-white shadow-xs">
                    {t("dictation.shooter.hotBadge")}
                  </span>
                  <span className="rounded-lg bg-slate-950/80 backdrop-blur-xs border border-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 shadow-xs">
                    {t("dictation.shooter.soloBadge")}
                  </span>
                </div>
                {subMode === "meteor" && (
                  <div className="absolute top-3.5 left-3.5 z-10">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-orange-400 text-slate-950 font-black text-[11px] px-2.5 py-1 shadow-md">
                      <CheckCircle2 size={13} />{" "}
                      {t("dictation.shooter.activeTag")}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col justify-between flex-1 p-6 space-y-4 bg-gradient-to-b from-slate-900 to-slate-950 text-white">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 border border-orange-400/30 text-orange-400">
                      <Zap size={16} />
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white m-0 tracking-tight group-hover:text-orange-300 transition-colors">
                      {t("dictation.shooter.modeMeteorLobbyTitle")}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="rounded-lg bg-orange-400/15 border border-orange-400/30 px-2.5 py-1 text-xs font-black text-orange-300">
                      {t("dictation.shooter.coinRewardMeteor")}
                    </span>
                    <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300">
                      {t("dictation.shooter.corePillarMeteor")}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed m-0 line-clamp-2">
                    {t("dictation.shooter.modeMeteorLobbyDesc")}
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSubMode("meteor");
                      setCurrentStep(2);
                    }}
                    className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md bg-orange-500 hover:bg-orange-400 text-white active:scale-95"
                  >
                    <span>{t("dictation.shooter.playNowBtn")}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-6 border-t border-slate-200/80 dark:border-slate-800">
            <span className="text-xs text-slate-500 font-medium hidden sm:inline-block">
              {t("dictation.shooter.step1Hint")}
            </span>
            <Button
              size="lg"
              icon={ChevronRight}
              onClick={() => setCurrentStep(2)}
              className="bg-slate-900 hover:bg-slate-800 font-extrabold text-white text-sm px-6 py-3.5 shadow-md ml-auto"
            >
              {t("dictation.shooter.nextToStep2")}
            </Button>
          </div>
        </section>
      )}

      {/* ================= STEP 2: CHOOSE TOPIC DECK ================= */}
      {currentStep === 2 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900 m-0">
                  {t("dictation.shooter.step2Title")}
                </h2>
                <span className="rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-black text-indigo-800">
                  {subMode === "sound"
                    ? t("dictation.shooter.soundBadge")
                    : subMode === "meaning"
                      ? t("dictation.shooter.meaningBadge")
                      : subMode === "meteor"
                        ? t("dictation.shooter.meteorBadge")
                        : t("dictation.shooter.wordBadge")}
                </span>
              </div>
              <p className="text-xs text-slate-500 m-0">
                {t("dictation.shooter.step2Desc")}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                onClick={() => setCustomModalOpen(true)}
                className="text-xs font-black border-indigo-300 text-indigo-700 hover:bg-indigo-50"
              >
                {t("dictation.shooter.openCustomModalBtn")}
              </Button>

              <Button
                variant="outline"
                size="sm"
                icon={ArrowLeft}
                onClick={() => setCurrentStep(1)}
                className="text-xs font-bold"
              >
                {t("dictation.shooter.backToStep1")}
              </Button>
            </div>
          </div>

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
                <Button icon={Wand2} onClick={() => setAiModalOpen(true)}>
                  {t("dictation.lobby.createAiQuest")}
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {availableDecks.map((deck) => {
                const isSelected = selectedDeck?.id === deck.id;
                const isCustom = isCustomStage(deck);
                const isAi = deck.source === "AiGenerated" && !isCustom;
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
                    onClick={() => {
                      setSelectedDeckId(deck.id);
                      setCurrentStep(3);
                    }}
                    className={`group text-left rounded-3xl border-2 p-4 transition-all duration-200 cursor-pointer ${
                      isSelected
                        ? "border-brand-500 bg-brand-50/60 shadow-md ring-2 ring-brand-300/60 -translate-y-0.5"
                        : isCustom
                          ? "border-indigo-300 bg-indigo-50/30 hover:border-indigo-400 hover:shadow-sm hover:-translate-y-0.5"
                          : "border-slate-200/90 bg-white hover:border-brand-300 hover:shadow-sm hover:-translate-y-0.5"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xl">{icon}</span>
                      <div className="flex items-center gap-1.5">
                        {isCustom && (
                          <span className="rounded-lg bg-indigo-600 px-2 py-0.5 text-[10px] font-black text-white shadow-2xs">
                            {t("dictation.shooter.customDeckTag")}
                          </span>
                        )}
                        {isAi && (
                          <span className="rounded-lg bg-violet-600 px-2 py-0.5 text-[10px] font-black text-white shadow-2xs">
                            {t("dictation.lobby.aiBadge")}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-black ${cefrClass}`}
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

                    <h3 className="mt-2 text-sm font-black text-slate-900 group-hover:text-brand-700 transition-colors m-0">
                      {deck.title}
                    </h3>
                    <p className="text-xs font-bold text-sky-700 mt-0.5 mb-1">
                      {deck.topicTag}
                      {bestStars > 0 ? ` · ${"★".repeat(bestStars)}` : ""}
                    </p>
                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed m-0">
                      {deck.description}
                    </p>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-extrabold text-brand-600">
                      <span>
                        {isSelected
                          ? t("dictation.shooter.clickSelected")
                          : t("dictation.shooter.clickToSelect")}
                      </span>
                      <span className="text-slate-400">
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

          <div className="flex items-center justify-between pt-2">
            <Button
              variant="outline"
              icon={ArrowLeft}
              onClick={() => setCurrentStep(1)}
              className="text-xs font-bold"
            >
              {t("dictation.shooter.backToStep1")}
            </Button>
            <Button
              size="lg"
              icon={ChevronRight}
              disabled={!selectedDeck}
              onClick={() => setCurrentStep(3)}
              className="bg-slate-900 hover:bg-slate-800 font-extrabold text-white text-sm"
            >
              {t("dictation.shooter.nextToStep3")}
            </Button>
          </div>
        </section>
      )}

      {/* ================= STEP 3: DIFFICULTY & LAUNCH ================= */}
      {currentStep === 3 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-900 m-0">
                {t("dictation.shooter.step3Title")}
              </h2>
              <p className="text-xs text-slate-500 m-0">
                {t("dictation.shooter.step3Desc")}
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              icon={ArrowLeft}
              onClick={() => setCurrentStep(2)}
              className="text-xs font-bold"
            >
              {t("dictation.shooter.backToStep2")}
            </Button>
          </div>

          {/* Mission Briefing Card */}
          <div className="rounded-3xl border-2 border-slate-800 bg-slate-950 p-6 text-white shadow-xl space-y-6">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
              <Sparkles size={14} />
              {t("dictation.shooter.missionBriefing")}
            </div>

            {/* Deck & Mode Summary Cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {t("dictation.shooter.selectedMode")}
                </span>
                <div className="flex items-center gap-3">
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white ${
                      subMode === "sound"
                        ? "bg-amber-500"
                        : subMode === "word"
                          ? "bg-sky-600"
                          : subMode === "meteor"
                            ? "bg-orange-500"
                            : "bg-emerald-600"
                    }`}
                  >
                    {subMode === "sound" ? (
                      <Headphones size={20} />
                    ) : subMode === "word" ? (
                      <Crosshair size={20} />
                    ) : subMode === "meteor" ? (
                      <Flame size={20} />
                    ) : (
                      <PenLine size={20} />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-white m-0">
                      {subMode === "sound"
                        ? t("dictation.shooter.modeSoundTitle")
                        : subMode === "word"
                          ? t("dictation.shooter.modeWordTitle")
                          : subMode === "meteor"
                            ? t("dictation.shooter.modeMeteorTitle")
                            : t("dictation.shooter.modeMeaningTitle")}
                    </h4>
                    <p className="text-[11px] text-slate-300 mt-0.5 m-0">
                      {subMode === "sound"
                        ? t("dictation.shooter.soundSummary")
                        : subMode === "word"
                          ? t("dictation.shooter.wordSummary")
                          : subMode === "meteor"
                            ? t("dictation.shooter.meteorSummary")
                            : t("dictation.shooter.meaningSummary")}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  {t("dictation.shooter.selectedDeck")}
                </span>
                {selectedDeck ? (
                  <div className="flex items-center gap-3">
                    <span className="text-3xl">
                      {getStageIcon(selectedDeck)}
                    </span>
                    <div>
                      <h4 className="text-sm font-black text-white m-0">
                        {selectedDeck.title}
                      </h4>
                      <p className="text-[11px] text-sky-300 mt-0.5 m-0">
                        {selectedDeck.topicTag} · {selectedDeck.cefrLevel} ·{" "}
                        {t("dictation.shooter.questionsCount", {
                          count: selectedDeck.itemCount,
                        })}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 m-0">
                    {t("states.loadingContent")}
                  </p>
                )}
              </div>
            </div>

            {/* Knobs: Target Count + Shuffle + Speed + Style */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-white/10">
              {/* Question Count Knob */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Target size={14} className="text-amber-400" />
                  {t("dictation.shooter.questionCountLabel")}
                </label>
                <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                  {[10, 25, 50, 0].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setTargetCount(cnt)}
                      className={`rounded-lg py-2 text-xs font-extrabold transition-all cursor-pointer ${
                        targetCount === cnt
                          ? "bg-amber-500 text-slate-950 shadow-xs font-black"
                          : "text-slate-400 hover:text-white hover:bg-white/5"
                      }`}
                    >
                      {cnt === 0 ? t("dictation.shooter.countMaxAll") : cnt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Order / Shuffle Knob */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Shuffle size={14} className="text-amber-400" />
                  {t("dictation.shooter.orderLabel")}
                </label>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                  <button
                    type="button"
                    onClick={() => setIsShuffled(true)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold transition-all cursor-pointer ${
                      isShuffled
                        ? "bg-amber-500 text-slate-950 shadow-xs font-black"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Shuffle size={13} />
                    <span>{t("dictation.shooter.shuffleOn")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsShuffled(false)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold transition-all cursor-pointer ${
                      !isShuffled
                        ? "bg-slate-700 text-white shadow-xs font-black"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <span>{t("dictation.shooter.shuffleOff")}</span>
                  </button>
                </div>
              </div>

              {/* Speed Knob */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Gauge size={14} className="text-sky-400" />
                  {t("dictation.shooter.speedLabel")}
                </label>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                  {(["easy", "normal", "hard"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPace(opt)}
                      className={`rounded-lg py-2 text-xs font-extrabold transition-all cursor-pointer ${
                        pace === opt
                          ? "bg-indigo-600 text-white shadow-xs font-black"
                          : "text-slate-400 hover:text-white hover:bg-white/5"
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

              {/* Lives Knob */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Heart size={14} className="text-rose-400" />
                  {t("dictation.shooter.livesLabel")}
                </label>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                  <button
                    type="button"
                    onClick={() => setPlayStyle("Challenge")}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold transition-all cursor-pointer ${
                      playStyle === "Challenge"
                        ? "bg-rose-600 text-white shadow-xs font-black"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Heart size={13} className="fill-white" />
                    <span>{t("dictation.shooter.styleChallengeLabel")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayStyle("Chill")}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold transition-all cursor-pointer ${
                      playStyle === "Chill"
                        ? "bg-emerald-600 text-white shadow-xs font-black"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <InfinityIcon size={14} />
                    <span>{t("dictation.shooter.styleChillLabel")}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Launch CTA */}
            <div className="pt-3">
              <Button
                size="lg"
                icon={Play}
                disabled={!selectedDeck}
                onClick={handleLaunchGame}
                className="w-full py-4 text-base font-black bg-gradient-to-r from-brand-600 via-indigo-600 to-sky-500 hover:from-brand-500 hover:to-sky-400 shadow-lg shadow-indigo-600/40 cursor-pointer"
              >
                {t("dictation.shooter.launchBattleBtn")}
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* AI Quest Modal */}
      <AiQuestGeneratorModal
        open={aiModalOpen}
        defaultCefr={defaultCefr}
        onClose={() => setAiModalOpen(false)}
        onCreated={handleDeckCreated}
      />

      {/* Custom Grammar & Vocab Deck Modal */}
      <CustomGrammarDeckModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onCreated={handleDeckCreated}
      />
    </div>
  );
}
