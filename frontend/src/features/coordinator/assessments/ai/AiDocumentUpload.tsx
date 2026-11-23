import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { normalizeApiError } from "@/shared/api/apiError";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";
import { inputsLocked, type AiRun } from "./aiWorkspaceModel";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

export function AiDocumentUpload({
  run,
  onUploaded,
}: {
  run: AiRun;
  onUploaded?: () => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = pending || inputsLocked(run);
  const upload = async (files: File[]) => {
    if (locked || !files.length) return;
    setPending(true);
    setError(null);
    try {
      for (const file of files) await store.addFile(run.id, file);
      if (window.matchMedia("(max-width: 1023px)").matches)
        store.view(run.id, { sourceOpen: false });
      onUploaded?.();
    } catch (ex) {
      const code =
        normalizeApiError(ex).code ||
        (ex instanceof Error ? ex.message : "fileInvalid");
      setError(code);
      store.setError(run.id, code);
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={locked}
        onClick={() => input.current?.click()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void upload(Array.from(event.dataTransfer.files));
        }}
        className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-sky-200 bg-sky-50/50 px-5 py-10 text-center text-slate-700 hover:border-sky-400 hover:bg-sky-50 disabled:opacity-60"
      >
        {pending ? (
          <DolphinSpinner className="text-sky-600" size={30} />
        ) : (
          <FileUp className="text-sky-600" size={30} />
        )}
        <span className="text-base font-semibold text-slate-900">
          {t(
            pending
              ? "assessments:documentFlow.uploading"
              : "assessments:documentFlow.uploadTitle",
          )}
        </span>
        <span className="max-w-md text-sm leading-6">
          {t("assessments:documentFlow.uploadHelp")}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md,.markdown"
        disabled={locked}
        className="sr-only"
        aria-label={t("assessments:aiWorkspace.chooseFile")}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void upload(files);
        }}
      />
      {error && (
        <p role="alert" className="text-sm leading-6 text-red-700">
          {t(
            error.startsWith("CATALOG_")
              ? `assessments:live.errors.${error}`
              : `assessments:aiWorkspace.${error}`,
            { defaultValue: t("assessments:aiWorkspace.fileInvalid") },
          )}
        </p>
      )}
    </div>
  );
}
