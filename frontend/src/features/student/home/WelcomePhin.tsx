import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  CalendarDays,
  Fish,
  Lightbulb,
  Video,
  X,
} from "lucide-react";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

export interface AgendaItem {
  key: string;
  kind: "lesson" | "task";
  time: string;
  label: string;
  onOpen: () => void;
}

/** How long the greeting stays open before it folds away; Phin himself stays. */
const GREETING_MS = 12_000;

/**
 * Phin lives in the bottom-right corner of the overview. He greets the learner
 * with today's schedule, then folds the bubble away and keeps swimming in
 * place. Tapping him opens the bubble again, with a study tip on request.
 */
export function WelcomePhin({
  name,
  mood,
  items,
  freeText,
  tips,
  action,
  onOpenTimetable,
  onOpenPond,
}: {
  name: string;
  mood: PhinMood;
  items: AgendaItem[];
  /** Shown when nothing is on today, usually pointing at the next lesson. */
  freeText: string;
  tips: string[];
  action?: { label: string; icon?: ReactNode; onClick: () => void };
  onOpenTimetable: () => void;
  onOpenPond?: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const [open, setOpen] = useState(true);
  const [greeted, setGreeted] = useState(false);
  const [tip, setTip] = useState(-1);
  const [hops, setHops] = useState(0);

  useEffect(() => {
    if (greeted) return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      setGreeted(true);
    }, GREETING_MS);
    return () => window.clearTimeout(timer);
  }, [greeted]);

  const toggle = () => {
    setGreeted(true);
    setHops((value) => value + 1);
    setOpen((value) => !value);
    setTip(-1);
  };

  return (
    <aside
      aria-label={t("welcomeLabel")}
      className="corner-phin pointer-events-none fixed bottom-[5.25rem] right-3 z-30 flex !w-auto max-w-[calc(100vw-1.5rem)] flex-col items-end justify-end gap-3 md:bottom-4 md:right-4 md:flex-row md:items-end md:gap-4"
    >
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .corner-phin .arrive{animation:corner-arrive 1s cubic-bezier(.25,1,.4,1) both}
          .corner-phin .bob{animation:corner-bob 3s ease-in-out infinite}
          .corner-phin .hop{animation:corner-hop .7s cubic-bezier(.3,.7,.3,1)}
          .corner-phin .ripple{animation:corner-ripple 2.8s ease-out infinite}
          .corner-phin .card{animation:corner-card .4s cubic-bezier(.2,1.2,.4,1) both}
        }
        @keyframes corner-arrive{0%{transform:translate(120%,20px);opacity:0}70%{transform:translate(-6%,-4px);opacity:1}100%{transform:none}}
        @keyframes corner-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-5px) rotate(2deg)}}
        @keyframes corner-hop{0%{transform:translateY(0)}35%{transform:translateY(-16px) rotate(-6deg)}70%{transform:translateY(3px)}100%{transform:translateY(0)}}
        @keyframes corner-ripple{0%{opacity:.7;transform:scale(.5)}100%{opacity:0;transform:scale(1.5)}}
        @keyframes corner-card{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}
      `}</style>

      {open && (
        <div
          className="card pointer-events-auto relative w-[min(21rem,calc(100vw-1.5rem))] rounded-[22px] border-2 border-[var(--blue-200)] bg-white p-4 text-ink shadow-[0_12px_32px_rgb(8,46,79,0.22)] md:mb-7"
          id="phin-speech"
          data-phin-speech
        >
          <span
            aria-hidden="true"
            data-phin-tail
            className="absolute -bottom-[9px] right-10 size-4 rotate-45 border-b-2 border-r-2 border-[var(--blue-200)] bg-white md:-right-[9px] md:bottom-10 md:top-auto md:border-b-0 md:border-t-2"
          />
          <p className="m-0 mb-3 pr-8 text-xs font-bold text-[var(--blue-700)]">
            {t("phinSpeaker")}
          </p>
          <button
            type="button"
            onClick={toggle}
            aria-label={t("welcomeClose")}
            className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-ink-subtle hover:bg-slate-200 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
          >
            <X size={14} aria-hidden="true" />
          </button>
          {tip >= 0 ? (
            <>
              <p className="m-0 text-xs font-semibold text-[var(--blue-700)]">
                {t("phinTipLabel")}
              </p>
              <p className="m-0 mt-1 text-[13px] leading-snug">
                {tips[tip % tips.length]}
              </p>
            </>
          ) : (
            <>
              <p className="m-0 text-base font-bold">
                {t("welcomeHello", { name })}
              </p>
              <p className="m-0 mt-0.5 text-xs font-medium text-[var(--blue-700)]">
                {t("welcomeToday")}
              </p>
              {items.length ? (
                <ul className="m-0 mt-2.5 grid min-w-0 grid-cols-1 list-none gap-1.5 p-0">
                  {items.slice(0, 3).map((item) => (
                    <li key={item.key} className="min-w-0">
                      <button
                        type="button"
                        onClick={item.onOpen}
                        title={item.label}
                        className="flex w-full min-w-0 max-w-full items-center gap-2.5 rounded-xl bg-[var(--blue-50)]/70 px-2.5 py-2 text-left hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
                      >
                        <span
                          className={cn(
                            "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                            item.kind === "lesson"
                              ? "bg-[var(--blue-500)] text-white"
                              : "bg-[var(--orange-100)] text-[var(--orange-700)]",
                          )}
                        >
                          {item.kind === "lesson" ? (
                            <Video size={14} aria-hidden="true" />
                          ) : (
                            <BookOpen size={14} aria-hidden="true" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold tabular-nums text-[var(--blue-800)]">
                            {item.time}
                          </span>
                          <span className="block truncate text-[13px]">
                            {item.label}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 mt-2 text-[13px] leading-snug text-ink-muted">
                  {freeText}
                </p>
              )}
            </>
          )}
          <div className="mt-3 grid justify-items-start gap-2">
            {action && tip < 0 && (
              <button
                type="button"
                onClick={action.onClick}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--blue-700)] px-3 text-xs font-semibold text-white hover:bg-[var(--blue-800)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-700)]"
              >
                {action.icon}
                <span className="max-w-[10rem] truncate">{action.label}</span>
              </button>
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!tips.length}
                onClick={() => {
                  setGreeted(true);
                  setTip((value) => value + 1);
                }}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--blue-50)] px-2.5 text-xs font-semibold text-[var(--blue-800)] hover:bg-[var(--blue-100)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
              >
                <Lightbulb size={13} aria-hidden="true" />
                {tip >= 0 ? t("phinAnotherTip") : t("phinTip")}
              </button>
              {tip >= 0 ? (
                <button
                  type="button"
                  onClick={() => setTip(-1)}
                  className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-semibold text-[var(--blue-700)] hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
                >
                  {t("phinBack")}
                </button>
              ) : null}
            </div>
            {tip < 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenTimetable}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--blue-700)] hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
                >
                  <CalendarDays size={13} aria-hidden="true" />
                  {t("openTimetable")}
                </button>
                {tip < 0 && onOpenPond && (
                  <button
                    type="button"
                    onClick={onOpenPond}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--blue-700)] hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
                  >
                    <Fish size={13} aria-hidden="true" />
                    {t("phinPond")}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="arrive relative mr-3 shrink-0 md:mr-0">
        <span
          aria-hidden="true"
          className="ripple absolute bottom-0.5 left-1/2 h-4 w-16 -translate-x-1/2 rounded-[50%] border-2 border-[var(--blue-300)]"
        />
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={open ? "phin-speech" : undefined}
          aria-label={open ? t("welcomeClose") : t("phinOpen")}
          className="pointer-events-auto relative block w-24 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-700)] sm:w-28"
        >
          <span key={hops} className={cn("block", hops > 0 && "hop")}>
            <span className="bob block">
              <span data-phin-facing="speech" className="block -scale-x-100">
                <DolphinMascot
                  swim
                  pop
                  mood={mood}
                  size={112}
                  className="h-auto w-full"
                />
              </span>
            </span>
          </span>
          {!open && items.length > 0 && (
            <span className="absolute -top-1 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-[var(--orange-500)] px-1 text-[11px] font-bold text-white ring-2 ring-white">
              {items.length}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
