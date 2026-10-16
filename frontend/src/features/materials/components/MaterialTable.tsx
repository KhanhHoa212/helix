import type { ReactNode } from "react";
import { ExternalLink, FileText, Video } from "lucide-react";
import type { FileType, Material } from "@/features/materials/types";
import { cn } from "@/shared/utils/cn";

const types = {
  Pdf: { label: "PDF", tone: "bg-blue-50 text-blue-700", icon: FileText },
  Docx: { label: "Word", tone: "bg-indigo-50 text-indigo-700", icon: FileText },
  Video: { label: "Video", tone: "bg-purple-50 text-purple-700", icon: Video },
  Link: { label: "Link", tone: "bg-teal-50 text-teal-700", icon: ExternalLink },
} satisfies Record<
  FileType,
  { label: string; tone: string; icon: typeof FileText }
>;

export function MaterialTypeBadge({ type }: { type: FileType }) {
  const config = types[type];
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        config.tone,
      )}
    >
      {config.label}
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

/** A table on wide workspaces; labeled rows on narrow workspaces, without hiding actions. */
export function MaterialTable({
  materials,
  actions,
}: {
  materials: Material[];
  actions: (material: Material) => ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface">
      <table className="block w-full text-left text-sm text-ink xl:table xl:table-fixed">
        <thead className="hidden border-b border-line bg-surface-muted text-xs text-ink-muted xl:table-header-group">
          <tr>
            <th className="px-4 py-3 font-medium">Document / File</th>
            <th className="w-20 px-2 py-3 font-medium">Format</th>
            <th className="w-24 px-2 py-3 font-medium">Skill area</th>
            <th className="w-24 px-2 py-3 font-medium">Level</th>
            <th className="w-28 px-2 py-3 font-medium">Uploaded</th>
            <th className="w-60 px-4 py-3 text-right font-medium">Actions</th>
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
                  Format
                </span>
                <MaterialTypeBadge type={material.fileType} />
              </td>
              <td className="min-w-0 break-words xl:px-2 xl:py-4">
                <span className="mb-1 block text-xs text-ink-muted xl:hidden">
                  Skill area
                </span>
                {material.skillAreaName || "General"}
              </td>
              <td className="min-w-0 break-words xl:px-2 xl:py-4">
                <span className="mb-1 block text-xs text-ink-muted xl:hidden">
                  Level
                </span>
                {material.level || "All"}
              </td>
              <td className="min-w-0 text-xs tabular-nums text-ink-muted xl:px-2 xl:py-4">
                <span className="mb-1 block xl:hidden">Uploaded</span>
                {material.createdAt
                  ? new Date(material.createdAt).toLocaleDateString()
                  : "—"}
              </td>
              <td className="col-span-2 xl:px-4 xl:py-4">
                <div className="flex items-center gap-2 xl:justify-end">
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
