import { AcademicEntityLink as Link } from "@/features/coordinator/components/AcademicNavigation";
import { ArrowUpRight, CalendarDays, CircleAlert } from "lucide-react";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import type { Session } from "@/features/sessions/types";
import type { ImportBatchSummary } from "@/features/student-imports/types";
import type { PagedResponse } from "@/shared/types/api";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  dateLabel,
  vietnamDate,
} from "@/features/coordinator/dashboard-preview/sampleData";
import { PreviewPanel, SourceTag, WidgetState } from "./PreviewPrimitives";

export interface LiveResource<T> {
  data: T | null | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
}
const linkClass =
  "inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600";

export function ExecutiveSummary({
  resource,
  compact = false,
}: {
  resource: LiveResource<CoordinatorOverview>;
  compact?: boolean;
}) {
  const value = resource.data;
  const attentionCount = value
    ? value.classesNeedingSetupCount - value.preparationClassesCount
    : 0;
  const cards =
    value && compact
      ? [
          {
            label: "Active programs",
            value: value.activeProgramsCount,
            note: `${value.draftProgramsCount} in draft`,
            path: coordinatorRoutes.programs,
          },
          {
            label: "Operational classes",
            value: value.operationalClassesCount,
            note: "Upcoming + in progress under active parents",
            path: coordinatorRoutes.classes,
          },
          {
            label: "Sessions this week",
            value: value.sessionsThisWeek,
            note: `${value.sessionsToday} today · excludes cancelled`,
            path: `${coordinatorRoutes.sessions}?week=${value.weekStart}`,
          },
          {
            label: "Needs setup review",
            value: attentionCount,
            note: "Draft program preparation excluded",
            path: coordinatorRoutes.monitoringTab("operations"),
          },
        ]
      : value
        ? [
            {
              label: "Active programs",
              value: value.activeProgramsCount,
              note: `${value.draftProgramsCount} in draft`,
              path: coordinatorRoutes.programs,
            },
            {
              label: "Operational classes",
              value: value.operationalClassesCount,
              note: "Upcoming + in progress under active parents",
              path: coordinatorRoutes.classes,
            },
            {
              label: "Enrollment seats",
              value: value.activeEnrollmentSeats,
              note: "Active seats, not unique students",
              path: coordinatorRoutes.classes,
            },
            {
              label: "Sessions this week",
              value: value.sessionsThisWeek,
              note: `${value.sessionsToday} today · excludes cancelled`,
              path: coordinatorRoutes.sessions,
            },
            {
              label: "Mentors assigned",
              value: `${value.assignedClassesCount}/${value.operationalClassesCount}`,
              note: "Operational class coverage",
              path: coordinatorRoutes.classes,
            },
            {
              label: "Needs setup review",
              value: attentionCount,
              note: "Draft program preparation excluded",
              path: coordinatorRoutes.monitoringTab("operations"),
            },
          ]
        : [];
  if (resource.loading)
    return (
      <div
        role="status"
        aria-label="Loading executive overview"
        className={`grid gap-4 ${compact ? "grid-cols-4" : "grid-cols-6"}`}
      >
        {Array.from({ length: compact ? 4 : 6 }, (_, index) => (
          <div
            key={index}
            className="h-[124px] space-y-4 rounded-[18px] border border-line/60 bg-white p-4"
          >
            <div className="h-3 w-3/4 rounded bg-brand-50 motion-safe:animate-pulse" />
            <div className="h-7 w-12 rounded bg-brand-50 motion-safe:animate-pulse" />
            <div className="h-2 w-full rounded bg-brand-50 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    );
  if (resource.loading || resource.error || !value)
    return (
      <PreviewPanel
        title="Executive overview"
        description="Live · systemwide. Current operating state, not sample analytics."
        live
      >
        <WidgetState
          loading={resource.loading}
          error={resource.error || !resource.loading}
          retry={resource.retry}
        />
      </PreviewPanel>
    );
  return (
    <div
      className={`grid gap-4 ${compact ? "grid-cols-4" : "grid-cols-6"}`}
      aria-label="Live executive overview"
    >
      {cards.map((card) => (
        <Link
          key={card.label}
          to={card.path}
          className={`group min-w-0 rounded-[20px] border p-5 shadow-sm transition-colors focus-visible:outline-brand-600 ${card.label === "Needs setup review" && attentionCount > 0 ? "border-[#efc7c5] bg-[#fff7f6] hover:bg-[var(--red-100)]" : "border-line/60 bg-white hover:border-brand-600/40"}`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-semibold text-ink-muted">
              {card.label}
            </span>
            <SourceTag live />
          </div>
          <p
            className={`mb-2 mt-4 text-[28px] font-bold leading-none tracking-tight tabular-nums ${card.label === "Needs setup review" && attentionCount > 0 ? "text-[var(--red-700)]" : "text-brand-950"}`}
          >
            {card.value}
          </p>
          <p className="text-[10px] leading-relaxed text-ink-subtle">
            {card.note}
          </p>
        </Link>
      ))}
    </div>
  );
}

export function AttentionWidget({
  resource,
}: {
  resource: LiveResource<CoordinatorOverview>;
}) {
  return (
    <PreviewPanel
      title="Needs attention"
      description="Upcoming / in-progress classes outside Draft programs. Review setup before delivery; these are not learning-risk alerts."
      live
      action={
        <Link className={linkClass} to={coordinatorRoutes.classes}>
          Classes <ArrowUpRight size={13} />
        </Link>
      }
    >
      {resource.loading || resource.error ? (
        <WidgetState
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
      ) : !resource.data?.attention.length ? (
        <WidgetState empty="No setup gaps outside Draft programs. Preparation work is shown separately." />
      ) : (
        <div className="divide-y divide-line/70">
          {resource.data.attention.map((item) => (
            <Link
              key={item.classId}
              to={`${coordinatorRoutes.classSetup(item.classId)}#${item.missingMentor ? "mentor" : item.missingPeriod ? "period" : "schedule"}`}
              className="group flex items-center gap-3 rounded-lg py-3.5 pr-1 text-sm focus-visible:outline-brand-600"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--yellow-100)] text-[var(--yellow-800)]">
                <CircleAlert size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-brand-950 group-hover:text-brand-700">
                  {item.className}
                </p>
                <p className="mt-0.5 truncate text-xs text-ink-subtle">
                  {item.programName} · {item.courseName} ·{" "}
                  {[
                    item.missingMentor && "Mentor not assigned",
                    item.missingSchedule && "Schedule missing",
                    item.missingPeriod && "Period missing",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-brand-700">
                Review setup →
              </span>
            </Link>
          ))}
          <p className="pt-3 text-[11px] text-ink-subtle">
            Showing {resource.data.attention.length} of{" "}
            {resource.data.classesNeedingSetupCount -
              resource.data.preparationClassesCount}{" "}
            classes needing review outside Draft programs. This is not a
            learning-quality score.
          </p>
        </div>
      )}
    </PreviewPanel>
  );
}

export function PreparationWidget({
  resource,
}: {
  resource: LiveResource<CoordinatorOverview>;
}) {
  return (
    <PreviewPanel
      title="Program preparation"
      live
      description="Draft program classes: setup work for future delivery, not urgent operational alerts."
      action={
        <Link className={linkClass} to={coordinatorRoutes.programs}>
          Programs <ArrowUpRight size={13} />
        </Link>
      }
    >
      {resource.loading || resource.error ? (
        <WidgetState
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
      ) : !resource.data?.preparation.length ? (
        <WidgetState empty="No Draft program classes with missing mentor, schedule or period." />
      ) : (
        <div className="divide-y divide-line/70">
          {resource.data.preparation.map((item) => (
            <Link
              key={item.classId}
              to={`${coordinatorRoutes.classSetup(item.classId)}#${item.missingMentor ? "mentor" : item.missingPeriod ? "period" : "schedule"}`}
              className="flex items-center justify-between gap-3 rounded-lg py-3 text-sm hover:text-brand-700 focus-visible:outline-brand-600"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-brand-950">
                  {item.className}
                </p>
                <p className="mt-1 truncate text-xs text-ink-subtle">
                  {item.programName} · {item.courseName}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {[
                    item.missingMentor && "Mentor",
                    item.missingSchedule && "Schedule",
                    item.missingPeriod && "Period",
                  ]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  to configure
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-brand-700">
                Continue setup →
              </span>
            </Link>
          ))}
          <p className="pt-3 text-[11px] text-ink-subtle">
            Showing {resource.data.preparation.length} of{" "}
            {resource.data.preparationClassesCount} Draft classes needing
            preparation. Other classes remain accessible through Programs and
            Classes.
          </p>
        </div>
      )}
    </PreviewPanel>
  );
}

export function AgendaWidget({
  resource,
  today,
  mode,
  onMode,
}: {
  resource: LiveResource<PagedResponse<Session>>;
  today: string;
  mode: "today" | "next";
  onMode: (mode: "today" | "next") => void;
}) {
  return (
    <PreviewPanel
      title="Delivery agenda"
      description="Vietnam time · upcoming sessions that have not started. Up to 5 shown."
      live
      action={
        <div
          className="flex rounded-lg bg-brand-50 p-1"
          aria-label="Agenda period"
        >
          {(["today", "next"] as const).map((item) => (
            <button
              key={item}
              onClick={() => onMode(item)}
              aria-pressed={mode === item}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold focus-visible:outline-brand-600 ${mode === item ? "bg-white text-brand-900 shadow-sm" : "text-ink-subtle"}`}
            >
              {item === "today" ? "Remaining today" : "Next 7 days"}
            </button>
          ))}
        </div>
      }
    >
      {resource.loading || resource.error ? (
        <WidgetState
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
      ) : !resource.data?.items.length ? (
        <WidgetState
          empty={
            mode === "today"
              ? "No remaining upcoming sessions today."
              : "No upcoming sessions in the next 7 days."
          }
        />
      ) : (
        <div className="divide-y divide-line/70">
          {resource.data.items.map((session) => (
            <Link
              to={coordinatorRoutes.classSessions(session.classId)}
              key={session.id}
              className="group flex items-start gap-3 rounded-lg py-3 focus-visible:outline-brand-600"
            >
              <span className="w-16 shrink-0 rounded-lg bg-brand-50 py-2 text-center text-xs font-bold text-brand-800">
                {session.startTime.slice(0, 5)}
                <span className="mt-0.5 block text-[10px] font-normal">
                  {session.endTime.slice(0, 5)}
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-brand-950 group-hover:text-brand-700">
                  {session.className}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {session.sessionDate === today
                    ? "Today"
                    : dateLabel(session.sessionDate, true)}{" "}
                  · {session.mentorName}
                </p>
                <p
                  className={`mt-1 text-[10px] ${session.meetingLink ? "text-ink-subtle" : "text-[var(--yellow-800)]"}`}
                >
                  {session.meetingLink
                    ? "Meeting link available"
                    : "No meeting link configured"}
                </p>
              </div>
              <CalendarDays
                size={15}
                className="mt-2 shrink-0 text-ink-subtle"
              />
            </Link>
          ))}
          <Link
            className={`${linkClass} mt-3`}
            to={`${coordinatorRoutes.sessions}?week=${today}`}
          >
            Open timetable · {resource.data.totalCount} in this window{" "}
            <ArrowUpRight size={13} />
          </Link>
        </div>
      )}
    </PreviewPanel>
  );
}

export function IntakeWidget({
  resource,
}: {
  resource: LiveResource<PagedResponse<ImportBatchSummary>>;
}) {
  return (
    <PreviewPanel
      title="Pending student intake"
      description="Import requests awaiting review. Approval is not class enrollment."
      live
      action={
        <Link className={linkClass} to="/coordinator/import-reviews">
          Import reviews <ArrowUpRight size={13} />
        </Link>
      }
    >
      {resource.loading || resource.error ? (
        <WidgetState
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
      ) : !resource.data?.items.length ? (
        <WidgetState empty="No pending import requests." />
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-muted">
            <strong className="text-brand-950">
              {resource.data.totalCount}
            </strong>{" "}
            pending requests · newest 3 shown
          </p>
          <div className="divide-y divide-line">
            {resource.data.items.map((batch) => (
              <Link
                key={batch.id}
                to={`/coordinator/import-reviews/${batch.id}`}
                className="flex items-center justify-between gap-3 py-3 text-sm hover:text-brand-700 focus-visible:outline-brand-600"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {batch.fileName || "Student import"}
                  </p>
                  <p className="mt-1 truncate text-xs text-ink-subtle">
                    {batch.submittedByName} ·{" "}
                    {dateLabel(vietnamDate(new Date(batch.createdAt)), true)}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-ink-muted">
                  {batch.totalRecords} rows →
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </PreviewPanel>
  );
}

export function ProgramSnapshot({
  resource,
}: {
  resource: LiveResource<CoordinatorOverview>;
}) {
  return (
    <PreviewPanel
      title="Program delivery snapshot"
      description="First 3 active programs by name · class counts and capacity include all class statuses, not only operational classes."
      live
      action={
        <Link className={linkClass} to={coordinatorRoutes.programs}>
          All programs <ArrowUpRight size={13} />
        </Link>
      }
    >
      {resource.loading || resource.error ? (
        <WidgetState
          loading={resource.loading}
          error={resource.error}
          retry={resource.retry}
        />
      ) : !resource.data?.programs.length ? (
        <WidgetState empty="No active programs to display." />
      ) : (
        <div className="grid grid-cols-3 divide-x divide-line/70">
          {resource.data.programs.map((program) => (
            <Link
              key={program.id}
              to={coordinatorRoutes.program(program.id)}
              className="min-w-0 px-5 py-1 first:pl-0 last:pr-0 hover:text-brand-700 focus-visible:outline-brand-600"
            >
              <p
                className="truncate text-sm font-semibold text-brand-950"
                title={program.name}
              >
                {program.name}
              </p>
              <div className="mt-3 flex justify-between gap-3 text-xs">
                <span className="text-ink-muted">
                  {program.classes} classes
                </span>
                <span className="font-semibold text-brand-800">
                  {program.enrolled}/{program.capacity} seats
                </span>
              </div>
              <p className="mt-2 text-[10px] text-ink-subtle">
                Open program workspace →
              </p>
            </Link>
          ))}
        </div>
      )}
    </PreviewPanel>
  );
}
