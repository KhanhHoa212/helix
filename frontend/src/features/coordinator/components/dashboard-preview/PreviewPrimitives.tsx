import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { formatUiMessage, type UiMessage } from "@/shared/i18n/message";
import type { ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui";
export function SourceTag({
  live = false,
  demo = false,
}: {
  live?: boolean;
  demo?: boolean;
}) {
  const { t } = useTranslation();

  const tone = demo
    ? "bg-[#efeafd] text-[#5b3fc4]"
    : live
      ? "bg-[var(--green-100)] text-[var(--green-700)]"
      : "bg-brand-50 text-brand-800";
  const dot = demo
    ? "bg-[#7c5ce0]"
    : live
      ? "bg-[var(--green-700)]"
      : "bg-brand-600";
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-semibold ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {demo
        ? t("monitoring:demoTag")
        : live
          ? t("monitoring:liveTag")
          : t("monitoring:sampleTag")}
    </span>
  );
}
export function PreviewPanel({
  title,
  description,
  live = false,
  demo = false,
  action,
  children,
  className = "",
}: {
  title: string;
  description: string;
  live?: boolean;
  demo?: boolean;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-[20px] border border-line/70 bg-white p-5 shadow-[0_3px_18px_rgb(6,43,74,0.025)] ${className}`}
      aria-label={title}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-bold tracking-tight text-brand-950">
              {title}
            </h3>
            <SourceTag live={live} demo={demo} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
            {description}
          </p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function SectionTitle({
  id,
  label,
  detail,
}: {
  id: string;
  label: string;
  detail: string;
}) {
  return (
    <div id={id} className="flex scroll-mt-24 items-baseline gap-3 pt-3">
      <h2 className="text-lg font-bold tracking-tight text-brand-950">
        {label}
      </h2>
      <span className="text-xs text-ink-subtle">{detail}</span>
    </div>
  );
}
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
export type EvidenceText = string | number | UiMessage;
const evidenceText = (value: EvidenceText | undefined) =>
  typeof value === "object"
    ? formatUiMessage(value)
    : typeof value === "number"
      ? formatNumber(value)
      : value;
export interface PreviewEvidence {
  live?: boolean;
  demo?: boolean;
  title: EvidenceText;
  description: EvidenceText;
  facts: Array<{
    label: EvidenceText;
    value: EvidenceText;
  }>;
  note: EvidenceText;
}
export type InspectSample = (
  evidence: PreviewEvidence,
  trigger: HTMLElement,
) => void;
export function EvidencePanel({
  evidence,
  trigger,
  onClose,
}: {
  evidence: PreviewEvidence | null;
  trigger: HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog.Root
      open={Boolean(evidence)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[9998] bg-[rgba(6,43,74,0.18)]" />
        <Dialog.Popup
          finalFocus={() => trigger}
          className="fixed bottom-0 right-0 top-0 z-[9999] w-[520px] max-w-full overflow-y-auto border-l border-line bg-white p-7 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <SourceTag live={evidence?.live} demo={evidence?.demo} />
              <Dialog.Title className="mt-4 text-xl font-bold text-brand-950">
                {evidenceText(evidence?.title)}
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-sm leading-relaxed text-ink-muted">
                {evidenceText(evidence?.description)}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label={t("monitoring:closeEvidence")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          <dl className="my-7 divide-y divide-line">
            {evidence?.facts.map((fact) => (
              <div
                key={String(evidenceText(fact.label))}
                className="flex flex-wrap justify-between gap-3 py-4 text-sm break-words"
              >
                <dt className="text-ink-muted">{evidenceText(fact.label)}</dt>
                <dd className="min-w-0 max-w-full text-left sm:max-w-[280px] sm:text-right font-semibold text-brand-950">
                  {evidenceText(fact.value)}
                </dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl bg-brand-50 p-4 text-sm leading-relaxed text-brand-900">
            {evidenceText(evidence?.note)}
          </div>
          <p className="mt-5 text-xs leading-relaxed text-ink-subtle">
            {evidence?.live
              ? t("monitoring:liveEvidenceLimit")
              : t("monitoring:sampleEvidenceLimit")}
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Percent({ value }: { value: number | null }) {
  const { t } = useTranslation();

  return (
    <>
      {value === null
        ? t("monitoring:notEnough")
        : formatPercentageValue(value)}
    </>
  );
}
