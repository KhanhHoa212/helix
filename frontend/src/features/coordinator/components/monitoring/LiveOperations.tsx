import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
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
import type { LiveResource } from "@/features/coordinator/types";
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
  const { t } = useTranslation();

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
    {
      count: total - value.mentorAssigned,
      key: "monitoring:withoutMentor" as const,
    },
    { count: value.missingPeriod, key: "monitoring:withoutPeriod" as const },
    {
      count: value.withoutSessions,
      key: "monitoring:withoutSessions" as const,
    },
  ].filter((gap) => gap.count > 0);
  const sessionTotal =
    value.upcomingSessions + value.completedSessions + value.cancelledSessions;
  const maxLoad = Math.max(...value.mentorLoad.map((m) => m.classes), 1);
  return (
    <div className="space-y-5" aria-label={t("monitoring:operationsAria")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          icon={Layers}
          label={t("monitoring:operationalClasses")}
          value={formatNumber(total)}
          caption={t("monitoring:operationsCount", {
            running: formatNumber(value.inProgressClasses),
            draft: formatNumber(value.preparationClasses),
          })}
        />
        <KpiTile
          icon={Users}
          label={t("monitoring:enrollmentSeats")}
          value={
            <>
              {formatNumber(value.enrollmentSeats)}
              <span className="text-lg font-semibold text-ink-subtle">
                /{formatNumber(value.capacity)}
              </span>
            </>
          }
          caption={t("monitoring:seatFillSummary", {
            students: formatNumber(value.uniqueStudents),
            percent: formatNumber(seatRate ?? 0),
          })}
          progress={seatRate}
          tone="brand"
        />
        <KpiTile
          icon={UserCheck}
          label={t("monitoring:mentorCoverage")}
          value={
            <>
              {formatNumber(value.mentorAssigned)}
              <span className="text-lg font-semibold text-ink-subtle">
                /{formatNumber(total)}
              </span>
            </>
          }
          caption={t("monitoring:mentorCoverageHelp")}
          progress={mentorRate}
          tone={value.mentorAssigned === total ? "success" : "warning"}
        />
        <KpiTile
          icon={CalendarCheck2}
          label={t("monitoring:scheduleConfigured")}
          value={
            <>
              {formatNumber(value.scheduleConfigured)}
              <span className="text-lg font-semibold text-ink-subtle">
                /{formatNumber(total)}
              </span>
            </>
          }
          caption={t("monitoring:missingSetupSummary", {
            period: formatNumber(value.missingPeriod),
            sessions: formatNumber(value.withoutSessions),
          })}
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
            <TriangleAlert size={15} aria-hidden="true" />
            {t("monitoring:setupReview")}
          </span>
          {gaps.map((gap) => (
            <span key={gap.key} className="flex items-center gap-1.5">
              {t(gap.key, { count: gap.count })}
            </span>
          ))}
        </div>
      ) : (
        <div
          role="note"
          className="flex items-center gap-2 rounded-2xl border border-[#cfe8d8] bg-[#f3fbf6] px-5 py-3.5 text-xs font-semibold text-[#237a47]"
        >
          <CircleCheck size={15} aria-hidden="true" />
          {t("monitoring:allConfigured")}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start gap-5">
        <Panel
          icon={GraduationCap}
          demo={demo}
          title={t("monitoring:capacitySetup")}
          description={t("monitoring:capacitySetupHelp")}
        >
          {!page.items.length ? (
            <WidgetState empty={t("monitoring:noOperational")} />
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
                    className="grid grid-cols-1 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.5fr)] items-center gap-5 rounded-xl px-2 py-4 text-xs transition-colors hover:bg-brand-50/40"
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
                          to={`${coordinatorRoutes.course(item.courseId)}?programId=${item.programId}`}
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
                        {item.mentorName ?? t("monitoring:noMentor")}
                      </p>
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between">
                        <span>
                          <strong className="text-sm tabular-nums text-brand-950">
                            {formatNumber(item.enrollmentSeats)}
                          </strong>
                          <span className="text-ink-subtle">
                            /{formatNumber(item.capacity)}{" "}
                            {t("monitoring:enrolled")}
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums text-ink-muted">
                          <Percent value={rate} />
                        </span>
                      </div>
                      <ProgressBar
                        value={rate}
                        tone={full ? "success" : "brand"}
                        label={t("monitoring:seatFillLabel", {
                          name: item.name,
                        })}
                        className="mt-2"
                      />
                    </div>
                    <div className="space-y-2">
                      <p className="flex items-center gap-1.5 text-ink-muted">
                        <CalendarClock size={12} aria-hidden="true" />
                        {t("monitoring:sessionCounts", {
                          upcoming: item.upcomingSessions,
                          total: item.sessions,
                        })}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {!hasGap && (
                          <Pill tone="success">{t("monitoring:ready")}</Pill>
                        )}
                        {item.missingMentor && (
                          <AcademicEntityLink to={setup("mentor")}>
                            <Pill tone="danger">
                              {t("monitoring:assignMentor")}
                            </Pill>
                          </AcademicEntityLink>
                        )}
                        {item.missingPeriod && (
                          <AcademicEntityLink to={setup("period")}>
                            <Pill tone="warning">
                              {t("monitoring:setPeriod")}
                            </Pill>
                          </AcademicEntityLink>
                        )}
                        {(item.missingSchedule ||
                          (item.sessions === 0 && !item.missingPeriod)) && (
                          <AcademicEntityLink to={setup("schedule")}>
                            <Pill tone="warning">
                              {t("monitoring:configureSchedule")}
                            </Pill>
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
            title={t("monitoring:sessionStatus")}
            description={t("monitoring:sessionStatusHelp")}
          >
            <div className="flex flex-wrap items-center gap-5">
              <Donut
                centerValue={sessionTotal}
                centerLabel={t("monitoring:sessions")}
                segments={[
                  {
                    label: t("common:status.upcoming"),
                    value: value.upcomingSessions,
                    color: palette.brand,
                  },
                  {
                    label: t("common:status.completed"),
                    value: value.completedSessions,
                    color: palette.success,
                  },
                  {
                    label: t("common:status.cancelled"),
                    value: value.cancelledSessions,
                    color: palette.neutral,
                  },
                ]}
              />
              <dl className="min-w-0 flex-1 space-y-3 text-xs">
                {[
                  [
                    t("common:status.upcoming"),
                    value.upcomingSessions,
                    palette.brand,
                  ],
                  [
                    t("common:status.completed"),
                    value.completedSessions,
                    palette.success,
                  ],
                  [
                    t("common:status.cancelled"),
                    value.cancelledSessions,
                    palette.neutral,
                  ],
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
            title={t("monitoring:mentorLoad")}
            description={t("monitoring:mentorLoadHelp")}
          >
            {!value.mentorLoad.length ? (
              <WidgetState empty={t("monitoring:noAssigned")} />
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
                          {t("monitoring:loadCounts", {
                            classes: mentor.classes,
                            seats: mentor.enrollmentSeats,
                          })}
                        </span>
                      </div>
                      <ProgressBar
                        value={(mentor.classes / maxLoad) * 100}
                        label={t("monitoring:classShare", {
                          name: mentor.name,
                        })}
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
