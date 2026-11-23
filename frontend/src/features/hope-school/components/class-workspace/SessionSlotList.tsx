import { Link } from "react-router-dom";
import { LayoutDashboard } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatDate } from "@/shared/utils/date";
import { formatTimeRange } from "../../reportFormat";
import type { HopeSessionSlot } from "../../types";
import { sessionStatusStyle } from "../report/statusStyles";

/**
 * Left column of the class workspace: the class overview entry, then every lesson in order.
 * Long courses skip layout of off-screen slots (`content-visibility`).
 */
export default function SessionSlotList({
  classId,
  sessions,
  selectedId,
  onPreview,
}: {
  classId: number;
  sessions: HopeSessionSlot[];
  selectedId: number | undefined;
  onPreview: (sessionId: number) => void;
}) {
  const base = `/hope-school-rep/classes/${classId}`;
  return (
    <nav
      aria-label={tr("hopeRep:lessonList")}
      className="flex max-h-[70vh] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-2xs lg:sticky lg:top-20"
    >
      <Link
        to={base}
        aria-current={selectedId === undefined ? "page" : undefined}
        className={`flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold transition-colors ${
          selectedId === undefined
            ? "bg-brand-50 text-brand-800"
            : "text-ink hover:bg-slate-50"
        }`}
      >
        <LayoutDashboard size={16} />
        {tr("hopeRep:classOverviewTab")}
      </Link>
      <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
        {tr("hopeRep:lessonsCount", { count: sessions.length })}
      </p>
      {sessions.length === 0 ? (
        <p className="px-4 pb-4 text-xs text-ink-subtle">
          {tr("hopeRep:noLessonsYet")}
        </p>
      ) : (
        <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {sessions.map((s) => {
            const active = s.sessionId === selectedId;
            const style = sessionStatusStyle[s.status];
            return (
              <li
                key={s.sessionId}
                className="[contain-intrinsic-size:auto_64px] [content-visibility:auto]"
              >
                <Link
                  to={`${base}/sessions/${s.sessionId}`}
                  onMouseEnter={() => onPreview(s.sessionId)}
                  onFocus={() => onPreview(s.sessionId)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                    active
                      ? "bg-brand-700 text-white"
                      : "text-ink hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                      active ? "bg-white/20" : "bg-slate-100 text-ink-muted"
                    }`}
                  >
                    {String(s.number).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">
                      {s.title ||
                        tr("hopeRep:lessonNumber", { number: s.number })}
                    </span>
                    <span
                      className={`block text-[11px] ${active ? "text-white/80" : "text-ink-subtle"}`}
                    >
                      {formatDate(s.date)} ·{" "}
                      {formatTimeRange(s.startTime, s.endTime)}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${active ? "bg-white/20 text-white" : style.tone}`}
                  >
                    {tr(style.key)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </nav>
  );
}
