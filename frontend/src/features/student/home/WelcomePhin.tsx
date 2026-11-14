import { useEffect, useState } from "react";
import { BookOpen, CalendarDays, Video, X } from "lucide-react";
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

/** How long Phin stays before swimming away on his own. */
const STAY_MS = 14_000;

/**
 * When the overview opens, Phin swims in at the bottom-left corner, says hello
 * and reads out today's schedule. He swims away after a while or when closed.
 */
export function WelcomePhin({
  name,
  mood,
  items,
  freeText,
  onOpenTimetable,
}: {
  name: string;
  mood: PhinMood;
  items: AgendaItem[];
  /** Shown when nothing is on today, usually pointing at the next lesson. */
  freeText: string;
  onOpenTimetable: () => void;
}) {
  const { t } = useTranslation("studentHome");
  const [phase, setPhase] = useState<"in" | "out" | "gone">("in");

  useEffect(() => {
    if (phase !== "in") return;
    const timer = window.setTimeout(() => setPhase("out"), STAY_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "out") return;
    const timer = window.setTimeout(() => setPhase("gone"), 700);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <aside
      aria-label={t("welcomeLabel")}
      className={cn(
        "welcome pointer-events-none fixed bottom-[5.25rem] left-3 z-30 flex max-w-[calc(100vw-1.5rem)] items-end gap-1 md:bottom-5 md:left-5",
        phase === "out" && "is-leaving",
      )}
    >
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .welcome .swimmer{animation:welcome-swim-in 1.1s cubic-bezier(.25,1,.4,1) both}
          .welcome .card{animation:welcome-card .5s cubic-bezier(.2,1.2,.4,1) .75s both}
          .welcome.is-leaving .swimmer{animation:welcome-swim-out .7s ease-in both}
          .welcome.is-leaving .card{animation:welcome-fade .35s ease-in both}
          .welcome .ripple{animation:welcome-ripple 2.6s ease-out infinite}
          .welcome .bob{animation:welcome-bob 2.8s ease-in-out 1.1s infinite}
        }
        @keyframes welcome-swim-in{0%{transform:translate(-140%,30px) rotate(10deg);opacity:0}60%{opacity:1}80%{transform:translate(6%,-6px) rotate(-4deg)}100%{transform:none}}
        @keyframes welcome-swim-out{to{transform:translate(-150%,24px) rotate(8deg);opacity:0}}
        @keyframes welcome-card{from{opacity:0;transform:translateY(10px) scale(.95)}to{opacity:1;transform:none}}
        @keyframes welcome-fade{to{opacity:0;transform:translateY(6px)}}
        @keyframes welcome-ripple{0%{opacity:.8;transform:scale(.5)}100%{opacity:0;transform:scale(1.5)}}
        @keyframes welcome-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
      `}</style>

      <div className="swimmer relative w-[96px] shrink-0 sm:w-[124px]">
        <span
          aria-hidden="true"
          className="ripple absolute bottom-1 left-1/2 h-5 w-24 -translate-x-1/2 rounded-[50%] border-2 border-[var(--blue-300)]"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-1 left-1/2 h-4 w-24 -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(127,198,247,0.5),transparent)]"
        />
        <span className="bob block">
          <DolphinMascot
            swim
            pop
            mood={mood}
            size={124}
            className="h-auto w-full"
          />
        </span>
      </div>

      <div
        className="card pointer-events-auto relative mb-12 w-[min(20rem,calc(100vw-8.5rem))] rounded-2xl rounded-bl-sm border border-[var(--blue-100)] bg-white p-4 pr-9 text-ink shadow-[0_16px_40px_rgb(8,46,79,0.18)] sm:mb-16"
        role="status"
      >
        <button
          type="button"
          onClick={() => setPhase("out")}
          aria-label={t("welcomeClose")}
          className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full text-ink-subtle hover:bg-surface-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
        >
          <X size={14} aria-hidden="true" />
        </button>
        <p className="m-0 text-[15px] font-bold">
          {t("welcomeHello", { name })}
        </p>
        <p className="m-0 mt-0.5 text-xs font-medium text-[var(--blue-700)]">
          {t("welcomeToday")}
        </p>
        {items.length ? (
          <ul className="m-0 mt-2.5 grid list-none gap-1.5 p-0">
            {items.slice(0, 3).map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={item.onOpen}
                  className="flex w-full items-center gap-2.5 rounded-xl bg-[var(--blue-50)]/70 px-2.5 py-2 text-left hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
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
                  <span className="min-w-0">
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
        <button
          type="button"
          onClick={onOpenTimetable}
          className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[var(--blue-700)] hover:bg-[var(--blue-50)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
        >
          <CalendarDays size={14} aria-hidden="true" />
          {t("openTimetable")}
        </button>
      </div>
    </aside>
  );
}
