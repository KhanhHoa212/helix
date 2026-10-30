import { formatPercent } from "@/shared/i18n/formatting";
import { formatUiMessage, UiNotice, type UiError } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { Button, Field, Modal, UploadZone } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import type { FileType } from "@/features/materials/types";

export function MaterialLibraryUploadDialog({
  shared,
  folderId,
  onClose,
  onUploaded,
}: {
  shared: boolean;
  folderId: number | null;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const { t } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [skillId, setSkillId] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<UiError>(null);
  const skills = useApiResource(
    (signal) => lookupsApi.skillAreas({ signal }),
    [],
    { queryKey: ["lookups", "skill-areas"] },
  );
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || !skillId || busy) return;
    const extension = file.name.split(".").at(-1)?.toLowerCase();
    const fileType: FileType | null =
      extension === "pdf"
        ? "Pdf"
        : extension === "docx"
          ? "Docx"
          : extension === "mp4"
            ? "Video"
            : null;
    if (!fileType) {
      setError({ key: "materials:invalidType" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await materialsApi.upload(
        {
          title: title.trim(),
          shared,
          folderId,
          file,
          fileType,
          skillAreaId: Number(skillId),
          level: "All",
        },
        (event) =>
          setProgress(
            event.total ? Math.round((event.loaded * 100) / event.total) : 0,
          ),
      );
      toast.success(
        result.title === title.trim() && result.folderId === folderId ? (
          <UiNotice message={{ key: "materials:ready" }} />
        ) : (
          <UiNotice
            message={{
              key: "materials:reused",
              values: { name: result.title },
            }}
          />
        ),
      );
      onUploaded();
    } catch (cause) {
      setError(normalizeApiError(cause));
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };
  return (
    <Modal
      open
      title={t("materials:upload")}
      onClose={busy ? undefined : onClose}
      size="md"
      closeOnBackdrop={false}
    >
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <UploadZone
            title={t("materials:chooseFile")}
            description={t("materials:formats")}
            accept=".pdf,.docx,.mp4"
            onChange={(next) => {
              setFile(next);
              if (next && !title) setTitle(next.name);
            }}
          />
          <Field label={t("materials:fileName")} required>
            <input
              required
              maxLength={255}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-base md:h-10 md:text-sm"
            />
          </Field>
          {skills.error ? (
            <ErrorState error={skills.error} onRetry={skills.reload} />
          ) : (
            <Field label={t("materials:skill")} required>
              <select
                required
                value={skillId}
                disabled={skills.loading}
                onChange={(event) => setSkillId(event.target.value)}
                className="h-11 w-full rounded-xl border border-line-dark bg-surface px-3 text-base md:h-10 md:text-sm"
              >
                <option value="">
                  {skills.loading
                    ? t("materials:loadingSkills")
                    : t("materials:selectSkill")}
                </option>
                {skills.data?.map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {formatUiMessage(error)}
          </p>
        )}
        {busy && (
          <p role="status" className="text-sm tabular-nums text-ink-muted">
            {progress < 100
              ? t("materials:uploadProgress", {
                  percent: formatPercent(progress / 100),
                })
              : t("materials:savingFile")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={
              busy || !file || !title.trim() || !skillId || !!skills.error
            }
          >
            {busy ? t("materials:uploading") : t("materials:upload")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
