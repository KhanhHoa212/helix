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
import { SelectControl } from "@/components/common/SelectControl";
import {
  materialFileType,
  MATERIAL_FILE_ACCEPT,
} from "@/features/materials/utils/materialFileType";
import type { Material } from "@/features/materials/types";

/** Starts the upload; reports progress as a whole percent. */
export interface MaterialUpload {
  (onProgress: (percent: number) => void): Promise<Material>;
}

/**
 * Upload a material from this computer. The library passes `shared`/`folderId`; a class
 * session passes `classId` and attaches the returned material in `onUploaded`. A failure in
 * `onUploaded` is shown in the dialog, which stays open so the mentor can retry.
 * With `onStart` the dialog closes at once and hands over a preview of the material and
 * the upload itself, so the caller can show the file while it uploads in the background.
 */
export function MaterialLibraryUploadDialog({
  shared,
  folderId = null,
  classId,
  onClose,
  onUploaded,
  onStart,
}: {
  shared?: boolean;
  folderId?: number | null;
  classId?: number;
  onClose: () => void;
  onUploaded?: (material: Material) => void | Promise<void>;
  onStart?: (preview: Material, upload: MaterialUpload) => void;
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
    const fileType = materialFileType(file.name);
    if (!fileType) {
      setError({ key: "materials:invalidType" });
      return;
    }
    const upload: MaterialUpload = (onProgress) =>
      materialsApi.upload(
        {
          title: title.trim(),
          ...(classId !== undefined ? { classId } : { shared, folderId }),
          file,
          fileType,
          skillAreaId: Number(skillId),
          level: "All",
        },
        (event) =>
          onProgress(
            event.total ? Math.round((event.loaded * 100) / event.total) : 0,
          ),
      );
    if (onStart) {
      onStart(
        {
          id: -Date.now(),
          title: title.trim(),
          fileType,
          fileSize: file.size,
          skillAreaId: Number(skillId),
          skillAreaName:
            skills.data?.find((skill) => String(skill.id) === skillId)?.name ??
            "",
          level: "All",
          classId: classId ?? null,
          uploadedBy: 0,
          createdAt: new Date().toISOString(),
        },
        upload,
      );
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await upload(setProgress);
      await onUploaded?.(result);
      // A class session reports its own result (uploaded and attached).
      if (classId === undefined)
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
            accept={MATERIAL_FILE_ACCEPT}
            onChange={(next) => {
              setFile(next);
              if (next && (!title || title === file?.name)) setTitle(next.name);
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
              <SelectControl
                label={t("materials:skill")}
                value={skillId}
                disabled={skills.loading}
                onChange={setSkillId}
                options={[
                  {
                    value: "",
                    label: skills.loading
                      ? t("materials:loadingSkills")
                      : t("materials:selectSkill"),
                  },
                  ...(skills.data ?? []).map((skill) => ({
                    value: String(skill.id),
                    label: skill.name,
                  })),
                ]}
              />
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
