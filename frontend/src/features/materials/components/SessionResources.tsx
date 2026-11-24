import { MaterialAudioButton } from "@/features/materials/components/MaterialAudioButton";
import { useId, useState } from "react";
import { Download, ExternalLink, Eye } from "lucide-react";
import { Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { MaterialTable } from "@/features/materials/components/MaterialTable";
import type { Material } from "@/features/materials/types";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { normalizeApiError } from "@/shared/api/apiError";

/** Read-only session resources shared by learning workspaces; Word is download-only. */
export function SessionResources({
  sessionId,
  focusMaterialId,
}: {
  sessionId: number;
  focusMaterialId?: number;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const resource = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    { queryKey: ["session-materials", sessionId] },
  );
  const items = (resource.data ?? []).filter(
    (item) => !focusMaterialId || item.material.id === focusMaterialId,
  );

  async function open(material: Material, preview: boolean) {
    if (busy !== null) return;
    setBusy(material.id);
    setError("");
    try {
      if (preview || material.fileType === "Link") {
        await openMaterialPreview(
          async () => (await materialsApi.access(material.id)).url,
          material.fileType,
        );
      } else {
        const { url } = await materialsApi.download(material.id);
        await downloadMaterial(
          url,
          materialDownloadName(material.title, material.fileType),
        );
      }
    } catch (failure) {
      setError(getErrorMessage(normalizeApiError(failure)));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4">
      <h2 id={heading} className="text-base font-semibold text-ink">
        {t("materials:title")}
      </h2>
      {error && (
        <p role="alert" className="text-sm text-[var(--red-700)]">
          {error}
        </p>
      )}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : !items.length ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm text-ink-muted">
          {t("materials:sessionEmpty")}
        </p>
      ) : (
        [false, true].map((post) => {
          const materials = items
            .filter((item) => !!item.isPostSession === post)
            .map((item) => item.material);
          if (!materials.length) return null;
          return (
            <div key={String(post)} className="space-y-2">
              <h3 className="text-sm font-medium text-ink-muted">
                {t(post ? "materials:postSession" : "materials:preSession")}
              </h3>
              <MaterialTable
                materials={materials}
                actions={(material) => (
                  <>
                    {material.fileType === "Audio" && (
                      <MaterialAudioButton material={material} />
                    )}
                    {material.fileType !== "Audio" &&
                      material.fileType !== "Docx" &&
                      material.fileType !== "Link" && (
                        <Button
                          variant="outline"
                          size="sm"
                          icon={Eye}
                          aria-label={t("materials:previewNamed", {
                            name: material.title,
                          })}
                          disabled={busy !== null}
                          onClick={() => void open(material, true)}
                        >
                          {t("materials:preview")}
                        </Button>
                      )}
                    <Button
                      variant="outline"
                      size="sm"
                      icon={
                        material.fileType === "Link" ? ExternalLink : Download
                      }
                      aria-label={t(
                        material.fileType === "Link"
                          ? "materials:openNamed"
                          : "materials:downloadNamed",
                        { name: material.title },
                      )}
                      disabled={busy !== null}
                      onClick={() => void open(material, false)}
                    >
                      {t(
                        material.fileType === "Link"
                          ? "materials:open"
                          : "materials:download",
                      )}
                    </Button>
                  </>
                )}
              />
            </div>
          );
        })
      )}
    </section>
  );
}
