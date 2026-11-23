import { useTranslation } from "@/shared/i18n";
import { Button } from "@/components/ui";
import {
  Clock,
  Crosshair,
  Headphones,
  PenLine,
  Play,
  Sparkles,
  Star,
} from "lucide-react";
import type { PracticeStageSummary } from "../types";
import type { ShooterSubMode } from "../utils/wordShooterTargets";

const CEFR_BADGE_COLORS: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-800 border-emerald-200",
  A2: "bg-sky-100 text-sky-800 border-sky-200",
  B1: "bg-violet-100 text-violet-800 border-violet-200",
  B2: "bg-amber-100 text-amber-900 border-amber-200",
  C1: "bg-rose-100 text-rose-800 border-rose-200",
  C2: "bg-slate-800 text-white border-slate-900",
};

interface StageQuestCardProps {
  stage: PracticeStageSummary;
  selectedSubMode: ShooterSubMode;
  onLaunch: (deckId: number, subMode?: ShooterSubMode) => void;
}

function StarRow({ earned }: { earned: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3].map((idx) => (
        <Star
          key={idx}
          size={13}
          className={
            idx <= earned
              ? "fill-amber-400 text-amber-500"
              : "text-slate-200 fill-slate-100"
          }
        />
      ))}
    </span>
  );
}

const MODE_LABELS = [
  {
    mode: "sound" as const,
    labelKey: "dictation.shooter.playSoundShort" as const,
    icon: Headphones,
    activeClass:
      "border-amber-400 bg-amber-50 text-amber-900 ring-1 ring-amber-300",
  },
  {
    mode: "word" as const,
    labelKey: "dictation.shooter.playWordShort" as const,
    icon: Crosshair,
    activeClass: "border-sky-400 bg-sky-50 text-sky-900 ring-1 ring-sky-300",
  },
  {
    mode: "meaning" as const,
    labelKey: "dictation.shooter.playMeaningShort" as const,
    icon: PenLine,
    activeClass:
      "border-emerald-400 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300",
  },
] as const;

export function StageQuestCard({
  stage,
  selectedSubMode,
  onLaunch,
}: StageQuestCardProps) {
  const { t } = useTranslation();
  const isAi = stage.source === "AiGenerated";
  const cefrClass = CEFR_BADGE_COLORS[stage.cefrLevel] ?? CEFR_BADGE_COLORS.A2;

  return (
    <article className="group flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-black ${cefrClass}`}
            >
              {stage.cefrLevel}
            </span>
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
              {t(`dictation.categories.${stage.category}`, {
                defaultValue: stage.topicTag,
              })}
            </span>
          </div>

          {isAi && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-violet-100 to-fuchsia-100 px-2.5 py-0.5 text-[10px] font-black text-violet-800 border border-violet-200">
              <Sparkles size={11} />
              {t("dictation.lobby.aiBadge")}
            </span>
          )}
        </div>

        <div>
          <h3 className="text-base font-extrabold text-slate-900 leading-snug m-0 group-hover:text-brand-700 transition-colors">
            {stage.title}
          </h3>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed line-clamp-2 m-0">
            {stage.description}
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-bold text-slate-500">
          <span>
            {t("dictation.lobby.cardsCount", { count: stage.itemCount })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock size={12} />
            {t("dictation.lobby.estMinutes", { mins: stage.estimatedMinutes })}
          </span>
        </div>

        {/* Best Star Progress */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-2.5">
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
              <Headphones size={11} />
              {t("dictation.modes.listenShort")}
            </div>
            <div className="flex items-center justify-between">
              <StarRow earned={stage.bestStarsListen} />
              {stage.bestAccuracyListen > 0 && (
                <span className="text-[10px] font-bold text-slate-500">
                  {stage.bestAccuracyListen}%
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1 border-l border-slate-200/80 pl-2.5">
            <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
              <PenLine size={11} />
              {t("dictation.modes.meaningShort")}
            </div>
            <div className="flex items-center justify-between">
              <StarRow earned={stage.bestStarsMeaning} />
              {stage.bestAccuracyMeaning > 0 && (
                <span className="text-[10px] font-bold text-slate-500">
                  {stage.bestAccuracyMeaning}%
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Primary Play Button + Quick 3-Mode Shooter Strip */}
      <div className="mt-4 space-y-2 pt-1">
        <Button
          size="sm"
          icon={Play}
          onClick={() => onLaunch(stage.id, selectedSubMode)}
          className="w-full text-xs font-black bg-gradient-to-r from-slate-900 via-indigo-900 to-brand-700 hover:from-indigo-800 hover:to-brand-600"
        >
          {t("dictation.shooter.playSelectedBtn")} (
          {t(
            selectedSubMode === "sound"
              ? "dictation.shooter.playSoundShort"
              : selectedSubMode === "word"
                ? "dictation.shooter.playWordShort"
                : "dictation.shooter.playMeaningShort",
          )}
          )
        </Button>

        <div className="grid grid-cols-3 gap-1">
          {MODE_LABELS.map(({ mode, labelKey, icon: Icon, activeClass }) => (
            <button
              key={mode}
              type="button"
              onClick={() => onLaunch(stage.id, mode)}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[10px] font-extrabold transition-colors cursor-pointer ${
                selectedSubMode === mode
                  ? activeClass
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon size={11} className="shrink-0" />
              <span className="truncate">{t(labelKey)}</span>
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}
