import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, Headphones, Upload, X } from "lucide-react";
import { Button } from "@/components/ui";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { isPreviewAudioRetained } from "../preview/catalogPreviewStore";
import { useCatalogLookups } from "./CatalogLookupContext";
import { ALL_CEFR_BANDS, type CefrBand } from "../types/catalog";
import {
  AuthoringField,
  controlClass,
  GrowingTextArea,
} from "./AuthoringFields";
import { editorId, type CatalogEditorDraft } from "./catalogEditorModel";

export function CatalogAudioPlayer({
  src,
  onMetadata,
  onFailure,
}: {
  src: string | null;
  onMetadata?: (seconds: number) => void;
  onFailure?: () => void;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  if (!src)
    return (
      <p className="text-sm leading-6 text-slate-500">
        {t("assessments:authoring.audioUnavailable")}
      </p>
    );
  return (
    <div className="min-w-0 space-y-2">
      <audio
        key={src}
        controls
        preload="metadata"
        className="block h-11 w-full min-w-0 max-w-full"
        aria-label={t("assessments:authoring.audioPlayer")}
        onLoadedMetadata={(e) => {
          const seconds = e.currentTarget.duration;
          if (Number.isFinite(seconds) && seconds > 0) {
            setFailed(false);
            onMetadata?.(seconds);
          } else {
            setFailed(true);
            onFailure?.();
          }
        }}
        onError={() => {
          setFailed(true);
          onFailure?.();
        }}
        src={src}
      />
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {t("assessments:authoring.audioDecodeError")}
        </p>
      )}
    </div>
  );
}

export function StimulusFields({
  draft,
  onChange,
  onSkillChange,
  onAudioPending,
}: {
  draft: CatalogEditorDraft;
  onChange: (patch: Partial<CatalogEditorDraft>) => void;
  onSkillChange: (skill: "Reading" | "Listening") => void;
  onAudioPending: (pending: boolean) => void;
}) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const input = useRef<HTMLInputElement>(null);
  const ownedUrls = useRef(new Set<string>());
  const [appliedToast, setAppliedToast] = useState(false);
  const [audioError, setAudioError] = useState<
    "audioFormat" | "audioSize" | "audioDecodeError" | null
  >(null);

  useEffect(
    () => () => {
      for (const url of ownedUrls.current)
        if (!isPreviewAudioRetained(url)) URL.revokeObjectURL(url);
    },
    [],
  );
  useEffect(() => {
    for (const url of ownedUrls.current)
      if (url !== draft.audio?.url && !isPreviewAudioRetained(url)) {
        URL.revokeObjectURL(url);
        ownedUrls.current.delete(url);
      }
  }, [draft.audio?.url]);

  function pickAudio(file?: File) {
    if (!file) return;
    setAudioError(null);
    if (!/\.(mp3|wav|m4a)$/i.test(file.name)) {
      setAudioError("audioFormat");
      return;
    }
    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      setAudioError("audioSize");
      return;
    }
    const url = URL.createObjectURL(file);
    ownedUrls.current.add(url);
    onAudioPending(true);
    onChange({
      audio: {
        name: file.name,
        storageKey: `preview/${editorId()}/${file.name}`,
        url,
        durationSeconds: null,
        local: true,
        file,
      },
    });
  }

  function applyDefaultsToAll() {
    const updatedQuestions = draft.questions.map((q) => ({
      ...q,
      targetCefr: draft.defaultCefr,
      detailLabel: draft.defaultDetailLabel?.trim() || null,
    }));
    onChange({ questions: updatedQuestions });
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 2500);
  }

  const wordCount = draft.text.trim()
    ? draft.text.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const transcriptWords = draft.transcript.trim()
    ? draft.transcript.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="min-w-0 space-y-4">
      {/* Skill Selector (Segmented Toggle) */}
      <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-2xs space-y-2">
        <label className="block text-xs font-semibold tracking-tight text-slate-700 sm:text-sm">
          {t("assessments:authoring.sharedContent")}
        </label>
        <div
          className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1"
          role="radiogroup"
          aria-label={t("assessments:authoring.sharedContent")}
        >
          <button
            type="button"
            role="radio"
            aria-checked={draft.skillCode === "Reading"}
            onClick={() => onSkillChange("Reading")}
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-md py-2 px-3 text-xs sm:text-sm font-semibold transition-all",
              draft.skillCode === "Reading"
                ? "bg-surface text-brand-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
            )}
          >
            <BookOpen
              size={16}
              className={
                draft.skillCode === "Reading"
                  ? "text-brand-600"
                  : "text-slate-400"
              }
            />
            <span>{t("assessments:catalog.skillName.Reading")}</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={draft.skillCode === "Listening"}
            onClick={() => onSkillChange("Listening")}
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-md py-2 px-3 text-xs sm:text-sm font-semibold transition-all",
              draft.skillCode === "Listening"
                ? "bg-surface text-brand-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
            )}
          >
            <Headphones
              size={16}
              className={
                draft.skillCode === "Listening"
                  ? "text-brand-600"
                  : "text-slate-400"
              }
            />
            <span>{t("assessments:catalog.skillName.Listening")}</span>
          </button>
        </div>
      </div>

      {/* Set Title Card */}
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xs space-y-3.5">
        <AuthoringField
          name="title"
          label={t("assessments:authoring.setTitle")}
          required
          labelTrailing={
            <span className="text-[11px] tabular-nums text-slate-400">
              {draft.title.length}/300
            </span>
          }
        >
          {(a) => (
            <input
              {...a}
              placeholder={t("assessments:authoring.setTitle")}
              className={controlClass}
              value={draft.title}
              onChange={(e) => onChange({ title: e.target.value })}
            />
          )}
        </AuthoringField>

        <div className="pt-0.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none hover:text-slate-900">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-sky-500"
              checked={draft.useSetTitle}
              onChange={(e) =>
                onChange({
                  useSetTitle: e.target.checked,
                  stimulusTitle: draft.stimulusTitle || draft.title,
                })
              }
            />
            {t("assessments:authoring.sameTitle")}
          </label>
          {!draft.useSetTitle && (
            <div className="mt-2.5">
              <AuthoringField
                name="stimulusTitle"
                label={t("assessments:authoring.stimulusTitle")}
                required
              >
                {(a) => (
                  <input
                    {...a}
                    className={controlClass}
                    value={draft.stimulusTitle}
                    onChange={(e) =>
                      onChange({ stimulusTitle: e.target.value })
                    }
                  />
                )}
              </AuthoringField>
            </div>
          )}
        </div>
      </div>

      {/* Reading or Listening Content Card */}
      {draft.skillCode === "Reading" ? (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xs">
          <AuthoringField
            name="text"
            label={t("assessments:authoring.passage")}
            required
            hint={t("assessments:authoring.contentLanguage")}
            labelTrailing={
              <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                {t("assessments:authoring.wordCount", { count: wordCount })}
              </span>
            }
          >
            {(a) => (
              <GrowingTextArea
                {...a}
                minHeight={260}
                maxHeight={560}
                rows={8}
                className="p-3.5 font-normal leading-7 text-sm text-slate-800 bg-slate-50/30 focus:bg-white"
                value={draft.text}
                onChange={(e) => onChange({ text: e.target.value })}
              />
            )}
          </AuthoringField>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-2xs">
          <AuthoringField
            name="audio"
            label={t("assessments:authoring.audio")}
            required
            hint={t("assessments:authoring.audioHint")}
          >
            {(a) => (
              <div
                {...a}
                tabIndex={-1}
                className="min-w-0 space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 transition-colors hover:border-sky-300"
              >
                <input
                  ref={input}
                  className="sr-only"
                  type="file"
                  accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-m4a,audio/mp4"
                  aria-label={t("assessments:authoring.chooseAudio")}
                  onChange={(e) => {
                    pickAudio(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                {draft.audio && (
                  <div className="flex min-w-0 items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
                    <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                    <span className="min-w-0 flex-1 break-all text-sm font-medium text-slate-800">
                      {draft.audio.name}
                    </span>
                    <button
                      type="button"
                      className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100"
                      aria-label={t("assessments:authoring.removeAudio")}
                      onClick={() => {
                        onChange({ audio: null });
                        onAudioPending(false);
                        setAudioError(null);
                      }}
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
                {draft.audio && (
                  <CatalogAudioPlayer
                    key={draft.audio.url}
                    src={draft.audio.url}
                    onMetadata={(seconds) => {
                      onChange({
                        audio: { ...draft.audio!, durationSeconds: seconds },
                      });
                      onAudioPending(false);
                    }}
                    onFailure={() => {
                      onAudioPending(false);
                      setAudioError("audioDecodeError");
                      onChange({
                        audio: { ...draft.audio!, durationSeconds: null },
                      });
                    }}
                  />
                )}
                {draft.audio?.durationSeconds != null && (
                  <p className="text-xs font-medium text-slate-500">
                    {t("assessments:authoring.audioDuration", {
                      seconds:
                        Math.round(draft.audio.durationSeconds * 10) / 10,
                    })}
                  </p>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => input.current?.click()}
                >
                  <Upload size={15} />
                  {t(
                    draft.audio
                      ? "assessments:authoring.replaceAudio"
                      : "assessments:authoring.chooseAudio",
                  )}
                </Button>
                {audioError && (
                  <p role="alert" className="text-sm text-red-700">
                    {t(`assessments:authoring.${audioError}`)}
                  </p>
                )}
              </div>
            )}
          </AuthoringField>

          {/* Allowed plays with presets */}
          <AuthoringField
            name="allowedPlays"
            label={t("assessments:authoring.allowedPlays")}
            hint={t("assessments:authoring.allowedPlaysHint")}
          >
            {(a) => (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      value: 0,
                      label: t("assessments:authoring.playsUnlimited"),
                    },
                    {
                      value: 1,
                      label: t("assessments:authoring.playsOnce"),
                    },
                    {
                      value: 2,
                      label: t("assessments:authoring.playsTwice"),
                    },
                    {
                      value: 3,
                      label: t("assessments:authoring.playsThrice"),
                    },
                  ].map((preset) => {
                    const isSelected = draft.allowedPlays === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => onChange({ allowedPlays: preset.value })}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all",
                          isSelected
                            ? "border-brand-400 bg-brand-50 text-brand-900 ring-1 ring-brand-200"
                            : "border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    {...a}
                    type="number"
                    min="0"
                    step="1"
                    max="2147483647"
                    className={cn(controlClass, "w-28")}
                    value={
                      Number.isFinite(draft.allowedPlays)
                        ? draft.allowedPlays
                        : ""
                    }
                    onChange={(e) =>
                      onChange({
                        allowedPlays:
                          e.target.value === "" ? NaN : Number(e.target.value),
                      })
                    }
                  />
                  <span className="text-xs text-slate-500">
                    {t("assessments:authoring.playsInputNote")}
                  </span>
                </div>
              </div>
            )}
          </AuthoringField>

          <AuthoringField
            name="transcript"
            label={t("assessments:authoring.transcript")}
            hint={t("assessments:authoring.transcriptHint")}
            labelTrailing={
              <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                {t("assessments:authoring.wordCount", {
                  count: transcriptWords,
                })}
              </span>
            }
          >
            {(a) => (
              <GrowingTextArea
                {...a}
                minHeight={160}
                maxHeight={420}
                rows={5}
                className="p-3.5 font-normal leading-7 text-sm text-slate-800 bg-slate-50/30 focus:bg-white"
                value={draft.transcript}
                onChange={(e) => onChange({ transcript: e.target.value })}
              />
            )}
          </AuthoringField>
        </div>
      )}

      {/* Set Default Classification Card */}
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xs space-y-3.5">
        <div className="border-b border-slate-100 pb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            {t("assessments:authoring.setClassificationTitle")}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {t("assessments:authoring.setClassificationSubtitle")}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* CEFR Default */}
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-ink-muted">
              {t("assessments:authoring.cefr")}
            </span>
            <CoordinatorSelectDropdown<string>
              size="lg"
              matchTriggerWidth
              ariaLabel={t("assessments:authoring.cefr")}
              value={draft.defaultCefr ?? ""}
              onChange={(val) =>
                onChange({
                  defaultCefr: (val || null) as CefrBand | null,
                })
              }
              buttonClassName="!h-10 rounded-xl border-line-dark text-sm font-medium"
              options={[
                { value: "", label: t("assessments:authoring.notSelected") },
                ...ALL_CEFR_BANDS.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>

          {/* Detail Label Default */}
          <div className="space-y-1">
            <label
              htmlFor="catalog-set-default-detail-label"
              className="block text-xs font-semibold text-slate-700"
            >
              {t("assessments:authoring.setDefaultDetailLabel")}
            </label>
            <input
              id="catalog-set-default-detail-label"
              type="text"
              maxLength={60}
              list={`catalog-set-detail-labels-${draft.skillCode}`}
              placeholder={t("assessments:authoring.detailLabelPlaceholder")}
              className={controlClass}
              value={draft.defaultDetailLabel ?? ""}
              onChange={(e) =>
                onChange({ defaultDetailLabel: e.target.value || null })
              }
            />
            {(lookups.detailLabelsBySkill?.[draft.skillCode]?.length ?? 0) >
              0 && (
              <datalist id={`catalog-set-detail-labels-${draft.skillCode}`}>
                {lookups.detailLabelsBySkill![draft.skillCode]!.map((item) => (
                  <option key={item.label} value={item.label} />
                ))}
              </datalist>
            )}
          </div>
        </div>

        {/* Action: Apply to all current questions */}
        {draft.questions.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={applyDefaultsToAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 transition-colors shadow-2xs"
            >
              <Check size={13} />
              <span>{t("assessments:authoring.applyToAllQuestions")}</span>
            </button>
            {appliedToast && (
              <span className="text-xs font-medium text-emerald-600 flex items-center gap-1 animate-fade-in">
                <Check size={13} />
                {t("assessments:authoring.appliedToAllSuccess")}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
