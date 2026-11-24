import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  Headphones,
  Lightbulb,
  Lock,
  RotateCcw,
  ShieldCheck,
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
        className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-2xs sm:p-5"
      >
        {/* Question Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {total > 1 ? (
              <>
                <span className="inline-flex items-center rounded-full bg-brand-700 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white">
                  {t("assessments:catalog.editor.questionNumber", {
                    number: index + 1,
                  })}
                </span>
                <SkillBadge skill={q.skillCode} />
              </>
            ) : (
              <SkillBadge skill={q.skillCode} />
            )}
            <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-800">
              {q.targetCefr ?? t("assessments:authoring.unclassified")}
            </span>
            <span className="text-xs font-medium text-ink-subtle tabular-nums">
              {q.type === "MultipleChoice"
                ? t("assessments:multipleChoices")
                : t("assessments:singleChoice")}{" "}
              · {t("assessments:pointCount", { count: q.maxPoints })}
            </span>
          </div>

          {perspective === "coordinator" && q.detailLabel && (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
              <Tag className="h-3 w-3 text-ink-subtle" />
              {q.detailLabel}
            </span>
          )}
        </div>

        {/* Prompt */}
        <p className="text-sm font-semibold leading-relaxed text-ink sm:text-base">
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
                  "flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition-all duration-150",
                  showCorrectHighlight
                    ? "border-emerald-300 bg-emerald-50/80 text-emerald-950"
                    : showWrongStudentSelection
                      ? "border-rose-300 bg-rose-50/80 text-rose-950"
                      : isSelectedByStudent
                        ? "border-brand-600 bg-brand-50/70 text-ink ring-1 ring-brand-500"
                        : "border-line bg-surface-muted/50 text-ink hover:border-line-dark hover:bg-surface-muted",
                  perspective === "coordinator" && "cursor-default",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                    showCorrectHighlight
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : showWrongStudentSelection
                        ? "border-rose-600 bg-rose-600 text-white"
                        : isSelectedByStudent
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-line-dark bg-surface text-ink-muted",
                  )}
                >
                  {opt.optionKey}
                </span>
                <span className="flex-1 pt-0.5 font-medium leading-snug">
                  {opt.content}
                </span>
                {showCorrectHighlight && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
              </button>
            );
          })}
        </div>

        {/* Student Practice Check Feedback */}
        {perspective === "student" && !isPlacement && checkedInPractice && (
          <div
            className={cn(
              "assessments-fade-enter flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold",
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
          <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-emerald-900">
              <Lightbulb className="h-3.5 w-3.5 text-emerald-600" />
              {t("assessments:catalog.viewer.rationaleTitle")}
            </div>
            <p className="leading-relaxed text-ink-muted">
              {q.explanation.rationale}
            </p>
            {q.explanation.evidenceQuote && (
              <div className="rounded-lg border border-emerald-200/60 bg-surface px-3 py-2 text-ink-muted">
                <span className="font-semibold text-emerald-800">
                  {t("assessments:catalog.viewer.evidenceQuoteTitle")}:{" "}
                </span>
                <span className="italic">
                  &ldquo;{q.explanation.evidenceQuote}&rdquo;
                </span>
              </div>
            )}
            {q.explanation.commonMistakeNote && (
              <div className="rounded-lg border border-amber-200/60 bg-amber-50/80 px-3 py-1.5 text-amber-800">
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
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-ink-subtle">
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
                      <Tag className="h-3 w-3 text-ink-subtle" />
                      {t("assessments:catalog.viewer.detailLabelTag", {
                        label: q.detailLabel,
                      })}
                    </span>
                  )
                )}
              </div>
              {q.sourceDocumentName && (
                <span className="inline-flex items-center gap-1 font-medium text-brand-700">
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-muted/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
          <Eye className="h-4 w-4 text-ink-subtle" />
          <span>{t("assessments:catalog.viewer.perspectiveLabel")}:</span>
        </div>

        <div className="inline-flex rounded-xl border border-line bg-surface p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setPerspective("coordinator")}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-bold transition-all duration-150",
              perspective === "coordinator"
                ? "bg-brand-700 text-white shadow-2xs"
                : "text-ink-muted hover:text-ink",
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
              "rounded-lg px-3 py-1.5 text-xs font-bold transition-all duration-150",
              perspective === "student"
                ? "bg-brand-700 text-white shadow-2xs"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {t("assessments:catalog.viewer.studentMode")}
          </button>
        </div>
      </div>

      {/* Placement Mode Security Banner when viewing as Student */}
      {perspective === "student" && isPlacement && (
        <div className="assessments-fade-enter flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              {t("assessments:catalog.viewer.placementHiddenNotice")}
            </p>
            <p className="mt-0.5 text-amber-800">
              {t("assessments:answersHidden")}
            </p>
          </div>
        </div>
      )}

      {/* Student Self-Study Simulation Controls */}
      {perspective === "student" && !isPlacement && (
        <div className="assessments-fade-enter flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200/80 bg-brand-50/60 px-4 py-2.5">
          <span className="text-xs font-medium text-brand-950">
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-40"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("assessments:catalog.viewer.checkAnswerStudent")}
              </button>
            ) : (
              <button
                type="button"
                onClick={resetSimulation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-dark bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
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
        <div
          key={perspective}
          className="assessments-fade-enter grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
        >
          {/* Left Column: Shared Reading Passage or Listening Audio Stimulus */}
          <div className="space-y-4 rounded-2xl border border-line bg-surface-muted/60 p-4 sm:p-5 lg:sticky lg:top-4 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
              <div className="flex items-center gap-2">
                {entry.set.stimulus.kind === "Reading" ? (
                  <BookOpen className="h-4 w-4 text-brand-600" />
                ) : (
                  <Headphones className="h-4 w-4 text-brand-600" />
                )}
                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {entry.set.stimulus.kind === "Reading"
                    ? t("assessments:catalog.viewer.passageHeader")
                    : t("assessments:catalog.viewer.listeningHeader")}
                </span>
              </div>
              {entry.set.stimulus.wordCount ? (
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-muted">
                  {t("assessments:catalog.table.wordCount", {
                    count: entry.set.stimulus.wordCount,
                  })}
                </span>
              ) : null}
            </div>

            <h4 className="text-base font-bold text-ink">
              {entry.set.stimulus.title}
            </h4>

            {entry.set.stimulus.kind === "Reading" ? (
              <div className="whitespace-pre-wrap break-words rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink">
                {entry.set.stimulus.text}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="min-w-0 rounded-xl border border-line bg-surface p-3.5">
                  <CatalogAudioPlayer
                    key={entry.set.stimulus.audioUrl}
                    src={entry.set.stimulus.audioUrl}
                  />
                  <p className="mt-2 text-xs leading-5 text-ink-subtle">
                    {t("assessments:authoring.previewAudioHint")}
                  </p>
                </div>

                {/* Transcript governance */}
                {entry.set.stimulus.transcript && (
                  <div className="space-y-2">
                    {perspective === "coordinator" ? (
                      <div className="space-y-1.5 rounded-xl border border-line bg-surface p-3.5 text-xs">
                        <div className="font-bold text-ink">
                          {t("assessments:catalog.viewer.transcriptLabel")}
                        </div>
                        <p className="italic leading-relaxed text-ink-muted">
                          &ldquo;{entry.set.stimulus.transcript}&rdquo;
                        </p>
                      </div>
                    ) : !isPlacement && checkedInPractice ? (
                      <div className="space-y-2 rounded-xl border border-line bg-surface p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink">
                            {t(
                              "assessments:catalog.viewer.transcriptStudentNote",
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowStudentTranscript((s) => !s)}
                            className="font-semibold text-brand-700 hover:underline"
                          >
                            {showStudentTranscript
                              ? t("assessments:catalog.viewer.hideTranscript")
                              : t("assessments:catalog.viewer.showTranscript")}
                          </button>
                        </div>
                        {showStudentTranscript && (
                          <p className="border-t border-line pt-2 italic leading-relaxed text-ink-muted">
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
          <div className="space-y-4 lg:col-span-7">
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
        <div key={perspective} className="assessments-fade-enter space-y-4">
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
        <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            {t("assessments:catalog.editor.linterTitle")}
          </div>
          <ul className="list-disc space-y-1 pl-5 text-amber-900">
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
