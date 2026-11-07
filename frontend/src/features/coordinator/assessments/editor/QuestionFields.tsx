import { useState } from "react";
import { useCatalogLookups } from "./CatalogLookupContext";
import { flattenCatalogObjectives } from "./catalogLookups";
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from "lucide-react";
import { Button, ConfirmDialog } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import {
  CATALOG_SKILL_META,
  SEED_LEARNING_OBJECTIVES,
} from "../catalogSeedData";
import {
  ALL_CEFR_BANDS,
  type CatalogSkillCode,
  type CefrBand,
} from "../types/catalog";
import {
  addOption,
  objectiveGroup,
  selectCorrectOption,
  setQuestionSkill,
  type EditorQuestion,
} from "./catalogEditorModel";
import {
  AuthoringField,
  controlClass,
  GrowingTextArea,
} from "./AuthoringFields";

export const OBJECTIVE_OPTIONS = SEED_LEARNING_OBJECTIVES.flatMap((o) => [
  o,
  ...(o.children ?? []),
]);

export function QuestionFields({
  question: q,
  index,
  grouped,
  onChange,
}: {
  question: EditorQuestion;
  index: number;
  grouped: boolean;
  onChange: (q: EditorQuestion) => void;
}) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const [nextType, setNextType] = useState<EditorQuestion["type"] | null>(null);
  const prefix = `questions.${index}`;
  const field = (key: string) => `${prefix}.${key}`;
  const objectiveOptions = flattenCatalogObjectives(lookups.objectives).filter(
    (o) => o.isActive && o.skillCode === q.skillCode,
  );
  function moveOption(from: number, to: number) {
    const options = [...q.options];
    const [moved] = options.splice(from, 1);
    options.splice(to, 0, moved);
    onChange({
      ...q,
      options: options.map((o, i) => ({ ...o, displayOrder: i + 1 })),
    });
  }

  const correctKeys = q.options
    .filter((o) => o.isCorrect)
    .map((o) => o.optionKey);

  const propertiesCard = (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {grouped && (
            <span className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-700 ring-1 ring-inset ring-sky-600/20 shrink-0">
              {t("assessments:authoring.questionNumber", { number: index + 1 })}
            </span>
          )}
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 truncate">
            {t("assessments:authoring.questionProperties")}
          </h4>
        </div>
        {correctKeys.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20 shrink-0">
            <Check size={11} />
            {t("assessments:authoring.correct")}: {correctKeys.join(", ")}
          </span>
        )}
      </div>

      <div className={grouped ? "flex flex-wrap items-end gap-3" : "space-y-3"}>
        <AuthoringField
          name={field("type")}
          label={t("assessments:authoring.answerType")}
          className={grouped ? "flex-1 basis-[210px]" : undefined}
        >
          {(a) => (
            <select
              {...a}
              className={controlClass}
              value={q.type}
              onChange={(e) => {
                const type = e.target.value as EditorQuestion["type"];
                if (q.options.some((o) => o.isCorrect)) setNextType(type);
                else onChange({ ...q, type });
              }}
            >
              <option value="SingleChoice">
                {t("assessments:authoring.singleChoice")}
              </option>
              <option value="MultipleChoice">
                {t("assessments:authoring.multipleChoice")}
              </option>
            </select>
          )}
        </AuthoringField>

        <div
          className={grouped ? "contents" : "grid grid-cols-2 gap-3 items-end"}
        >
          {!grouped && (
            <AuthoringField
              name={field("skillCode")}
              label={t("assessments:authoring.skill")}
            >
              {(a) => (
                <select
                  {...a}
                  className={controlClass}
                  value={q.skillCode}
                  onChange={(e) =>
                    onChange(
                      setQuestionSkill(
                        q,
                        e.target.value as CatalogSkillCode,
                        lookups,
                      ),
                    )
                  }
                >
                  {CATALOG_SKILL_META.filter(
                    (s) => s.itemFormat === "standalone",
                  ).map((s) => (
                    <option key={s.skillCode} value={s.skillCode}>
                      {t(`assessments:catalog.skillName.${s.skillCode}`)}
                    </option>
                  ))}
                </select>
              )}
            </AuthoringField>
          )}

          <AuthoringField
            name={field("targetCefr")}
            label={t("assessments:authoring.cefr")}
            hint={t("assessments:authoring.cefrHint")}
            className={grouped ? "flex-1 basis-[210px]" : undefined}
          >
            {(a) => (
              <select
                {...a}
                className={controlClass}
                value={q.targetCefr ?? ""}
                onChange={(e) =>
                  onChange({
                    ...q,
                    targetCefr: (e.target.value || null) as CefrBand | null,
                  })
                }
              >
                <option value="">
                  {t("assessments:authoring.notSelected")}
                </option>
                {ALL_CEFR_BANDS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </AuthoringField>
        </div>

        <AuthoringField
          name={field("primaryObjectiveId")}
          label={t("assessments:authoring.objective")}
          hint={t("assessments:authoring.objectiveHint")}
          className={grouped ? "basis-full" : undefined}
        >
          {(a) => (
            <select
              {...a}
              className={controlClass}
              value={q.primaryObjectiveId ?? ""}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                onChange({
                  ...q,
                  primaryObjectiveId: id,
                  groupKey: objectiveGroup(
                    q.skillCode,
                    id,
                    q.topicIds,
                    lookups,
                  ),
                });
              }}
            >
              <option value="">{t("assessments:authoring.notSelected")}</option>
              {objectiveOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {lookups.live
                    ? o.name
                    : t(`assessments:authoring.objectives.${o.code}`, {
                        defaultValue: o.name,
                      })}
                </option>
              ))}
            </select>
          )}
        </AuthoringField>
      </div>

      <AuthoringField
        name={field("topicIds")}
        label={t("assessments:authoring.topics")}
      >
        {(a) => (
          <div
            {...a}
            tabIndex={-1}
            role="group"
            className="flex flex-wrap gap-1.5"
            aria-label={t("assessments:authoring.topics")}
          >
            {lookups.topics
              .filter((topic) => topic.isActive)
              .map((topic) => {
                const isChecked = q.topicIds.includes(topic.id);
                return (
                  <label
                    key={topic.id}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs select-none transition-all",
                      isChecked
                        ? "border-sky-300 bg-sky-50 text-sky-800 font-medium shadow-2xs"
                        : "border-slate-200/90 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-slate-100",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      onChange={(e) => {
                        const topicIds = e.target.checked
                          ? [...q.topicIds, topic.id]
                          : q.topicIds.filter((id) => id !== topic.id);
                        onChange({
                          ...q,
                          topicIds,
                          groupKey: objectiveGroup(
                            q.skillCode,
                            q.primaryObjectiveId,
                            topicIds,
                            lookups,
                          ),
                        });
                      }}
                    />
                    <span>
                      {lookups.live
                        ? topic.name
                        : t(`assessments:authoring.topicsList.${topic.code}`, {
                            defaultValue: topic.name,
                          })}
                    </span>
                  </label>
                );
              })}
          </div>
        )}
      </AuthoringField>
    </div>
  );

  const promptCard = (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
      <AuthoringField
        name={field("prompt")}
        label={t("assessments:authoring.prompt")}
        hint={t("assessments:authoring.contentLanguage")}
      >
        {(a) => (
          <GrowingTextArea
            {...a}
            minHeight={72}
            maxHeight={280}
            rows={2}
            className="bg-slate-50/30 p-3.5 font-medium leading-relaxed text-sm text-slate-900 focus:bg-white transition-colors"
            placeholder={t("assessments:authoring.emptyQuestion")}
            value={q.prompt}
            onChange={(e) => onChange({ ...q, prompt: e.target.value })}
          />
        )}
      </AuthoringField>
    </div>
  );

  const optionsCard = (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3.5">
      <AuthoringField
        name={field("options")}
        label={t("assessments:authoring.options")}
        labelTrailing={
          <span className="text-xs text-slate-500">
            {t(
              q.type === "MultipleChoice"
                ? "assessments:authoring.selectMultiple"
                : "assessments:authoring.selectOne",
            )}
          </span>
        }
      >
        {(a) => (
          <div
            {...a}
            role="group"
            tabIndex={-1}
            aria-label={t("assessments:authoring.options")}
            className="space-y-2.5"
          >
            {q.options.map((option, optionIndex) => (
              <div
                key={option.optionKey}
                className={cn(
                  "group flex items-center gap-2.5 rounded-xl border px-3 py-1.5 transition-all",
                  option.isCorrect
                    ? "border-emerald-300 bg-emerald-50/40 shadow-2xs ring-1 ring-emerald-200/80"
                    : "border-slate-200/90 bg-slate-50/30 hover:border-slate-300 hover:bg-white focus-within:border-sky-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/10",
                )}
              >
                {/* Radio/Checkbox + Letter Badge */}
                <label className="flex items-center gap-2 cursor-pointer shrink-0 select-none">
                  <input
                    type={q.type === "MultipleChoice" ? "checkbox" : "radio"}
                    name={`${q.clientId}-correct`}
                    checked={option.isCorrect}
                    onChange={() =>
                      onChange(selectCorrectOption(q, option.optionKey))
                    }
                    aria-label={t("assessments:authoring.correctOption", {
                      option: option.optionKey,
                    })}
                    className="h-4 w-4 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold shrink-0 transition-colors",
                      option.isCorrect
                        ? "bg-emerald-600 text-white shadow-2xs"
                        : "bg-slate-200/75 text-slate-700 group-hover:bg-slate-200",
                    )}
                  >
                    {option.optionKey}
                  </span>
                </label>

                {/* Option Content Input (single-line centered, expands on multi-line) */}
                <div className="min-w-0 flex-1">
                  <GrowingTextArea
                    aria-label={t("assessments:authoring.optionText", {
                      option: option.optionKey,
                    })}
                    placeholder={t("assessments:authoring.optionText", {
                      option: option.optionKey,
                    })}
                    value={option.content}
                    minHeight={28}
                    maxHeight={160}
                    rows={1}
                    onChange={(e) =>
                      onChange({
                        ...q,
                        options: q.options.map((o) =>
                          o.optionKey === option.optionKey
                            ? { ...o, content: e.target.value }
                            : o,
                        ),
                      })
                    }
                    className="border-none bg-transparent shadow-none hover:border-transparent focus:ring-0 focus:border-transparent py-1 px-1 text-sm leading-5 text-slate-800 placeholder:text-slate-400"
                  />
                </div>

                {/* Correct Badge */}
                {option.isCorrect && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full shrink-0">
                    <Check size={11} />
                    {t("assessments:authoring.correct")}
                  </span>
                )}

                {/* Actions: Move Up / Down, Delete */}
                <div className="flex items-center gap-0.5 shrink-0 opacity-45 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-20"
                    disabled={optionIndex === 0}
                    onClick={() => moveOption(optionIndex, optionIndex - 1)}
                    aria-label={t("assessments:authoring.moveOptionUp", {
                      option: option.optionKey,
                    })}
                    title={t("assessments:authoring.moveOptionUp", {
                      option: option.optionKey,
                    })}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-20"
                    disabled={optionIndex === q.options.length - 1}
                    onClick={() => moveOption(optionIndex, optionIndex + 1)}
                    aria-label={t("assessments:authoring.moveOptionDown", {
                      option: option.optionKey,
                    })}
                    title={t("assessments:authoring.moveOptionDown", {
                      option: option.optionKey,
                    })}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-20 transition-colors"
                    disabled={q.options.length <= 2}
                    onClick={() =>
                      onChange({
                        ...q,
                        options: q.options.filter(
                          (o) => o.optionKey !== option.optionKey,
                        ),
                      })
                    }
                    aria-label={t("assessments:authoring.removeOption", {
                      option: option.optionKey,
                    })}
                    title={t("assessments:authoring.removeOption", {
                      option: option.optionKey,
                    })}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
            <div className="pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={q.options.length >= 8}
                onClick={() => onChange(addOption(q))}
              >
                <Plus size={15} />
                {t("assessments:authoring.addOption")}
              </Button>
            </div>
          </div>
        )}
      </AuthoringField>
    </div>
  );

  const explanationCard = (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
      <AuthoringField
        name={field("explanation")}
        label={t("assessments:authoring.explanation")}
        hint={t("assessments:authoring.explanationHint")}
      >
        {(a) => (
          <GrowingTextArea
            {...a}
            minHeight={58}
            maxHeight={260}
            rows={2}
            className="bg-slate-50/30 p-3 font-normal leading-relaxed text-sm text-slate-800 focus:bg-white transition-colors"
            placeholder={t("assessments:authoring.explanationPlaceholder")}
            value={q.explanation.rationale}
            onChange={(e) =>
              onChange({
                ...q,
                explanation: { ...q.explanation, rationale: e.target.value },
              })
            }
          />
        )}
      </AuthoringField>
    </div>
  );

  const sourceDetails = q.sourceDocumentName && (
    <details className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm">
      <summary className="cursor-pointer font-semibold text-indigo-900">
        {t("assessments:authoring.source")}:{" "}
        <span className="break-all font-normal">{q.sourceDocumentName}</span>
      </summary>
      <p className="mt-2 whitespace-pre-wrap break-words text-slate-700">
        {q.sourceSegmentSnippet || t("assessments:authoring.noExcerpt")}
      </p>
    </details>
  );

  if (!grouped) {
    return (
      <div className="min-w-0">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Main Question Content (Left Column: Col-span 7) */}
          <div className="space-y-4 lg:col-span-7 min-w-0">
            {promptCard}
            {optionsCard}
            {explanationCard}
            {sourceDetails}
          </div>

          {/* Question Properties & Pedagogical Taxonomy (Right Column: Col-span 5) */}
          <div className="space-y-4 lg:col-span-5 min-w-0 lg:sticky lg:top-0">
            {propertiesCard}
          </div>
        </div>

        <ConfirmDialog
          isOpen={Boolean(nextType)}
          title={t("assessments:authoring.changeTypeTitle")}
          description={t("assessments:authoring.changeTypeDescription")}
          onClose={() => setNextType(null)}
          onConfirm={() => {
            if (nextType)
              onChange({
                ...q,
                type: nextType,
                options: q.options.map((o) => ({ ...o, isCorrect: false })),
              });
            setNextType(null);
          }}
        />
      </div>
    );
  }

  // grouped === true (inside set editor)
  return (
    <div className="min-w-0 space-y-4">
      {propertiesCard}
      {promptCard}
      {optionsCard}
      {explanationCard}
      {sourceDetails}

      <ConfirmDialog
        isOpen={Boolean(nextType)}
        title={t("assessments:authoring.changeTypeTitle")}
        description={t("assessments:authoring.changeTypeDescription")}
        onClose={() => setNextType(null)}
        onConfirm={() => {
          if (nextType)
            onChange({
              ...q,
              type: nextType,
              options: q.options.map((o) => ({ ...o, isCorrect: false })),
            });
          setNextType(null);
        }}
      />
    </div>
  );
}
