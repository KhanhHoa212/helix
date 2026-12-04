import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { dayjs, formatDate } from "@/shared/utils/date";
import type { ClassAssistantSessionPreview } from "../types";
import { hhmm } from "../utils/draftFormat";

const PAGE = 10;
const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/**
 * The planned sessions behind a disclosure button, one line each, ten at a time. The server sends at most a fixed
 * number of them, so a longer plan ends with how many more there are.
 */
export default function SessionsPreview({
  sessions,
  total,
}: {
  sessions: ClassAssistantSessionPreview[];
  /** The full number of planned sessions. */
  total: number;
}) {
  const { t } = useTranslation("classAssistant");
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  if (sessions.length === 0) return null;

  const visible = sessions.slice(0, shown);
  const hidden = Math.max(0, total - sessions.length);

  return (
    <div className="mt-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-1 py-0.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
      >
        <ChevronDown
          size={13}
          className={cn("transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
        {t("review.viewSessions")}
      </button>
      <div id={listId} hidden={!open}>
        {open ? (
          <>
            <ul className="m-0 mt-1.5 list-none space-y-0.5 p-0 text-xs text-ink">
              {visible.map((session) => (
                <li key={`${session.date}|${session.start}`}>
                  {t("review.sessionLine", {
                    weekday: t(
                      `review.weekday.${DAY_NAMES[dayjs.utc(session.date).day()]}`,
                    ),
                    date: formatDate(
                      session.date,
                      t("review.sessionDateFormat"),
                    ),
                    start: hhmm(session.start),
                    end: hhmm(session.end),
                  })}
                </li>
              ))}
            </ul>
            {shown < sessions.length ? (
              <button
                type="button"
                onClick={() => setShown((value) => value + PAGE)}
                className="mt-1 cursor-pointer rounded-lg px-1 py-0.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                {t("review.viewMoreSessions")}
              </button>
            ) : null}
            {shown >= sessions.length && hidden > 0 ? (
              <p className="m-0 mt-1 text-xs text-ink-muted">
                {t("review.moreSessions", { count: hidden })}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
