import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  Headphones,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Tag,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { CatalogAudioPlayer } from "../editor/StimulusFields";
import { cn } from "@/shared/utils";
import { InlineDetailLabelEditor } from "./InlineDetailLabelEditor";
import { SkillBadge } from "./SkillBadge";
import type {
  CatalogBankType,
  CatalogEntryDto,
  CatalogQuestionVersionDto,
} from "../types/catalog";

export interface StimulusAndQuestionViewerProps {
  entry: CatalogEntryDto;
  bankType: CatalogBankType;
  initialPerspective?: "coordinator" | "student";
  compact?: boolean;
  focusedQuestionId?: number;
  onUpdateDetailLabel?: (
    questionId: number,
    detailLabel: string | null,
  ) => Promise<void>;
}

export function StimulusAndQuestionViewer({
  entry,
  bankType,
  initialPerspective = "coordinator",
  compact = false,
  focusedQuestionId,
  onUpdateDetailLabel,
}: StimulusAndQuestionViewerProps) {
  const { t } = useTranslation();
  const [perspective, setPerspective] = useState<"coordinator" | "student">(
    initialPerspective,
  );
  const [selectedOptionsByQuestion, setSelectedOptionsByQuestion] = useState<
    Record<number, string[]>
  >({});
  const [checkedContexts, setCheckedContexts] = useState<
    Record<string, boolean>
  >({});
  const contextKey = String(focusedQuestionId ?? "all");
  const checkedInPractice = Boolean(checkedContexts[contextKey]);
  const [showStudentTranscript, setShowStudentTranscript] = useState(false);

  const isPlacement = bankType === "Placement";
  const isSet = entry.entryKind === "questionSet";
  const allQuestions: CatalogQuestionVersionDto[] = isSet
    ? entry.set.questions
    : [entry.item];
  const questions =
    focusedQuestionId == null
      ? allQuestions
      : allQuestions.filter((q) => q.id === focusedQuestionId);

  const focusedIndex =
    focusedQuestionId == null
      ? -1
      : allQuestions.findIndex((q) => q.id === focusedQuestionId);
  const viewerIssues = (
    isSet ? entry.set.linterIssues : entry.item.linterIssues
  ).filter((issue) => {
    const match = issue.field.match(/^questions(?:\[(\d+)\]|\.(\d+))\./);
    return (
      focusedIndex < 0 ||
      !match ||
      Number(match[1] ?? match[2]) === focusedIndex
    );
  });

  const toggleStudentOption = (
    questionId: number,
    optionKey: string,
    isMulti: boolean,
  ) => {
    if (checkedInPractice) return;
    setSelectedOptionsByQuestion((prev) => {
      const current = prev[questionId] ?? [];
      if (!isMulti) {
        return { ...prev, [questionId]: [optionKey] };
      }
      const exists = current.includes(optionKey);
      return {
        ...prev,
        [questionId]: exists
          ? current.filter((k) => k !== optionKey)
          : [...current, optionKey],
      };
    });
  };

  const resetSimulation = () => {
    setSelectedOptionsByQuestion({});
    setCheckedContexts({});
    setShowStudentTranscript(false);
  };

  const renderQuestionCard = (
    q: CatalogQuestionVersionDto,
    index: number,
    total: number,
  ) => {
    const chosenKeys = selectedOptionsByQuestion[q.id] ?? [];
    const correctKeys = q.options
      .filter((o) => o.isCorrect)
      .map((o) => o.optionKey);
    const isAnsweredCorrectly =
      chosenKeys.length === correctKeys.length &&
      correctKeys.every((k) => chosenKeys.includes(k));

    const showAnswersAndExplanations =
      perspective === "coordinator" || (!isPlacement && checkedInPractice);

    return (
      <div
        key={q.id}
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4"
      >
        {/* Question Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {total > 1 ? (
              <>
                <span className="inline-flex items-center rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">
                  {t("assessments:catalog.editor.questionNumber", {
                    number: index + 1,
                  })}
                </span>
                <SkillBadge skill={q.skillCode} />
              </>
            ) : (
              <SkillBadge skill={q.skillCode} />
            )}
            <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
              {q.targetCefr ?? t("assessments:authoring.unclassified")}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {q.type === "MultipleChoice"
                ? t("assessments:multipleChoices")
                : t("assessments:singleChoice")}{" "}
              · {t("assessments:pointCount", { count: q.maxPoints })}
            </span>
          </div>

          {perspective === "coordinator" && q.detailLabel && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              <Tag className="h-3 w-3 text-slate-500" />
              {q.detailLabel}
            </span>
          )}
        </div>

        {/* Prompt */}
        <p className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed">
          {q.prompt}
        </p>

        {/* Options */}
        <div className="space-y-2">
          {q.options.map((opt) => {
            const isSelectedByStudent = chosenKeys.includes(opt.optionKey);
            const showCorrectHighlight =
              showAnswersAndExplanations && opt.isCorrect;
            const showWrongStudentSelection =
              perspective === "student" &&
              !isPlacement &&
              checkedInPractice &&
              isSelectedByStudent &&
              !opt.isCorrect;

            return (
              <button
                key={opt.optionKey}
                type="button"
                disabled={perspective === "coordinator" || checkedInPractice}
                onClick={() =>
                  toggleStudentOption(
                    q.id,
                    opt.optionKey,
                    q.type === "MultipleChoice",
                  )
                }
                className={cn(
                  "w-full flex items-start gap-3 rounded-lg border p-3 text-left text-sm transition-all",
                  showCorrectHighlight
                    ? "border-emerald-300 bg-emerald-50/80 text-emerald-950"
                    : showWrongStudentSelection
                      ? "border-rose-300 bg-rose-50/80 text-rose-950"
                      : isSelectedByStudent
                        ? "border-indigo-500 bg-indigo-50/60 text-slate-900 ring-1 ring-indigo-500"
                        : "border-slate-200 bg-slate-50/50 text-slate-800 hover:bg-slate-100/70",
                  perspective === "coordinator" && "cursor-default",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold border",
                    showCorrectHighlight
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : showWrongStudentSelection
                        ? "border-rose-600 bg-rose-600 text-white"
                        : isSelectedByStudent
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white text-slate-700",
                  )}
                >
                  {opt.optionKey}
                </span>
                <span className="flex-1 font-medium leading-snug pt-0.5">
                  {opt.content}
                </span>
                {showCorrectHighlight && (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>

        {/* Student Practice Check Feedback */}
        {perspective === "student" && !isPlacement && checkedInPractice && (
          <div
            className={cn(
              "rounded-lg border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2",
              isAnsweredCorrectly
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-900",
            )}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {isAnsweredCorrectly
                ? t("assessments:catalog.viewer.correctFeedback")
                : t("assessments:catalog.viewer.incorrectFeedback")}
            </span>
          </div>
        )}

        {/* Explanation & Evidence Box (Coordinator Mode OR Unlocked Practice Mode) */}
        {showAnswersAndExplanations && q.explanation?.rationale && (
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-2 text-xs">
            <div className="font-bold text-emerald-900 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              {t("assessments:catalog.viewer.rationaleTitle")}
            </div>
            <p className="text-slate-700 leading-relaxed">
              {q.explanation.rationale}
            </p>
            {q.explanation.evidenceQuote && (
              <div className="rounded-lg border border-emerald-200/60 bg-white/80 px-3 py-2 text-slate-700">
                <span className="font-semibold text-emerald-800">
                  {t("assessments:catalog.viewer.evidenceQuoteTitle")}:{" "}
                </span>
                <span className="italic">
                  &ldquo;{q.explanation.evidenceQuote}&rdquo;
                </span>
              </div>
            )}
            {q.explanation.commonMistakeNote && (
              <div className="text-amber-800 bg-amber-50/80 border border-amber-200/60 rounded-lg px-3 py-1.5">
                <span className="font-semibold">
                  {t("assessments:catalog.viewer.commonMistakeTitle")}:{" "}
                </span>
                {q.explanation.commonMistakeNote}
              </div>
            )}
          </div>
        )}

        {/* Coordinator Metadata Footer */}
        {perspective === "coordinator" &&
          !compact &&
          (q.detailLabel || q.sourceDocumentName) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                {onUpdateDetailLabel ? (
                  <InlineDetailLabelEditor
                    questionId={q.questionId}
                    skillCode={q.skillCode}
                    value={q.detailLabel}
                    disabled={q.reviewStatus === "Retired"}
                    emptyText={t("assessments:authoring.detailLabelEmpty")}
                    onSave={onUpdateDetailLabel}
                  />
                ) : (
                  q.detailLabel && (
                    <span className="inline-flex items-center gap-1">
                      <Tag className="h-3 w-3 text-slate-400" />
                      {t("assessments:catalog.viewer.detailLabelTag", {
                        label: q.detailLabel,
                      })}
                    </span>
                  )
                )}
              </div>
              {q.sourceDocumentName && (
                <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                  <FileText className="h-3 w-3" />
                  {q.sourceDocumentName}
                </span>
              )}
            </div>
          )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Perspective Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <Eye className="h-4 w-4 text-slate-500" />
          <span>{t("assessments:catalog.viewer.perspectiveLabel")}:</span>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
          <button
            type="button"
            onClick={() => setPerspective("coordinator")}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              perspective === "coordinator"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            {t("assessments:catalog.viewer.coordinatorMode")}
          </button>
          <button
            type="button"
            onClick={() => {
              setPerspective("student");
              resetSimulation();
            }}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              perspective === "student"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            {t("assessments:catalog.viewer.studentMode")}
          </button>
        </div>
      </div>

      {/* Placement Mode Security Banner when viewing as Student */}
      {perspective === "student" && isPlacement && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <Lock className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <p className="font-semibold">
              {t("assessments:catalog.viewer.placementHiddenNotice")}
            </p>
            <p className="text-amber-800 mt-0.5">
              {t("assessments:answersHidden")}
            </p>
          </div>
        </div>
      )}

      {/* Student Self-Study Simulation Controls */}
      {perspective === "student" && !isPlacement && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/50 px-4 py-2.5">
          <span className="text-xs font-medium text-indigo-950">
            {t("assessments:catalog.isolationNoticePractice")}
          </span>
          <div className="flex items-center gap-2">
            {!checkedInPractice ? (
              <button
                type="button"
                disabled={questions.some(
                  (q) => !selectedOptionsByQuestion[q.id]?.length,
                )}
                onClick={() =>
                  setCheckedContexts((previous) => ({
                    ...previous,
                    [contextKey]: true,
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("assessments:catalog.viewer.checkAnswerStudent")}
              </button>
            ) : (
              <button
                type="button"
                onClick={resetSimulation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t("assessments:catalog.viewer.resetStudentTry")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Layout: Split 2-Column for Stimulus Set, Single Column for Standalone */}
      {isSet ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Shared Reading Passage or Listening Audio Stimulus */}
          <div className="lg:col-span-5 lg:sticky lg:top-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                {entry.set.stimulus.kind === "Reading" ? (
                  <BookOpen className="h-4 w-4 text-indigo-600" />
                ) : (
                  <Headphones className="h-4 w-4 text-indigo-600" />
                )}
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {entry.set.stimulus.kind === "Reading"
                    ? t("assessments:catalog.viewer.passageHeader")
                    : t("assessments:catalog.viewer.listeningHeader")}
                </span>
              </div>
              {entry.set.stimulus.wordCount ? (
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                  {t("assessments:catalog.table.wordCount", {
                    count: entry.set.stimulus.wordCount,
                  })}
                </span>
              ) : null}
            </div>

            <h4 className="text-base font-bold text-slate-900">
              {entry.set.stimulus.title}
            </h4>

            {entry.set.stimulus.kind === "Reading" ? (
              <div className="rounded-lg border border-slate-200/80 bg-white p-4 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                {entry.set.stimulus.text}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5">
                  <CatalogAudioPlayer
                    key={entry.set.stimulus.audioUrl}
                    src={entry.set.stimulus.audioUrl}
                  />
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    {t("assessments:authoring.previewAudioHint")}
                  </p>
                </div>

                {/* Transcript governance */}
                {entry.set.stimulus.transcript && (
                  <div className="space-y-2">
                    {perspective === "coordinator" ? (
                      <div className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs space-y-1.5">
                        <div className="font-bold text-slate-700">
                          {t("assessments:catalog.viewer.transcriptLabel")}
                        </div>
                        <p className="text-slate-600 leading-relaxed italic">
                          &ldquo;{entry.set.stimulus.transcript}&rdquo;
                        </p>
                      </div>
                    ) : !isPlacement && checkedInPractice ? (
                      <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700">
                            {t(
                              "assessments:catalog.viewer.transcriptStudentNote",
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowStudentTranscript((s) => !s)}
                            className="text-indigo-600 font-semibold hover:underline"
                          >
                            {showStudentTranscript
                              ? t("assessments:catalog.viewer.hideTranscript")
                              : t("assessments:catalog.viewer.showTranscript")}
                          </button>
                        </div>
                        {showStudentTranscript && (
                          <p className="text-slate-600 leading-relaxed italic border-t border-slate-100 pt-2">
                            &ldquo;{entry.set.stimulus.transcript}&rdquo;
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Grouped Child Questions */}
          <div className="lg:col-span-7 space-y-4">
            {questions.map((q) =>
              renderQuestionCard(
                q,
                allQuestions.findIndex((item) => item.id === q.id),
                allQuestions.length,
              ),
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q) =>
            renderQuestionCard(
              q,
              allQuestions.findIndex((item) => item.id === q.id),
              allQuestions.length,
            ),
          )}
        </div>
      )}

      {/* Linter Warnings Summary in Coordinator Mode */}
      {perspective === "coordinator" && viewerIssues.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5 text-xs">
          <div className="font-bold text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            {t("assessments:catalog.editor.linterTitle")}
          </div>
          <ul className="list-disc pl-5 space-y-1 text-amber-900">
            {viewerIssues.map((issue) => (
              <li key={`${issue.code}-${issue.field}`}>
                {t(issue.i18nKey, {
                  ...issue.params,
                  defaultValue: issue.i18nKey,
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
