import { formatDate } from "@/shared/utils/date";
import type { ReactNode } from "react";
import { ExternalLink, FileText, Video, Headphones } from "lucide-react";
import type { FileType, Material } from "@/features/materials/types";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";

const types = {
  Pdf: { label: "PDF", tone: "bg-red-50 text-red-700", icon: FileText },
  Docx: { label: "Word", tone: "bg-blue-50 text-blue-700", icon: FileText },
  Video: {
    label: "Video",
    tone: "bg-emerald-50 text-emerald-700",
    icon: Video,
  },
  Audio: {
    label: "Audio",
    tone: "bg-amber-50 text-amber-700",
    icon: Headphones,
  },
  Link: { label: "Link", tone: "bg-sky-50 text-sky-700", icon: ExternalLink },
} satisfies Record<
  FileType,
  { label: string; tone: string; icon: typeof FileText }
>;

export function MaterialTypeBadge({ type }: { type: FileType }) {
  const { t } = useTranslation();
  const config = types[type];
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        config.tone,
      )}
    >
      {type === "Audio"
        ? t("materials:audio")
        : type === "Link"
          ? t("academic:classContent.fileLink")
          : config.label}
    </span>
  );
}

export function MaterialTypeIcon({ type }: { type: FileType }) {
  const config = types[type];
  const Icon = config.icon;
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg",
        config.tone,
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

/** Keeps an empty action slot so the icons of every row stay in the same columns. */
export function ActionSlot() {
  return <span aria-hidden className="hidden size-9 shrink-0 xl:block" />;
}

/** A table on wide workspaces; labeled rows on narrow workspaces, without hiding actions. */
export function MaterialTable({
  materials,
  actions,
  metadata,
}: {
  materials: Material[];
  actions: (material: Material) => ReactNode;
  metadata?: (material: Material) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-line bg-surface">
      <table className="block w-full text-left text-sm text-ink xl:table xl:table-fixed">
        <thead className="hidden border-b border-line bg-surface-muted text-xs text-ink-muted xl:table-header-group">
          <tr>
            <th className="px-4 py-3 font-medium">{t("materials:document")}</th>
            <th className="w-20 px-2 py-3 font-medium">
              {t("materials:format")}
            </th>
            <th className="w-32 px-2 py-3 font-medium">
              {t("materials:skill")}
            </th>
            <th className="w-28 px-2 py-3 font-medium">
              {t("materials:level")}
            </th>
            <th className="w-28 px-2 py-3 font-medium">
              {t("materials:uploaded")}
            </th>
            <th className="w-60 px-4 py-3 text-right font-medium">
              {t("materials:actions")}
            </th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-line xl:table-row-group">
          {materials.map((material) => (
            <tr
              key={material.id}
              className="grid grid-cols-2 gap-x-3 gap-y-3 p-4 xl:table-row xl:p-0"
            >
              <td className="col-span-2 min-w-0 xl:px-4 xl:py-4">
                <div className="flex min-w-0 items-start gap-3">
                  <MaterialTypeIcon type={material.fileType} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold [overflow-wrap:anywhere]">
                      {material.title}
                    </p>
                    {material.isArchived && (
                      <span className="mt-1 inline-block rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">
                        {t("materials:archived")}
                      </span>
                    )}
                    {metadata && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {metadata(material)}
                      </div>
                    )}
                    {material.description && (
                      <p className="mt-1 break-words text-pretty text-xs leading-5 text-ink-muted [overflow-wrap:anywhere]">
                        {material.description}
                      </p>
                    )}
                  </div>
                </div>
              </td>
              <td className="min-w-0 xl:px-2 xl:py-4">
                <span className="mb-1 block text-xs text-ink-muted xl:hidden">
                  {t("materials:format")}
                </span>
                <MaterialTypeBadge type={material.fileType} />
              </td>
              <td className="min-w-0 break-words xl:px-2 xl:py-4">
                <span className="mb-1 block text-xs text-ink-muted xl:hidden">
                  {t("materials:skill")}
                </span>
                {material.skillAreaName || t("materials:general")}
              </td>
              <td className="min-w-0 break-words xl:px-2 xl:py-4">
                <span className="mb-1 block text-xs text-ink-muted xl:hidden">
                  {t("materials:level")}
                </span>
                {t(`materials:level${material.level || "All"}`)}
              </td>
              <td className="min-w-0 text-xs tabular-nums text-ink-muted xl:px-2 xl:py-4">
                <span className="mb-1 block xl:hidden">
                  {t("materials:uploaded")}
                </span>
                {material.createdAt ? formatDate(material.createdAt) : "—"}
              </td>
              <td className="col-span-2 xl:px-4 xl:py-4">
                <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                  {actions(material)}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
