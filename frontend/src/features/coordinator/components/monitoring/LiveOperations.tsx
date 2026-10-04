import { useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarCheck2,
  CircleCheck,
  GraduationCap,
  Layers,
  TriangleAlert,
  UserCheck,
  Users,
  CalendarClock,
} from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  WidgetState,
  Percent,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import type { LiveResource } from "@/features/coordinator/components/dashboard-preview/OperationsWidgets";
import type { CoordinatorOperations } from "@/features/coordinator/types/monitoring";
import { percentage } from "@/features/coordinator/dashboard-preview/sampleData";
import {
  Avatar,
  Donut,
  KpiTile,
  Panel,
  Pill,
  ProgressBar,
  palette,
} from "@/features/coordinator/components/monitoring/MonitoringUi";

export function LiveOperations({
  resource,
  demo = false,
}: {
  resource: LiveResource<CoordinatorOperations>;
  demo?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const value = resource.data;
  if (resource.loading || resource.error || !value)
    return (
      <WidgetState
        loading={resource.loading}
        error={resource.error || !resource.loading}
        retry={resource.retry}
      />
    );
  const page = value.classes;
  const changePage = (number: number, size = page.pageSize) => {
    const next = new URLSearchParams(params);
    next.set("page", String(number));
    next.set("pageSize", String(size));
    setParams(next, { replace: true });
  };
  const total = value.operationalClasses;
  const seatRate = percentage(value.enrollmentSeats, value.capacity);
  const mentorRate = percentage(value.mentorAssigned, total);
  const scheduleRate = percentage(value.scheduleConfigured, total);
  const gaps = [
    { count: total - value.mentorAssigned, label: "without a mentor" },
    { count: value.missingPeriod, label: "without a period" },
    {
      count: value.withoutSessions,
      label: "without non-cancelled sessions",
    },
  ].filter((gap) => gap.count > 0);
  const sessionTotal =
    value.upcomingSessions + value.completedSessions + value.cancelledSessions;
  const maxLoad = Math.max(...value.mentorLoad.map((m) => m.classes), 1);
  return (
    <div className="space-y-5" aria-label="Operations monitoring">
      <div className="grid grid-cols-4 gap-4">
        <KpiTile
          icon={Layers}
          label="Operational classes"
          value={total}
          caption={`${value.inProgressClasses} in progress · ${value.preparationClasses} Draft preparation (excluded)`}
        />
        <KpiTile
          icon={Users}
          label="Enrollment seats"
          value={
            <>
              {value.enrollmentSeats}
              <span className="text-lg font-semibold text-ink-subtle">
                /{value.capacity}
              </span>
            </>
          }
          caption={`${value.uniqueStudents} unique students · ${seatRate ?? 0}% seats filled`}
          progress={seatRate}
          tone="brand"
        />
        <KpiTile
          icon={UserCheck}
          label="Mentor coverage"
          value={
            <>
              {value.mentorAssigned}
              <span className="text-lg font-semibold text-ink-subtle">
                /{total}
              </span>
            </>
          }
          caption="Current assignment, not availability"
          progress={mentorRate}
          tone={value.mentorAssigned === total ? "success" : "warning"}
        />
        <KpiTile
          icon={CalendarCheck2}
          label="Schedule configured"
          value={
            <>
              {value.scheduleConfigured}
              <span className="text-lg font-semibold text-ink-subtle">
                /{total}
              </span>
            </>
          }
          caption={`${value.missingPeriod} missing period · ${value.withoutSessions} without sessions`}
          progress={scheduleRate}
          tone={value.scheduleConfigured === total ? "success" : "warning"}
        />
      </div>

      {gaps.length ? (
        <div
          role="note"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-[#f6dcc0] bg-gradient-to-r from-[#fff8ef] to-white px-5 py-3.5 text-xs text-[#8a4a0b]"
        >
          <span className="flex items-center gap-2 font-semibold">
            <TriangleAlert size={15} aria-hidden="true" /> Setup gaps to review
          </span>
          {gaps.map((gap) => (
            <span key={gap.label} className="flex items-center gap-1.5">
              <strong className="text-sm tabular-nums">{gap.count}</strong>
              {gap.count === 1 ? "class" : "classes"} {gap.label}
            </span>
          ))}
        </div>
      ) : (
        <div
          role="note"
          className="flex items-center gap-2 rounded-2xl border border-[#cfe8d8] bg-[#f3fbf6] px-5 py-3.5 text-xs font-semibold text-[#237a47]"
        >
          <CircleCheck size={15} aria-hidden="true" /> Every operational class
          has a mentor, period and sessions.
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start gap-5">
        <Panel
          icon={GraduationCap}
          demo={demo}
          title="Class capacity & setup"
          description="Upcoming / In progress classes under Active courses and Active programs. Rates use enrollment seats, not people."
        >
          {!page.items.length ? (
            <WidgetState empty="No operational classes in this scope." />
          ) : (
            <ul className="-mx-2 divide-y divide-line/60">
              {page.items.map((item) => {
                const rate = percentage(item.enrollmentSeats, item.capacity);
                const full = item.enrollmentSeats >= item.capacity;
                const hasGap =
                  item.missingMentor ||
                  item.missingSchedule ||
                  item.missingPeriod ||
                  item.sessions === 0;
                const setup = (hash: string) =>
                  `${coordinatorRoutes.classSetup(item.classId)}#${hash}`;
                return (
                  <li
                    key={item.classId}
                    className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.5fr)] items-center gap-5 rounded-xl px-2 py-4 text-xs transition-colors hover:bg-brand-50/40"
                  >
                    <div className="min-w-0">
                      <AcademicEntityLink
                        to={coordinatorRoutes.class(item.classId)}
                        className="inline-flex items-center gap-1 text-sm font-bold text-brand-950 hover:text-brand-700 hover:underline"
                      >
                        <span>{item.name}</span>
                        <ArrowRight size={13} className="text-ink-muted" />
                      </AcademicEntityLink>
                      <p className="mt-1 truncate text-ink-subtle">
                        <AcademicEntityLink
                          to={coordinatorRoutes.course(item.courseId)}
                          className="hover:underline"
                        >
                          {item.courseName}
                        </AcademicEntityLink>{" "}
                        ·{" "}
                        <AcademicEntityLink
                          to={coordinatorRoutes.program(item.programId)}
                          className="hover:underline"
                        >
                          {item.programName}
                        </AcademicEntityLink>
                      </p>
                      <p
                        className={`mt-1.5 flex items-center gap-1.5 ${item.mentorName ? "text-ink-muted" : "font-semibold text-[#c2481c]"}`}
                      >
                        <UserCheck size={12} aria-hidden="true" />
                        {item.mentorName ?? "No mentor assigned"}
                      </p>
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between">
                        <span>
                          <strong className="text-sm tabular-nums text-brand-950">
                            {item.enrollmentSeats}
                          </strong>
                          <span className="text-ink-subtle">
                            /{item.capacity} enrolled
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums text-ink-muted">
                          <Percent value={rate} />
                        </span>
                      </div>
                      <ProgressBar
                        value={rate}
                        tone={full ? "success" : "brand"}
                        label={`${item.name} seat fill`}
                        className="mt-2"
                      />
                    </div>
                    <div className="space-y-2">
                      <p className="flex items-center gap-1.5 text-ink-muted">
                        <CalendarClock size={12} aria-hidden="true" />
                        {item.upcomingSessions} upcoming · {item.sessions} total
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {!hasGap && <Pill tone="success">Ready</Pill>}
                        {item.missingMentor && (
                          <AcademicEntityLink to={setup("mentor")}>
                            <Pill tone="danger">Assign mentor →</Pill>
                          </AcademicEntityLink>
                        )}
                        {item.missingPeriod && (
                          <AcademicEntityLink to={setup("period")}>
                            <Pill tone="warning">Set period →</Pill>
                          </AcademicEntityLink>
                        )}
                        {(item.missingSchedule ||
                          (item.sessions === 0 && !item.missingPeriod)) && (
                          <AcademicEntityLink to={setup("schedule")}>
                            <Pill tone="warning">Configure schedule →</Pill>
                          </AcademicEntityLink>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination
            page={page.pageNumber}
            pageSize={page.pageSize}
            totalPages={page.totalPages}
            totalCount={page.totalCount}
            onChange={changePage}
            onPageSizeChange={(size) => changePage(1, size)}
          />
        </Panel>

        <div className="space-y-5">
          <Panel
            icon={CalendarClock}
            demo={demo}
            title="Session status"
            description="Stored status of all sessions in this cohort. Upcoming is a status, not necessarily a future date."
          >
            <div className="flex items-center gap-5">
              <Donut
                centerValue={sessionTotal}
                centerLabel="sessions"
                segments={[
                  {
                    label: "Upcoming",
                    value: value.upcomingSessions,
                    color: palette.brand,
                  },
                  {
                    label: "Completed",
                    value: value.completedSessions,
                    color: palette.success,
                  },
                  {
                    label: "Cancelled",
                    value: value.cancelledSessions,
                    color: palette.neutral,
                  },
                ]}
              />
              <dl className="min-w-0 flex-1 space-y-3 text-xs">
                {[
                  ["Upcoming", value.upcomingSessions, palette.brand],
                  ["Completed", value.completedSessions, palette.success],
                  ["Cancelled", value.cancelledSessions, palette.neutral],
                ].map(([label, count, color]) => (
                  <div
                    key={String(label)}
                    className="flex items-center justify-between gap-2"
                  >
                    <dt className="flex items-center gap-2 text-ink-muted">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: String(color) }}
                      />
                      {label}
                    </dt>
                    <dd className="text-sm font-bold tabular-nums text-brand-950">
                      {count}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </Panel>

          <Panel
            icon={UserCheck}
            demo={demo}
            title="Mentor teaching load"
            description="Top 5 by assigned operational classes. Not an availability or overload assessment."
          >
            {!value.mentorLoad.length ? (
              <WidgetState empty="No assigned mentors in this scope." />
            ) : (
              <ul className="space-y-4">
                {value.mentorLoad.map((mentor) => (
                  <li key={mentor.mentorId} className="flex items-center gap-3">
                    <Avatar name={mentor.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <strong className="truncate text-brand-950">
                          {mentor.name}
                        </strong>
                        <span className="shrink-0 text-ink-muted">
                          {mentor.classes}{" "}
                          {mentor.classes === 1 ? "class" : "classes"} ·{" "}
                          {mentor.enrollmentSeats}{" "}
                          {mentor.enrollmentSeats === 1 ? "seat" : "seats"}
                        </span>
                      </div>
                      <ProgressBar
                        value={(mentor.classes / maxLoad) * 100}
                        label={`${mentor.name} class share`}
                        className="mt-2"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
