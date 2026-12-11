import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Headphones,
  Link2,
  Search,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { MaterialAudioButton } from "@/features/materials/components/MaterialAudioButton";
import { materialsApi } from "@/features/materials/api/materialsApi";
import type {
  FileType,
  Material,
  SessionMaterial,
} from "@/features/materials/types";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import {
  loadClassMaterials,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { cn } from "@/shared/utils/cn";
import { formatDate } from "@/shared/utils/date";

const FILE_TYPE_META: Record<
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

/** Slot order is preserved. Uses the single batched class-materials query when classId or prefetched data is provided. */
export function ClassMaterialIndex({
  classId,
  slots,
  onOpen,
  prefetchedBySession,
  prefetchedLoading,
  prefetchedError,
  onRetryPrefetched,
}: {
  classId?: number;
  slots: Session[];
  onOpen: (slot: Session, materialId: number) => void;
  prefetchedBySession?: Map<number, SessionMaterial[]> | null;
  prefetchedLoading?: boolean;
  prefetchedError?: ApiError | null;
  onRetryPrefetched?: () => void;
}) {
  const { t } = useTranslation("classSpace");
  const { t: tm } = useTranslation("materials");
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [fileType, setFileType] = useState("all");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionError, setActionError] = useState("");

  const resolvedClassId = classId ?? slots[0]?.classId;
  const hasPrefetched = prefetchedBySession !== undefined;

  const batchedResource = useApiResource(
    (signal) => loadClassMaterials(resolvedClassId!, queryClient, signal),
    [resolvedClassId],
    {
      enabled: !hasPrefetched && Boolean(resolvedClassId),
      queryKey: resolvedClassId
        ? studentClassKeys.materials(resolvedClassId)
        : undefined,
      staleTime: 60_000,
    },
  );

  const slotKey = slots
    .map((s) => `${s.id}:${s.materialsCount ?? ""}`)
    .join(",");

  const fallbackResource = useApiResource(
    async (signal) => {
      const result: { slot: Session; items: SessionMaterial[] }[] = new Array(
        slots.length,
      );
      let cursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(3, slots.length) }, async () => {
          while (cursor < slots.length) {
            const index = cursor++;
            const slot = slots[index];
            result[index] = {
              slot,
              items:
                slot.materialsCount === 0
                  ? []
                  : await sessionsApi.materials(slot.id, { signal }),
            };
          }
        }),
      );
      return result.filter((entry) => entry.items.length);
    },
    [slotKey],
    {
      enabled: !hasPrefetched && !resolvedClassId && slots.length > 0,
      queryKey: ["class-materials-fallback", slotKey],
      staleTime: 60_000,
    },
  );

  const bySession = hasPrefetched ? prefetchedBySession : batchedResource.data;
  const loading = hasPrefetched
    ? Boolean(prefetchedLoading)
    : resolvedClassId
      ? batchedResource.loading
      : fallbackResource.loading;
  const loadError = hasPrefetched
    ? (prefetchedError ?? null)
    : resolvedClassId
      ? batchedResource.error
      : fallbackResource.error;
  const retry = hasPrefetched
    ? (onRetryPrefetched ?? batchedResource.reload)
    : resolvedClassId
      ? batchedResource.reload
      : fallbackResource.reload;

  const groups = useMemo(() => {
    if (bySession) {
      return slots
        .map((slot) => ({ slot, items: bySession.get(slot.id) ?? [] }))
        .filter((entry) => entry.items.length > 0);
    }
    return fallbackResource.data ?? [];
  }, [bySession, slots, fallbackResource.data]);

  const availableFormats = useMemo(() => {
    const types = new Set<FileType>();
    groups.forEach((group) =>
      group.items.forEach((item) => types.add(item.material.fileType)),
    );
    return Array.from(types);
  }, [groups]);

  async function handleOpenMaterial(material: Material, preview: boolean) {
    if (busyId !== null) return;
    setBusyId(material.id);
    setActionError("");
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
      setActionError(getErrorMessage(normalizeApiError(failure)));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="p-4 sm:p-5">
        <SkeletonState rows={4} />
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="p-4 sm:p-5">
        <ErrorState error={loadError} onRetry={retry} />
      </div>
    );
  }

  const total = groups.reduce((count, group) => count + group.items.length, 0);
  const query = search.trim().toLocaleLowerCase();
  const visible = groups
    .map(({ slot, items }) => ({
      slot,
      items: items.filter(
        ({ material }) =>
          (fileType === "all" || material.fileType === fileType) &&
          (!query ||
            `${material.title} ${material.description ?? ""}`
              .toLocaleLowerCase()
              .includes(query)),
      ),
    }))
    .filter((group) => group.items.length);

  const reset = () => {
    setSearch("");
    setFileType("all");
  };

  return (
    <div className="min-w-0 space-y-4 p-4 sm:p-5">
      {/* Compact filter pills + search (matching Work & Grades toolbar) */}
      <div className="flex flex-wrap items-center gap-2.5">
        {availableFormats.length > 1 && (
          <div
            role="tablist"
            aria-label={t("materialFormat")}
            className="flex flex-wrap items-center gap-1 rounded-xl bg-surface-muted p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={fileType === "all"}
              onClick={() => setFileType("all")}
              className={cn(
                "min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors",
                fileType === "all"
                  ? "bg-surface text-brand-700 shadow-xs"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {t("railFilters.all")}
            </button>
            {availableFormats.map((type) => (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={fileType === type}
                onClick={() => setFileType(type)}
                className={cn(
                  "min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors",
                  fileType === type
                    ? "bg-surface text-brand-700 shadow-xs"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {type === "Link"
                  ? t("materialLink")
                  : type === "Audio"
                    ? tm("audio")
                    : FILE_TYPE_META[type].shortLabel}
              </button>
            ))}
          </div>
        )}

        <label className="relative min-w-0 flex-1 basis-full sm:ml-auto sm:basis-52 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 size-4 text-ink-muted"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t("searchClassMaterials")}
            placeholder={t("searchClassMaterials")}
            className="h-9 w-full min-w-0 rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
          />
        </label>
      </div>

      {actionError && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          {actionError}
        </p>
      )}

      {visible.length ? (
        <div className="space-y-5">
          {visible.map(({ slot, items }) => {
            const slotNumber =
              slot.classSessionNumber ?? slots.indexOf(slot) + 1;
            return (
              <section key={slot.id} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpen(slot, items[0].material.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-subtle transition-colors hover:text-brand-700"
                  >
                    <span>
                      {t("sessionShort", { number: slotNumber })} ·{" "}
                      {formatDate(slot.sessionDate, "DD/MM/YYYY")}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="text-xs font-semibold tabular-nums text-ink-subtle">
                    {items.length}
                  </span>
                </div>

                <ul className="space-y-2.5">
                  {items.map(({ material, isPostSession }) => {
                    const meta = FILE_TYPE_META[material.fileType];
                    const Icon = meta.icon;
                    const sizeText = formatFileSize(material.fileSize);
                    const canPreview =
                      material.fileType !== "Audio" &&
                      material.fileType !== "Docx" &&
                      material.fileType !== "Link";
                    const formatLabel =
                      material.fileType === "Link"
                        ? t("materialLink")
                        : material.fileType === "Audio"
                          ? tm("audio")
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
                                {isPostSession
                                  ? t("materialAfterLesson")
                                  : t("materialBeforeLesson")}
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
                              size="sm"
                              variant="secondary"
                              icon={Eye}
                              disabled={busyId !== null}
                              aria-label={tm("previewNamed", {
                                name: material.title,
                              })}
                              className="h-9 flex-1 justify-center whitespace-nowrap sm:w-[116px] sm:flex-none"
                              onClick={() =>
                                void handleOpenMaterial(material, true)
                              }
                            >
                              {tm("preview")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            icon={
                              material.fileType === "Link"
                                ? ExternalLink
                                : Download
                            }
                            disabled={busyId !== null}
                            aria-label={tm(
                              material.fileType === "Link"
                                ? "openNamed"
                                : "downloadNamed",
                              { name: material.title },
                            )}
                            className="h-9 flex-1 justify-center whitespace-nowrap sm:w-[144px] sm:flex-none"
                            onClick={() =>
                              void handleOpenMaterial(material, false)
                            }
                          >
                            {tm(
                              material.fileType === "Link"
                                ? "open"
                                : "download",
                            )}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-8 text-center text-sm text-ink-muted">
          {total ? t("noMatchingMaterials") : t("noClassMaterials")}
          {(search || fileType !== "all") && (
            <button
              type="button"
              onClick={reset}
              className="ml-2 font-semibold text-brand-700 underline underline-offset-4"
            >
              {t("clearFilters")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
