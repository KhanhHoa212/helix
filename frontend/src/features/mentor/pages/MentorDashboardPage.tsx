import { getLocale, useTranslation } from "@/shared/i18n";

import { mentorText } from "@/features/mentor/i18n";

import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  Clock3,
  FolderOpen,
  Layers,
  Users,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { Button, StatusBadge } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { normalizeApiError } from "@/shared/api/apiError";

export default function MentorDashboardPage() {
  useTranslation("mentor");
  const quickActions = [
    {
      icon: BookOpenCheck,
      title: mentorText("openAssignments"),
      detail: mentorText("createReuseAndPublishClassAssignments"),
      path: "/mentor/assignments",
    },
    {
      icon: FolderOpen,
      title: mentorText("materialLibrary"),
      detail: mentorText("manageTeachingResourcesForYourClasses"),
      path: "/mentor/materials",
    },
  ];

  const navigate = useNavigate();
  const { user } = useAuth();
  const overview = useQuery({
    queryKey: ["mentor-overview", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const [classes, sessions, drafts, published] = await Promise.all([
        classesApi.list(
          { mentorId: user!.id, pageNumber: 1, pageSize: 1 },
          { signal },
        ),
        sessionsApi.list(
          {
            mentorId: user!.id,
            status: "Upcoming",
            notEndedOnly: true,
            pageNumber: 1,
            pageSize: 3,
          },
          { signal },
        ),
        assignmentsApi.list(
          { status: "Draft", pageNumber: 1, pageSize: 1 },
          { signal },
        ),
        assignmentsApi.list(
          { status: "Published", pageNumber: 1, pageSize: 1 },
          { signal },
        ),
      ]);
      return { classes, sessions, drafts, published };
    },
  });
  const data = overview.data;
  const next = data?.sessions.items[0];
  const metrics = data
    ? [
        {
          label: mentorText("assignedClasses"),
          value: data.classes.totalCount,
          icon: Users,
          to: "/mentor/classes",
        },
        {
          label: mentorText("upcomingSessions"),
          value: data.sessions.totalCount,
          icon: CalendarDays,
          to: "/mentor/timetable",
        },
        {
          label: mentorText("draftAssignments"),
          value: data.drafts.totalCount,
          icon: Layers,
          to: "/mentor/assignments",
        },
        {
          label: mentorText("publishedAssignments"),
          value: data.published.totalCount,
          icon: BookOpenCheck,
          to: "/mentor/assignments",
        },
      ]
    : [];
  return (
    <div className="grid min-w-0 gap-6">
      <RoleDashboardHero
        layout="community"
        role="mentor"
        eyebrow={mentorText("teachingWorkspace")}
        title={<>{mentorText("welcomeBack")} </>}
        accent={user?.fullName || mentorText("mentor")}
        description={mentorText("dashboardWelcomeDescription")}
        image="/assets/roles/mentor-dashboard.jpg"
        imageAlt={mentorText("anEnglishMentorGuidingLearnersDuringALesson")}
        actions={
          <>
            <Button
              icon={CalendarDays}
              onClick={() =>
                navigate(
                  next
                    ? `/mentor/classes/${next.classId}/sessions/${next.id}`
                    : "/mentor/timetable",
                )
              }
            >
              {next
                ? mentorText("prepareLessonShort")
                : mentorText("viewTimetable")}
            </Button>
            <Button
              variant="ghost"
              className="text-white hover:bg-white/10 hover:text-white"
              onClick={() => navigate("/mentor/classes")}
              trailingIcon={<ArrowRight size={16} aria-hidden="true" />}
            >
              {mentorText("myClasses")}{" "}
            </Button>
          </>
        }
      />
      {overview.isPending ? (
        <SkeletonState />
      ) : overview.isError ? (
        <ErrorState
          error={normalizeApiError(overview.error)}
          onRetry={() => void overview.refetch()}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metrics.map(({ label, value, icon: Icon, to }) => (
              <Link
                key={label}
                to={to}
                className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-white p-4 no-underline transition-colors hover:bg-slate-50 sm:p-5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <span className="grid min-w-0 gap-1">
                  <span className="text-xs leading-5 text-ink-muted">
                    {label}
                  </span>
                  <strong className="text-2xl font-semibold tabular-nums text-ink">
                    {value.toLocaleString(getLocale(), {
                      notation: value >= 10000 ? "compact" : "standard",
                      maximumFractionDigits: 1,
                    })}
                  </strong>
                </span>
              </Link>
            ))}
          </div>
          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <section className="min-w-0 rounded-2xl border border-line bg-white p-5 sm:p-6">
              <header className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-ink">
                  {mentorText("upcomingLessons")}{" "}
                </h2>
                <Link
                  to="/mentor/timetable"
                  className="inline-flex min-h-8 shrink-0 items-center text-sm font-medium text-brand-700 hover:underline"
                >
                  {mentorText("viewTimetable")}{" "}
                </Link>
              </header>
              {data?.sessions.items.length ? (
                <div className="divide-y divide-line">
                  {data.sessions.items.map((session) => (
                    <Link
                      key={session.id}
                      to={`/mentor/classes/${session.classId}/sessions/${session.id}`}
                      className="flex min-w-0 items-start gap-3 rounded-xl py-4 text-ink no-underline transition-colors hover:bg-slate-50"
                    >
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                        <CalendarDays size={20} />
                      </span>
                      <span className="grid min-w-0 flex-1 gap-1">
                        <strong className="break-words text-sm font-semibold">
                          {session.title || session.className}
                        </strong>
                        <span className="text-sm text-ink-muted">
                          {session.className}
                        </span>
                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                          <span>
                            {new Date(
                              session.sessionDate + "T00:00:00",
                            ).toLocaleDateString(getLocale(), {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock3 size={13} />
                            {session.startTime.slice(0, 5)}–
                            {session.endTime.slice(0, 5)}
                          </span>
                        </span>
                      </span>
                      <StatusBadge status={session.status} />
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-sm leading-6 text-ink-muted">
                  <CalendarDays size={24} className="mb-3 text-brand-700" />
                  <p>{mentorText("noUpcomingLessonsScheduled")}</p>
                  <p>{mentorText("yourAssignedSessionsWillAppearHere")}</p>
                </div>
              )}
            </section>
            <section className="min-w-0 rounded-2xl border border-line bg-white p-5 sm:p-6">
              <h2 className="mb-4 text-lg font-semibold text-ink">
                {mentorText("quickActions")}{" "}
              </h2>
              <div className="grid gap-2">
                {quickActions.map(({ icon: Icon, ...item }) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    className="flex min-w-0 items-center gap-3 rounded-xl p-3 text-ink no-underline transition-colors hover:bg-slate-50"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                      <Icon size={18} />
                    </span>
                    <span className="grid min-w-0 flex-1 gap-1">
                      <strong className="text-sm font-semibold">
                        {item.title}
                      </strong>
                      <span className="text-xs leading-5 text-ink-muted">
                        {item.detail}
                      </span>
                    </span>
                    <ArrowRight size={16} className="shrink-0 text-ink-muted" />
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
