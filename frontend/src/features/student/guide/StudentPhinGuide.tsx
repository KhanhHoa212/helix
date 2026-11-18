import { ChevronDown, Lightbulb, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { readGuideSeen, saveGuideSeen } from "@/shared/i18n/preferences";
import { cn } from "@/shared/utils/cn";
import { toPagePx } from "@/shared/utils/zoom";

export interface PhinGuideStep {
  /** CSS selector of the element Phin points at; the step still shows if it is missing. */
  target?: string;
  title: string;
  body: string;
}

/**
 * Phin, the learner's guide on every redesigned student page. A short line that follows
 * what is happening on the page, an optional tip, and a one-time walkthrough the first
 * time a learner opens the page (remembered per page on this device).
 */
export function StudentPhinGuide({
  guideKey,
  line,
  mood = "happy",
  tip,
  steps = [],
  action,
}: {
  /** Stable page id, e.g. "class-session"; used to remember the walkthrough. */
  guideKey: string;
  line: string;
  mood?: PhinMood;
  tip?: string;
  steps?: PhinGuideStep[];
  action?: { label: string; icon?: ReactNode; onClick: () => void };
}) {
  const { t } = useTranslation("studentGuide");
  const [step, setStep] = useState<number | null>(null);
  const [open, setOpen] = useState(true);
  const [showTip, setShowTip] = useState(false);
  const [spot, setSpot] = useState<{ target: string; rect: DOMRect } | null>(
    null,
  );

  // Start the walkthrough once per page, after the page has settled.
  useEffect(() => {
    if (!steps.length || readGuideSeen(guideKey)) return;
    const timer = window.setTimeout(() => setStep(0), 900);
    return () => window.clearTimeout(timer);
  }, [guideKey, steps.length]);

  const current = step !== null ? steps[step] : undefined;
  const finish = useCallback(() => {
    saveGuideSeen(guideKey);
    setStep(null);
  }, [guideKey]);

  // Keep the spotlight on the target while the page scrolls or resizes.
  useLayoutEffect(() => {
    const target = current?.target;
    const element = target
      ? document.querySelector<HTMLElement>(target)
      : null;
    if (!target || !element) return;
    element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const measure = () =>
      setSpot({ target, rect: element.getBoundingClientRect() });
    const frame = window.requestAnimationFrame(measure);
    const timer = window.setInterval(measure, 250);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [current]);

  useEffect(() => {
    if (step === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, finish]);

  const rect =
    spot && current?.target === spot.target ? spot.rect : null;
  const walkthrough =
    current &&
    createPortal(
      <div
        className="fixed inset-0 z-[80]"
        role="dialog"
        aria-modal="true"
        aria-label={t("walkthroughLabel")}
      >
        <button
          type="button"
          aria-label={t("skip")}
          onClick={finish}
          className="absolute inset-0 cursor-default bg-slate-950/35"
        />
        {rect && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute rounded-2xl ring-4 ring-white shadow-[0_0_0_9999px_rgb(15_23_42/0.35)] transition-all duration-300"
            style={{
              left: toPagePx(rect.left - 6),
              top: toPagePx(rect.top - 6),
              width: toPagePx(rect.width + 12),
              height: toPagePx(rect.height + 12),
            }}
          />
        )}
        <div className="pointer-events-none absolute bottom-6 right-6 flex max-w-[22rem] items-end gap-2 max-sm:left-4 max-sm:right-4">
          <div className="pointer-events-auto rounded-2xl border border-line bg-white p-4 shadow-xl">
            <p className="text-xs font-semibold text-brand-700">
              {t("stepOf", { step: (step ?? 0) + 1, total: steps.length })}
            </p>
            <p className="mt-1 font-bold text-ink">{current.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              {current.body}
            </p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={finish}
                className="text-xs font-semibold text-ink-subtle hover:text-ink"
              >
                {t("skip")}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() =>
                  step !== null && step + 1 < steps.length
                    ? setStep(step + 1)
                    : finish()
                }
                className="inline-flex min-h-8 items-center rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700"
              >
                {step !== null && step + 1 < steps.length
                  ? t("next")
                  : t("done")}
              </button>
            </div>
          </div>
          <div className="pointer-events-auto shrink-0">
            <DolphinMascot size={64} mood="excited" />
          </div>
        </div>
      </div>,
      document.body,
    );

  return (
    <>
      {walkthrough}
      <aside
        aria-label={t("label")}
        className="fixed bottom-20 right-4 z-[55] flex max-w-[20rem] items-end gap-2 lg:bottom-6 lg:right-6"
      >
        {open ? (
          <div className="relative rounded-2xl border border-line bg-white p-3 text-sm shadow-[0_10px_30px_rgb(8_46_79/0.12)] max-sm:hidden">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-brand-700">
                {t("label")}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("hide")}
                className="-mr-1 -mt-1 grid h-6 w-6 place-items-center rounded-md text-ink-subtle hover:bg-slate-100"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 leading-relaxed text-ink" aria-live="polite">
              {showTip && tip ? tip : line}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {action && (
                <button
                  type="button"
                  onClick={action.onClick}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  {action.icon}
                  {action.label}
                </button>
              )}
              {tip && (
                <button
                  type="button"
                  onClick={() => setShowTip((value) => !value)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-800 hover:bg-brand-50"
                >
                  <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                  {showTip ? t("backToNote") : t("tip")}
                </button>
              )}
              {steps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-semibold text-ink-muted hover:bg-slate-100"
                >
                  {t("replay")}
                </button>
              )}
            </div>
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? t("hide") : t("show")}
          className={cn(
            "relative shrink-0 rounded-full transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
            open && "max-sm:hidden",
          )}
        >
          <DolphinMascot size={58} mood={mood} />
          {!open && (
            <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-[var(--orange-600)] ring-2 ring-white" />
          )}
        </button>
        {/* Phones: a small pill that opens the note in a sheet-like card. */}
        {open && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="hidden items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-xs font-semibold text-brand-800 shadow-lg max-sm:flex"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-50">
              <DolphinMascot size={28} mood={mood} />
            </span>
            {t("hasNote")}
            <span className="h-2 w-2 rounded-full bg-[var(--orange-600)]" />
          </button>
        )}
      </aside>
      {/* Phones: the note opens above the pill when Phin is tapped. */}
      {!open && (
        <div className="fixed inset-x-3 bottom-[8.5rem] z-[55] hidden rounded-2xl border border-line bg-white p-3 text-sm shadow-xl max-sm:block">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-brand-700">{t("label")}</p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={t("hide")}
              className="grid h-6 w-6 place-items-center rounded-md text-ink-subtle"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 leading-relaxed text-ink">{line}</p>
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white"
            >
              {action.icon}
              {action.label}
            </button>
          )}
        </div>
      )}
    </>
  );
}
