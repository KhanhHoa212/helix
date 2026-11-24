import { useState } from "react";
import {
  ArrowUpRight,
  FileText,
  Headphones,
  Link2,
  Search,
  Video,
} from "lucide-react";
import { SelectControl } from "@/components/common/SelectControl";
import { Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import type { Session } from "@/features/sessions/types";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { SessionMaterial } from "@/features/materials/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";

/** Slot order is preserved. Limit concurrent reads to avoid exhausting the shared pool. */
export function ClassMaterialIndex({
  slots,
  onOpen,
}: {
  slots: Session[];
  onOpen: (slot: Session, materialId: number) => void;
}) {
  const { t } = useTranslation("classSpace");
  const [search, setSearch] = useState("");
  const [fileType, setFileType] = useState("all");
  const resource = useApiResource(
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
    [slots.map((s) => `${s.id}:${s.materialsCount ?? ""}`).join(",")],
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const groups = resource.data ?? [];
  const total = groups.reduce((count, group) => count + group.items.length, 0);
  const visible = groups
    .map(({ slot, items }) => ({
      slot,
      items: items.filter(
        ({ material }) =>
          (fileType === "all" || material.fileType === fileType) &&
          `${material.title} ${material.description ?? ""}`
            .toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase()),
      ),
    }))
    .filter((group) => group.items.length);
  const reset = () => {
    setSearch("");
    setFileType("all");
  };
  return (
    <div className="min-w-0 p-4 sm:p-5">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-ink-muted">
          {t("materialCount", { count: total, lessons: groups.length })}
        </p>
        <label className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-3 size-4 text-ink-muted"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t("searchClassMaterials")}
            placeholder={t("searchClassMaterials")}
            className="h-10 w-full rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/10"
          />
        </label>
        <SelectControl
          label={t("materialFormat")}
          value={fileType}
          onChange={setFileType}
          className="w-full sm:w-44"
          options={[
            { value: "all", label: t("allMaterialFormats") },
            ...Array.from(
              new Set(
                groups.flatMap((group) =>
                  group.items.map((item) => item.material.fileType),
                ),
              ),
            ).map((type) => ({
              value: type,
              label: type === "Link" ? t("materialLink") : type.toUpperCase(),
            })),
          ]}
        />
      </div>
      <div className="space-y-4">
        {visible.map(({ slot, items }) => (
          <section
            key={slot.id}
            className="overflow-hidden rounded-xl border border-line"
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface-muted/70 px-4 py-3">
              <h3 className="text-sm font-semibold text-ink">
                {t("sessionShort", {
                  number: slot.classSessionNumber ?? slots.indexOf(slot) + 1,
                })}
              </h3>
              <p className="text-xs tabular-nums text-ink-muted">
                {formatDate(slot.sessionDate)} · {slot.startTime.slice(0, 5)}–
                {slot.endTime.slice(0, 5)}
              </p>
              <span className="ml-auto rounded-md border border-line bg-surface px-2 py-0.5 text-xs tabular-nums text-ink-muted">
                {items.length}
              </span>
            </header>
            <ul className="divide-y divide-line">
              {items.map(({ material, isPostSession }) => {
                const Icon =
                  material.fileType === "Audio"
                    ? Headphones
                    : material.fileType === "Video"
                      ? Video
                      : material.fileType === "Link"
                        ? Link2
                        : FileText;
                return (
                  <li
                    key={material.id}
                    className="flex min-w-0 items-center gap-3 px-4 py-3 hover:bg-surface-muted/50"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <Icon size={19} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpen(slot, material.id)}
                        className="max-w-full break-words text-left text-sm font-semibold text-ink underline-offset-4 hover:text-brand-700 hover:underline focus-visible:outline-brand-600"
                      >
                        {material.title}
                      </button>
                      <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-ink-muted">
                        <span>
                          {material.fileType === "Link"
                            ? t("materialLink")
                            : material.fileType.toUpperCase()}
                        </span>
                        {material.fileSize != null && material.fileSize > 0 && (
                          <span>
                            ·{" "}
                            {material.fileSize >= 1048576
                              ? `${(material.fileSize / 1048576).toFixed(1)} MB`
                              : `${Math.max(1, Math.ceil(material.fileSize / 1024))} KB`}
                          </span>
                        )}
                        <span>
                          ·{" "}
                          {isPostSession
                            ? t("materialAfterLesson")
                            : t("materialBeforeLesson")}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="shrink-0"
                      onClick={() => onOpen(slot, material.id)}
                      aria-label={`${t("openMaterialSlot")}: ${material.title}`}
                    >
                      <span className="hidden sm:inline">
                        {t("openMaterialSlot")}
                      </span>
                      <ArrowUpRight size={15} aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!visible.length && (
          <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-8 text-center text-sm text-ink-muted">
            {total ? t("noMatchingMaterials") : t("noClassMaterials")}
            {(search || fileType !== "all") && (
              <button
                type="button"
                onClick={reset}
                className="ml-2 font-medium text-brand-700 underline underline-offset-4"
              >
                {t("clearFilters")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
