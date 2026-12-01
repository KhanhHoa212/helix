import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Scissors,
  SlidersHorizontal,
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
  onContinueInBackground?: () => void;
}

export function AiGenerationSettings({
  run,
  missingLevels = [],
  onSplitSources,
  onContinueInBackground,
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
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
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
                className="text-[11px] font-semibold text-brand-700 hover:text-brand-800 disabled:opacity-50"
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
                      ? "border-brand-600 bg-brand-50 text-brand-900 ring-1 ring-brand-600"
                      : "border-line bg-surface text-ink-muted hover:border-line-dark hover:bg-surface-muted hover:text-ink",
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
                      className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand-600"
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
            <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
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
                className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                onClick={() =>
                  store.settings(run.id, { levels: [...missingLevels] })
                }
              >
                {t("assessments:live.prioritizeMissingLevels")}
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap">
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
                    "relative inline-flex h-8 items-center justify-center rounded-lg border px-2 text-xs font-bold tabular-nums transition-colors disabled:opacity-60 sm:w-[54px]",
                    isSelected
                      ? "border-brand-600 bg-brand-50 text-brand-900 ring-1 ring-brand-600"
                      : "border-line bg-surface text-ink-muted hover:border-line-dark hover:bg-surface-muted hover:text-ink",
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
                      className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand-600"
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
      <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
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
        <span className="text-[11px] font-medium text-ink-subtle">
          {t("assessments:aiWorkspace.promptSuggestions")}:
        </span>
        {suggestions.map((suggestion) => (
          <button
            type="button"
            key={suggestion}
            disabled={locked}
            className="rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50"
            onClick={() => handleAddSuggestion(suggestion)}
          >
            + {suggestion}
          </button>
        ))}
      </div>
      <span className="block text-[11px] font-normal normal-case leading-4 text-ink-subtle">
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

  // Progressive perceived-speed stages during real extraction
  const processingStage = elapsedSeconds < 4 ? 0 : elapsedSeconds < 10 ? 1 : 2;
  const processingStages = [
    t("assessments:aiWorkspace.stageReadFile"),
    t("assessments:aiWorkspace.stageExtractQuestions"),
    t("assessments:aiWorkspace.stageVerifyAnswers"),
  ];

  // Calm focused processing card when extraction is running — eliminates blank waiting wall
  if (processing) {
    return (
      <section
        aria-live="polite"
        className="assessments-stage-enter space-y-4 rounded-2xl border border-brand-200 bg-surface p-5 shadow-2xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div>
              <div
                role="status"
                className="text-sm font-bold text-ink tabular-nums"
              >
                {run.live
                  ? t("assessments:documentFlow.processingLive", {
                      seconds: elapsedSeconds,
                    })
                  : t("assessments:aiWorkspace.processing")}
              </div>
              <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                {t("assessments:aiWorkspace.processingSubtext")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {run.live && onContinueInBackground && (
              <Button
                variant="outline"
                size="sm"
                onClick={onContinueInBackground}
              >
                {t("assessments:aiWorkspace.continueInBackground")}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => store.cancel(run.id)}
              className="text-ink-muted hover:text-ink"
            >
              {t("common:actions.cancel")}
            </Button>
          </div>
        </div>

        <ol className="grid gap-2 sm:grid-cols-3">
          {processingStages.map((label, idx) => {
            const done = idx < processingStage;
            const current = idx === processingStage;
            return (
              <li
                key={label}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all duration-300",
                  done
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                    : current
                      ? "border-brand-200 bg-brand-50 text-brand-900"
                      : "border-line bg-surface-muted/50 text-ink-subtle",
                )}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : current ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" />
                ) : (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                )}
                <span className="truncate">{label}</span>
              </li>
            );
          })}
        </ol>
      </section>
    );
  }

  return (
    <details
      open={!run.proposals.length}
      className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs transition-all"
    >
      <summary className="flex cursor-pointer select-none items-center justify-between bg-surface-muted/50 p-4 text-sm font-bold text-ink transition-colors hover:bg-surface-muted hover:text-brand-700 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-brand-50 text-brand-700">
            <FileUp size={16} />
          </div>
          <span className="font-bold tracking-tight text-ink">
            {t(
              run.live
                ? "assessments:live.documentSetupTitle"
                : "assessments:aiWorkspace.generationSettings",
            )}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink-muted">
            <FileText size={12} className="text-ink-subtle" />
            {t("assessments:aiWorkspace.selectedSources", { count: chosen })}
          </span>

          {run.proposals.length > 0 && (
            <div className="hidden items-center gap-1.5 text-[11px] font-medium text-ink-subtle md:flex">
              <span>·</span>
              {run.live && liveMode && (
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-semibold text-brand-800">
                  {t(
                    liveMode === "ExtractQuestions"
                      ? "assessments:live.extractMode"
                      : "assessments:live.generateMode",
                  )}
                </span>
              )}
              {!run.live && (
                <>
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold tabular-nums text-ink-muted">
                    {run.settings.count}{" "}
                    {t("assessments:questions").toLowerCase()}
                  </span>
                  <span>·</span>
                </>
              )}
              <span className="max-w-[200px] truncate text-ink-muted">
                {run.settings.skills.length > 0
                  ? run.settings.skills
                      .map((s) => t(`assessments:aiWorkspace.skill${s}`))
                      .join(", ")
                  : t("assessments:live.aiAutoClassifyBadge")}
              </span>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ChevronDown
            size={18}
            className="text-ink-subtle transition-transform duration-200 group-open:rotate-180"
          />
        </div>
      </summary>

      <fieldset
        disabled={locked}
        className="grid min-w-0 gap-5 border-t border-line bg-surface p-4 sm:grid-cols-2 sm:p-5"
      >
        {run.live ? (
          <>
            {/* Per-document detection summary */}
            {selectedSources.length > 0 && (
              <div className="space-y-1.5 pb-1 sm:col-span-2">
                <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  {selectedSources.map((source) => {
                    const analysis = analyzeSource(source.text);
                    const tone =
                      analysis.kind === "questions"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : analysis.kind === "mixed"
                          ? "border-brand-200 bg-brand-50 text-brand-800"
                          : analysis.kind === "ambiguous"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-line bg-surface-muted text-ink-muted";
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
                        className="flex min-w-[240px] flex-1 items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/60 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <FileText
                            size={14}
                            className="shrink-0 text-brand-600"
                          />
                          <span className="truncate font-semibold text-ink">
                            {source.name}
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-ink-subtle">
                            (
                            {t("assessments:live.sourceWordCount", {
                              count: analysis.wordCount,
                            })}
                            )
                          </span>
                        </div>
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            tone,
                          )}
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
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 sm:col-span-2"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <AlertTriangle
                    size={15}
                    className="mt-0.5 shrink-0 text-amber-600"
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
                className="flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-50/80 p-3 text-xs text-brand-950 sm:col-span-2"
              >
                <FileText
                  size={15}
                  className="mt-0.5 shrink-0 text-brand-600"
                />
                <span>
                  {t("assessments:live.mixedAndQuestionsHint", {
                    extract: detection.extractSources.length,
                    mixed: mixedSourcesCount,
                  })}
                </span>
              </div>
            )}

            {/* One Decision: Extract vs Generate */}
            <div className="space-y-2.5 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {t("assessments:live.documentMode")}
                </span>
                {chosen > 0 && liveMode === null && (
                  <span className="text-xs font-semibold text-amber-700">
                    {t("assessments:live.chooseModeHelp")}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={locked}
                  aria-pressed={liveMode === "ExtractQuestions"}
                  onClick={() =>
                    store.settings(run.id, { mode: "ExtractQuestions" })
                  }
                  className={cn(
                    "relative flex h-full flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-150",
                    liveMode === "ExtractQuestions"
                      ? "border-brand-600 bg-brand-50/50 ring-2 ring-brand-200"
                      : "border-line bg-surface hover:border-brand-300 hover:bg-surface-muted/40",
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                            liveMode === "ExtractQuestions"
                              ? "bg-brand-700 text-white"
                              : "bg-surface-muted text-ink-muted",
                          )}
                        >
                          <FileText size={18} />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold leading-tight text-ink sm:text-sm">
                            {t("assessments:live.extractMode")}
                          </h4>
                          {detection.suggestedMode === "ExtractQuestions" && (
                            <span className="mt-0.5 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              {t("assessments:live.recommendedMode")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          liveMode === "ExtractQuestions"
                            ? "border-brand-600 bg-brand-600 text-white"
                            : "border-line-dark bg-surface",
                        )}
                      >
                        {liveMode === "ExtractQuestions" && (
                          <Check size={12} strokeWidth={3} />
                        )}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-ink-muted">
                      {t("assessments:live.extractModeDesc")}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[11px] font-medium text-ink-subtle">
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
                    "relative flex h-full flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-150",
                    liveMode === "GenerateQuestions"
                      ? "border-brand-600 bg-brand-50/50 ring-2 ring-brand-200"
                      : "border-line bg-surface hover:border-brand-300 hover:bg-surface-muted/40",
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                            liveMode === "GenerateQuestions"
                              ? "bg-brand-700 text-white"
                              : "bg-surface-muted text-ink-muted",
                          )}
                        >
                          <Layers size={18} />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold leading-tight text-ink sm:text-sm">
                            {t("assessments:live.generateMode")}
                          </h4>
                          {detection.suggestedMode === "GenerateQuestions" && (
                            <span className="mt-0.5 inline-block rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-800">
                              {t("assessments:live.recommendedMode")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          liveMode === "GenerateQuestions"
                            ? "border-brand-600 bg-brand-600 text-white"
                            : "border-line-dark bg-surface",
                        )}
                      >
                        {liveMode === "GenerateQuestions" && (
                          <Check size={12} strokeWidth={3} />
                        )}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-ink-muted">
                      {t("assessments:live.generateModeDesc")}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[11px] font-medium text-ink-subtle">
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
              <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
                <input
                  type="checkbox"
                  className="mt-1 accent-brand-600"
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

            {/* Collapsible Advanced Options */}
            {advancedOpen && (
              <div className="assessments-stage-enter space-y-4 border-t border-line pt-4 sm:col-span-2">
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
                      className="text-xs font-bold uppercase tracking-wider text-ink-muted"
                    >
                      {t("assessments:live.countOverrideLabel")}
                    </label>
                    {run.settings.countOverride !== null && (
                      <button
                        type="button"
                        disabled={locked}
                        className="text-[11px] font-semibold text-brand-700 hover:text-brand-800 disabled:opacity-50"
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
                      className={`${controlClass} font-normal normal-case tabular-nums`}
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
                    <span className="block text-[11px] leading-4 text-ink-subtle">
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
              <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
                <span>{t("assessments:aiWorkspace.requestedCount")}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  className={`${controlClass} font-normal normal-case tabular-nums`}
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
                <span className="text-[11px] font-medium text-ink-subtle">
                  {t("assessments:aiWorkspace.quickCount")}:
                </span>
                {QUICK_COUNTS.map((n) => (
                  <button
                    type="button"
                    key={n}
                    disabled={locked}
                    className={cn(
                      "rounded-lg border px-2.5 py-0.5 text-xs font-semibold tabular-nums transition-colors disabled:opacity-50",
                      run.settings.count === n
                        ? "border-brand-300 bg-brand-50 text-brand-800"
                        : "border-line bg-surface text-ink-muted hover:border-line-dark hover:bg-surface-muted",
                    )}
                    onClick={() => store.settings(run.id, { count: n })}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <span className="block text-[11px] font-normal normal-case leading-4 text-ink-subtle">
                {t("assessments:aiWorkspace.countHelp")}
              </span>
            </div>

            {renderInstructionControl()}
          </>
        )}
      </fieldset>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-muted/40 p-4 sm:px-5">
        <div>
          {run.live && !run.proposals.length && (
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted shadow-2xs transition-colors hover:border-line-dark hover:bg-surface-muted hover:text-ink"
            >
              {advancedOpen ? (
                <ChevronDown size={14} className="text-ink-subtle" />
              ) : (
                <ChevronRight size={14} className="text-ink-subtle" />
              )}
              <SlidersHorizontal size={13} className="text-ink-subtle" />
              <span>{t("assessments:live.advancedOptions")}</span>
              {activeAdvancedCount > 0 && (
                <span className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-brand-800">
                  {activeAdvancedCount}
                </span>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Button
            size="sm"
            disabled={
              run.busy ||
              !chosen ||
              Boolean(run.proposals.length) ||
              Boolean(run.live && liveMode === null)
            }
            className="h-9 px-4 text-xs font-bold sm:text-sm"
            onClick={() => {
              void store.generate(run.id).catch(() => {
                /* stored, translated below */
              });
            }}
          >
            <span>
              {run.live
                ? liveActionLabel
                : run.status === "failed"
                  ? t("assessments:aiWorkspace.retry")
                  : t("assessments:aiWorkspace.generate")}
            </span>
            <ArrowRight size={14} className="ml-1" />
          </Button>
        </div>
      </div>
    </details>
  );
}
