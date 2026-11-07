import { useEffect, useRef, useState } from "react";
import { Headphones, Upload, X } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { isPreviewAudioRetained } from "../preview/catalogPreviewStore";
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
  const input = useRef<HTMLInputElement>(null);
  const ownedUrls = useRef(new Set<string>());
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
  const wordCount = draft.text.trim()
    ? draft.text.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const transcriptWords = draft.transcript.trim()
    ? draft.transcript.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="min-w-0 space-y-4">
      <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-3.5">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] items-end gap-3.5">
          <AuthoringField
            name="title"
            label={t("assessments:authoring.setTitle")}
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
          <AuthoringField
            name="skillCode"
            label={t("assessments:authoring.sharedContent")}
          >
            {(a) => (
              <select
                {...a}
                className={controlClass}
                value={draft.skillCode}
                onChange={(e) =>
                  onSkillChange(e.target.value as "Reading" | "Listening")
                }
              >
                <option value="Reading">
                  {t("assessments:catalog.skillName.Reading")}
                </option>
                <option value="Listening">
                  {t("assessments:catalog.skillName.Listening")}
                </option>
              </select>
            )}
          </AuthoringField>
        </div>

        <div className="pt-0.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none hover:text-slate-900">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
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

      {draft.skillCode === "Reading" ? (
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <AuthoringField
            name="text"
            label={t("assessments:authoring.passage")}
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
        <div className="space-y-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <AuthoringField
            name="audio"
            label={t("assessments:authoring.audio")}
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
                    <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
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
          <AuthoringField
            name="allowedPlays"
            label={t("assessments:authoring.allowedPlays")}
            hint={t("assessments:authoring.allowedPlaysHint")}
          >
            {(a) => (
              <input
                {...a}
                type="number"
                min="0"
                step="1"
                max="2147483647"
                className={controlClass}
                value={
                  Number.isFinite(draft.allowedPlays) ? draft.allowedPlays : ""
                }
                onChange={(e) =>
                  onChange({
                    allowedPlays:
                      e.target.value === "" ? NaN : Number(e.target.value),
                  })
                }
              />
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
    </div>
  );
}
