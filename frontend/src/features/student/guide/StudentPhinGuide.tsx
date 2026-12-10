import { Lightbulb, Maximize2, MessageSquare, X } from "lucide-react";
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
import { ClassQaPanel } from "@/features/class-messages/components/ClassQaPanel";
import { useTranslation } from "@/shared/i18n";
import { saveGuideSeen } from "@/shared/i18n/preferences";
import { cn } from "@/shared/utils/cn";
import { toPagePx } from "@/shared/utils/zoom";

export interface PhinGuideStep {
  /** CSS selector of the element Phin points at; the step still shows if it is missing. */
  target?: string;
  title: string;
  body: string;
}

export interface PhinChatConfig {
  classId: number;
  partnerName?: string;
  classNameLabel?: string;
  unreadCount?: number;
  onExpandFull?: () => void;
}

/**
 * Phin, the learner's floating dolphin dock. Hosts the live Messenger Q&A chat
 * with the class mentor alongside Phin's contextual lesson notes and quick tour.
 */
export function StudentPhinGuide({
  guideKey,
  line,
  mood = "happy",
  tip,
  steps = [],
  action,
  chat,
}: {
  /** Stable page id, e.g. "class-session"; used to remember the walkthrough. */
  guideKey: string;
  line: string;
  mood?: PhinMood;
  tip?: string;
  steps?: PhinGuideStep[];
  action?: { label: string; icon?: ReactNode; onClick: () => void };
  /** When provided, embeds the live Messenger Q&A chat inside the Dolphin dock. */
  chat?: PhinChatConfig;
}) {
  const { t } = useTranslation("studentGuide");
  const { t: tq } = useTranslation("classQa");
  const [step, setStep] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [dockTab, setDockTab] = useState<"chat" | "guide">(
    chat ? "chat" : "guide",
  );
  const [showTip, setShowTip] = useState(false);
  const [spot, setSpot] = useState<{ target: string; rect: DOMRect } | null>(
    null,
  );

  const activeDockTab = chat ? dockTab : "guide";
  const current = step !== null ? steps[step] : undefined;
  const finish = useCallback(() => {
    saveGuideSeen(guideKey);
    setStep(null);
  }, [guideKey]);

  // Keep the spotlight on the target while the page scrolls or resizes.
  useLayoutEffect(() => {
    const target = current?.target;
    const element = target ? document.querySelector<HTMLElement>(target) : null;
    if (!target || !element) return;
    const initialRect = element.getBoundingClientRect();
    if (initialRect.top < 72 || initialRect.bottom > window.innerHeight - 120) {
      element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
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

  const rect = spot && current?.target === spot.target ? spot.rect : null;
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
        <div className="pointer-events-none absolute bottom-24 right-4 flex max-w-[22rem] items-end gap-2 max-sm:left-4 sm:bottom-6 sm:right-6">
          <div className="pointer-events-auto rounded-2xl border border-line bg-surface p-4 shadow-xl">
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

  const unreadCount = chat?.unreadCount ?? 0;

  return (
    <>
      {walkthrough}
      <aside
        aria-label={chat ? tq("dolphinChatTab") : t("label")}
        className="fixed bottom-20 right-4 z-[55] flex flex-col items-end gap-2.5 lg:bottom-5 lg:right-5"
      >
        {open && chat ? (
          /* Fixed-Height Messenger Floating Dolphin Chat Dock */
          <div
            role="dialog"
            aria-label={tq("dolphinChatTab")}
            className="flex h-[min(590px,calc(100dvh-116px))] w-[410px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
          >
            {/* Dock Top Bar: Dolphin + Tab Switcher (Ask Mentor | Phin Guide) + Expand + Close */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-50">
                  <DolphinMascot size={26} mood={mood} />
                </span>
                <div
                  role="tablist"
                  aria-label={tq("dolphinChatTab")}
                  className="inline-flex items-center gap-0.5 rounded-xl bg-surface-muted p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeDockTab === "chat"}
                    onClick={() => setDockTab("chat")}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors",
                      activeDockTab === "chat"
                        ? "bg-surface text-brand-700 shadow-2xs"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tq("dolphinChatTab")}</span>
                    {unreadCount > 0 && (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold tabular-nums text-white">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeDockTab === "guide"}
                    onClick={() => setDockTab("guide")}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors",
                      activeDockTab === "guide"
                        ? "bg-surface text-brand-700 shadow-2xs"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <span>{tq("dolphinGuideTab")}</span>
                  </button>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {chat.onExpandFull && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      chat.onExpandFull?.();
                    }}
                    title={tq("expandFullChat")}
                    aria-label={tq("expandFullChat")}
                    className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-brand-700"
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title={t("hide")}
                  aria-label={t("hide")}
                  className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Dock Body */}
            {activeDockTab === "chat" ? (
              <div className="min-h-0 flex-1 overflow-hidden">
                <ClassQaPanel
                  variant="dock"
                  role="student"
                  classId={chat.classId}
                  partnerName={chat.partnerName}
                  classNameLabel={chat.classNameLabel}
                />
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-between gap-4 overflow-y-auto p-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-muted/45 p-3.5">
                    <DolphinMascot size={46} mood={mood} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                        {t("label")}
                      </p>
                      <p
                        className="mt-1 text-sm leading-relaxed text-ink"
                        aria-live="polite"
                      >
                        {showTip && tip ? tip : line}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {action && (
                      <button
                        type="button"
                        onClick={action.onClick}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700"
                      >
                        {action.icon}
                        {action.label}
                      </button>
                    )}
                    {tip && (
                      <button
                        type="button"
                        onClick={() => setShowTip((value) => !value)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                      >
                        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                        {showTip ? t("backToNote") : t("tip")}
                      </button>
                    )}
                    {steps.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          setStep(0);
                        }}
                        className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink-muted hover:bg-surface-hover hover:text-ink"
                      >
                        {t("replay")}
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDockTab("chat")}
                  className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  <span>{tq("dolphinChatTab")}</span>
                </button>
              </div>
            )}
          </div>
        ) : open ? (
          /* Fallback compact guide popover when chat config is not provided */
          <div className="relative rounded-2xl border border-line bg-surface p-3 text-sm shadow-lg max-sm:w-[calc(100vw-2rem)]">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-brand-700">
                {t("label")}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("hide")}
                className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-ink-subtle hover:bg-surface-hover"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p
              className="mt-1 text-xs leading-relaxed text-ink"
              aria-live="polite"
            >
              {showTip && tip ? tip : line}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {action && (
                <button
                  type="button"
                  onClick={action.onClick}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  {action.icon}
                  {action.label}
                </button>
              )}
              {tip && (
                <button
                  type="button"
                  onClick={() => setShowTip((value) => !value)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                >
                  <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                  {showTip ? t("backToNote") : t("tip")}
                </button>
              )}
              {steps.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setStep(0);
                  }}
                  className="inline-flex min-h-8 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-ink-muted hover:bg-surface-hover"
                >
                  {t("replay")}
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* Floating Dolphin Launcher Button */}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label={
            open ? t("hide") : chat ? tq("dolphinChatTab") : t("show")
          }
          title={chat ? tq("dolphinChatTab") : t("show")}
          className={cn(
            "relative grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface shadow-lg transition-all hover:-translate-y-0.5 hover:border-brand-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
            open && "max-sm:hidden",
          )}
        >
          <DolphinMascot size={38} mood={mood} />
          {!open && unreadCount > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold tabular-nums text-white ring-2 ring-surface">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : !open && chat ? (
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full bg-cyan-600 text-white ring-2 ring-surface"
            >
              <MessageSquare className="h-2.5 w-2.5" />
            </span>
          ) : !open && action ? (
            <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-surface" />
          ) : null}
        </button>
      </aside>
    </>
  );
}
