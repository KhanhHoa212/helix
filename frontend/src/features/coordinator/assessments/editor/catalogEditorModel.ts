import { isMutableCatalogDraft } from "../review/catalogReviewModel";
import { z } from "zod";
import {
  previewCatalogLookups,
  flattenCatalogObjectives,
  type CatalogEditorLookups,
} from "./catalogLookups";
import {
  validateCatalogQuestionDraft,
  validateCatalogQuestionSetDraft,
} from "../catalogValidation";
import type {
  CatalogBankType,
  CatalogEntryDto,
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  CatalogSkillCode,
  CefrBand,
  QuestionLinterIssueDto,
} from "../types/catalog";

export type EditorQuestion = CatalogQuestionDraftPayload & {
  clientId: string;
  sourceQuestionId?: number;
  sourceVersionNumber?: number;
};
export interface CatalogEditorDraft {
  kind: "question" | "questionSet";
  bankType: CatalogBankType;
  source: CatalogEntryDto | null;
  title: string;
  stimulusTitle: string;
  useSetTitle: boolean;
  skillCode: CatalogSkillCode;
  defaultObjectiveId: number | null;
  defaultCefr: CefrBand | null;
  defaultTopicIds: number[];
  text: string;
  transcript: string;
  allowedPlays: number;
  audio: {
    name: string;
    storageKey?: string;
    url: string | null;
    durationSeconds: number | null;
    local: boolean;
    file?: File;
  } | null;
  questions: EditorQuestion[];
}
let nextClientId = 0;
export const editorId = () => `catalog-${++nextClientId}`;
export const areaId = (
  skill: CatalogSkillCode,
  lookups: CatalogEditorLookups = previewCatalogLookups,
) => lookups.skills.find((s) => s.skillCode === skill)?.skillAreaId ?? 0;
export const objectiveGroup = (
  skill: CatalogSkillCode,
  objective: number | null,
  topics: number[],
  lookups: CatalogEditorLookups = previewCatalogLookups,
) => {
  const node = flattenCatalogObjectives(lookups.objectives).find(
    (o) => o.id === objective,
  );
  return skill === "Vocabulary"
    ? (lookups.topics.find((t) => t.id === topics[0])?.code ?? "")
    : (lookups.objectives.find((o) => o.id === (node?.parentId ?? objective))
        ?.code ?? "");
};

export function blankQuestion(
  bankType: CatalogBankType,
  skillCode: CatalogSkillCode,
  objectiveId: number | null = null,
  cefr: CefrBand | null = null,
  topics: number[] = [],
  lookups: CatalogEditorLookups = previewCatalogLookups,
): EditorQuestion {
  return {
    clientId: editorId(),
    bankType,
    skillAreaId: areaId(skillCode, lookups),
    skillCode,
    groupKey: objectiveGroup(skillCode, objectiveId, topics, lookups),
    type: "SingleChoice",
    prompt: "",
    maxPoints: 1,
    targetCefr: cefr,
    primaryObjectiveId: objectiveId,
    secondaryObjectiveIds: [],
    topicIds: [...topics],
    options: ["A", "B", "C", "D"].map((optionKey, i) => ({
      optionKey,
      content: "",
      isCorrect: false,
      displayOrder: i + 1,
    })),
    explanation: { rationale: "", evidenceQuote: "", commonMistakeNote: "" },
    originKind: "Manual",
  };
}

export function createEditorDraft(
  kind: CatalogEditorDraft["kind"],
  bank: CatalogBankType,
  source: CatalogEntryDto | null = null,
  skill?: CatalogSkillCode | null,
  group?: string | null,
  cefr: CefrBand | null = null,
  lookups: CatalogEditorLookups = previewCatalogLookups,
): CatalogEditorDraft {
  const item = source?.entryKind === "question" ? source.item : null;
  const set = source?.entryKind === "questionSet" ? source.set : null;
  const selectedSkill =
    item?.skillCode ??
    set?.skillCode ??
    (kind === "question"
      ? skill === "Vocabulary"
        ? skill
        : "Grammar"
      : skill === "Listening"
        ? skill
        : "Reading");
  const objective =
    lookups.objectives.find(
      (o) => o.skillCode === selectedSkill && o.code === group,
    )?.id ?? null;
  const topics = lookups.topics
    .filter((t) => t.code === group)
    .map((t) => t.id);
  const mapQuestion = (q: NonNullable<typeof item>): EditorQuestion => ({
    ...structuredClone(q),
    clientId: editorId(),
    sourceQuestionId: q.questionId,
    sourceVersionNumber: q.versionNumber,
    expectedUpdatedAt: q.updatedAt,
    id: isMutableCatalogDraft(q) ? q.id : null,
    supersedesVersionId: isMutableCatalogDraft(q)
      ? q.supersedesVersionId
      : q.id,
    options: q.options.map((o) => ({
      optionKey: o.optionKey,
      content: o.content,
      isCorrect: o.isCorrect,
      displayOrder: o.displayOrder,
    })),
  });
  return {
    kind,
    bankType: bank,
    source: structuredClone(source),
    skillCode: selectedSkill,
    title: set?.title ?? "",
    stimulusTitle: set?.stimulus.title ?? "",
    useSetTitle: !set || set.stimulus.title === set.title,
    defaultObjectiveId: set?.primaryObjectiveId ?? objective,
    defaultCefr: set?.targetCefr ?? cefr,
    defaultTopicIds: [...(set?.topicIds ?? topics)],
    text: set?.stimulus.text ?? "",
    transcript: set?.stimulus.transcript ?? "",
    allowedPlays: set?.stimulus.allowedPlays ?? 0,
    audio: set?.stimulus.audioStorageKey
      ? {
          name:
            set.stimulus.audioStorageKey.split("/").at(-1) ??
            set.stimulus.audioStorageKey,
          storageKey: set.stimulus.audioStorageKey,
          url: set.stimulus.audioUrl,
          durationSeconds: set.stimulus.durationSeconds,
          local: false,
        }
      : null,
    questions: item
      ? [mapQuestion(item)]
      : set
        ? set.questions.map(mapQuestion)
        : [
            blankQuestion(
              bank,
              selectedSkill,
              objective,
              cefr,
              topics,
              lookups,
            ),
          ],
  };
}

export function setQuestionSkill(
  q: EditorQuestion,
  skill: CatalogSkillCode,
  lookups: CatalogEditorLookups = previewCatalogLookups,
): EditorQuestion {
  const validObjective = flattenCatalogObjectives(lookups.objectives).some(
    (o) => o.skillCode === skill && o.id === q.primaryObjectiveId,
  );
  const objective = validObjective ? q.primaryObjectiveId : null;
  return {
    ...q,
    skillCode: skill,
    skillAreaId: areaId(skill, lookups),
    primaryObjectiveId: objective,
    secondaryObjectiveIds: [],
    groupKey: objectiveGroup(skill, objective, q.topicIds, lookups),
  };
}
export function changeSetSkill(
  draft: CatalogEditorDraft,
  skill: "Reading" | "Listening",
  lookups: CatalogEditorLookups = previewCatalogLookups,
): CatalogEditorDraft {
  return {
    ...draft,
    skillCode: skill,
    defaultObjectiveId: null,
    questions: draft.questions.map((q) => setQuestionSkill(q, skill, lookups)),
  };
}
export function duplicateQuestion(q: EditorQuestion): EditorQuestion {
  return {
    ...structuredClone(q),
    id: null,
    clientId: editorId(),
    supersedesVersionId: null,
    sourceQuestionId: undefined,
    sourceVersionNumber: undefined,
  };
}
export function selectCorrectOption(
  q: EditorQuestion,
  key: string,
): EditorQuestion {
  return {
    ...q,
    options: q.options.map((o) => ({
      ...o,
      isCorrect:
        q.type === "MultipleChoice"
          ? o.optionKey === key
            ? !o.isCorrect
            : o.isCorrect
          : o.optionKey === key,
    })),
  };
}
export function addOption(q: EditorQuestion): EditorQuestion {
  if (q.options.length >= 8) return q;
  const key = ["A", "B", "C", "D", "E", "F", "G", "H"].find(
    (k) => !q.options.some((o) => o.optionKey === k),
  )!;
  return {
    ...q,
    options: [
      ...q.options,
      {
        optionKey: key,
        content: "",
        isCorrect: false,
        displayOrder: q.options.length + 1,
      },
    ],
  };
}

export function questionPayload(
  q: EditorQuestion,
  lookups: CatalogEditorLookups = previewCatalogLookups,
): CatalogQuestionDraftPayload {
  return {
    id: q.id,
    supersedesVersionId: q.supersedesVersionId,
    expectedUpdatedAt: q.expectedUpdatedAt,
    bankType: q.bankType,
    skillAreaId: q.skillAreaId,
    skillCode: q.skillCode,
    groupKey: objectiveGroup(
      q.skillCode,
      q.primaryObjectiveId,
      q.topicIds,
      lookups,
    ),
    type: q.type,
    prompt: q.prompt,
    maxPoints: q.maxPoints,
    targetCefr: q.targetCefr,
    primaryObjectiveId: q.primaryObjectiveId,
    secondaryObjectiveIds: q.secondaryObjectiveIds,
    topicIds: [...q.topicIds],
    options: q.options.map((o, i) => ({ ...o, displayOrder: i + 1 })),
    explanation: { ...q.explanation },
    originKind: q.originKind,
    contentJobId: q.contentJobId,
    sourceDocumentName: q.sourceDocumentName,
    sourceSegmentSnippet: q.sourceSegmentSnippet,
    sourceSegmentId: q.sourceSegmentId,
  };
}
export function setPayload(
  draft: CatalogEditorDraft,
  lookups: CatalogEditorLookups = previewCatalogLookups,
): CatalogQuestionSetDraftPayload {
  const source =
    draft.source?.entryKind === "questionSet" ? draft.source.set : null;
  const primaryQuestion = draft.questions[0];
  const targetCefr = primaryQuestion?.targetCefr ?? draft.defaultCefr ?? null;
  const primaryObjectiveId =
    primaryQuestion?.primaryObjectiveId ?? draft.defaultObjectiveId ?? null;
  const topicIds =
    primaryQuestion?.topicIds && primaryQuestion.topicIds.length > 0
      ? primaryQuestion.topicIds
      : (draft.defaultTopicIds ?? []);
  return {
    id: source && isMutableCatalogDraft(source) ? source.id : null,
    supersedesVersionId: source
      ? isMutableCatalogDraft(source)
        ? source.supersedesVersionId
        : source.id
      : null,
    expectedUpdatedAt: source?.updatedAt,
    bankType: draft.bankType,
    title: draft.title,
    skillAreaId: areaId(draft.skillCode, lookups),
    skillCode: draft.skillCode as "Reading" | "Listening",
    groupKey: objectiveGroup(
      draft.skillCode,
      primaryObjectiveId,
      topicIds,
      lookups,
    ),
    targetCefr,
    primaryObjectiveId,
    topicIds: [...topicIds],
    stimulus: {
      kind: draft.skillCode as "Reading" | "Listening",
      title: draft.useSetTitle ? draft.title : draft.stimulusTitle,
      text: draft.skillCode === "Reading" ? draft.text : null,
      audioStorageKey:
        draft.skillCode === "Listening"
          ? (draft.audio?.storageKey ?? draft.audio?.name ?? null)
          : null,
      transcript: draft.skillCode === "Listening" ? draft.transcript : null,
      durationSeconds:
        draft.skillCode === "Listening"
          ? (draft.audio?.durationSeconds ?? null)
          : null,
      allowedPlays: draft.skillCode === "Listening" ? draft.allowedPlays : 0,
    },
    questions: draft.questions.map((q) => questionPayload(q, lookups)),
    originKind: source?.originKind ?? "Manual",
    contentJobId: source?.contentJobId,
    sourceDocumentName: source?.sourceDocumentName,
    sourceSegmentSnippet: source?.sourceSegmentSnippet,
  };
}

export function editorIssues(
  draft: CatalogEditorDraft,
  intent: "draft" | "review",
  lookups: CatalogEditorLookups = previewCatalogLookups,
): QuestionLinterIssueDto[] {
  const issues: QuestionLinterIssueDto[] = [];
  const add = (field: string, key: string) =>
    issues.push({
      field,
      code: key,
      i18nKey: `assessments:authoring.validation.${key}`,
      severity: "blocker",
    });
  if (draft.title.length > 300) add("title", "titleLength");
  if (!draft.useSetTitle && draft.stimulusTitle.length > 300)
    add("stimulusTitle", "titleLength");
  if (
    draft.audio?.durationSeconds != null &&
    (!Number.isFinite(draft.audio.durationSeconds) ||
      draft.audio.durationSeconds <= 0 ||
      draft.audio.durationSeconds > 2147483647 / 1000)
  )
    add("audio", "audioDuration");
  if (
    draft.kind === "questionSet" &&
    draft.skillCode === "Listening" &&
    (!Number.isSafeInteger(draft.allowedPlays) ||
      draft.allowedPlays < 0 ||
      draft.allowedPlays > 2147483647)
  )
    add("allowedPlays", "allowedPlays");
  draft.questions.forEach((q, i) => {
    const p = `questions.${i}`;
    if (
      !Number.isFinite(q.maxPoints) ||
      q.maxPoints < 0.01 ||
      q.maxPoints > 999999.99 ||
      Math.abs(q.maxPoints * 100 - Math.round(q.maxPoints * 100)) > 0.000001
    )
      add(`${p}.maxPoints`, "points");
    if (q.options.length < 2 || q.options.length > 8)
      add(`${p}.options`, "optionCount");
    if (
      q.skillAreaId !== areaId(q.skillCode, lookups) ||
      (draft.kind === "questionSet" && q.skillCode !== draft.skillCode)
    )
      add(`${p}.skillCode`, "skillMismatch");
    if (
      q.primaryObjectiveId != null &&
      !flattenCatalogObjectives(lookups.objectives).some(
        (o) =>
          o.id === q.primaryObjectiveId &&
          o.skillCode === q.skillCode &&
          o.isActive,
      )
    )
      add(`${p}.primaryObjectiveId`, "objectiveMismatch");
    if (
      q.topicIds.some(
        (id) => !lookups.topics.some((t) => t.id === id && t.isActive),
      )
    )
      add(`${p}.topicIds`, "topicMismatch");
  });
  if (intent === "review") {
    if (
      draft.kind === "questionSet" &&
      draft.skillCode === "Listening" &&
      (!draft.audio?.url || !draft.audio.durationSeconds)
    )
      add("audio", "audioDuration");
    if (draft.kind === "questionSet") {
      const raw = validateCatalogQuestionSetDraft(setPayload(draft, lookups));
      for (const issue of raw) {
        // The top defaults are for new questions, not mandatory properties of the set.
        if (issue.field === "primaryObjectiveId" || issue.field === "topicIds")
          continue;
        let field = issue.field.replace(/\[(\d+)\]/g, ".$1");
        if (field === "stimulus.text") field = "text";
        if (field.startsWith("stimulus."))
          field = field.includes("transcript") ? "transcript" : "audio";
        issues.push({ ...issue, field });
      }
    } else
      for (const issue of validateCatalogQuestionDraft(
        questionPayload(draft.questions[0], lookups),
      ))
        issues.push({ ...issue, field: `questions.0.${issue.field}` });
  }
  return issues.filter(
    (issue, i, all) =>
      all.findIndex((x) => x.field === issue.field && x.code === issue.code) ===
      i,
  );
}
/** Full approval checks for imported/pending question payloads, without saving a record. */
export function questionDraftReviewIssues(
  draft: CatalogQuestionDraftPayload,
  lookups: CatalogEditorLookups = previewCatalogLookups,
) {
  const editor = createEditorDraft("question", draft.bankType);
  editor.questions = [
    { ...structuredClone(draft), clientId: editor.questions[0].clientId },
  ];
  return editorIssues(editor, "review", lookups);
}

export function draftSchema(
  translate: (key: string) => string,
  lookups: CatalogEditorLookups = previewCatalogLookups,
) {
  return z
    .custom<CatalogEditorDraft>(
      (value) =>
        typeof value === "object" &&
        value !== null &&
        "questions" in value &&
        Array.isArray(value.questions),
    )
    .superRefine((draft, context) => {
      for (const issue of editorIssues(draft, "draft", lookups))
        context.addIssue({
          code: "custom",
          path: issue.field.split("."),
          message: translate(issue.i18nKey),
        });
    });
}
