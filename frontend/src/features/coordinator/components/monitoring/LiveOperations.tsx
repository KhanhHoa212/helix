import { useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarClock,
  CalendarX2,
  CircleCheck,
  GraduationCap,
  Layers,
  UserCheck,
  UserX,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  ArcGauge,
  CardTitle,
  FilterTabs,
  Insight,
  LinkedDonut,
  MiniKpi,
  SpecList,
  TONE,
  bentoCard,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { WidgetState } from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import {
  BRAND,
  CardPagination,
  EmptyRow,
  GREEN,
  LiveFallback,
  MeterCell,
  SLATE,
  SegMeter,
  TableCard,
  UpdatedAt,
  initials,
  number,
  rise,
  rowAction,
  rowBase,
  rowIcon,
  subtleLink,
  tableBase,
  tdBase,
  thBase,
  theadBase,
  usePaging,
  useScopedLink,
  whole,
} from "@/features/coordinator/components/monitoring/LiveBento";
import { percentage } from "@/features/coordinator/dashboard-preview/sampleData";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { LiveResource } from "@/features/coordinator/types";
import type {
  ClassOperation,
  CoordinatorOperations,
} from "@/features/coordinator/types/monitoring";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

type SetupTab = "all" | "needsSetup" | "ready";

const TABLE_ID = "monitoring-class-setup";

/** Bring the class table into view; the class list page cannot filter upcoming and running classes together. */
const showTable = () =>
  document
    .getElementById(TABLE_ID)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

type GapKey = "withoutMentor" | "withoutPeriod" | "withoutSessions";

/** Each setup gap opens the class list with the matching setup filter. */
const GAP_ISSUE: Record<GapKey, "Mentor" | "Period" | "Schedule"> = {
  withoutMentor: "Mentor",
  withoutPeriod: "Period",
  withoutSessions: "Schedule",
};

const GAP_ICON: Record<GapKey, LucideIcon> = {
  withoutMentor: UserX,
  withoutPeriod: CalendarX2,
  withoutSessions: CalendarClock,
};

const needsSetup = (item: ClassOperation) =>
  item.missingMentor ||
  item.missingSchedule ||
  item.missingPeriod ||
  item.sessions === 0;

/** Setup link of a class row: concise understated text link instead of colored pill clutter. */
function SetupLink({
  to,
  critical,
  children,
}: {
  to: string;
  critical?: boolean;
  children: string;
}) {
  return (
    <AcademicEntityLink
      to={to}
      className={cn(
        "whitespace-nowrap text-xs font-medium underline-offset-2 hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500",
        critical ? "text-red-700" : "text-amber-700",
      )}
    >
      {children}
    </AcademicEntityLink>
  );
}

/**
 * How classes are set up to run: one readiness block, mentor load, the stored status of sessions, the setup gaps and
 * the class table with its setup links. Every number comes from the coordinator operations read, and every number
 * that can be clicked opens the page that lists it.
 */
export function LiveOperations({
  resource,
}: {
  resource: LiveResource<CoordinatorOperations>;
}) {
  const { t } = useTranslation();
  const changePage = usePaging();
  const scoped = useScopedLink();
  const [tab, setTab] = useState<SetupTab>("all");
  const [session, setSession] = useState<string | null>(null);
  const value = resource.data;
  if (resource.loading || resource.error || !value)
    return <LiveFallback loading={resource.loading} retry={resource.retry} />;

  const page = value.classes;
  const total = value.operationalClasses;
  const seatRate = percentage(value.enrollmentSeats, value.capacity);
  const scheduleRate = percentage(value.scheduleConfigured, total);
  const missingMentors = Math.max(0, total - value.mentorAssigned);
  const gaps = [
    ["withoutMentor", missingMentors],
    ["withoutPeriod", value.missingPeriod],
    ["withoutSessions", value.withoutSessions],
  ] as const;
  const allConfigured = gaps.every(([, count]) => count === 0);

  const rows = page.items.filter((item) => {
    if (tab === "needsSetup") return needsSetup(item);
    if (tab === "ready") return !needsSetup(item);
    return true;
  });
  const scheduleCaption =
    scheduleRate === null
      ? t("monitoring:notEnough")
      : t("monitoring:scheduleGaugeCaption", {
          done: number(value.scheduleConfigured),
          total: number(total),
        });

  return (
    <div
      className="grid min-w-0 items-stretch gap-4 lg:grid-cols-12"
      aria-label={t("monitoring:operationsAria")}
    >
      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col justify-between gap-4 p-5 lg:col-span-5",
        )}
        style={rise(0)}
      >
        <CardTitle
          title={t("monitoring:opsHealth")}
          aside={<UpdatedAt iso={value.asOfUtc} />}
        />
        <div className="grid grid-cols-3 gap-2">
          <MiniKpi
            icon={Layers}
            value={number(total)}
            label={t("monitoring:operationalClasses")}
            title={t("monitoring:showClassTable")}
            onClick={() => {
              setTab("all");
              showTable();
            }}
          />
          <MiniKpi
            icon={Users}
            value={number(value.uniqueStudents)}
            label={t("monitoring:uniqueStudents")}
            to={coordinatorRoutes.enrollment}
            title={t("monitoring:openEnrollment")}
          />
          <MiniKpi
            icon={CalendarClock}
            value={number(value.upcomingSessions)}
            label={t("monitoring:upcomingSessions")}
            to={coordinatorRoutes.sessions}
            title={t("monitoring:openSessions")}
          />
        </div>
        <ArcGauge
          value={whole(scheduleRate)}
          caption={scheduleCaption}
          label={`${t("monitoring:scheduleConfigured")}: ${scheduleCaption}`}
        />
        <SpecList
          items={[
            {
              label: t("monitoring:inProgressClasses"),
              value: number(value.inProgressClasses),
              to: scoped(coordinatorRoutes.classes, { status: "InProgress" }),
            },
            {
              label: t("monitoring:mentorCoverage"),
              value: `${number(value.mentorAssigned)}/${number(total)}`,
              to: scoped(coordinatorRoutes.classes, { setupIssue: "Mentor" }),
            },
            {
              label: t("monitoring:enrollmentSeats"),
              value: t("monitoring:seatsOfCapacity", {
                seats: number(value.enrollmentSeats),
                capacity: number(value.capacity),
              }),
              to: coordinatorRoutes.enrollment,
            },
            {
              label: t("monitoring:seatUse"),
              value:
                seatRate === null
                  ? t("monitoring:notEnough")
                  : `${number(seatRate)}%`,
            },
            {
              label: t("monitoring:draftClasses"),
              value: number(value.preparationClasses),
            },
            {
              label: t("monitoring:cancelledSessions"),
              value: number(value.cancelledSessions),
              to: coordinatorRoutes.sessions,
            },
          ]}
        />
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col gap-4 p-5 lg:col-span-7",
        )}
        style={rise(1)}
      >
        <CardTitle
          title={t("monitoring:mentorLoad")}
          description={t("monitoring:mentorLoadHelp")}
          aside={
            <span className="text-xs font-medium tabular-nums text-ink-muted">
              {t("monitoring:mentorAssignedPill", {
                done: number(value.mentorAssigned),
                total: number(total),
              })}
            </span>
          }
        />
        {!value.mentorLoad.length ? (
          <WidgetState empty={t("monitoring:noAssigned")} />
        ) : (
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-3 border-b border-line pb-2 text-[11px] font-medium text-ink-muted">
              <span>{t("monitoring:mentor")}</span>
              <span className="pr-[4.75rem] sm:pr-[5.5rem]">
                {t("monitoring:classShareHeader")}
              </span>
            </div>
            <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
              {value.mentorLoad.map((mentor) => {
                const mentorShare = whole(percentage(mentor.classes, total));
                return (
                  <li
                    key={mentor.mentorId}
                    className={cn(
                      rowBase,
                      "-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-2.5 sm:gap-3",
                    )}
                  >
                    <span aria-hidden="true" className={rowIcon}>
                      {initials(mentor.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-[13px] font-medium text-ink">
                        {mentor.name}
                      </p>
                      <p className="m-0 text-[11px] text-ink-muted">
                        {t("monitoring:loadCounts", {
                          classes: number(mentor.classes),
                          seats: number(mentor.enrollmentSeats),
                        })}
                      </p>
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-ink sm:hidden">
                      {mentorShare === null ? "—" : `${mentorShare}%`}
                    </span>
                    <span className="hidden sm:inline-flex">
                      <SegMeter
                        value={percentage(mentor.classes, total)}
                        title={`${t("monitoring:classShare", { name: mentor.name })}: ${number(mentor.classes)}/${number(total)}`}
                      />
                    </span>
                    <Link
                      to={scoped(coordinatorRoutes.classes, {
                        search: mentor.name,
                      })}
                      aria-label={t("monitoring:mentorClassesNamed", {
                        name: mentor.name,
                      })}
                      className={rowAction}
                    >
                      {t("monitoring:viewClasses")}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="mt-auto">
          <Insight label={t("monitoring:summaryLabel")}>
            {t("monitoring:mentorLoadSummary", {
              done: number(value.mentorAssigned),
              total: number(total),
              missing: number(missingMentors),
            })}{" "}
            {t("monitoring:mentorCoverageHelp")}
          </Insight>
        </div>
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col gap-4 p-5 lg:col-span-5 lg:self-start",
        )}
        style={rise(2)}
      >
        <CardTitle
          title={t("monitoring:sessionStatus")}
          description={t("monitoring:sessionStatusHelp")}
          aside={
            <Link to={coordinatorRoutes.sessions} className={rowAction}>
              {t("monitoring:openSessions")}
            </Link>
          }
        />
        <LinkedDonut
          parts={[
            {
              key: "upcoming",
              label: t("common:status.upcoming"),
              value: value.upcomingSessions,
              color: BRAND,
            },
            {
              key: "completed",
              label: t("common:status.completed"),
              value: value.completedSessions,
              color: GREEN,
            },
            {
              key: "cancelled",
              label: t("common:status.cancelled"),
              value: value.cancelledSessions,
              color: SLATE,
            },
          ]}
          selected={session}
          onSelect={setSession}
          centerLabel={t("monitoring:sessions")}
          emptyLabel={t("monitoring:noSessions")}
          legendLabel={t("monitoring:sessionStatus")}
          formatNumber={number}
        />
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col gap-4 p-5 lg:col-span-7 lg:self-start",
        )}
        style={rise(3)}
      >
        <CardTitle
          title={t("monitoring:setupReview")}
          description={t("monitoring:setupHint")}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {gaps.map(([key, count]) => {
            const tone = key === "withoutMentor" ? TONE.Critical : TONE.Warning;
            return (
              <MiniKpi
                key={key}
                icon={GAP_ICON[key]}
                iconColor={count > 0 ? tone.fill : "#94a3b8"}
                value={number(count)}
                label={t(`monitoring:gapFilter.${key}`)}
                to={scoped(coordinatorRoutes.classes, {
                  setupIssue: GAP_ISSUE[key],
                })}
                title={t(`monitoring:${key}`, { count })}
              />
            );
          })}
        </div>
        <div>
          {allConfigured ? (
            <p
              role="note"
              className="m-0 flex items-start gap-2 text-xs"
              style={{ color: TONE.Healthy.fg }}
            >
              <CircleCheck
                size={14}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
              {t("monitoring:allConfigured")}
            </p>
          ) : (
            <Insight label={t("monitoring:summaryLabel")}>
              {gaps
                .filter(([, count]) => count > 0)
                .map(([key, count]) => t(`monitoring:${key}`, { count }))
                .join("; ")}
              .
            </Insight>
          )}
        </div>
      </section>

      <TableCard
        className="bento-rise lg:col-span-12"
        style={rise(4)}
        title={
          <span id={TABLE_ID} className="scroll-mt-28">
            {t("monitoring:capacitySetupCount", { count: page.totalCount })}
          </span>
        }
        tabs={
          <FilterTabs
            value={tab}
            onChange={setTab}
            label={t("monitoring:setupTabs")}
            options={(["all", "needsSetup", "ready"] as const).map((key) => ({
              value: key,
              label: t(`monitoring:setupTab.${key}`),
            }))}
          />
        }
        description={t("monitoring:capacitySetupHelp")}
        footer={<CardPagination page={page} onChange={changePage} />}
      >
        {/* Mobile stacked list: zero horizontal table clipping at 375px. */}
        <div className="md:hidden">
          {!page.items.length ? (
            <p className="m-0 px-4 py-10 text-center text-sm text-ink-muted">
              {t("monitoring:noOperational")}
            </p>
          ) : !rows.length ? (
            <p className="m-0 px-4 py-10 text-center text-sm text-ink-muted">
              {t("monitoring:noRowsOnPage")}
            </p>
          ) : (
            <ul className="m-0 list-none divide-y divide-line p-0">
              {rows.map((item) => {
                const rate = percentage(item.enrollmentSeats, item.capacity);
                const full = item.enrollmentSeats >= item.capacity;
                const setup = (hash: string) =>
                  `${coordinatorRoutes.classSetup(item.classId)}#${hash}`;
                const issues = [
                  item.missingMentor && {
                    key: "mentor",
                    to: setup("mentor"),
                    label: t("monitoring:assignMentor"),
                    critical: true,
                  },
                  item.missingPeriod && {
                    key: "period",
                    to: setup("period"),
                    label: t("monitoring:setPeriod"),
                    critical: false,
                  },
                  (item.missingSchedule ||
                    (item.sessions === 0 && !item.missingPeriod)) && {
                    key: "schedule",
                    to: setup("schedule"),
                    label: t("monitoring:configureSchedule"),
                    critical: false,
                  },
                ].filter(
                  (
                    entry,
                  ): entry is {
                    key: string;
                    to: string;
                    label: string;
                    critical: boolean;
                  } => Boolean(entry),
                );
                return (
                  <li
                    key={item.classId}
                    className="space-y-3 px-4 py-3.5 transition-colors active:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={rowIcon}>
                          <GraduationCap size={15} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <AcademicEntityLink
                            to={coordinatorRoutes.class(item.classId)}
                            className="block truncate text-[13px] font-semibold text-ink hover:text-brand-700 hover:underline"
                          >
                            {item.name}
                          </AcademicEntityLink>
                          <p className="m-0 truncate text-[11px] text-ink-subtle">
                            {item.courseName} · {item.programName}
                          </p>
                        </div>
                      </div>
                      <AcademicEntityLink
                        to={coordinatorRoutes.class(item.classId)}
                        aria-label={t("monitoring:openClassNamed", {
                          name: item.name,
                        })}
                        className={rowAction}
                      >
                        {t("monitoring:openClass")}
                      </AcademicEntityLink>
                    </div>
                    <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-slate-50/80 px-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-subtle">
                          {t("monitoring:mentor")}
                        </dt>
                        <dd
                          className={cn(
                            "m-0 mt-0.5 truncate font-medium",
                            item.mentorName ? "text-ink" : "text-ink-subtle",
                          )}
                        >
                          {item.mentorName ?? t("monitoring:noMentor")}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-subtle">
                          {t("monitoring:sessionsColumn")}
                        </dt>
                        <dd className="m-0 mt-0.5 tabular-nums text-ink">
                          <strong className="font-semibold">
                            {number(item.upcomingSessions)}
                          </strong>{" "}
                          <span className="text-[11px] text-ink-subtle">
                            {t("monitoring:sessionsOfTotal", {
                              total: number(item.sessions),
                            })}
                          </span>
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-subtle">
                          {t("monitoring:seatsColumn")}
                        </dt>
                        <dd className="m-0 mt-0.5 tabular-nums text-ink">
                          <strong
                            className="font-semibold"
                            style={{ color: full ? GREEN : undefined }}
                          >
                            {rate === null ? "—" : `${whole(rate)}%`}
                          </strong>{" "}
                          <span className="text-[11px] text-ink-subtle">
                            {number(item.enrollmentSeats)}/
                            {number(item.capacity)}
                          </span>
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[11px] text-ink-subtle">
                          {t("monitoring:setupColumn")}
                        </dt>
                        <dd className="m-0 mt-0.5">
                          {issues.length === 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                              <span
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full"
                                style={{ background: TONE.Healthy.dot }}
                              />
                              {t("monitoring:ready")}
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              {issues.map((entry, idx) => (
                                <span
                                  key={entry.key}
                                  className="inline-flex items-center gap-1"
                                >
                                  {idx > 0 && (
                                    <span
                                      aria-hidden="true"
                                      className="text-ink-subtle"
                                    >
                                      ·
                                    </span>
                                  )}
                                  <SetupLink
                                    to={entry.to}
                                    critical={entry.critical}
                                  >
                                    {entry.label}
                                  </SetupLink>
                                </span>
                              ))}
                            </div>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <table className={cn(tableBase, "hidden min-w-[760px] md:table")}>
          <caption className="sr-only">{t("monitoring:capacitySetup")}</caption>
          <thead className={theadBase}>
            <tr>
              <th scope="col" className={thBase}>
                {t("monitoring:class")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:mentor")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:seatsColumn")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:sessionsColumn")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:setupColumn")}
              </th>
              <th scope="col" className={thBase}>
                <span className="sr-only">{t("monitoring:actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!page.items.length ? (
              <EmptyRow colSpan={6} label={t("monitoring:noOperational")} />
            ) : !rows.length ? (
              <EmptyRow colSpan={6} label={t("monitoring:noRowsOnPage")} />
            ) : (
              rows.map((item) => {
                const rate = percentage(item.enrollmentSeats, item.capacity);
                const full = item.enrollmentSeats >= item.capacity;
                const setup = (hash: string) =>
                  `${coordinatorRoutes.classSetup(item.classId)}#${hash}`;
                return (
                  <tr key={item.classId} className={rowBase}>
                    <td className={tdBase}>
                      <div className="flex items-center gap-2.5">
                        <span className={rowIcon}>
                          <GraduationCap size={15} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <AcademicEntityLink
                            to={coordinatorRoutes.class(item.classId)}
                            className="text-[13px] font-medium text-ink hover:text-brand-700 hover:underline"
                          >
                            {item.name}
                          </AcademicEntityLink>
                          <p className="m-0 max-w-[230px] truncate text-[11px] text-ink-subtle sm:max-w-[320px]">
                            <AcademicEntityLink
                              to={`${coordinatorRoutes.course(item.courseId)}?programId=${item.programId}`}
                              className={subtleLink}
                            >
                              {item.courseName}
                            </AcademicEntityLink>
                            {" · "}
                            <AcademicEntityLink
                              to={coordinatorRoutes.program(item.programId)}
                              className={subtleLink}
                            >
                              {item.programName}
                            </AcademicEntityLink>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={tdBase}>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 whitespace-nowrap text-xs",
                          item.mentorName ? "text-ink" : "text-ink-subtle",
                        )}
                      >
                        {item.mentorName ? (
                          <UserCheck
                            size={12}
                            aria-hidden="true"
                            className="shrink-0 text-ink-subtle"
                          />
                        ) : (
                          <UserX
                            size={12}
                            aria-hidden="true"
                            className="shrink-0 text-ink-subtle"
                          />
                        )}
                        {item.mentorName ?? t("monitoring:noMentor")}
                      </span>
                    </td>
                    <td className={tdBase}>
                      <MeterCell
                        value={rate}
                        color={full ? GREEN : BRAND}
                        title={t("monitoring:seatFillLabel", {
                          name: item.name,
                        })}
                        detail={`${number(item.enrollmentSeats)}/${number(item.capacity)} ${t("monitoring:enrolled")}`}
                      />
                    </td>
                    <td className={tdBase}>
                      <span className="block text-sm font-semibold tabular-nums text-ink">
                        {number(item.upcomingSessions)}
                      </span>
                      <span className="block whitespace-nowrap text-[11px] text-ink-subtle">
                        {t("monitoring:sessionsOfTotal", {
                          total: number(item.sessions),
                        })}
                      </span>
                    </td>
                    <td className={tdBase}>
                      {!needsSetup(item) ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-ink-muted">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ background: TONE.Healthy.dot }}
                          />
                          {t("monitoring:ready")}
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{
                              background: item.missingMentor
                                ? TONE.Critical.dot
                                : TONE.Warning.dot,
                            }}
                          />
                          {[
                            item.missingMentor && {
                              key: "mentor",
                              to: setup("mentor"),
                              label: t("monitoring:assignMentor"),
                              critical: true,
                            },
                            item.missingPeriod && {
                              key: "period",
                              to: setup("period"),
                              label: t("monitoring:setPeriod"),
                              critical: false,
                            },
                            (item.missingSchedule ||
                              (item.sessions === 0 && !item.missingPeriod)) && {
                              key: "schedule",
                              to: setup("schedule"),
                              label: t("monitoring:configureSchedule"),
                              critical: false,
                            },
                          ]
                            .filter(
                              (
                                entry,
                              ): entry is {
                                key: string;
                                to: string;
                                label: string;
                                critical: boolean;
                              } => Boolean(entry),
                            )
                            .map((entry, idx) => (
                              <span
                                key={entry.key}
                                className="inline-flex items-center gap-1.5"
                              >
                                {idx > 0 && (
                                  <span
                                    aria-hidden="true"
                                    className="text-ink-subtle"
                                  >
                                    ·
                                  </span>
                                )}
                                <SetupLink
                                  to={entry.to}
                                  critical={entry.critical}
                                >
                                  {entry.label}
                                </SetupLink>
                              </span>
                            ))}
                        </div>
                      )}
                    </td>
                    <td className={cn(tdBase, "text-right")}>
                      <AcademicEntityLink
                        to={coordinatorRoutes.class(item.classId)}
                        aria-label={t("monitoring:openClassNamed", {
                          name: item.name,
                        })}
                        className={rowAction}
                      >
                        {t("monitoring:openClass")}
                      </AcademicEntityLink>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableCard>
    </div>
  );
}
