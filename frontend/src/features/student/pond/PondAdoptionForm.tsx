import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { PondDolphin } from "./PondArt";
import { DEFAULT_EQUIPMENT, SPECIES, speciesProfile } from "./pondCatalog";
import type { PondDolphin as Dolphin } from "./pondTypes";
import { PondFeedingGuide } from "./PondFeedingGuide";
import { PondActionError, type PondController } from "./usePond";

export function PondAdoptionForm({
  pond,
  changing,
  onClose,
  onBusy,
}: {
  pond: PondController;
  changing?: Dolphin;
  onClose?: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { t } = useTranslation("pond");
  const [species, setSpecies] = useState<string>(
    SPECIES.find((s) => s !== changing?.species) ?? SPECIES[0],
  );
  const [name, setName] = useState(changing?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const trimmed = name.trim();
  const requestId = useRef<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return setError(t("nameRequired"));
    if (saving || stale) return;
    setSaving(true);
    onBusy?.(true);
    setError(null);
    try {
      if (changing) {
        if (!changing.updatedAt) throw new PondActionError("changed");
        requestId.current ??= crypto.randomUUID();
        await pond.change(
          requestId.current,
          species,
          trimmed,
          changing.updatedAt,
        );
        toast.success(t("change.done"));
        onClose?.();
      } else await pond.adopt(species, trimmed);
      window.requestAnimationFrame(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
    } catch (e) {
      // Another tab, or a lost successful response, may already have adopted.
      if (
        !changing &&
        e instanceof PondActionError &&
        e.reason === "alreadyAdopted"
      )
        pond.retry();
      setStale(e instanceof PondActionError && e.reason === "changed");
      setNeedsRefresh(Boolean(changing));
      setError(
        changing && (!(e instanceof PondActionError) || e.reason === "generic")
          ? t("change.recover")
          : t(`errors.${e instanceof PondActionError ? e.reason : "generic"}`),
      );
    } finally {
      setSaving(false);
      onBusy?.(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      data-pond-adoption
      className={cn(
        "min-w-0 space-y-3",
        !changing && "rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5",
      )}
    >
      <section className="min-w-0">
        {!changing && (
          <h2 className="text-lg font-semibold text-slate-900">
            {t("adoptTitle")}
          </h2>
        )}
        <p className="mt-1 text-sm leading-5 text-slate-600">
          {t(changing ? "change.body" : "adoptBody")}
        </p>
        {!changing && (pond.state?.pendingLoginCoins ?? 0) > 0 && (
          <p className="mt-2 text-sm font-medium text-blue-700" role="status">
            {t("pendingLoginCoins", { coins: pond.state?.pendingLoginCoins })}
          </p>
        )}
        <div
          role="radiogroup"
          aria-label={t("adoptTitle")}
          className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {SPECIES.map((s) => {
            const on = species === s;
            return (
              <label
                key={s}
                className={cn(
                  "relative flex min-w-0 cursor-pointer flex-col items-center rounded-xl border p-3 text-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-500",
                  changing?.species === s
                    ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-50"
                    : on
                      ? "border-blue-500 bg-blue-50"
                      : "border-transparent bg-slate-50 hover:border-slate-300",
                )}
              >
                <input
                  type="radio"
                  name="dolphin-species"
                  value={s}
                  checked={on}
                  onChange={() => {
                    requestId.current = null;
                    setSpecies(s);
                  }}
                  disabled={saving || changing?.species === s}
                  className="sr-only"
                />
                <div className="grid h-16 w-full place-items-center">
                  <PondDolphin
                    species={s}
                    equipment={DEFAULT_EQUIPMENT}
                    stage="juvenile"
                    width={112}
                    swim={on}
                    className="h-auto max-w-full"
                  />
                </div>
                <span className="mt-1 text-sm font-semibold leading-5 text-slate-800">
                  {t(`species.${s}.name`)}
                </span>
                <span className="mt-0.5 text-xs font-medium leading-4 text-sky-700">
                  {changing?.species === s
                    ? t("change.current")
                    : t(`feeding.styles.${speciesProfile(s).growthStyle}.name`)}
                </span>
                <span className="mt-1 hidden text-xs leading-4 text-slate-500 sm:block">
                  {t(`species.${s}.fact`)}
                </span>
              </label>
            );
          })}
        </div>
      </section>
      <section className="border-t border-slate-100 pt-3">
        <PondFeedingGuide species={species} />
        <p className="mt-1 text-xs leading-4 text-slate-500 sm:hidden">
          {t(`species.${species}.fact`, { defaultValue: species })}
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block min-w-0 flex-1 sm:max-w-md">
            <span className="text-xs font-medium text-slate-700">
              {t("nameLabel")}
            </span>
            <input
              value={name}
              onChange={(e) => {
                requestId.current = null;
                setName(e.target.value.slice(0, 20));
              }}
              disabled={saving}
              maxLength={20}
              placeholder={t("namePlaceholder")}
              className="mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 md:h-10 md:text-sm"
            />
          </label>
          {changing ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => {
                  onClose?.();
                }}
              >
                {t(needsRefresh ? "change.reload" : "change.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={saving || stale || species === changing.species}
                isLoading={saving}
                className="h-11 md:h-10"
              >
                {t("change.confirm")}
              </Button>
            </div>
          ) : (
            <Button
              type="submit"
              disabled={saving}
              isLoading={saving}
              className="h-11 md:h-10"
            >
              {saving ? t("adopting") : t("adopt")}
            </Button>
          )}
        </div>
        {error && (
          <p className="mt-2 text-sm font-medium text-red-600" role="alert">
            {error}
          </p>
        )}
      </section>
    </form>
  );
}
