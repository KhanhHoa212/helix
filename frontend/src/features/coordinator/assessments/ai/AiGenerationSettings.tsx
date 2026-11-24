import { useEffect, useState } from "react";
import {
  Sparkles,
  ChevronDown,
  ChevronRight,
  Check,
  FileText,
  SlidersHorizontal,
  AlertTriangle,
  Scissors,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { controlClass } from "../editor/AuthoringFields";
import {
  ALL_CEFR_BANDS,
  type CatalogSkillCode,
  type CefrBand,
} from "../types/catalog";
import {
  analyzeSource,
  inputsLocked,
  summarizeSourcesDetection,
  type AiRun,
} from "./aiWorkspaceModel";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

const skills: CatalogSkillCode[] = [
  "Grammar",
  "Vocabulary",
  "Reading",
  "Listening",
];

const QUICK_COUNTS = [5, 10, 15, 20];

export interface AiGenerationSettingsProps {
  run: AiRun;
  missingLevels?: CefrBand[];
  onSplitSources?: (
    sourceIds: string[],
    targetMode?: "ExtractQuestions" | "GenerateQuestions",
  ) => void;
}

export function AiGenerationSettings({
  run,
  missingLevels = [],
  onSplitSources,
}: AiGenerationSettingsProps) {
  const { t } = useTranslation();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const processing = run.status === "processing";
  const [now, setNow] = useState(() => Date.now());
  // Elapsed time of the current run: the start is taken on the first tick and cleared when the run stops.
  const [clock, setClock] = useState<{ start: number; now: number } | null>(
    null,
  );
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      setClock((current) => ({
        start: current?.start ?? tick - 1000,
        now: tick,
      }));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      setClock(null);
    };
  }, [processing]);
  const elapsedSeconds = clock
    ? Math.max(0, Math.round((clock.now - clock.start) / 1000))
    : 0;
  const expired =
    run.live &&
    processing &&
    run.leaseUntil &&
    new Date(run.leaseUntil).getTime() <= now;
  const locked = inputsLocked(run) || Boolean(run.proposals.length);
  const selectedSources = run.sources.filter((s) => s.selected && !s.removed);
  const chosen = selectedSources.length;
  const detection = summarizeSourcesDetection(selectedSources);

  const suggestions = [
    t("assessments:aiWorkspace.suggestionRealLife"),
    t("assessments:aiWorkspace.suggestionAcademic"),
    t("assessments:aiWorkspace.suggestionComprehensive"),
  ];

  const handleAddSuggestion = (text: string) => {
    if (locked) return;
    const current = run.settings.instruction.trim();
    if (current.includes(text)) return;
    const next = current ? `${current}. ${text}` : text;
    store.settings(run.id, { instruction: next });
  };

  const renderSkillAndLevelControls = (optional: boolean) => {
    const hasCustomLimits =
      optional &&
      (run.settings.skills.length > 0 || run.settings.levels.length > 0);
    const showMissingLevelsShortcut =
      optional &&
      run.settings.mode === "GenerateQuestions" &&
      missingLevels.length > 0;

    return (
      <>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {t(
                optional
                  ? "assessments:live.skillLimitOptional"
                  : "assessments:aiWorkspace.skills",
              )}
            </p>
            {hasCustomLimits && (
              <button
                type="button"
                disabled={locked}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                onClick={() =>
                  store.settings(run.id, { skills: [], levels: [] })
                }
              >
                {t("assessments:live.resetAutoClassify")}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => {
              const isSelected = run.settings.skills.includes(s);
              return (
                <button
                  type="button"
                  key={s}
                  data-ai-skill-chip={s}
                  disabled={locked}
                  aria-pressed={isSelected}
                  className={cn(
                    "relative inline-flex h-8 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-60",
                    isSelected
                      ? "border-sky-600 bg-sky-50 text-sky-900 shadow-2xs ring-1 ring-sky-600"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                  )}
                  onClick={() =>
                    store.settings(run.id, {
                      skills: isSelected
                        ? run.settings.skills.filter((v) => v !== s)
                        : [...run.settings.skills, s],
                    })
                  }
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-sky-600"
                    />
                  )}
                  {t(`assessments:aiWorkspace.skill${s}`)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {t(
                optional
                  ? "assessments:live.levelLimitOptional"
                  : "assessments:aiWorkspace.levels",
              )}
            </p>
            {showMissingLevelsShortcut && (
              <button
                type="button"
                disabled={locked}
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                onClick={() =>
                  store.settings(run.id, { levels: [...missingLevels] })
                }
              >
                {t("assessments:live.prioritizeMissingLevels")}
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-1.5">
            {ALL_CEFR_BANDS.map((level) => {
              const isSelected = run.settings.levels.includes(level);
              return (
                <button
                  type="button"
                  key={level}
                  data-ai-cefr-chip={level}
                  disabled={locked}
                  aria-pressed={isSelected}
                  className={cn(
                    "relative inline-flex h-8 sm:w-[54px] items-center justify-center rounded-lg border px-2 text-xs font-bold tabular-nums transition-colors disabled:opacity-60",
                    isSelected
                      ? "border-sky-600 bg-sky-50 text-sky-900 shadow-2xs ring-1 ring-sky-600"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                  )}
                  onClick={() =>
                    store.settings(run.id, {
                      levels: isSelected
                        ? run.settings.levels.filter((v) => v !== level)
                        : [...run.settings.levels, level],
                    })
                  }
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-sky-600"
                    />
                  )}
                  {level}
                </button>
              );
            })}
          </div>
        </div>
      </>
    );
  };

  const renderInstructionControl = () => (
    <div className="space-y-2">
      <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
        <span>{t("assessments:aiWorkspace.instruction")}</span>
        <textarea
          rows={2}
          maxLength={1000}
          className={`${controlClass} h-auto py-2 font-normal normal-case`}
          value={run.settings.instruction}
          onChange={(e) =>
            store.settings(run.id, { instruction: e.target.value })
          }
        />
      </label>
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="text-[11px] font-medium text-slate-400">
          {t("assessments:aiWorkspace.promptSuggestions")}:
        </span>
        {suggestions.map((suggestion) => (
          <button
            type="button"
            key={suggestion}
            disabled={locked}
            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 transition-all disabled:opacity-50"
            onClick={() => handleAddSuggestion(suggestion)}
          >
            + {suggestion}
          </button>
        ))}
      </div>
      <span className="block text-[11px] font-normal leading-4 text-slate-500 normal-case">
        {t(
          run.live
            ? "assessments:live.documentInstructionHelp"
            : "assessments:aiWorkspace.instructionHelp",
        )}
      </span>
    </div>
  );

  const liveMode = run.settings.mode;
  const splitTargetMode: "ExtractQuestions" | "GenerateQuestions" =
    liveMode === "GenerateQuestions" ? "ExtractQuestions" : "GenerateQuestions";
  const splitSourceIds = (
    splitTargetMode === "ExtractQuestions"
      ? detection.extractSources
      : detection.generateSources
  ).map((s) => s.id);

  const autoGenerateCount = detection.estimatedGenerateQuestions;
  const effectiveGenerateCount =
    run.settings.countOverride ?? autoGenerateCount;

  const liveActionLabel =
    run.status === "failed" || expired
      ? t("assessments:aiWorkspace.retry")
      : liveMode === null
        ? t("assessments:live.chooseModeToStart")
        : liveMode === "ExtractQuestions"
          ? run.settings.countOverride !== null &&
            Number.isFinite(run.settings.countOverride)
            ? t("assessments:live.extractUpToCount", {
                count: run.settings.countOverride,
              })
            : detection.estimatedExtractQuestions > 0
              ? t("assessments:live.extractEstimatedCount", {
                  count: Math.min(detection.estimatedExtractQuestions, 40),
                })
              : t("assessments:live.extractAllAction")
          : t("assessments:live.generatePlannedCount", {
              count: effectiveGenerateCount,
            });

  const mixedSourcesCount = detection.items.filter(
    (x) => x.analysis.kind === "mixed",
  ).length;
  const showMixedQuestionsGuide =
    !detection.hasConflict &&
    detection.extractSources.length > 0 &&
    mixedSourcesCount > 0 &&
    liveMode === null;

  const activeAdvancedCount = run.live
    ? Number(run.settings.skills.length > 0) +
      Number(run.settings.levels.length > 0) +
      Number(run.settings.countOverride !== null) +
      Number(
        liveMode !== "ExtractQuestions" &&
          run.settings.instruction.trim().length > 0,
      )
    : 0;

  return (
    <details
      open={!run.proposals.length}
      className="group rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition-all overflow-hidden"
    >
      <summary className="flex cursor-pointer items-center justify-between p-4 sm:p-5 text-sm font-bold text-slate-900 hover:text-sky-700 select-none bg-slate-50/50 hover:bg-slate-50 transition-colors">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 shadow-2xs shrink-0">
            <Sparkles size={16} />
          </div>
          <span className="font-extrabold text-slate-900 tracking-tight">
            {t(
              run.live
                ? "assessments:live.documentSetupTitle"
                : "assessments:aiWorkspace.generationSettings",
            )}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
            <FileText size={12} className="text-slate-400" />
            {t("assessments:aiWorkspace.selectedSources", { count: chosen })}
          </span>

          {run.proposals.length > 0 && (
            <div className="hidden md:flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="text-slate-300">·</span>
              {run.live && liveMode && (
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-700 font-semibold">
                  {t(
                    liveMode === "ExtractQuestions"
                      ? "assessments:live.extractMode"
                      : "assessments:live.generateMode",
                  )}
                </span>
              )}
              {!run.live && (
                <>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 font-semibold tabular-nums">
                    {run.settings.count}{" "}
                    {t("assessments:questions").toLowerCase()}
                  </span>
                  <span className="text-slate-300">·</span>
                </>
              )}
              <span className="truncate max-w-[200px] text-slate-600">
                {run.settings.skills.length > 0
                  ? run.settings.skills
                      .map((s) => t(`assessments:aiWorkspace.skill${s}`))
                      .join(", ")
                  : t("assessments:live.aiAutoClassifyBadge")}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ChevronDown
            size={18}
            className="text-slate-400 transition-transform duration-200 group-open:rotate-180"
          />
        </div>
      </summary>

      <fieldset
        disabled={locked}
        className="grid min-w-0 gap-5 border-t border-slate-100 p-4 sm:p-5 sm:grid-cols-2 bg-white"
      >
        {run.live ? (
          <>
            {/* Per-document detection summary */}
            {selectedSources.length > 0 && (
              <div className="sm:col-span-2 space-y-1.5 pb-1">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                  {selectedSources.map((source) => {
                    const analysis = analyzeSource(source.text);
                    const tone =
                      analysis.kind === "questions"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : analysis.kind === "mixed"
                          ? "bg-sky-50 text-sky-800 border-sky-200"
                          : analysis.kind === "ambiguous"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-slate-100 text-slate-700 border-slate-200";
                    const detectionLabel =
                      analysis.kind === "questions"
                        ? t("assessments:live.detectedQuestions", {
                            count: analysis.estimatedQuestions,
                          })
                        : analysis.kind === "mixed"
                          ? t("assessments:live.detectedMixed", {
                              count: analysis.estimatedQuestions,
                            })
                          : analysis.kind === "ambiguous"
                            ? t("assessments:live.detectedAmbiguous")
                            : t("assessments:live.detectedPassage");
                    return (
                      <div
                        key={source.id}
                        className="flex-1 min-w-[240px] flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/50 px-3 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FileText
                            size={14}
                            className="text-slate-400 shrink-0"
                          />
                          <span className="font-semibold text-slate-800 truncate">
                            {source.name}
                          </span>
                          <span className="text-slate-400 shrink-0 text-[11px] tabular-nums">
                            (
                            {t("assessments:live.sourceWordCount", {
                              count: analysis.wordCount,
                            })}
                            )
                          </span>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.2 text-[10px] font-semibold ${tone}`}
                        >
                          {detectionLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mixed sources conflict helper */}
            {detection.hasConflict && (
              <div
                role="alert"
                className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertTriangle
                    size={15}
                    className="mt-0.5 text-amber-600 shrink-0"
                  />
                  <span>{t("assessments:live.modeConflictNote")}</span>
                </div>
                {onSplitSources && splitSourceIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={locked}
                    onClick={() =>
                      onSplitSources(splitSourceIds, splitTargetMode)
                    }
                  >
                    <Scissors size={13} className="mr-1.5" />
                    {t("assessments:live.splitToNewRun", {
                      count: splitSourceIds.length,
                    })}
                  </Button>
                )}
              </div>
            )}

            {/* Mixed (prose + questions) & Question bank helper */}
            {showMixedQuestionsGuide && (
              <div
                role="status"
                className="sm:col-span-2 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-950"
              >
                <FileText size={15} className="mt-0.5 text-sky-600 shrink-0" />
                <span>
                  {t("assessments:live.mixedAndQuestionsHint", {
                    extract: detection.extractSources.length,
                    mixed: mixedSourcesCount,
                  })}
                </span>
              </div>
            )}

            {/* One Decision: Extract vs Generate */}
            <div className="sm:col-span-2 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {t("assessments:live.documentMode")}
                </span>
                {chosen > 0 && liveMode === null && (
                  <span className="text-xs font-semibold text-amber-700">
                    {t("assessments:live.chooseModeHelp")}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <button
                  type="button"
                  disabled={locked}
                  aria-pressed={liveMode === "ExtractQuestions"}
                  onClick={() =>
                    store.settings(run.id, { mode: "ExtractQuestions" })
                  }
                  className={cn(
                    "relative h-full flex flex-col justify-between rounded-xl border p-4 text-left transition-all",
                    liveMode === "ExtractQuestions"
                      ? "border-indigo-500 bg-indigo-50/50 shadow-2xs ring-2 ring-indigo-200/80"
                      : "border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/50",
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-2xs",
                            liveMode === "ExtractQuestions"
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-600",
                          )}
                        >
                          <FileText size={18} />
                        </div>
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                            {t("assessments:live.extractMode")}
                          </h4>
                          {detection.suggestedMode === "ExtractQuestions" && (
                            <span className="inline-block mt-0.5 rounded-full bg-emerald-100 px-2 py-0.2 text-[10px] font-bold text-emerald-800">
                              {t("assessments:live.recommendedMode")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          liveMode === "ExtractQuestions"
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 bg-white",
                        )}
                      >
                        {liveMode === "ExtractQuestions" && (
                          <Check size={12} strokeWidth={3} />
                        )}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-slate-600">
                      {t("assessments:live.extractModeDesc")}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-100/90 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {detection.estimatedExtractQuestions > 0
                        ? t("assessments:live.detectedQuestions", {
                            count: detection.estimatedExtractQuestions,
                          })
                        : t("assessments:live.extractAllAction")}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={locked}
                  aria-pressed={liveMode === "GenerateQuestions"}
                  onClick={() =>
                    store.settings(run.id, { mode: "GenerateQuestions" })
                  }
                  className={cn(
                    "relative h-full flex flex-col justify-between rounded-xl border p-4 text-left transition-all",
                    liveMode === "GenerateQuestions"
                      ? "border-indigo-500 bg-indigo-50/50 shadow-2xs ring-2 ring-indigo-200/80"
                      : "border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/50",
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-2xs",
                            liveMode === "GenerateQuestions"
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-600",
                          )}
                        >
                          <Sparkles size={18} />
                        </div>
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                            {t("assessments:live.generateMode")}
                          </h4>
                          {detection.suggestedMode === "GenerateQuestions" && (
                            <span className="inline-block mt-0.5 rounded-full bg-indigo-100 px-2 py-0.2 text-[10px] font-bold text-indigo-800">
                              {t("assessments:live.recommendedMode")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          liveMode === "GenerateQuestions"
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 bg-white",
                        )}
                      >
                        {liveMode === "GenerateQuestions" && (
                          <Check size={12} strokeWidth={3} />
                        )}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-slate-600">
                      {t("assessments:live.generateModeDesc")}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-100/90 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {t("assessments:live.generatePlannedCount", {
                        count: effectiveGenerateCount,
                      })}
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {selectedSources.some((s) => s.partial) && (
              <label className="sm:col-span-2 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <input
                  type="checkbox"
                  checked={run.settings.acknowledgePartialSources ?? false}
                  onChange={(e) =>
                    store.settings(run.id, {
                      acknowledgePartialSources: e.target.checked,
                    })
                  }
                />
                {t("assessments:live.partialSourceAck")}
              </label>
            )}

            {/* Collapsible Advanced Options - Clean divider, no box-in-a-box */}
            {advancedOpen && (
              <div className="sm:col-span-2 space-y-4 border-t border-slate-100 pt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {renderSkillAndLevelControls(true)}
                </div>

                <div
                  className={cn(
                    "space-y-1.5",
                    liveMode === "ExtractQuestions" && "max-w-md",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`count-override-${run.id}`}
                      className="text-xs font-bold uppercase tracking-wider text-slate-700"
                    >
                      {t("assessments:live.countOverrideLabel")}
                    </label>
                    {run.settings.countOverride !== null && (
                      <button
                        type="button"
                        disabled={locked}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                        onClick={() =>
                          store.settings(run.id, { countOverride: null })
                        }
                      >
                        {t("assessments:live.resetDefaultCount")}
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[180px_1fr] sm:items-center">
                    <input
                      id={`count-override-${run.id}`}
                      type="number"
                      min={1}
                      max={40}
                      step={1}
                      placeholder={
                        liveMode === "GenerateQuestions"
                          ? t("assessments:live.countOverridePlaceholderAuto", {
                              count: autoGenerateCount,
                            })
                          : detection.estimatedExtractQuestions > 0
                            ? t(
                                "assessments:live.countOverridePlaceholderAuto",
                                {
                                  count: Math.min(
                                    detection.estimatedExtractQuestions,
                                    40,
                                  ),
                                },
                              )
                            : t(
                                "assessments:live.countOverridePlaceholderExtractAll",
                              )
                      }
                      className={`${controlClass} normal-case font-normal`}
                      value={run.settings.countOverride ?? ""}
                      onChange={(e) =>
                        store.settings(run.id, {
                          countOverride:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                    <span className="block text-[11px] leading-4 text-slate-500">
                      {t("assessments:live.countOverrideHelp")}
                    </span>
                  </div>
                </div>

                {liveMode === "GenerateQuestions" && renderInstructionControl()}
              </div>
            )}
          </>
        ) : (
          <>
            {renderSkillAndLevelControls(false)}

            {/* Preview Count */}
            <div className="space-y-2">
              <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                <span>{t("assessments:aiWorkspace.requestedCount")}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  className={`${controlClass} normal-case font-normal`}
                  value={
                    Number.isFinite(run.settings.count)
                      ? run.settings.count
                      : ""
                  }
                  onChange={(e) =>
                    store.settings(run.id, {
                      count:
                        e.target.value === "" ? NaN : Number(e.target.value),
                    })
                  }
                />
              </label>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-medium text-slate-400">
                  {t("assessments:aiWorkspace.quickCount")}:
                </span>
                {QUICK_COUNTS.map((n) => (
                  <button
                    type="button"
                    key={n}
                    disabled={locked}
                    className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition-all disabled:opacity-50 ${
                      run.settings.count === n
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-300"
                    }`}
                    onClick={() => store.settings(run.id, { count: n })}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <span className="block text-[11px] font-normal leading-4 text-slate-500 normal-case">
                {t("assessments:aiWorkspace.countHelp")}
              </span>
            </div>

            {renderInstructionControl()}
          </>
        )}
      </fieldset>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/40 p-4 sm:p-5">
        <div>
          {run.live && !processing && !run.proposals.length && (
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors shadow-2xs"
            >
              {advancedOpen ? (
                <ChevronDown size={14} className="text-slate-400" />
              ) : (
                <ChevronRight size={14} className="text-slate-400" />
              )}
              <SlidersHorizontal size={13} className="text-slate-400" />
              <span>{t("assessments:live.advancedOptions")}</span>
              {activeAdvancedCount > 0 && (
                <span className="rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] font-bold text-indigo-700 tabular-nums">
                  {activeAdvancedCount}
                </span>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {processing ? (
            <>
              <div
                role="status"
                className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700"
              >
                <DolphinSpinner size={16} className="text-indigo-600" />
                <span className="tabular-nums">
                  {run.live
                    ? t("assessments:documentFlow.processingLive", {
                        seconds: elapsedSeconds,
                      })
                    : t("assessments:aiWorkspace.processing")}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => store.cancel(run.id)}
              >
                {t("common:actions.cancel")}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              disabled={
                run.busy ||
                !chosen ||
                Boolean(run.proposals.length) ||
                Boolean(run.live && liveMode === null)
              }
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs font-bold px-4 py-2 h-9 text-xs sm:text-sm"
              onClick={() => {
                void store.generate(run.id).catch(() => {
                  /* stored, translated below */
                });
              }}
            >
              <Sparkles size={14} className="mr-1.5 text-indigo-200" />
              {run.live
                ? liveActionLabel
                : run.status === "failed"
                  ? t("assessments:aiWorkspace.retry")
                  : t("assessments:aiWorkspace.generate")}
            </Button>
          )}
        </div>
      </div>
    </details>
  );
}
