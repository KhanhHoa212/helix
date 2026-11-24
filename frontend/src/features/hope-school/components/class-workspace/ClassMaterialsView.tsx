import { FolderOpen } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatDate } from "@/shared/utils/date";
import type { HopeClassMaterial } from "../../types";
import { MaterialRow } from "./SessionMaterialsPanel";
import ViewShell from "./ViewShell";

interface Group {
  key: string;
  title: string;
  items: HopeClassMaterial[];
}

/** Whole-class materials first, then one group per lesson in lesson order. */
function groupMaterials(materials: HopeClassMaterial[]): Group[] {
  const shared = materials.filter((m) => m.sessionId === null);
  const byLesson = new Map<number, HopeClassMaterial[]>();
  for (const m of materials) {
    if (m.sessionId === null) continue;
    byLesson.set(m.sessionId, [...(byLesson.get(m.sessionId) ?? []), m]);
  }
  const lessons = [...byLesson.entries()]
    .map(([sessionId, items]) => ({ sessionId, items, first: items[0] }))
    .sort(
      (a, b) =>
        (a.first.sessionDate ?? "").localeCompare(b.first.sessionDate ?? "") ||
        (a.first.sessionNumber ?? 0) - (b.first.sessionNumber ?? 0),
    );
  return [
    ...(shared.length > 0
      ? [
          {
            key: "class",
            title: tr("hopeRep:wholeClassGroup"),
            items: shared,
          },
        ]
      : []),
    ...lessons.map(({ sessionId, items, first }) => ({
      key: `session-${sessionId}`,
      title: first.sessionNumber
        ? tr("hopeRep:lessonGroupTitle", {
            number: first.sessionNumber,
            date: first.sessionDate ? formatDate(first.sessionDate) : "—",
          })
        : tr("hopeRep:classMaterials"),
      items,
    })),
  ];
}

/** Class-wide materials, read-only: preview and download through the short-lived access URL. */
export default function ClassMaterialsView({
  classId,
  materials,
}: {
  classId: number;
  materials: HopeClassMaterial[];
}) {
  return (
    <ViewShell
      meta={tr("hopeRep:materialsCount", { count: materials.length })}
      title={tr("hopeRep:classMaterials")}
      description={tr("hopeRep:classMaterialsIntro")}
    >
      {materials.length === 0 ? (
        <div className="my-2 rounded-xl border border-line bg-surface p-4 text-center sm:p-6">
          <FolderOpen className="mx-auto mb-2 size-10 text-slate-300" />
          <div className="text-base font-semibold text-ink">
            {tr("hopeRep:noClassMaterials")}
          </div>
          <p className="mx-auto mt-1 max-w-sm text-xs text-ink-muted">
            {tr("hopeRep:noClassMaterialsHelp")}
          </p>
        </div>
      ) : (
        groupMaterials(materials).map((group) => (
          <section key={group.key}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              {group.title}
            </h3>
            <ul className="divide-y divide-line rounded-xl border border-line bg-white">
              {group.items.map((m) => (
                <MaterialRow
                  key={m.materialId}
                  classId={classId}
                  material={m}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </ViewShell>
  );
}
