import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { Button, Modal } from "@/components/ui";
import { useAiSpeech } from "@/features/student/ai-practice/hooks/useAiSpeech";
import {
  Award,
  CheckCircle2,
  Coins,
  Flame,
  Headphones,
  PenLine,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  XCircle,
} from "lucide-react";
import type { DictationGameMode, SubmitDictationAttemptResult } from "../types";
import {
  getNextShooterSubMode,
  type ShooterSubMode,
} from "../utils/wordShooterTargets";
import { getWordVisualIcon } from "../utils/wordVisuals";

const RANK_STYLES: Record<string, string> = {
  S: "from-amber-400 to-orange-500 text-white shadow-amber-300/60",
  A: "from-sky-500 to-brand-700 text-white shadow-sky-300/60",
  B: "from-brand-500 to-cyan-600 text-white shadow-sky-300/60",
  C: "from-slate-500 to-slate-700 text-white shadow-slate-300/60",
};

interface GameVictoryModalProps {
  open: boolean;
  result: SubmitDictationAttemptResult | null;
  deckTitle: string;
  activeSubMode?: ShooterSubMode;
  wrongCount?: number;
  onReplay: () => void;
  onRetryWrongWords?: () => void;
  onSwitchMode: (nextMode: DictationGameMode) => void;
  onSwitchSubMode?: (nextSubMode: ShooterSubMode) => void;
  onBackToMap: () => void;
}

export function GameVictoryModal({
  open,
  result,
  deckTitle,
  activeSubMode,
  wrongCount = 0,
  onReplay,
  onRetryWrongWords,
  onSwitchMode,
  onSwitchSubMode,
  onBackToMap,
}: GameVictoryModalProps) {
  const { t } = useTranslation();
  const { speak, stop } = useAiSpeech();
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong">("all");

  useEffect(() => {
    return () => {
      stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [stop]);

  if (!result) return null;

  const handleClose = () => {
    stop();
    onBackToMap();
  };

  const handleReplayClick = () => {
    stop();
    onReplay();
  };

  const handleSwitchClick = () => {
    stop();
    if (nextSubMode && onSwitchSubMode) {
      onSwitchSubMode(nextSubMode);
    } else {
      onSwitchMode(oppositeMode);
    }
  };

  const oppositeMode: DictationGameMode =
    result.gameMode === "ListenAndType" ? "MeaningRecall" : "ListenAndType";
  const nextSubMode: ShooterSubMode | null = activeSubMode
    ? getNextShooterSubMode(activeSubMode)
    : null;
  const nextSubModeLabel =
    nextSubMode === "meaning"
      ? t("dictation.shooter.modeMeaningLobbyTitle")
      : nextSubMode === "meteor"
        ? t("dictation.shooter.modeMeteorLobbyTitle")
        : t("dictation.shooter.modeSoundLobbyTitle");
  const rankGradient = RANK_STYLES[result.rankGrade] ?? RANK_STYLES.C;
  const coinsEarned = result.coinsEarned ?? 0;
  const missedResults = result.itemResults.filter((row) => !row.isCorrect);
  const visibleReviewItems =
    reviewFilter === "wrong" && missedResults.length > 0
      ? missedResults
      : result.itemResults;
  const levelProgressPct = Math.min(
    100,
    Math.round(
      (result.updatedStats.currentLevelXp /
        Math.max(1, result.updatedStats.nextLevelXp)) *
        100,
    ),
  );

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        result.isCompleted
          ? t("dictation.victory.titleSuccess")
          : t("dictation.victory.titleKnockedOut")
      }
      description={deckTitle}
      size="lg"
    >
      <div className="space-y-5">
        {/* Rank + Stars Hero */}
        <div className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 via-sky-50 to-white p-5 text-slate-900">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div
                className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-3xl font-black shadow-md ${rankGradient}`}
              >
                {result.rankGrade}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3].map((starIdx) => (
                    <Star
                      key={starIdx}
                      size={22}
                      className={
                        starIdx <= result.starsEarned
                          ? "fill-amber-400 text-amber-500"
                          : "text-slate-300"
                      }
                    />
                  ))}
                  {result.isNewBestStars && (
                    <span className="ml-2 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      {t("dictation.victory.newBest")}
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-slate-700 m-0">
                  {t("dictation.victory.accuracySummary", {
                    correct: result.correctItems,
                    total: result.totalItems,
                    percent: result.accuracyPercent,
                  })}
                </p>
              </div>
            </div>

            <div className="text-center sm:text-right">
              <div className="inline-flex items-center gap-1.5 text-2xl font-black text-brand-700">
                <Sparkles size={20} className="text-amber-500" />+
                {result.scoreXp} XP
              </div>
              <p className="text-xs font-bold text-slate-600 m-0 flex items-center sm:justify-end gap-1 mt-1">
                <Flame size={13} className="text-orange-500" />
                {t("dictation.victory.maxCombo", { combo: result.maxCombo })}
              </p>
            </div>
          </div>

          {/* Player Level Bar */}
          <div className="mt-4 pt-4 border-t border-brand-200/70 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>
                {t("dictation.lobby.levelLabel", {
                  level: result.updatedStats.level,
                })}
              </span>
              <span className="tabular-nums text-brand-700">
                {result.updatedStats.currentLevelXp} /{" "}
                {result.updatedStats.nextLevelXp} XP
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500"
                style={{ width: `${levelProgressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* XP Breakdown Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {[
            { label: t("dictation.victory.baseXp"), value: result.baseXp },
            {
              label: t("dictation.victory.comboXp"),
              value: result.comboBonusXp,
            },
            {
              label: t("dictation.victory.speedXp"),
              value: result.speedBonusXp,
            },
            {
              label: t("dictation.victory.clearXp"),
              value: result.clearBonusXp,
            },
          ].map((stat, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5"
            >
              <span className="block text-[10px] font-bold uppercase text-slate-500">
                {stat.label}
              </span>
              <strong className="text-sm font-black text-slate-900">
                +{stat.value} XP
              </strong>
            </div>
          ))}
        </div>

        {/* Dolphin Pond Coin Reward Banner */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600 border border-amber-200">
              <Coins size={22} />
            </div>
            <div>
              <div className="text-sm font-black text-amber-900 flex items-center gap-1.5">
                <span>
                  +{coinsEarned} {t("dictation.victory.dolphinCoins")}
                </span>
              </div>
              <p className="text-xs text-slate-600 m-0">
                {t("dictation.victory.dolphinCoinsHint")}
              </p>
            </div>
          </div>
          <Link
            to="/student/pond"
            className="shrink-0 rounded-xl bg-brand-600 hover:bg-brand-700 px-3.5 py-2 text-xs font-bold text-white transition-all cursor-pointer whitespace-nowrap active:scale-95"
          >
            {t("dictation.victory.visitPond")}
          </Link>
        </div>

        {/* Newly Unlocked Badges */}
        {result.newlyUnlockedBadges.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-amber-900">
              <Trophy size={15} className="text-amber-600" />
              {t("dictation.victory.newBadgesTitle")}
            </div>
            <div className="flex flex-wrap gap-2">
              {result.newlyUnlockedBadges.map((badgeId) => (
                <span
                  key={badgeId}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-xs font-extrabold text-amber-900"
                >
                  <Award size={13} className="text-amber-500" />
                  {t(`dictation.badges.${badgeId}`, { defaultValue: badgeId })}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Item Review Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-700">
              {t("dictation.victory.reviewTitle")}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              {visibleReviewItems.length} {t("dictation.victory.itemsCount")}
            </span>
          </div>
          {missedResults.length > 0 &&
          missedResults.length < result.itemResults.length ? (
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setReviewFilter("all")}
                className={`cursor-pointer rounded-lg px-2.5 py-0.5 transition-colors ${
                  reviewFilter === "all"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {t("dictation.victory.filterAll")}
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter("wrong")}
                className={`cursor-pointer rounded-lg px-2.5 py-0.5 transition-colors ${
                  reviewFilter === "wrong"
                    ? "bg-rose-600 text-white shadow-2xs"
                    : "text-rose-700 hover:text-rose-900"
                }`}
              >
                {t("dictation.victory.filterWrongOnly", {
                  count: missedResults.length,
                })}
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-medium text-slate-500">
              {t("dictation.victory.reviewHint")}
            </span>
          )}
        </div>

        {/* Item Review List */}
        <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {visibleReviewItems.map((row) => (
            <div
              key={row.itemId}
              className="flex items-start justify-between gap-3 p-3 bg-white"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {row.isCorrect ? (
                  <CheckCircle2
                    size={16}
                    className="text-emerald-600 shrink-0 mt-0.5"
                  />
                ) : (
                  <XCircle
                    size={16}
                    className="text-rose-500 shrink-0 mt-0.5"
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm shrink-0" aria-hidden="true">
                      {getWordVisualIcon(row.expectedText)}
                    </span>
                    <p className="text-xs font-extrabold text-slate-900 m-0 truncate">
                      {row.expectedText}
                    </p>
                  </div>
                  <p className="text-[11px] font-medium text-sky-700 m-0">
                    {row.vietnameseMeaning}
                  </p>
                  {!row.isCorrect && (
                    <p className="text-[11px] font-semibold text-rose-600 m-0">
                      {t("dictation.victory.yourAnswerLabel")}{" "}
                      {row.submittedText || "—"}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void speak(row.expectedText)}
                aria-label={t("dictation.arena.listenAgain")}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-700 cursor-pointer"
              >
                <Volume2 size={13} />
              </button>
            </div>
          ))}
        </div>

        {/* Arcade Action Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
          <div className="flex flex-wrap gap-2">
            {wrongCount > 0 && onRetryWrongWords && (
              <Button
                variant="primary"
                icon={RotateCcw}
                onClick={() => {
                  stop();
                  onRetryWrongWords();
                }}
              >
                {t("dictation.victory.retryWrongWords", { count: wrongCount })}
              </Button>
            )}
            <Button
              variant="secondary"
              icon={RotateCcw}
              onClick={handleReplayClick}
            >
              {t("dictation.victory.playAgain")}
            </Button>
            <Button variant="ghost" onClick={handleClose}>
              {t("dictation.victory.backToMap")}
            </Button>
          </div>
          <Button
            icon={oppositeMode === "MeaningRecall" ? PenLine : Headphones}
            onClick={handleSwitchClick}
          >
            {nextSubMode
              ? t("dictation.shooter.switchModeLabel", {
                  mode: nextSubModeLabel,
                })
              : oppositeMode === "MeaningRecall"
                ? t("dictation.victory.switchToMeaning")
                : t("dictation.victory.switchToListen")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
