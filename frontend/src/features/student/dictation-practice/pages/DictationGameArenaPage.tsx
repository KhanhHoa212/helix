import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { buttonClassName } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { toast } from "@/shared/utils/toast";
import {
  ArrowLeft,
  Flame,
  Gauge,
  Headphones,
  ListChecks,
  PenLine,
  RotateCcw,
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
  PracticeItem,
  SubmitDictationAttemptResult,
} from "../types";

const PACE_OPTIONS: ShooterPace[] = ["easy", "normal", "hard"];
type RoundLengthOption = 10 | 0;

function resolvePaceParam(raw: string | null): ShooterPace {
  if (raw === "easy" || raw === "normal" || raw === "hard") return raw;
  return "normal";
}

function resolveCountParam(raw: string | null): RoundLengthOption {
  return raw === "10" ? 10 : 0;
}

export default function DictationGameArenaPage() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const parsedDeckId = Number(deckId);

  const [subMode, setSubMode] = useState<ShooterSubMode>(() => {
    const resolved = resolveShooterSubModeFromParams(searchParams);
    return resolved === "word" ? "sound" : resolved;
  });
  const [pace, setPace] = useState<ShooterPace>(() =>
    resolvePaceParam(searchParams.get("pace")),
  );
  const [targetCount, setTargetCount] = useState<RoundLengthOption>(() =>
    resolveCountParam(searchParams.get("count")),
  );
  const [runSeed, setRunSeed] = useState(0);
  const [retryItems, setRetryItems] = useState<PracticeItem[] | null>(null);
  const [victoryResult, setVictoryResult] =
    useState<SubmitDictationAttemptResult | null>(null);

  const stageQuery = useQuery({
    queryKey: ["dictation-stage", parsedDeckId],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getStageDetail(parsedDeckId, { signal }),
    enabled: Number.isFinite(parsedDeckId) && parsedDeckId > 0,
    staleTime: 60_000,
  });

  // Sync shooter config params cleanly without adding broken history entries
  useEffect(() => {
    const params: Record<string, string> = {
      shooter: subMode,
      pace,
    };
    if (targetCount === 10) params.count = "10";
    setSearchParams(params, { replace: true });
  }, [subMode, pace, targetCount, setSearchParams]);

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
  const activeItems = retryItems ?? stage.items;
  const effectiveTargetCount = retryItems
    ? 0
    : stage.items.length > 10
      ? targetCount
      : 0;

  const wrongIds = new Set(
    (victoryResult?.itemResults ?? [])
      .filter((r) => !r.isCorrect)
      .map((r) => r.itemId),
  );
  const wrongItems = stage.items.filter((it) => wrongIds.has(it.id));

  const handleExitToMap = () => {
    navigate("/student/games");
  };

  const handleSwitchSubMode = (next: ShooterSubMode) => {
    setVictoryResult(null);
    setRetryItems(null);
    setSubMode(next);
  };

  const handleLegacySwitchMode = (nextMode: DictationGameMode) => {
    setVictoryResult(null);
    setRetryItems(null);
    setSubMode(nextMode === "MeaningRecall" ? "meaning" : "sound");
  };

  const handleChangePace = (nextPace: ShooterPace) => {
    setVictoryResult(null);
    setPace(nextPace);
  };

  const handleChangeTargetCount = (nextCount: RoundLengthOption) => {
    setVictoryResult(null);
    setRetryItems(null);
    setTargetCount(nextCount);
    setRunSeed((prev) => prev + 1);
  };

  const handleReshuffle = () => {
    setVictoryResult(null);
    setRunSeed((prev) => prev + 1);
  };

  const handleReplay = () => {
    setVictoryResult(null);
    setRetryItems(null);
    setRunSeed((prev) => prev + 1);
  };

  const handleRetryWrongWords = () => {
    if (wrongItems.length === 0) return;
    setVictoryResult(null);
    setRetryItems(wrongItems);
    setRunSeed((prev) => prev + 1);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-3 pb-10">
      {/* Compact Arcade Config Ribbon: Back + 3 Core Modes + Round Length + Difficulty */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--blue-100)] bg-white px-3.5 py-2.5 text-[var(--blue-950)] shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExitToMap}
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className: "bg-white",
            })}
          >
            <ArrowLeft size={13} />
            {t("pond:games.typing.backToArcade")}
          </button>

          <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:inline-block" />

          <button
            type="button"
            onClick={() => handleSwitchSubMode("sound")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              subMode === "sound"
                ? "bg-amber-500 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Headphones size={13} />
            {t("dictation.shooter.playSoundShort")}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchSubMode("meaning")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              subMode === "meaning"
                ? "bg-emerald-600 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <PenLine size={13} />
            {t("dictation.shooter.playMeaningShort")}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchSubMode("meteor")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              subMode === "meteor"
                ? "bg-orange-500 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Flame size={13} />
            {t("dictation.shooter.playMeteorShort")}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {retryItems ? (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
              <span>
                {t("dictation.shooter.focusWrongBadge", {
                  count: retryItems.length,
                })}
              </span>
              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-brand-700 shadow-2xs hover:bg-brand-50 cursor-pointer"
              >
                <RotateCcw size={11} />
                {t("dictation.shooter.playFullDeckBtn")}
              </button>
            </div>
          ) : (
            stage.items.length > 10 && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                <span className="inline-flex items-center gap-1 px-2 text-[11px] font-bold text-slate-600">
                  <ListChecks size={12} className="text-brand-600" />
                  {t("dictation.shooter.roundLengthLabel")}
                </span>
                {(
                  [
                    {
                      value: 10 as const,
                      label: t("dictation.shooter.countQuick10"),
                    },
                    {
                      value: 0 as const,
                      label: t("dictation.shooter.countAllCount", {
                        count: stage.items.length,
                      }),
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleChangeTargetCount(opt.value)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      targetCount === opt.value
                        ? "bg-brand-600 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-white hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )
          )}

          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <span className="inline-flex items-center gap-1 px-2 text-[11px] font-bold text-slate-600">
              <Gauge size={12} className="text-brand-600" />
              {t("dictation.shooter.speedLabel")}
            </span>
            {PACE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleChangePace(opt)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  pace === opt
                    ? "bg-brand-600 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-white hover:text-slate-900"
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
        </div>
      </div>

      {/* Live 60FPS Word Shooter Arena */}
      <WordShooterArena
        key={`${stage.id}-${subMode}-${pace}-${effectiveTargetCount}-${retryItems ? "retry" : "full"}-${runSeed}`}
        deckTitle={
          retryItems
            ? `${stage.title} · ${t("dictation.shooter.focusWrongBadge", { count: retryItems.length })}`
            : stage.title
        }
        items={activeItems}
        subMode={subMode}
        pace={pace}
        playStyle="Challenge"
        targetCount={effectiveTargetCount}
        isShuffled={true}
        onReshuffle={handleReshuffle}
        onExit={handleExitToMap}
        onCompleteRound={(payload) => {
          const { gameMode, blankStrategy } = shooterSubModeToBackend(subMode);
          submitMutation.mutate({
            deckId: stage.id,
            gameMode,
            playStyle: "Challenge",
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
        wrongCount={wrongItems.length}
        onReplay={handleReplay}
        onRetryWrongWords={
          wrongItems.length > 0 ? handleRetryWrongWords : undefined
        }
        onSwitchMode={handleLegacySwitchMode}
        onSwitchSubMode={handleSwitchSubMode}
        onBackToMap={handleExitToMap}
      />
    </div>
  );
}
