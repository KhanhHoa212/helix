import { MaterialAudioButton } from "@/features/materials/components/MaterialAudioButton";
import { useId, useState } from "react";
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Headphones,
  Link2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { MaterialTable } from "@/features/materials/components/MaterialTable";
import type {
  FileType,
  Material,
  SessionMaterial,
} from "@/features/materials/types";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import type { ApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

const COMPACT_META: Record<
  FileType,
  { icon: typeof FileText; squircle: string; pill: string; shortLabel: string }
> = {
  Pdf: {
    icon: FileText,
    squircle: "bg-red-500 text-white",
    pill: "bg-red-50 text-red-700",
    shortLabel: "PDF",
  },
  Docx: {
    icon: FileText,
    squircle: "bg-blue-600 text-white",
    pill: "bg-blue-50 text-blue-700",
    shortLabel: "Word",
  },
  Audio: {
    icon: Headphones,
    squircle: "bg-amber-500 text-white",
    pill: "bg-amber-50 text-amber-700",
    shortLabel: "Audio",
  },
  Video: {
    icon: Video,
    squircle: "bg-emerald-600 text-white",
    pill: "bg-emerald-50 text-emerald-700",
    shortLabel: "Video",
  },
  Link: {
    icon: Link2,
    squircle: "bg-sky-600 text-white",
    pill: "bg-sky-50 text-sky-700",
    shortLabel: "Link",
  },
};

function formatFileSize(bytes?: number | null) {
  if (bytes == null || bytes <= 0) return "";
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

/** Read-only session resources shared by learning workspaces; Word is download-only. */
export function SessionResources({
  sessionId,
  focusMaterialId,
  hideTitle = false,
  compact = false,
  prefetchedItems,
  prefetchedLoading,
  prefetchedError,
  onRetryPrefetched,
}: {
  sessionId: number;
  focusMaterialId?: number;
  hideTitle?: boolean;
  compact?: boolean;
  prefetchedItems?: SessionMaterial[];
  prefetchedLoading?: boolean;
  prefetchedError?: ApiError | null;
  onRetryPrefetched?: () => void;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const usePrefetched = prefetchedItems !== undefined;
  const resource = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    {
      enabled: !usePrefetched,
      queryKey: ["session-materials", sessionId],
      staleTime: 60_000,
    },
  );
  const loading = usePrefetched ? Boolean(prefetchedLoading) : resource.loading;
  const loadError = usePrefetched ? (prefetchedError ?? null) : resource.error;
  const retry = usePrefetched
    ? (onRetryPrefetched ?? resource.reload)
    : resource.reload;
  const items = (
    usePrefetched ? prefetchedItems : (resource.data ?? [])
  ).filter((item) => !focusMaterialId || item.material.id === focusMaterialId);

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
    <section
      aria-labelledby={hideTitle ? undefined : heading}
      className="min-w-0 space-y-3"
    >
      {!hideTitle && (
        <h2 id={heading} className="text-base font-semibold text-ink">
          {t("materials:title")}
        </h2>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--red-700)]">
          {error}
        </p>
      )}
      {loading ? (
        <SkeletonState rows={2} />
      ) : loadError ? (
        <ErrorState error={loadError} onRetry={retry} />
      ) : !items.length ? (
        <p className="text-sm text-ink-muted">{t("materials:sessionEmpty")}</p>
      ) : compact ? (
        <ul className="space-y-2.5">
          {items.map(({ material, isPostSession }) => {
            const meta = COMPACT_META[material.fileType];
            const Icon = meta.icon;
            const sizeText = formatFileSize(material.fileSize);
            const canPreview =
              material.fileType !== "Audio" &&
              material.fileType !== "Docx" &&
              material.fileType !== "Link";
            const formatLabel =
              material.fileType === "Link"
                ? t("academic:classContent.fileLink")
                : material.fileType === "Audio"
                  ? t("materials:audio")
                  : meta.shortLabel;

            return (
              <li
                key={material.id}
                className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-brand-200 sm:flex-row sm:items-center sm:gap-4 sm:px-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={cn(
                      "grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-xs",
                      meta.squircle,
                    )}
                    aria-hidden="true"
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h4 className="truncate text-sm font-semibold text-ink">
                      {material.title}
                    </h4>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                      {sizeText && (
                        <span className="tabular-nums">{sizeText}</span>
                      )}
                      {sizeText && <span aria-hidden="true">·</span>}
                      <span>
                        {t(
                          isPostSession
                            ? "materials:postSession"
                            : "materials:preSession",
                        )}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center sm:w-[80px] sm:justify-center">
                  <span
                    className={cn(
                      "inline-flex min-w-[64px] items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      meta.pill,
                    )}
                  >
                    {formatLabel}
                  </span>
                </div>

                <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-[268px]">
                  {material.fileType === "Audio" && (
                    <MaterialAudioButton material={material} />
                  )}
                  {canPreview && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Eye}
                      aria-label={t("materials:previewNamed", {
                        name: material.title,
                      })}
                      disabled={busy !== null}
                      className="h-9 flex-1 justify-center whitespace-nowrap sm:w-[116px] sm:flex-none"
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
                    className="h-9 flex-1 justify-center whitespace-nowrap sm:w-[144px] sm:flex-none"
                    onClick={() => void open(material, false)}
                  >
                    {t(
                      material.fileType === "Link"
                        ? "materials:open"
                        : "materials:download",
                    )}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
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
