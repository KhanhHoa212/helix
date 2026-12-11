import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Users,
  Video,
} from "lucide-react";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";
import { Badge, Button } from "@/components/ui";
import { formatTimeRange } from "@/features/hope-school/reportFormat";
import SessionOverviewPanel from "@/features/hope-school/components/class-workspace/SessionOverviewPanel";
import {
  formatLongDate,
  formatMonthTile,
  slotPhase,
} from "@/features/hope-school/components/class-workspace/slots";
import type { HopeSessionSlot } from "@/features/hope-school/types";
import type { Session } from "@/features/sessions/types";
import { railStatus, toOverview } from "./adminSlots";
import {
  AdminSessionAssignments,
  AdminSessionAttendance,
  AdminSessionMaterials,
} from "./AdminSessionPanels";

export const SESSION_TABS = [
  "overview",
  "attendance",
  "assignments",
  "materials",
] as const;
export type SessionTab = (typeof SESSION_TABS)[number];

/** One lesson of the class: date tile, status, prev/next, underline tabs and the active panel (read-only). */
export default function AdminSessionView({
  classId,
  session,
  number,
  total,
  now,
  tab,
  onTab,
  previous,
  next,
  onOpen,
}: {
  classId: number;
  session: Session;
  number: number;
  total: number;
  now: number;
  tab: SessionTab;
  onTab: (tab: SessionTab) => void;
  previous: HopeSessionSlot | undefined;
  next: HopeSessionSlot | undefined;
  onOpen: (sessionId: number) => void;
}) {
  const phase = slotPhase(
    {
      status: railStatus(session.status),
      date: session.sessionDate,
      endTime: session.endTime,
    },
    now,
  );
  const tabs: { value: SessionTab; label: string; count?: number }[] = [
    { value: "overview", label: tr("hopeRep:tabOverview") },
    { value: "attendance", label: tr("hopeRep:tabAttendance") },
    {
      value: "assignments",
      label: tr("hopeRep:tabAssignments"),
      count: session.assignmentsCount,
    },
    {
      value: "materials",
      label: tr("hopeRep:tabMaterials"),
      count: session.materialsCount,
    },
  ];

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-line/70 bg-surface px-5 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex w-full min-w-0 items-start gap-3 sm:w-auto sm:flex-1">
            <div
              aria-hidden="true"
              className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
            >
              <strong className="text-2xl font-semibold leading-7">
                {Number(session.sessionDate.slice(8, 10))}
              </strong>
              <span className="text-xs font-medium">
                {formatMonthTile(session.sessionDate, getLanguage())}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  {tr("hopeRep:slotPosition", {
                    number: String(number).padStart(2, "0"),
                    total,
                  })}
                </span>
                <Badge
                  tone={
                    phase === "cancelled"
                      ? "danger"
                      : phase === "ended"
                        ? "success"
                        : phase === "live"
                          ? "info"
                          : "warning"
                  }
                  className="text-xs font-medium"
                >
                  {phase === "cancelled"
                    ? tr("hopeRep:sessionStatusCancelled")
                    : phase === "ended"
                      ? tr("hopeRep:sessionStatusCompleted")
                      : phase === "live"
                        ? tr("hopeRep:sessionStatusInProgress")
                        : tr("hopeRep:sessionStatusScheduled")}
                </Badge>
              </div>
              <h2 className="break-words text-lg font-semibold text-ink">
                {formatLongDate(session.sessionDate)}
              </h2>
              {session.title ? (
                <p className="mt-0.5 break-words text-sm text-ink-muted">
                  {session.title}
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Clock className="size-4" />
                  {formatTimeRange(session.startTime, session.endTime)}
                </span>
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Users className="size-3.5 shrink-0" />
                  {session.mentorName || "—"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Video className="size-3.5 shrink-0" />
                  {session.meetingLink
                    ? tr("hopeRep:onlineReady")
                    : tr("hopeRep:onlineNone")}
                </span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label={tr("hopeRep:previousLesson")}
              title={tr("hopeRep:previousLesson")}
              disabled={!previous}
              onClick={() => previous && onOpen(previous.sessionId)}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-surface-hover disabled:opacity-35"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label={tr("hopeRep:nextLessonButton")}
              title={tr("hopeRep:nextLessonButton")}
              disabled={!next}
              onClick={() => next && onOpen(next.sessionId)}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-surface-hover disabled:opacity-35"
            >
              <ChevronRight className="size-4" />
            </button>
            {session.status !== "Cancelled" ? (
              <Button
                size="sm"
                icon={ClipboardCheck}
                onClick={() => onTab("attendance")}
              >
                {tr("hopeRep:tabAttendance")}
              </Button>
            ) : null}
          </div>
        </div>

        <nav
          aria-label={tr("hopeRep:lessonTabs")}
          className="mt-3 flex min-w-0 items-center gap-4 overflow-x-auto sm:gap-6"
        >
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => onTab(t.value)}
              aria-current={tab === t.value ? "page" : undefined}
              className={cn(
                "min-h-9 shrink-0 whitespace-nowrap border-b-2 text-xs font-medium transition-colors",
                tab === t.value
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {t.label}
              {t.count !== undefined ? (
                <span
                  aria-hidden="true"
                  className="ml-1 rounded bg-brand-50 px-1 text-[10px] tabular-nums"
                >
                  {formatNumber(t.count)}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      </div>

      <div className="min-w-0 p-5" data-slot-id={session.id}>
        {tab === "overview" ? (
          <SessionOverviewPanel session={toOverview(session, number)} />
        ) : null}
        {tab === "attendance" ? (
          <AdminSessionAttendance
            sessionId={session.id}
            cancelled={session.status === "Cancelled"}
            ended={phase === "ended"}
          />
        ) : null}
        {tab === "assignments" ? (
          <AdminSessionAssignments classId={classId} sessionId={session.id} />
        ) : null}
        {tab === "materials" ? (
          <AdminSessionMaterials sessionId={session.id} />
        ) : null}
      </div>
    </div>
  );
}
