import { useEffect, useState } from "react";
import { Sparkles, ChevronDown, Check, FileText } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { controlClass } from "../editor/AuthoringFields";
import { ALL_CEFR_BANDS, type CatalogSkillCode } from "../types/catalog";
import {
  inputsLocked,
  looksLikeQuestionBank,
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

export function AiGenerationSettings({ run }: { run: AiRun }) {
  const { t } = useTranslation();
  const processing = run.status === "processing";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!processing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, [processing]);
  const expired =
    run.live &&
    processing &&
    run.leaseUntil &&
    new Date(run.leaseUntil).getTime() <= now;
  // A cancelled or failed job without results is released, so the settings stay editable for the next attempt.
  const locked = inputsLocked(run) || Boolean(run.proposals.length);
  const auto = Boolean(run.live && run.settings.autoClassify);
  const chosen = run.sources.filter((s) => s.selected && !s.removed).length;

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
            {t("assessments:aiWorkspace.generationSettings")}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
            <FileText size={12} className="text-slate-400" />
            {t("assessments:aiWorkspace.selectedSources", { count: chosen })}
          </span>

          {/* Collapsed chips preview */}
          {run.proposals.length > 0 && (
            <div className="hidden md:flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="text-slate-300">·</span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 font-semibold tabular-nums">
                {run.settings.count} {t("assessments:questions").toLowerCase()}
              </span>
              <span className="text-slate-300">·</span>
              <span className="truncate max-w-[200px] text-slate-600">
                {run.settings.skills
                  .map((s) => t(`assessments:aiWorkspace.skill${s}`))
                  .join(", ")}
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
        {run.live && (
          <div className="sm:col-span-2 space-y-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {t("assessments:live.documentMode")}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={locked}
                aria-pressed={run.settings.mode === "ExtractQuestions"}
                onClick={() =>
                  store.settings(run.id, { mode: "ExtractQuestions" })
                }
                className={`relative flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  run.settings.mode === "ExtractQuestions"
                    ? "border-indigo-400 bg-indigo-50/70 shadow-2xs ring-2 ring-indigo-200"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    run.settings.mode === "ExtractQuestions"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <FileText size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h4 className="text-xs font-bold text-slate-900">
                      {t("assessments:live.extractMode")}
                    </h4>
                    {run.settings.mode === "ExtractQuestions" && (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-white">
                        <Check size={10} />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-slate-500">
                    {t("assessments:live.extractModeDesc")}
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={locked}
                aria-pressed={run.settings.mode === "GenerateQuestions"}
                onClick={() =>
                  store.settings(run.id, { mode: "GenerateQuestions" })
                }
                className={`relative flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  run.settings.mode === "GenerateQuestions"
                    ? "border-indigo-400 bg-indigo-50/70 shadow-2xs ring-2 ring-indigo-200"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    run.settings.mode === "GenerateQuestions"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Sparkles size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h4 className="text-xs font-bold text-slate-900">
                      {t("assessments:live.generateMode")}
                    </h4>
                    {run.settings.mode === "GenerateQuestions" && (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-white">
                        <Check size={10} />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-slate-500">
                    {t("assessments:live.generateModeDesc")}
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}
        {run.live &&
          run.settings.mode === "GenerateQuestions" &&
          run.sources.some(
            (s) => s.selected && !s.removed && looksLikeQuestionBank(s.text),
          ) && (
            <div
              role="note"
              className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900"
            >
              <span>{t("assessments:live.modeHintExtract")}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={locked}
                onClick={() =>
                  store.settings(run.id, { mode: "ExtractQuestions" })
                }
              >
                {t("assessments:live.modeHintAction")}
              </Button>
            </div>
          )}
        {run.live && (
          <label className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={auto}
              disabled={locked}
              onChange={(e) =>
                store.settings(run.id, { autoClassify: e.target.checked })
              }
            />
            <span>
              <span className="block font-semibold text-slate-900">
                {t("assessments:live.autoClassifyLabel")}
              </span>
              <span className="block text-xs leading-5 text-slate-500">
                {t("assessments:live.autoClassifyHelp")}
              </span>
            </span>
          </label>
        )}
        {run.live &&
          run.sources.some((s) => s.selected && !s.removed && s.partial) && (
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
        {/* Skills */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {t("assessments:aiWorkspace.skills")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => {
              const isSelected = run.settings.skills.includes(s);
              return (
                <button
                  type="button"
                  key={s}
                  disabled={auto}
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-60 ${
                    isSelected
                      ? "border-sky-300 bg-sky-50 text-sky-800 shadow-2xs ring-1 ring-sky-200"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                  onClick={() =>
                    store.settings(run.id, {
                      skills: isSelected
                        ? run.settings.skills.filter((v) => v !== s)
                        : [...run.settings.skills, s],
                    })
                  }
                >
                  {isSelected && <Check size={13} className="text-sky-600" />}
                  {t(`assessments:aiWorkspace.skill${s}`)}
                </button>
              );
            })}
          </div>
        </div>

        {/* CEFR Levels */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {t("assessments:aiWorkspace.levels")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ALL_CEFR_BANDS.map((level) => {
              const isSelected = run.settings.levels.includes(level);
              return (
                <button
                  type="button"
                  key={level}
                  disabled={auto}
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-all disabled:opacity-60 ${
                    isSelected
                      ? "border-sky-300 bg-sky-50 text-sky-800 shadow-2xs ring-1 ring-sky-200"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                  onClick={() =>
                    store.settings(run.id, {
                      levels: isSelected
                        ? run.settings.levels.filter((v) => v !== level)
                        : [...run.settings.levels, level],
                    })
                  }
                >
                  {isSelected && <Check size={12} className="text-sky-600" />}
                  {level}
                </button>
              );
            })}
          </div>
        </div>

        {/* Requested Count */}
        <div className="space-y-2">
          <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
            <span>
              {t(
                run.live
                  ? "assessments:live.requestedQuestions"
                  : "assessments:aiWorkspace.requestedCount",
              )}
            </span>
            <input
              type="number"
              min={1}
              max={run.live ? 40 : 100}
              step={1}
              className={`${controlClass} normal-case font-normal`}
              value={
                Number.isFinite(run.settings.count) ? run.settings.count : ""
              }
              onChange={(e) =>
                store.settings(run.id, {
                  count: e.target.value === "" ? NaN : Number(e.target.value),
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
            {t(
              run.live
                ? "assessments:live.countHelpQuestions"
                : "assessments:aiWorkspace.countHelp",
            )}
          </span>
        </div>

        {/* Additional Instruction */}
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
            {t("assessments:aiWorkspace.instructionHelp")}
          </span>
        </div>
      </fieldset>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/40 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          {processing ? (
            <>
              <div
                role="status"
                className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700"
              >
                <DolphinSpinner size={16} className="text-indigo-600" />
                <span>{t("assessments:aiWorkspace.processing")}</span>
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
              disabled={run.busy || !chosen || Boolean(run.proposals.length)}
              aria-label={t(
                run.status === "failed" || expired
                  ? "assessments:aiWorkspace.retry"
                  : run.live
                    ? "assessments:live.documentGenerate"
                    : "assessments:aiWorkspace.generate",
              )}
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs font-bold"
              onClick={() => {
                void store.generate(run.id).catch(() => {
                  /* stored, translated below */
                });
              }}
            >
              <Sparkles size={14} className="mr-1.5 text-indigo-200" />
              {run.status === "failed" || expired
                ? t("assessments:aiWorkspace.retry")
                : run.live
                  ? run.settings.mode === "ExtractQuestions"
                    ? t("assessments:live.extractQuestionsAction")
                    : t("assessments:live.generateQuestionsAction")
                  : t("assessments:aiWorkspace.generate")}
            </Button>
          )}
        </div>
        <p className="text-xs leading-5 text-slate-500 text-left sm:text-right max-w-md">
          {t(
            run.proposals.length
              ? "assessments:aiWorkspace.newRunRequired"
              : run.live
                ? "assessments:live.documentGenerationHelp"
                : "assessments:aiWorkspace.generationHelp",
          )}
        </p>
      </div>
    </details>
  );
}
