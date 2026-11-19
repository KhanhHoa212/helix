import { useId, useState, type KeyboardEvent } from "react";
import { Check, Pencil, Tag, X } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import { useCatalogLookups } from "../editor/CatalogLookupContext";
import type { CatalogSkillCode } from "../types/catalog";

export interface InlineDetailLabelEditorProps {
  questionId: number;
  skillCode: CatalogSkillCode;
  value: string | null | undefined;
  disabled?: boolean;
  compact?: boolean;
  emptyText?: string;
  showValueBadge?: boolean;
  onSave: (questionId: number, detailLabel: string | null) => Promise<void>;
}

const HAS_ALNUM_PATTERN = /[\p{L}\p{N}]/u;

export function InlineDetailLabelEditor({
  questionId,
  skillCode,
  value,
  disabled = false,
  compact = false,
  emptyText,
  showValueBadge = true,
  onSave,
}: InlineDetailLabelEditorProps) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const datalistId = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const suggestions = lookups.detailLabelsBySkill?.[skillCode] ?? [];
  const current = value?.trim() || "";

  const startEditing = () => {
    setDraft(current);
    setErrorMsg(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    if (saving) return;
    setEditing(false);
    setErrorMsg(null);
  };

  const handleSave = async () => {
    const trimmed = draft.trim();
    if (trimmed.length > 60) {
      setErrorMsg(t("assessments:authoring.validation.detailLabelLength"));
      return;
    }
    if (trimmed.length > 0 && !HAS_ALNUM_PATTERN.test(trimmed)) {
      setErrorMsg(t("assessments:authoring.validation.detailLabelInvalid"));
      return;
    }
    const nextValue = trimmed.length > 0 ? trimmed : null;
    if ((nextValue ?? "") === current) {
      setEditing(false);
      setErrorMsg(null);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(questionId, nextValue);
      setEditing(false);
    } catch (err) {
      const apiErr = normalizeApiError(err);
      const code = apiErr.code || "DEFAULT";
      setErrorMsg(
        code === "CATALOG_DETAIL_LABEL_TOO_LONG"
          ? t("assessments:live.errors.CATALOG_DETAIL_LABEL_TOO_LONG")
          : code === "CATALOG_DETAIL_LABEL_INVALID"
            ? t("assessments:live.errors.CATALOG_DETAIL_LABEL_INVALID")
            : apiErr.message ||
              t("assessments:catalog.actions.detailLabelSaveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleSave();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEditing();
    }
  };

  if (!editing) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {showValueBadge &&
          (current ? (
            <span
              data-question-detail-label={questionId}
              className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
            >
              <Tag className="h-3 w-3 text-slate-400" />
              <span>{current}</span>
            </span>
          ) : emptyText ? (
            <span
              data-question-detail-label={questionId}
              className="text-[11px] text-slate-400"
            >
              {emptyText}
            </span>
          ) : null)}

        {!disabled && (
          <button
            type="button"
            data-edit-detail-label={questionId}
            aria-label={t("assessments:catalog.actions.editDetailLabel")}
            title={t("assessments:catalog.actions.editDetailLabel")}
            onClick={startEditing}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-indigo-700 transition-colors"
          >
            <Pencil className="h-3 w-3" />
            {(!compact || !current) && (
              <span>{t("assessments:catalog.actions.editDetailLabel")}</span>
            )}
          </button>
        )}
      </span>
    );
  }

  return (
    <div
      data-detail-label-editor={questionId}
      className="inline-flex flex-col gap-1 max-w-full"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="text"
          maxLength={60}
          list={suggestions.length > 0 ? datalistId : undefined}
          value={draft}
          disabled={saving}
          onChange={(e) => {
            setDraft(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          onKeyDown={handleKeyDown}
          aria-label={t("assessments:authoring.detailLabel")}
          placeholder={t("assessments:authoring.detailLabelPlaceholder")}
          autoFocus
          className="w-52 max-w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs text-slate-800 shadow-2xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        {suggestions.length > 0 && (
          <datalist id={datalistId}>
            {suggestions.map((item) => (
              <option key={item.label} value={item.label} />
            ))}
          </datalist>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          aria-label={t("assessments:catalog.actions.saveDetailLabel")}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Check className="h-3 w-3" />
          <span>{t("common:actions.save")}</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={cancelEditing}
          aria-label={t("common:actions.cancel")}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <X className="h-3 w-3" />
          <span>{t("common:actions.cancel")}</span>
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="text-[11px] font-medium text-red-700">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
