import type {
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  QuestionLinterIssueDto,
} from "./types/catalog";

// Vietnamese tone and vowel marks after NFD, plus d with stroke: written as code points, as the copy rule asks.
const VIETNAMESE_MARK = /[\u0300-\u0323\u031b\u0110\u0111]/;
const hasVietnamese = (text: string) =>
  VIETNAMESE_MARK.test(text.normalize("NFD"));

/**
 * Pure pre-flight linter matching backend QuestionContentPolicy and QuestionSetSql triggers.
 * Blockers prevent sealing (Draft -> InReview / Approved).
 * Warnings highlight pedagogical quality risks (shown in Fast-Approve confirmation).
 */
export function validateCatalogQuestionDraft(
  draft: CatalogQuestionDraftPayload,
  _context?: {
    isInsideStimulusSet?: boolean;
    stimulusKind?: "Reading" | "Listening";
  },
): QuestionLinterIssueDto[] {
  const issues: QuestionLinterIssueDto[] = [];
  if (!draft.targetCefr)
    issues.push({
      code: "CEFR_REQUIRED",
      severity: "blocker",
      field: "targetCefr",
      i18nKey: "assessments:authoring.validation.cefr",
    });

  if (!draft.prompt.trim()) {
    issues.push({
      code: "PROMPT_REQUIRED",
      severity: "blocker",
      field: "prompt",
      i18nKey: "assessments:catalog.linter.promptRequired",
    });
  } else if (draft.prompt.trim().length < 10) {
    issues.push({
      code: "PROMPT_TOO_SHORT",
      severity: "warning",
      field: "prompt",
      i18nKey: "assessments:catalog.linter.promptShort",
    });
  }

  if (!draft.skillAreaId || draft.skillAreaId <= 0) {
    issues.push({
      code: "SKILL_REQUIRED",
      severity: "blocker",
      field: "skillAreaId",
      i18nKey: "assessments:catalog.linter.skillRequired",
    });
  }

  if (!Number.isFinite(draft.maxPoints) || draft.maxPoints <= 0) {
    issues.push({
      code: "POINTS_POSITIVE",
      severity: "blocker",
      field: "maxPoints",
      i18nKey: "assessments:catalog.linter.pointsPositive",
    });
  }

  const validOptions = draft.options.filter(
    (opt) => opt.content.trim().length > 0,
  );
  if (draft.options.length < 2 || draft.options.length > 8) {
    issues.push({
      code: "OPTION_COUNT_RANGE",
      severity: "blocker",
      field: "options",
      i18nKey: "assessments:catalog.linter.optionCountRange",
    });
  } else if (validOptions.length < draft.options.length) {
    issues.push({
      code: "EMPTY_OPTION_CONTENT",
      severity: "blocker",
      field: "options",
      i18nKey: "assessments:catalog.linter.emptyOptionContent",
    });
  }

  const normalizedOptionTexts = validOptions.map((opt) =>
    opt.content.trim().toLowerCase(),
  );
  if (new Set(normalizedOptionTexts).size !== normalizedOptionTexts.length) {
    issues.push({
      code: "DUPLICATE_OPTIONS",
      severity: "blocker",
      field: "options",
      i18nKey: "assessments:catalog.linter.duplicateOptions",
    });
  }

  const correctCount = draft.options.filter((opt) => opt.isCorrect).length;
  if (draft.type === "SingleChoice" && correctCount !== 1) {
    issues.push({
      code: "SINGLE_CHOICE_CORRECT_COUNT",
      severity: "blocker",
      field: "options",
      i18nKey: "assessments:catalog.linter.singleChoiceCorrect",
    });
  } else if (draft.type === "MultipleChoice" && correctCount < 1) {
    issues.push({
      code: "MULTI_CHOICE_CORRECT_COUNT",
      severity: "blocker",
      field: "options",
      i18nKey: "assessments:catalog.linter.multiChoiceCorrect",
    });
  }

  if (!draft.explanation?.rationale?.trim()) {
    issues.push({
      code: "EXPLANATION_REQUIRED",
      severity: "blocker",
      field: "explanation",
      i18nKey: "assessments:catalog.linter.explanationRequired",
    });
  }

  // Quality warnings (non-blocking, surfaced in review & Fast-Approve dialog)
  // Self-study shows the explanation to Vietnamese students right after they answer.
  if (
    draft.bankType === "Practice" &&
    draft.explanation?.rationale?.trim() &&
    !hasVietnamese(draft.explanation.rationale)
  ) {
    issues.push({
      code: "EXPLANATION_NOT_VIETNAMESE",
      severity: "warning",
      field: "explanation",
      i18nKey: "assessments:catalog.linter.explanationNotVietnamese",
    });
  }
  if (validOptions.length >= 2) {
    const lengths = validOptions.map((opt) => opt.content.trim().length);
    const minLen = Math.min(...lengths);
    const maxLen = Math.max(...lengths);
    if (minLen > 0 && maxLen / minLen >= 4 && maxLen >= 28) {
      issues.push({
        code: "OPTION_LENGTH_IMBALANCE",
        severity: "warning",
        field: "options",
        i18nKey: "assessments:catalog.linter.optionLengthImbalance",
      });
    }
  }

  return issues;
}

export function validateCatalogQuestionSetDraft(
  setDraft: CatalogQuestionSetDraftPayload,
): QuestionLinterIssueDto[] {
  const issues: QuestionLinterIssueDto[] = [];

  if (!setDraft.title.trim()) {
    issues.push({
      code: "SET_TITLE_REQUIRED",
      severity: "blocker",
      field: "title",
      i18nKey: "assessments:catalog.linter.setTitleRequired",
    });
  }

  if (setDraft.stimulus.kind === "Reading") {
    if (!setDraft.stimulus.text?.trim()) {
      issues.push({
        code: "READING_PASSAGE_REQUIRED",
        severity: "blocker",
        field: "stimulus.text",
        i18nKey: "assessments:catalog.linter.readingPassageRequired",
      });
    } else if (setDraft.stimulus.text.trim().split(/\s+/).length < 25) {
      issues.push({
        code: "READING_PASSAGE_SHORT",
        severity: "warning",
        field: "stimulus.text",
        i18nKey: "assessments:catalog.linter.readingPassageShort",
      });
    }
  } else if (setDraft.stimulus.kind === "Listening") {
    if (!setDraft.stimulus.audioStorageKey?.trim()) {
      issues.push({
        code: "LISTENING_AUDIO_REQUIRED",
        severity: "blocker",
        field: "stimulus.audioStorageKey",
        i18nKey: "assessments:catalog.linter.listeningAudioRequired",
      });
    }
    if (!setDraft.stimulus.transcript?.trim()) {
      issues.push({
        code: "LISTENING_TRANSCRIPT_RECOMMENDED",
        severity: "warning",
        field: "stimulus.transcript",
        i18nKey: "assessments:catalog.linter.listeningTranscriptRecommended",
      });
    }
  }

  if (!setDraft.questions || setDraft.questions.length === 0) {
    issues.push({
      code: "SET_QUESTIONS_REQUIRED",
      severity: "blocker",
      field: "questions",
      i18nKey: "assessments:catalog.linter.setQuestionsRequired",
    });
  } else {
    setDraft.questions.forEach((child, index) => {
      const childIssues = validateCatalogQuestionDraft(child, {
        isInsideStimulusSet: true,
        stimulusKind: setDraft.stimulus.kind,
      });
      for (const issue of childIssues) {
        issues.push({
          ...issue,
          field: `questions[${index}].${issue.field}`,
          params: { ...(issue.params ?? {}), number: index + 1 },
        });
      }
    });
  }

  return issues;
}
