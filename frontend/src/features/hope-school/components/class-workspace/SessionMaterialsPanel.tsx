import { useState } from "react";
import { Download, Eye, FileText, FolderOpen, Link2 } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatDate } from "@/shared/utils/date";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { hopeSchoolApi } from "../../api/hopeSchoolApi";
import type { HopeMaterial } from "../../types";

function formatSize(bytes: number | null) {
  if (bytes === null || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MaterialRow({
  classId,
  material,
}: {
  classId: number;
  material: HopeMaterial;
}) {
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);
  const isLink = material.fileType === "Link";

  async function open(download: boolean) {
    // Open the tab during the click so pop-up blockers allow it, then point it at the
    // short-lived URL once the server returns it.
    const tab = download ? null : window.open("", "_blank");
    setBusy(download ? "download" : "preview");
    try {
      const url = await hopeSchoolApi.getClassMaterialUrl(
        classId,
        material.materialId,
        download,
      );
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else if (download) window.location.assign(url);
      else toast.error(tr("hopeRep:popupBlocked"));
    } catch (cause) {
      tab?.close();
      toast.error(getErrorMessage(normalizeApiError(cause)));
    } finally {
      setBusy(null);
    }
  }

  const size = formatSize(material.fileSize);
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          {isLink ? <Link2 size={16} /> : <FileText size={16} />}
        </span>
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-ink">
            {material.title}
          </p>
          <p className="text-[11px] text-ink-subtle">
            {[
              material.fileType.toUpperCase(),
              size,
              tr("hopeRep:uploadedOn", {
                date: formatDate(material.uploadedAt),
              }),
              material.isPostSession ? tr("hopeRep:postSession") : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2 pl-12 sm:pl-0">
        <button
          type="button"
          onClick={() => void open(false)}
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700 disabled:opacity-50"
        >
          <Eye size={14} />
          {isLink ? tr("hopeRep:openLink") : tr("hopeRep:preview")}
        </button>
        {!isLink ? (
          <button
            type="button"
            onClick={() => void open(true)}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700 disabled:opacity-50"
          >
            <Download size={14} />
            {tr("hopeRep:download")}
          </button>
        ) : null}
      </div>
    </li>
  );
}

/** Lesson materials, then materials shared by the whole class. Preview and download only. */
export default function SessionMaterialsPanel({
  classId,
  materials,
}: {
  classId: number;
  materials: HopeMaterial[];
}) {
  const lesson = materials.filter((m) => m.scope === "Session");
  const shared = materials.filter((m) => m.scope === "Class");

  if (materials.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-ink-subtle">
        <FolderOpen size={22} />
        {tr("hopeRep:noMaterials")}
      </div>
    );

  return (
    <div className="space-y-4">
      {[
        { key: "lesson", title: tr("hopeRep:lessonMaterials"), items: lesson },
        { key: "class", title: tr("hopeRep:classMaterials"), items: shared },
      ].map((group) =>
        group.items.length > 0 ? (
          <section key={group.key}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              {group.title}
            </h3>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {group.items.map((m) => (
                <MaterialRow
                  key={m.materialId}
                  classId={classId}
                  material={m}
                />
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </div>
  );
}
