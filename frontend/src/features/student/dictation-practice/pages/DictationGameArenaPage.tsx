import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { toast } from "@/shared/utils/toast";
import {
  Crosshair,
  Flame,
  Gauge,
  Headphones,
  Heart,
  Infinity as InfinityIcon,
  PenLine,
  Shuffle,
} from "lucide-react";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import { WordShooterArena } from "../components/WordShooterArena";
import { GameVictoryModal } from "../components/GameVictoryModal";
import {
  resolveShooterSubModeFromParams,
  shooterSubModeToBackend,
  type ShooterPace,
  type ShooterSubMode,
} from "../utils/wordShooterTargets";
import type {
  DictationGameMode,
  DictationPlayStyle,
  SubmitDictationAttemptResult,
} from "../types";

const PACE_OPTIONS: ShooterPace[] = ["easy", "normal", "hard"];

function resolvePaceParam(raw: string | null): ShooterPace {
  if (raw === "easy" || raw === "normal" || raw === "hard") return raw;
  return "normal";
}

export default function DictationGameArenaPage() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const parsedDeckId = Number(deckId);

  const [subMode, setSubMode] = useState<ShooterSubMode>(() =>
    resolveShooterSubModeFromParams(searchParams),
  );
  const [pace, setPace] = useState<ShooterPace>(() =>
    resolvePaceParam(searchParams.get("pace")),
  );
  const [playStyle, setPlayStyle] = useState<DictationPlayStyle>(() =>
    searchParams.get("style") === "Chill" ? "Chill" : "Challenge",
  );
  const [targetCount, setTargetCount] = useState<number>(() => {
    const raw = searchParams.get("count");
    const num = Number(raw);
    return num > 0 ? num : 0;
  });
  const [isShuffled, setIsShuffled] = useState<boolean>(() => {
    const raw = searchParams.get("shuffle");
    if (raw === "false" || raw === "0") return false;
    return true;
  });
  const [runSeed, setRunSeed] = useState(0);
  const [victoryResult, setVictoryResult] =
    useState<SubmitDictationAttemptResult | null>(null);

  const stageQuery = useQuery({
    queryKey: ["dictation-stage", parsedDeckId],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStageDetail(parsedDeckId, { signal }),
    enabled: Number.isFinite(parsedDeckId) && parsedDeckId > 0,
  });

  // Sync shooter config params cleanly without adding broken history entries
  useEffect(() => {
    const params: Record<string, string> = {
      shooter: subMode,
      pace,
      style: playStyle,
      shuffle: String(isShuffled),
    };
    if (targetCount > 0) {
      params.count = String(targetCount);
    }
    setSearchParams(params, { replace: true });
  }, [subMode, pace, playStyle, targetCount, isShuffled, setSearchParams]);

  // Warmup Edge-TTS audio cache only when dedicated Python voice proxy is enabled
  useEffect(() => {
    if (import.meta.env.VITE_ENABLE_AI_VOICE !== "true") return;
    if (!stageQuery.data?.items.length) return;
    dictationPracticeApi.warmupVoices(
      stageQuery.data.items.map((item) => ({
        text: item.englishText,
        voice: item.defaultVoiceName,
      })),
    );
  }, [stageQuery.data]);

  const submitMutation = useMutation({
    mutationFn: dictationPracticeApi.submitAttempt,
    onSuccess: (res) => {
      setVictoryResult(res);
      void queryClient.invalidateQueries({
        predicate: (q) =>
          String(q.queryKey[0]).includes("dictation") ||
          String(q.queryKey[0]).includes("ai") ||
          String(q.queryKey[0]).includes("pond"),
      });
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, t("dictation.arena.submitError")));
    },
  });

  if (stageQuery.isLoading) {
    return <LoadingState label={t("dictation.arena.loadingStage")} />;
  }

  if (stageQuery.isError || !stageQuery.data) {
    return (
      <ErrorState
        error={stageQuery.error as { message?: string; code?: string } | null}
        onRetry={() => void stageQuery.refetch()}
      />
    );
  }

  const stage = stageQuery.data;

  const handleExitToMap = () => {
    navigate("/student/ai?category=dictation-game");
  };

  const handleSwitchSubMode = (next: ShooterSubMode) => {
    setVictoryResult(null);
    setSubMode(next);
  };

  const handleLegacySwitchMode = (nextMode: DictationGameMode) => {
    setVictoryResult(null);
    setSubMode(nextMode === "MeaningRecall" ? "meaning" : "sound");
  };

  const handleChangePace = (nextPace: ShooterPace) => {
    setVictoryResult(null);
    setPace(nextPace);
  };

  const handleTogglePlayStyle = () => {
    setVictoryResult(null);
    setPlayStyle((prev) => (prev === "Challenge" ? "Chill" : "Challenge"));
  };

  const handleToggleShuffle = () => {
    setVictoryResult(null);
    setIsShuffled((prev) => !prev);
    setRunSeed((prev) => prev + 1);
  };

  const handleReshuffle = () => {
    setVictoryResult(null);
    setRunSeed((prev) => prev + 1);
  };

  const handleReplay = () => {
    setVictoryResult(null);
    setRunSeed((prev) => prev + 1);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-3 pb-10">
      {/* Compact Arcade Config Ribbon: 3 Shooter Modes + Speed + Hearts/Chill */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800/70 bg-slate-950/90 px-3.5 py-2.5 text-slate-100 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSwitchSubMode("sound")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
              subMode === "sound"
                ? "bg-amber-500 text-slate-950 shadow-sm shadow-amber-500/40"
                : "bg-slate-800/90 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <Headphones size={13} />
            {t("dictation.shooter.playSoundShort")}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchSubMode("word")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
              subMode === "word"
                ? "bg-sky-500 text-slate-950 shadow-sm shadow-sky-500/40"
                : "bg-slate-800/90 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <Crosshair size={13} />
            {t("dictation.shooter.playWordShort")}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchSubMode("meaning")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
              subMode === "meaning"
                ? "bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/40"
                : "bg-slate-800/90 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <PenLine size={13} />
            {t("dictation.shooter.playMeaningShort")}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchSubMode("meteor")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
              subMode === "meteor"
                ? "bg-orange-500 text-slate-950 shadow-sm shadow-orange-500/40"
                : "bg-slate-800/90 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <Flame size={13} />
            {t("dictation.shooter.playMeteorShort")}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 p-0.5">
            <span className="inline-flex items-center gap-1 px-2 text-[11px] font-bold text-slate-400">
              <Gauge size={12} />
              {t("dictation.shooter.paceLabel")}
            </span>
            {PACE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleChangePace(opt)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                  pace === opt
                    ? "bg-indigo-500 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {opt === "easy"
                  ? t("dictation.shooter.paceEasy")
                  : opt === "normal"
                    ? t("dictation.shooter.paceNormal")
                    : t("dictation.shooter.paceHard")}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleTogglePlayStyle}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer ${
              playStyle === "Challenge"
                ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
            }`}
          >
            {playStyle === "Challenge" ? (
              <>
                <Heart size={12} className="fill-rose-400 text-rose-400" />
                {t("dictation.styles.challengeShort")}
              </>
            ) : (
              <>
                <InfinityIcon size={13} />
                {t("dictation.styles.chillShort")}
              </>
            )}
          </button>

          {/* Target Count selector */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 p-0.5">
            {[5, 10, 15, 0].map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => {
                  setVictoryResult(null);
                  setTargetCount(cnt);
                }}
                className={`rounded-lg px-2 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                  targetCount === cnt
                    ? "bg-amber-500 text-slate-950 font-black"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {cnt === 0
                  ? t("dictation.shooter.countMaxAll")
                  : t("dictation.shooter.countBadge", { count: cnt })}
              </button>
            ))}
          </div>

          {/* Shuffle Toggle & Quick Reshuffle */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={handleToggleShuffle}
              title={
                isShuffled
                  ? t("dictation.shooter.shuffleOnTooltip")
                  : t("dictation.shooter.shuffleOffTooltip")
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                isShuffled
                  ? "bg-amber-500 text-slate-950 font-black shadow-2xs"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Shuffle size={12} />
              <span>
                {isShuffled
                  ? t("dictation.shooter.shuffleOn")
                  : t("dictation.shooter.shuffleOff")}
              </span>
            </button>
            {isShuffled && (
              <button
                type="button"
                onClick={handleReshuffle}
                title={t("dictation.shooter.reshuffleBtn")}
                className="rounded-lg px-2 py-1 text-[10px] font-extrabold text-amber-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                {t("dictation.shooter.shuffleAction")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live 60FPS Word Shooter Arena */}
      <WordShooterArena
        key={`${stage.id}-${subMode}-${pace}-${playStyle}-${targetCount}-${isShuffled}-${runSeed}`}
        deckTitle={stage.title}
        items={stage.items}
        subMode={subMode}
        pace={pace}
        playStyle={playStyle}
        targetCount={targetCount}
        isShuffled={isShuffled}
        onReshuffle={handleReshuffle}
        onExit={handleExitToMap}
        onCompleteRound={(payload) => {
          const { gameMode, blankStrategy } = shooterSubModeToBackend(subMode);
          submitMutation.mutate({
            deckId: stage.id,
            gameMode,
            playStyle,
            blankStrategy,
            ...payload,
          });
        }}
      />

      {submitMutation.isPending && (
        <LoadingState label={t("dictation.arena.savingScore")} />
      )}

      {/* Celebratory Victory / Review Modal */}
      <GameVictoryModal
        open={Boolean(victoryResult)}
        result={victoryResult}
        deckTitle={stage.title}
        activeSubMode={subMode}
        onReplay={handleReplay}
        onSwitchMode={handleLegacySwitchMode}
        onSwitchSubMode={handleSwitchSubMode}
        onBackToMap={handleExitToMap}
      />
    </div>
  );
}
