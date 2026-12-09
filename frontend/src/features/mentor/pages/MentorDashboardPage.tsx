import { getLocale, useTranslation } from "@/shared/i18n";
import { mentorText } from "@/features/mentor/i18n";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  FolderOpen,
  Layers,
  School,
  Users,
} from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, StatusBadge } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import type { PagedResponse } from "@/shared/types/api";
import type { ClassRecord } from "@/features/coordinator/types";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";

type MentorOverviewSnapshot = {
  classes: PagedResponse<ClassRecord>;
  sessions: PagedResponse<Session>;
  drafts: PagedResponse<Assignment>;
  published: PagedResponse<Assignment>;
};

function readMentorOverview(key: string | null) {
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    const parsed = raw
      ? (JSON.parse(raw) as { savedAt: number; data: MentorOverviewSnapshot })
      : null;
    return parsed && Array.isArray(parsed.data?.sessions?.items)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function saveMentorOverview(
  key: string | null,
  data: MentorOverviewSnapshot,
  savedAt: number,
) {
  if (!key) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ savedAt, data }));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export default function MentorDashboardPage() {
  useTranslation("mentor");

  const quickActions = [
    {
      icon: School,
      title: mentorText("myClasses"),
      path: "/mentor/classes",
      iconClass: "bg-brand-50 text-brand-700",
    },
    {
      icon: BookOpenCheck,
      title: mentorText("assignments"),
      path: "/mentor/assignments",
      iconClass: "bg-amber-50 text-amber-700",
    },
    {
      icon: ClipboardCheck,
      title: mentorText("grading"),
      path: "/mentor/grading",
      iconClass: "bg-emerald-50 text-emerald-700",
    },
    {
      icon: FolderOpen,
      title: mentorText("materialLibrary"),
      path: "/mentor/materials",
      iconClass: "bg-sky-50 text-sky-700",
    },
  ];

  const navigate = useNavigate();
  const { user } = useAuth();
  const storageKey = user?.id ? `helix:mentor-overview:${user.id}` : null;
  const saved = useMemo(() => readMentorOverview(storageKey), [storageKey]);
  const overview = useQuery({
    queryKey: ["mentor-overview", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    initialData: saved?.data,
    initialDataUpdatedAt: saved?.savedAt,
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
            pageSize: 5,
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
      const data: MentorOverviewSnapshot = {
        classes,
        sessions,
        drafts,
        published,
      };
      saveMentorOverview(storageKey, data, Date.now());
      return data;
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
          accent: "bg-brand-50 text-brand-700",
        },
        {
          label: mentorText("upcomingSessions"),
          value: data.sessions.totalCount,
          icon: CalendarDays,
          to: "/mentor/timetable",
          accent: "bg-sky-50 text-sky-700",
        },
        {
          label: mentorText("draftAssignments"),
          value: data.drafts.totalCount,
          icon: Layers,
          to: "/mentor/assignments",
          accent: "bg-amber-50 text-amber-700",
        },
        {
          label: mentorText("publishedAssignments"),
          value: data.published.totalCount,
          icon: BookOpenCheck,
          to: "/mentor/assignments",
          accent: "bg-emerald-50 text-emerald-700",
        },
      ]
    : [];

  return (
    <div className="grid min-w-0 gap-5">
      {/* Compact seamless photo banner matching Coordinator Overview */}
      <section className="relative flex min-h-[176px] items-center overflow-hidden rounded-2xl bg-brand-900 shadow-sm sm:min-h-[196px]">
        <img
          src="/assets/roles/mentor-dashboard.jpg"
          alt={mentorText("anEnglishMentorGuidingLearnersDuringALesson")}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[76%_12%] select-none sm:object-[78%_10%]"
          decoding="async"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-slate-950/60 sm:hidden"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-brand-900 from-30% via-brand-900/80 via-52% to-transparent sm:block"
        />

        <div className="relative z-10 flex w-full flex-col justify-center gap-3 px-6 py-5 sm:max-w-[54%] sm:px-7">
          <div className="min-w-0">
            <p className="m-0 text-xs font-medium text-white/80">
              {mentorText("welcomeBack")}
            </p>
            <h1 className="m-0 mt-0.5 text-xl font-bold leading-tight tracking-tight text-white sm:text-2xl">
              {user?.fullName || mentorText("mentor")}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={CalendarDays}
              className="border-white/15 bg-white text-brand-900 shadow-none hover:bg-brand-50"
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
              size="sm"
              variant="ghost"
              className="border border-white/25 bg-white/10 text-white backdrop-blur-xs hover:bg-white/20 hover:text-white"
              onClick={() => navigate("/mentor/classes")}
              trailingIcon={<ArrowRight size={14} aria-hidden="true" />}
            >
              {mentorText("myClasses")}
            </Button>
          </div>
        </div>
      </section>

      {overview.isPending ? (
        <SkeletonState />
      ) : overview.isError ? (
        <ErrorState
          error={normalizeApiError(overview.error)}
          onRetry={() => void overview.refetch()}
        />
      ) : (
        <>
          {/* Unified hairline-divided 4-column KPI bar */}
          <section className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {metrics.map(({ label, value, icon: Icon, to, accent }) => (
              <Link
                key={label}
                to={to}
                className="group flex min-w-0 items-center justify-between gap-3 px-5 py-4 text-ink no-underline transition-colors hover:bg-surface-hover/70"
              >
                <div className="min-w-0">
                  <p className="m-0 truncate text-xs font-medium text-ink-muted">
                    {label}
                  </p>
                  <p className="m-0 mt-1 text-2xl font-bold leading-none tabular-nums tracking-tight text-ink">
                    {value.toLocaleString(getLocale(), {
                      notation: value >= 10000 ? "compact" : "standard",
                      maximumFractionDigits: 1,
                    })}
                  </p>
                </div>
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-xl transition-transform group-hover:scale-105",
                    accent,
                  )}
                >
                  <Icon size={18} aria-hidden="true" />
                </span>
              </Link>
            ))}
          </section>

          {/* Balanced 2-column grid fitting cleanly in 1 desktop viewport */}
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-12">
            {/* Left: Upcoming Lessons */}
            <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface lg:col-span-7">
              <header className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-3.5">
                <h2 className="m-0 text-sm font-bold text-ink">
                  {mentorText("upcomingLessons")}
                </h2>
                <Link
                  to="/mentor/timetable"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 no-underline hover:underline"
                >
                  {mentorText("viewTimetable")}
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </header>

              {data?.sessions.items.length ? (
                <div className="divide-y divide-line/60">
                  {data.sessions.items.map((session) => {
                    const primaryTitle = session.title || session.className;
                    const showClassSub =
                      Boolean(session.title) &&
                      session.title !== session.className;

                    return (
                      <Link
                        key={session.id}
                        to={`/mentor/classes/${session.classId}/sessions/${session.id}`}
                        className="group flex min-w-0 items-center justify-between gap-3 px-5 py-3.5 text-ink no-underline transition-colors hover:bg-surface-hover/60"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                            <CalendarDays size={16} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <strong className="truncate text-sm font-semibold text-ink group-hover:text-brand-700">
                                {primaryTitle}
                              </strong>
                              {showClassSub ? (
                                <span className="truncate text-xs text-ink-muted">
                                  · {session.className}
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-muted">
                              <span>
                                {new Date(
                                  session.sessionDate + "T00:00:00",
                                ).toLocaleDateString(getLocale(), {
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock3 size={12} aria-hidden="true" />
                                {session.startTime.slice(0, 5)}–
                                {session.endTime.slice(0, 5)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <StatusBadge status={session.status} />
                          <ChevronRight
                            size={15}
                            className="text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
                            aria-hidden="true"
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center px-5 py-10 text-center">
                  <span className="mb-2.5 grid size-10 place-items-center rounded-xl bg-surface-muted text-ink-subtle">
                    <CalendarDays size={18} aria-hidden="true" />
                  </span>
                  <p className="m-0 text-sm font-semibold text-ink">
                    {mentorText("noUpcomingLessonsScheduled")}
                  </p>
                  <p className="m-0 mt-1 text-xs text-ink-muted">
                    {mentorText("yourAssignedSessionsWillAppearHere")}
                  </p>
                </div>
              )}
            </section>

            {/* Right: 2x2 Quick Access tiles matching Coordinator */}
            <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface lg:col-span-5">
              <header className="border-b border-line/70 px-5 py-3.5">
                <h2 className="m-0 text-sm font-bold text-ink">
                  {mentorText("quickActions")}
                </h2>
              </header>
              <div className="grid grid-cols-2 gap-2.5 p-4">
                {quickActions.map(({ icon: Icon, title, path, iconClass }) => (
                  <Link
                    key={path}
                    to={path}
                    className="group flex min-w-0 items-center gap-3 rounded-xl border border-line/80 bg-surface-muted/40 p-3 text-ink no-underline transition-colors hover:border-brand-300 hover:bg-surface-hover/70"
                  >
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-xl",
                        iconClass,
                      )}
                    >
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink group-hover:text-brand-700">
                      {title}
                    </span>
                    <ChevronRight
                      size={14}
                      className="shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
                      aria-hidden="true"
                    />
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
