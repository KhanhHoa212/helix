import { useId, useRef, useState } from "react";
import { Button, Field, Modal, fieldControlClassName } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import type {
  Material,
  MaterialLevel,
  FileType,
} from "@/features/materials/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useTranslation } from "@/shared/i18n";
import ConfirmDialog from "@/components/common/ConfirmDialog";

export function MaterialEditDialog({
  material,
  onClose,
  onRefresh,
}: {
  material: Material;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [title, setTitle] = useState(material.title);
  const [description, setDescription] = useState(material.description ?? "");
  const [skill, setSkill] = useState(material.skillAreaId);
  const [level, setLevel] = useState(material.level);
  const [source, setSource] = useState("keep");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [discarding, setDiscarding] = useState<"close" | "reload" | null>(null);
  const [conflict, setConflict] = useState(false);
  const dirty =
    title !== material.title ||
    description !== (material.description ?? "") ||
    skill !== material.skillAreaId ||
    level !== material.level ||
    source !== "keep";
  const close = () => {
    if (busy) return;
    if (dirty) setDiscarding("close");
    else onClose();
  };
  const lock = useRef(false);
  const skills = useApiResource(
    (signal) => lookupsApi.skillAreas({ signal }),
    [],
    { queryKey: ["lookups", "skill-areas"] },
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current || !material.updatedAt) return;
    const extension = file?.name.split(".").at(-1)?.toLowerCase();
    const fileType: FileType | null =
      source === "link"
        ? "Link"
        : source === "keep"
          ? material.fileType
          : extension === "pdf"
            ? "Pdf"
            : extension === "docx"
              ? "Docx"
              : extension === "mp4"
                ? "Video"
                : null;
    if (
      !fileType ||
      (source === "file" &&
        (!file || file.size === 0 || file.size > 10 * 1024 * 1024))
    ) {
      setError(t("materials:invalidType"));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await materialsApi.update(material.id, {
        title,
        description,
        skillAreaId: skill,
        level,
        fileType,
        replaceSource: source !== "keep",
        file,
        externalUrl: url,
        expectedUpdatedAt: material.updatedAt,
      });
      onRefresh();
      onClose();
    } catch (e) {
      const failure = normalizeApiError(e);
      setConflict(failure.status === 409);
      setError(getErrorMessage(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Modal
        open={!discarding}
        title={t("materials:editMaterial")}
        onClose={close}
        size="md"
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={close}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              disabled={
                busy || skills.loading || !!skills.error || !material.updatedAt
              }
            >
              {t(
                busy ? "common:actions.working" : "common:actions.saveChanges",
              )}
            </Button>
          </>
        }
      >
        {skills.loading ? (
          <SkeletonState />
        ) : skills.error ? (
          <ErrorState error={skills.error} onRetry={skills.reload} />
        ) : (
          <form
            id={formId}
            onSubmit={(e) => void save(e)}
            className="space-y-4"
          >
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              <Field label={t("materials:materialTitle")} required>
                <input
                  className={fieldControlClassName}
                  required
                  maxLength={255}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("materials:skillArea")} required>
                  <select
                    className={fieldControlClassName}
                    value={skill}
                    onChange={(e) => setSkill(Number(e.target.value))}
                  >
                    {skills.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("materials:level")}>
                  <select
                    className={fieldControlClassName}
                    value={level}
                    onChange={(e) => setLevel(e.target.value as MaterialLevel)}
                  >
                    {(
                      ["All", "Beginner", "Elementary", "Intermediate"] as const
                    ).map((v) => (
                      <option key={v} value={v}>
                        {t(`materials:level${v}`)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label={t("materials:description")}>
                <textarea
                  className={fieldControlClassName}
                  rows={3}
                  maxLength={5000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Field>
              <Field label={t("materials:source")}>
                <select
                  className={fieldControlClassName}
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="keep">{t("materials:keepSource")}</option>
                  <option value="file">{t("materials:replaceFile")}</option>
                  <option value="link">{t("materials:replaceLink")}</option>
                </select>
              </Field>
              {source === "file" && (
                <Field label={t("materials:replaceFile")} required>
                  <input
                    type="file"
                    accept=".pdf,.docx,.mp4"
                    required={!file}
                    className={fieldControlClassName}
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  {file && (
                    <p className="mt-1 break-words text-xs text-ink-muted [overflow-wrap:anywhere]">
                      {file.name}
                    </p>
                  )}
                </Field>
              )}
              {source === "link" && (
                <Field label={t("materials:replaceLink")} required>
                  <input
                    type="url"
                    pattern="https://.*"
                    required
                    maxLength={500}
                    className={fieldControlClassName}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </Field>
              )}
            </fieldset>
            {error && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-[var(--red-700)]">
                  {error}
                </p>
                {conflict && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setDiscarding("reload")}
                  >
                    {t("materials:closeRefresh")}
                  </Button>
                )}
              </div>
            )}
          </form>
        )}
      </Modal>
      <ConfirmDialog
        open={!!discarding}
        title={t("materials:discardChanges")}
        description={t("materials:discardHelp")}
        confirmLabel={t("materials:discard")}
        onCancel={() => setDiscarding(null)}
        onConfirm={() => {
          if (discarding === "reload") onRefresh();
          onClose();
        }}
      />
    </>
  );
}
