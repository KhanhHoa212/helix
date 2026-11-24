import { useRef, useState, type DragEvent } from "react";
import { CheckCircle2, FileText, FileUp, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";
import { inputsLocked, type AiRun } from "./aiWorkspaceModel";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

const MAX_FILES = 5;
const MAX_BYTES = 20 * 1024 * 1024;
const ACCEPTED = /\.(pdf|docx|txt|md|markdown)$/i;

type FileState = {
  key: string;
  name: string;
  size: number;
  status: "waiting" | "uploading" | "done" | "failed";
  error?: string;
};

function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

/**
 * Upload for the document intake. Files are checked here first (type, size, count), so a wrong file is refused at once
 * instead of after an upload; each accepted file then shows its own progress while the server reads it.
 */
export function AiDocumentUpload({
  run,
  onUploaded,
  variant = "compact",
}: {
  run: AiRun;
  onUploaded?: () => void;
  variant?: "landing" | "compact";
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<FileState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const locked = pending || inputsLocked(run);
  const existing = run.sources.filter((source) => !source.removed).length;
  const errorText = (code: string) =>
    t(
      code.startsWith("CATALOG_")
        ? `assessments:live.errors.${code}`
        : `assessments:aiWorkspace.${code}`,
      { defaultValue: t("assessments:aiWorkspace.fileInvalid") },
    );

  const upload = async (picked: File[]) => {
    if (locked || !picked.length) return;
    setError(null);
    if (existing + picked.length > MAX_FILES) {
      setError("CATALOG_DOCUMENT_COUNT");
      return;
    }
    const states: FileState[] = picked.map((file, index) => {
      const wrong =
        !ACCEPTED.test(file.name) || !file.size || file.size > MAX_BYTES;
      return {
        key: `${Date.now()}-${index}-${file.name}`,
        name: file.name,
        size: file.size,
        status: wrong ? "failed" : "waiting",
        error: wrong ? "fileInvalid" : undefined,
      };
    });
    setFiles(states);
    const accepted = picked.filter(
      (_, index) => states[index].status === "waiting",
    );
    if (!accepted.length) return;
    setPending(true);
    let uploadedAny = false;
    const mark = (key: string, patch: Partial<FileState>) =>
      setFiles((current) =>
        current.map((item) =>
          item.key === key ? { ...item, ...patch } : item,
        ),
      );
    try {
      for (const [index, file] of picked.entries()) {
        const state = states[index];
        if (state.status !== "waiting") continue;
        mark(state.key, { status: "uploading" });
        try {
          await store.addFile(run.id, file);
          mark(state.key, { status: "done" });
          uploadedAny = true;
        } catch (ex) {
          const code =
            normalizeApiError(ex).code ||
            (ex instanceof Error ? ex.message : "fileInvalid");
          mark(state.key, { status: "failed", error: code });
          store.setError(run.id, code);
        }
      }
      if (uploadedAny) {
        if (window.matchMedia("(max-width: 1023px)").matches)
          store.view(run.id, { sourceOpen: false });
        onUploaded?.();
      }
    } finally {
      setPending(false);
    }
  };

  const onDrag = (event: DragEvent, over: boolean) => {
    event.preventDefault();
    if (!locked) setDragging(over);
  };

  const dropzone = (
    <div
      onDragEnter={(event) => onDrag(event, true)}
      onDragOver={(event) => onDrag(event, true)}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          onDrag(event, false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void upload(Array.from(event.dataTransfer.files));
      }}
      className={`flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-5 text-center transition-colors ${
        variant === "landing" ? "py-12" : "py-8"
      } ${
        dragging
          ? "border-sky-500 bg-sky-50 ring-4 ring-sky-100"
          : "border-slate-300 bg-slate-50/60 hover:border-sky-400"
      } ${locked ? "opacity-70" : ""}`}
    >
      <span
        className={`grid size-14 place-items-center rounded-2xl ${
          dragging ? "bg-sky-600 text-white" : "bg-white text-sky-700 shadow-xs"
        }`}
      >
        {pending ? (
          <DolphinSpinner size={28} />
        ) : (
          <FileUp size={26} aria-hidden />
        )}
      </span>
      <span className="text-base font-semibold text-slate-900">
        {t(
          pending
            ? "assessments:documentFlow.uploading"
            : dragging
              ? "assessments:documentFlow.dropNow"
              : "assessments:documentFlow.uploadTitle",
        )}
      </span>
      <Button
        size="sm"
        disabled={locked}
        onClick={() => input.current?.click()}
        aria-label={t("assessments:aiWorkspace.chooseFile")}
      >
        {t("assessments:documentFlow.chooseFiles")}
      </Button>
      <span className="flex flex-wrap justify-center gap-1.5">
        {["PDF", "DOCX", "TXT", "MD"].map((type) => (
          <span
            key={type}
            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600"
          >
            {type}
          </span>
        ))}
      </span>
      <span className="max-w-md text-xs leading-5 text-slate-500">
        {t("assessments:documentFlow.uploadHelp")}
      </span>
    </div>
  );

  return (
    <div className="space-y-3">
      {variant === "landing" ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <h2 className="text-base font-bold text-slate-900">
              {t("assessments:documentFlow.landingTitle")}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
              {t("assessments:documentFlow.landingIntro")}
            </p>
            <ol className="mt-4 grid gap-2 sm:grid-cols-3">
              {(["stepUpload", "stepExtract", "stepReview"] as const).map(
                (step, index) => (
                  <li
                    key={step}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${
                      index === 0
                        ? "border-sky-200 bg-sky-50 font-semibold text-sky-900"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums ${
                        index === 0
                          ? "bg-sky-600 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {index + 1}
                    </span>
                    {t(`assessments:documentFlow.${step}`)}
                  </li>
                ),
              )}
            </ol>
          </div>
          <div className="p-5 sm:p-6">
            {dropzone}
            <p className="mt-3 text-xs leading-5 text-slate-500">
              {t("assessments:documentFlow.keyTip")}
            </p>
          </div>
        </section>
      ) : (
        dropzone
      )}
      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md,.markdown"
        disabled={locked}
        className="sr-only"
        tabIndex={-1}
        aria-label={t("assessments:aiWorkspace.chooseFile")}
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          void upload(picked);
        }}
      />
      {files.length > 0 && (
        <ul
          aria-live="polite"
          className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white"
        >
          {files.map((file) => (
            <li
              key={file.key}
              className="flex items-center gap-3 px-3 py-2.5 text-sm"
            >
              <FileText
                size={18}
                className="shrink-0 text-slate-400"
                aria-hidden
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">
                  {file.name}
                </span>
                <span className="block text-xs text-slate-500">
                  {sizeLabel(file.size)}
                  {file.status === "failed" && file.error
                    ? ` · ${errorText(file.error)}`
                    : ""}
                </span>
              </span>
              {file.status === "uploading" || file.status === "waiting" ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
                  <DolphinSpinner size={16} />
                  {t(
                    file.status === "waiting"
                      ? "assessments:documentFlow.fileWaiting"
                      : "assessments:documentFlow.fileReading",
                  )}
                </span>
              ) : file.status === "done" ? (
                <CheckCircle2
                  size={18}
                  className="text-emerald-600"
                  aria-label={t("assessments:documentFlow.fileReady")}
                />
              ) : (
                <TriangleAlert
                  size={18}
                  className="text-red-600"
                  aria-label={t("assessments:documentFlow.fileFailed")}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm leading-6 text-red-700">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
