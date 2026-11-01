import { useTranslation } from "@/shared/i18n";
import { formatPercentageValue } from "@/shared/i18n/formatting";
import { Button } from "@/components/ui";
export function WidgetState({
  loading,
  error,
  retry,
  empty,
}: {
  loading?: boolean;
  error?: boolean;
  retry?: () => void;
  empty?: string;
}) {
  const { t } = useTranslation();

  if (loading)
    return (
      <div
        role="status"
        aria-label={t("monitoring:loadingLive")}
        className="space-y-3 py-2"
      >
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-12 rounded-xl bg-brand-50 motion-safe:animate-pulse"
          />
        ))}
      </div>
    );
  if (error)
    return (
      <div
        role="alert"
        className="rounded-xl bg-[var(--red-100)] p-4 text-sm text-[var(--red-700)]"
      >
        <p>{t("monitoring:liveFailed")}</p>
        <Button variant="ghost" size="sm" onClick={retry} className="mt-2">
          {t("monitoring:retryLive")}
        </Button>
      </div>
    );
  return (
    <div className="grid min-h-28 place-content-center rounded-xl border border-dashed border-line bg-surface-muted px-5 text-center text-sm text-ink-muted">
      {empty}
    </div>
  );
}
export function Percent({ value }: { value: number | null }) {
  const { t } = useTranslation();

  return (
    <>
      {value === null
        ? t("monitoring:notEnough")
        : formatPercentageValue(value, 2)}
    </>
  );
}
