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
  return (
    <div className="divide-y divide-line">
      {resource.data?.length ? (
        resource.data.map(({ slot, items }) => (
          <section key={slot.id} className="p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-ink">
              {t("sessionShort", {
                number: slot.classSessionNumber ?? slots.indexOf(slot) + 1,
              })}{" "}
              · {formatDate(slot.sessionDate)} · {slot.startTime.slice(0, 5)}–
              {slot.endTime.slice(0, 5)}
            </h3>
            <ul className="mt-3 divide-y divide-line">
              {items.map((item) => (
                <li
                  key={item.material.id}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(slot, item.material.id)}
                    className="min-w-0 flex-1 break-words text-left text-sm font-medium text-brand-800 hover:underline"
                  >
                    {item.material.title}
                  </button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpen(slot, item.material.id)}
                  >
                    {t("openMaterialSlot")}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="p-5 text-sm text-ink-muted">{t("noClassMaterials")}</p>
      )}
    </div>
  );
}
