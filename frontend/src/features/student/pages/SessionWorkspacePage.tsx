import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  FolderOpen,
  MessageSquare,
  PenLine,
  PlayCircle,
  Video,
  X,
} from "lucide-react";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import type { Assignment } from "@/features/assignments/types";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { AttendanceHistoryRow } from "@/features/attendance/types";
import { useAuth } from "@/features/auth/AuthContext";
import {
  classMessageKeys,
  classMessagesApi,
} from "@/features/class-messages/api/classMessagesApi";
import { ClassQaPanel } from "@/features/class-messages/components/ClassQaPanel";
import { SessionResources } from "@/features/materials/components/SessionResources";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import {
  loadClassMaterials,
  loadClassSessions,
  loadClassTasks,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { ClassCoursework } from "@/features/student/components/ClassCoursework";
import { ClassMaterialIndex } from "@/features/student/components/ClassMaterialIndex";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import type { PhinGuideStep } from "@/features/student/guide/StudentPhinGuide";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import {
  compactDate,
  isSubmitted,
  sessionInstant,
  shortDayMonth,
  shortMonthLabel,
  useNow,
  vnDateKey,
} from "@/features/student/home/homeTime";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

type RailFilter = "all" | "past" | "upcoming";
type WorkspaceView =
  | "session"
  | "materials"
  | "tasks"
  | "messages"
  | "attendance";

const card = "rounded-2xl border border-line bg-surface";
const iconButton =
  "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line-dark bg-surface text-ink transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-45";

const isMeetingLink = (link?: string | null) =>
  Boolean(link && /^https?:\/\//i.test(link));
const taskPath = (a: Assignment) =>
  `/student/assignments/${a.id}${a.hasInteractiveExercise ? "/exercise" : ""}`;

function displayHostPath(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
}

export default function SessionWorkspacePage() {
  const params = useParams();
  return (
    <ClassSessionSpace
      key={params.classId}
      rawClassId={params.classId}
      rawSessionId={params.sessionId}
    />
  );
}

function ClassSessionSpace({
  rawClassId,
  rawSessionId,
}: {
  rawClassId?: string;
  rawSessionId?: string;
}) {
  const { t } = useTranslation("classSpace");
  const { t: tm } = useTranslation("materials");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const now = useNow();
  const classId = Number(rawClassId);
  const sessionId = Number(rawSessionId);
  const valid = [rawClassId, rawSessionId].every(
    (v) =>
      /^\d+$/.test(v || "") && Number.isSafeInteger(Number(v)) && Number(v) > 0,
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const requestedView = searchParams.get("view");

  const view: WorkspaceView =
    requestedView === "materials" ||
    requestedView === "tasks" ||
    requestedView === "messages" ||
    requestedView === "attendance"
      ? requestedView
      : requestedTab === "grades" || requestedTab === "tasks"
        ? "tasks"
        : requestedTab === "materials"
          ? "materials"
          : requestedTab === "attendance"
            ? "attendance"
            : "session";

  const initialCourseworkStatus =
    requestedTab === "grades" ? ("graded" as const) : undefined;

  const setView = (next: WorkspaceView) => {
    const query = new URLSearchParams(searchParams);
    query.set("view", next);
    if (next !== "session") query.delete("tab");
    query.delete("materialId");
    query.delete("taskId");
    setSearchParams(query, { replace: true });
  };

  const dayLabels = useMemo(
    () => ({
      today: t("today"),
      tomorrow: t("tomorrow"),
      yesterday: t("yesterday"),
    }),
    [t],
  );

  const ready = valid;
  const classSessions = useApiResource(
    (signal) => loadClassSessions(classId, signal),
    [classId],
    {
      enabled: ready,
      queryKey: studentClassKeys.sessions(classId),
      staleTime: 60_000,
    },
  );
  const classTasks = useApiResource(
    (signal) => loadClassTasks(classId, signal),
    [classId],
    {
      enabled: ready,
      queryKey: studentClassKeys.tasks(classId),
      staleTime: 60_000,
    },
  );
  const classMaterials = useApiResource(
    (signal) => loadClassMaterials(classId, queryClient, signal),
    [classId],
    {
      enabled: ready,
      queryKey: studentClassKeys.materials(classId),
      staleTime: 60_000,
    },
  );
  const classAttendance = useApiResource(
    async (signal) => {
      const records = await collectPagedItems((pageNumber) =>
        attendanceApi.history(
          classId,
          { pageNumber, pageSize: 100 },
          { signal },
        ),
      );
      return new Map(
        records
          .filter((row) => row.studentId === user?.id)
          .map((row) => [row.sessionId, row]),
      );
    },
    [classId, user?.id],
    {
      enabled: ready && Boolean(user?.id),
      queryKey: ["student-class-attendance", classId, user?.id],
      staleTime: 60_000,
    },
  );
  const unreadMessagesQuery = useQuery({
    queryKey: classMessageKeys.unreadCount(classId),
    queryFn: ({ signal }) => classMessagesApi.getUnreadCount(classId, signal),
    enabled: ready && view !== "messages",
    staleTime: 20_000,
    refetchInterval: 25_000,
  });
  const unreadMessages =
    view === "messages" ? 0 : (unreadMessagesQuery.data ?? 0);

  const slots = useMemo(
    () =>
      [...(classSessions.data ?? [])]
        .filter((s) => s.status !== "Cancelled")
        .sort(
          (a, b) =>
            sessionInstant(a, "start") - sessionInstant(b, "start") ||
            a.id - b.id,
        ),
    [classSessions.data],
  );
  const fromRail = slots.find((s) => s.id === sessionId);
  // For students, GET /sessions?classId=... returns the exact same fields as GET /sessions/:id.
  // Only fetch the single session if it is missing from the loaded class schedule.
  const session = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    {
      enabled: valid && !classSessions.loading && !fromRail,
      queryKey: ["session-detail", sessionId],
      staleTime: 60_000,
    },
  );
  const allTasks = useMemo(
    () => (classTasks.data ?? []).filter((a) => a.status !== "Draft"),
    [classTasks.data],
  );

  if (!valid)
    return (
      <EmptyState title={t("invalidTitle")} description={t("invalidBody")} />
    );
  const shown = session.data?.id === sessionId ? session.data : fromRail;
  if (session.error && !shown)
    return <ErrorState error={session.error} onRetry={session.reload} />;
  if (!shown) return <SkeletonState rows={6} />;
  if (shown.classId !== classId)
    return (
      <EmptyState title={t("notFoundTitle")} description={t("notFoundBody")} />
    );

  const current = { ...fromRail, ...shown } as Session;
  const start = sessionInstant(current, "start");
  const end = sessionInstant(current, "end");
  const ended = now >= end;
  const live = now >= start && !ended;
  const minutesToStart = Math.ceil((start - now) / 60_000);
  const hasMeetingLink = isMeetingLink(current.meetingLink);
  const hasOnlineRoom = Boolean(current.hasMeetingLink) || hasMeetingLink;
  const hasRecordingLink = isMeetingLink(current.recordingLink);
  const cancelled = current.status === "Cancelled";
  const joinable = hasMeetingLink && !ended && !cancelled;
  const index = slots.findIndex((s) => s.id === current.id);
  const number = current.classSessionNumber ?? (index >= 0 ? index + 1 : null);
  const total = slots.length || 1;
  const doneCount = slots.filter((s) => sessionInstant(s, "end") <= now).length;
  const percent = Math.round((doneCount / total) * 100);
  const previous = index > 0 ? slots[index - 1] : null;
  const next = index >= 0 && index < slots.length - 1 ? slots[index + 1] : null;
  const sessionTasks = allTasks.filter((a) => a.sessionId === current.id);
  const overdue = (a: Assignment) =>
    !isSubmitted(a) && Date.parse(a.deadline) <= now;
  const todo = sessionTasks.filter((a) => !isSubmitted(a));
  const lateTasks = todo.filter(overdue);
  const currentSessionMaterials = classMaterials.data?.get(sessionId) ?? [];
  const materialCount = classMaterials.data
    ? currentSessionMaterials.length
    : (current.materialsCount ?? 0);
  const totalMaterialsCount = classMaterials.data
    ? Array.from(classMaterials.data.values()).reduce(
        (sum, items) => sum + items.length,
        0,
      )
    : slots.reduce((sum, slot) => sum + (slot.materialsCount ?? 0), 0);
  const owesWork = new Set(allTasks.filter(overdue).map((a) => a.sessionId));

  const attendanceMap =
    classAttendance.data ?? new Map<number, AttendanceHistoryRow>();
  const rawAttendance = attendanceMap.get(current.id)?.status;
  const normalizedAttendance =
    rawAttendance === "Present" || rawAttendance === "Late"
      ? "Present"
      : rawAttendance === "Absent" || rawAttendance === "Excused"
        ? "Absent"
        : null;

  const timing =
    current.status === "Cancelled"
      ? { label: t("status.cancelled"), tone: "mute" as const }
      : live
        ? { label: t("status.live"), tone: "live" as const }
        : ended
          ? { label: t("status.ended"), tone: "mute" as const }
          : minutesToStart <= 24 * 60
            ? {
                label:
                  minutesToStart < 60
                    ? t("status.startsInMinutes", { count: minutesToStart })
                    : t("status.startsInHours", {
                        count: Math.round(minutesToStart / 60),
                      }),
                tone: "soon" as const,
              }
            : { label: t("status.upcoming"), tone: "info" as const };

  const join = () =>
    window.open(current.meetingLink ?? "", "_blank", "noopener,noreferrer");
  const openSlot = (s: Session) => navigate(studentSlotPath(s.classId, s.id));

  const phin = live
    ? {
        line: t("phin.live"),
        mood: "excited" as const,
        action: joinable
          ? {
              label: t("join"),
              icon: <Video className="h-3.5 w-3.5" />,
              onClick: join,
            }
          : undefined,
      }
    : lateTasks[0]
      ? {
          line: t("phin.overdue", { title: lateTasks[0].title }),
          mood: "worried" as const,
          action: {
            label: t("openTask"),
            icon: <PenLine className="h-3.5 w-3.5" />,
            onClick: () => navigate(taskPath(lateTasks[0])),
          },
        }
      : todo[0]
        ? {
            line: t("phin.todo", { count: todo.length }),
            mood: "happy" as const,
            action: {
              label: t("openTask"),
              icon: <PenLine className="h-3.5 w-3.5" />,
              onClick: () => navigate(taskPath(todo[0])),
            },
          }
        : {
            line: t("phin.default", { number: number ?? "" }),
            mood: "happy" as const,
            action: undefined,
          };

  const steps: PhinGuideStep[] = [
    {
      target: "[data-guide='rail']",
      title: t("guide.railTitle"),
      body: t("guide.railBody"),
    },
    {
      target: "[data-guide='join']",
      title: t("guide.joinTitle"),
      body: t("guide.joinBody"),
    },
    {
      target: "[data-guide='nav']",
      title: t("guide.tabsTitle"),
      body: t("guide.tabsBody"),
    },
  ];

  const compactSessionDate = compactDate(current.sessionDate, now, dayLabels);
  const focusMaterialId = Number(searchParams.get("materialId")) || undefined;
  const focusAssignmentId = Number(searchParams.get("taskId")) || undefined;

  const navItems: Array<{
    key: WorkspaceView;
    label: string;
    icon: typeof CalendarDays;
    count: number | null;
    iconBg: string;
    activePill: string;
  }> = [
    {
      key: "session",
      label: t("classLessons"),
      icon: CalendarDays,
      count: classSessions.loading ? null : slots.length,
      iconBg: "bg-brand-600 text-white",
      activePill: "border-brand-300 bg-brand-50 text-brand-800",
    },
    {
      key: "materials",
      label: t("tab.materials"),
      icon: FolderOpen,
      count: totalMaterialsCount,
      iconBg: "bg-sky-600 text-white",
      activePill: "border-sky-300 bg-sky-50 text-sky-800",
    },
    {
      key: "tasks",
      label: t("workAndGrades"),
      icon: ClipboardList,
      count: classTasks.loading ? null : allTasks.length,
      iconBg: "bg-amber-500 text-white",
      activePill: "border-amber-300 bg-amber-50 text-amber-800",
    },
    {
      key: "messages",
      label: t("askMentor"),
      icon: MessageSquare,
      count: unreadMessages > 0 ? unreadMessages : null,
      iconBg: "bg-cyan-600 text-white",
      activePill: "border-cyan-300 bg-cyan-50 text-cyan-800",
    },
    {
      key: "attendance",
      label: t("classAttendanceReport"),
      icon: CheckCircle2,
      count: null,
      iconBg: "bg-emerald-600 text-white",
      activePill: "border-emerald-300 bg-emerald-50 text-emerald-800",
    },
  ];

  return (
    <div
      data-workspace-scroll
      className="scrollbar-hover h-full min-h-0 w-full overflow-y-auto bg-transparent"
    >
      <div
        className={cn(
          "mx-auto flex w-full max-w-[2048px] flex-col px-4 pt-4 sm:px-6 lg:px-[clamp(40px,3.8vw,72px)]",
          view === "messages" ? "pb-4 lg:pb-6" : "pb-20 lg:pb-10",
        )}
      >
        {/* 1 · Clean Class Header (EduNext-inspired: Class Title left, Mentor right) */}
        <header className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <Link
                to="/student/courses"
                className="inline-flex min-h-8 items-center gap-1 rounded-lg pr-2 text-xs font-medium text-ink-muted transition-colors hover:text-brand-700"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                {t("myClasses")}
              </Link>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="min-w-0 truncate text-2xl font-bold tracking-tight text-ink">
                  {current.className}
                </h1>
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
                  {doneCount}/{total} {t("classLessons").toLowerCase()}
                </span>
              </div>
            </div>

            <p className="text-xs text-ink-muted">
              <span className="text-ink-subtle">{t("mentorLabel")}</span>{" "}
              <strong className="font-semibold text-ink">
                {current.mentorName}
              </strong>
            </p>
          </div>

          {/* 2 · Big Vibrant Squircle Icon Section Bar */}
          <nav
            data-guide="nav"
            aria-label={t("classSections")}
            className="scrollbar-none flex items-center gap-2 overflow-x-auto pb-1"
          >
            {navItems.map(
              ({ key, label, icon: Icon, count, iconBg, activePill }) => {
                const active = view === key;
                return (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={active}
                    onClick={() => setView(key)}
                    className={cn(
                      "inline-flex h-12 shrink-0 items-center gap-2.5 rounded-2xl border px-3 text-sm font-semibold transition-all",
                      active
                        ? cn(activePill, "shadow-xs")
                        : "border-line bg-surface text-ink hover:bg-surface-hover",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-8 w-8 shrink-0 place-items-center rounded-xl",
                        iconBg,
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>{label}</span>
                    {count !== null && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold tabular-nums text-ink-muted">
                        {count}
                      </span>
                    )}
                  </button>
                );
              },
            )}
          </nav>
        </header>

        {/* 3 · Session View: Sleek Rail + Redesigned Session Card */}
        {view === "session" && (
          <div className="mt-4 mb-5 flex min-w-0 flex-col items-start gap-5 min-[900px]:flex-row">
            <SessionRail
              slots={slots}
              loading={classSessions.loading}
              error={classSessions.error}
              onRetry={classSessions.reload}
              currentId={current.id}
              now={now}
              dayLabels={dayLabels}
              owesWork={owesWork}
              doneCount={doneCount}
              percent={percent}
              onOpen={openSlot}
              attendance={attendanceMap}
              attendanceError={classAttendance.error}
              onRetryAttendance={classAttendance.reload}
            />

            <section
              className={cn(
                card,
                "w-full min-w-0 flex-1 self-start divide-y divide-line overflow-hidden",
              )}
            >
              {/* Session Header (Prominent Session Number Tile + Title + Time + Prev/Next) */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5 sm:py-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-brand-200 bg-brand-50 text-center text-brand-700">
                    <div>
                      <div className="text-xl font-bold leading-5 tabular-nums">
                        {number ?? current.sessionDate.slice(8, 10)}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold leading-3 text-brand-700/80">
                        {current.sessionDate.slice(8, 10)}{" "}
                        {shortMonthLabel(current.sessionDate)}
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-lg font-bold text-ink">
                        {current.title ||
                          t("sessionFallback", { number: number ?? "" })}
                      </h2>
                      <Pill tone={timing.tone}>{timing.label}</Pill>
                      {normalizedAttendance && (
                        <Pill
                          tone={
                            normalizedAttendance === "Present"
                              ? "live"
                              : "danger"
                          }
                        >
                          {t(`attendance.${normalizedAttendance}`)}
                        </Pill>
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-muted sm:text-sm">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock
                          className="h-4 w-4 text-ink-subtle"
                          aria-hidden
                        />
                        {compactSessionDate} · {current.startTime.slice(0, 5)}–
                        {current.endTime.slice(0, 5)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!previous}
                    onClick={() => previous && openSlot(previous)}
                    aria-label={t("previousSession")}
                    className={iconButton}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!next}
                    onClick={() => next && openSlot(next)}
                    aria-label={t("nextSession")}
                    className={iconButton}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Dedicated Google Meet & Recording Strip (Always clear & student-friendly) */}
              <div
                data-guide="join"
                className="flex flex-wrap items-center justify-between gap-3 bg-surface-muted/45 px-4 py-3.5 sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "grid h-11 w-11 shrink-0 place-items-center rounded-xl",
                      hasOnlineRoom
                        ? "bg-emerald-600 text-white"
                        : "bg-surface-muted text-ink-muted",
                    )}
                  >
                    <Video className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {t("googleMeetRoom")}
                      </p>
                      {hasOnlineRoom && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                            aria-hidden="true"
                          />
                          {t("googleMeetReady")}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">
                      {hasMeetingLink ? (
                        <>
                          <a
                            href={current.meetingLink!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-brand-700 underline-offset-2 hover:underline"
                          >
                            {displayHostPath(current.meetingLink!)}
                          </a>
                          <span>
                            {" · "}
                            {cancelled
                              ? t("status.cancelled")
                              : ended
                                ? t("status.ended")
                                : live
                                  ? t("status.live")
                                  : t("status.upcoming")}
                          </span>
                        </>
                      ) : hasOnlineRoom ? (
                        `${t("online")} · ${
                          cancelled
                            ? t("status.cancelled")
                            : ended
                              ? t("status.ended")
                              : t("status.upcoming")
                        }`
                      ) : (
                        t("googleMeetWaiting")
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {hasRecordingLink && (
                    <a
                      href={current.recordingLink!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 min-w-[128px] items-center justify-center gap-1.5 rounded-xl border border-line-dark bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                    >
                      <PlayCircle
                        className="h-4 w-4 text-brand-600"
                        aria-hidden="true"
                      />
                      {t("watchRecording")}
                    </a>
                  )}
                  {hasOnlineRoom && !ended && !cancelled ? (
                    <button
                      type="button"
                      disabled={!joinable}
                      onClick={join}
                      className="inline-flex h-9 min-w-[144px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-subtle"
                    >
                      <Video className="h-4 w-4" aria-hidden="true" />
                      {t("joinGoogleMeet")}
                    </button>
                  ) : hasMeetingLink ? (
                    <a
                      href={current.meetingLink!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-line-dark bg-surface px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-surface-hover"
                    >
                      <ExternalLink
                        className="h-4 w-4 text-brand-600"
                        aria-hidden="true"
                      />
                      {t("openMeetLink")}
                    </a>
                  ) : null}
                </div>
              </div>

              {/* Optional mentor notes */}
              {current.notes && (
                <div className="px-4 py-3 sm:px-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                    {t("sessionNotes")}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-muted">
                    {current.notes}
                  </p>
                </div>
              )}

              {/* Section: MATERIALS (EduNext uppercase heading + big colored squircle icons) */}
              <div className="space-y-3 p-4 sm:px-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                    {t("sessionMaterials")}
                    {!classMaterials.loading && ` (${materialCount})`}
                  </h3>
                  {totalMaterialsCount > materialCount && (
                    <button
                      type="button"
                      onClick={() => setView("materials")}
                      className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {t("tab.materials")} ({totalMaterialsCount})
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {materialCount > 0 ||
                classMaterials.loading ||
                classMaterials.error ? (
                  <SessionResources
                    key={sessionId}
                    sessionId={sessionId}
                    focusMaterialId={focusMaterialId}
                    prefetchedItems={currentSessionMaterials}
                    prefetchedLoading={classMaterials.loading}
                    prefetchedError={classMaterials.error}
                    onRetryPrefetched={classMaterials.reload}
                    hideTitle
                    compact
                  />
                ) : (
                  <div className="flex items-center gap-3 py-1">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
                      <FolderOpen className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="text-sm text-ink-muted">
                      {tm("sessionEmpty")}
                    </p>
                  </div>
                )}
              </div>

              {/* Section: ASSIGNMENTS */}
              <div className="space-y-3 p-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                    {t("sessionWork")}
                    {!classTasks.loading && ` (${sessionTasks.length})`}
                  </h3>
                  {allTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setView("tasks")}
                      className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {t("viewAllClassWork", { count: allTasks.length })}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {classTasks.loading ? (
                  <SkeletonState rows={2} />
                ) : classTasks.error ? (
                  <ErrorState
                    error={classTasks.error}
                    onRetry={classTasks.reload}
                  />
                ) : sessionTasks.length > 0 ? (
                  <ClassCoursework
                    tasks={allTasks}
                    sessions={slots}
                    sessionId={sessionId}
                    focusAssignmentId={focusAssignmentId}
                    compact
                  />
                ) : (
                  <div className="flex items-center gap-3 py-1">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="text-sm text-ink-muted">
                      {t("noSessionTasks")}
                    </p>
                  </div>
                )}
              </div>

              {/* Section: QUICK ASK MENTOR CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-600 text-white">
                    <MessageSquare className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {t("sessionQaPrompt", { number: number ?? "" })}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {t("sessionQaSub")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setView("messages")}
                  className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-line-dark bg-surface px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover sm:w-[144px]"
                >
                  {t("askMentor")}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          </div>
        )}

        {/* 4 · Class-Level Views: Materials / Work & Grades / Ask Mentor / Attendance */}
        {view !== "session" && (
          <section
            className={cn(
              card,
              view === "messages"
                ? "mt-4 h-[calc(100dvh-244px)] min-h-[540px] max-h-[820px] min-w-0 shrink-0 overflow-hidden"
                : "mt-4 mb-5 min-w-0 shrink-0 overflow-hidden",
            )}
          >
            {view === "materials" &&
              (classSessions.loading ? (
                <div className="p-4">
                  <SkeletonState />
                </div>
              ) : classSessions.error ? (
                <div className="p-4">
                  <ErrorState
                    error={classSessions.error}
                    onRetry={classSessions.reload}
                  />
                </div>
              ) : (
                <ClassMaterialIndex
                  classId={classId}
                  slots={slots}
                  prefetchedBySession={classMaterials.data}
                  prefetchedLoading={classMaterials.loading}
                  prefetchedError={classMaterials.error}
                  onRetryPrefetched={classMaterials.reload}
                  onOpen={(slot, materialId) =>
                    navigate(
                      `${studentSlotPath(classId, slot.id)}?tab=materials&materialId=${materialId}`,
                    )
                  }
                />
              ))}

            {view === "tasks" &&
              (classTasks.loading ? (
                <div className="p-4">
                  <SkeletonState />
                </div>
              ) : classTasks.error ? (
                <div className="p-4">
                  <ErrorState
                    error={classTasks.error}
                    onRetry={classTasks.reload}
                  />
                </div>
              ) : (
                <ClassCoursework
                  tasks={allTasks}
                  sessions={slots}
                  initialStatus={initialCourseworkStatus}
                />
              ))}

            {view === "messages" && (
              <ClassQaPanel
                classId={classId}
                partnerName={current.mentorName}
                classNameLabel={current.className}
                role="student"
              />
            )}

            {view === "attendance" && (
              <div className="p-4 sm:p-5">
                {classSessions.loading ? (
                  <SkeletonState />
                ) : classSessions.error ? (
                  <ErrorState
                    error={classSessions.error}
                    onRetry={classSessions.reload}
                  />
                ) : (
                  <StudentAttendanceReport
                    classes={[
                      {
                        classId,
                        className: current.className,
                        mentorName: current.mentorName,
                        sessions: slots,
                      },
                    ]}
                    initialClassId={classId}
                    showClassFilter={false}
                    prefetchedByClass={
                      classAttendance.data
                        ? new Map([[classId, classAttendance.data]])
                        : undefined
                    }
                  />
                )}
              </div>
            )}
          </section>
        )}

        <PhinPageContextBridge
          syncKey={`student-class:${classId}:${current.className}:${current.mentorName ?? ""}:${view}:${phin.mood}:${phin.line}`}
          data={{
            key: "student-class",
            mood: phin.mood,
            classId,
            classNameLabel: current.className,
            partnerName: current.mentorName,
            guideKey: "class-session",
            noteLine: phin.line,
            tipText: t("phin.tip"),
            steps,
            primaryAction: phin.action,
            hideChatEntry: view === "messages",
            avoidBottomRightComposer: view === "messages",
            onExpandFullChat: () => setView("messages"),
          }}
        />
      </div>
    </div>
  );
}

function Pill({
  tone,
  children,
}: {
  tone: "live" | "soon" | "info" | "mute" | "danger";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold",
        {
          live: "bg-emerald-50 text-emerald-700",
          soon: "bg-amber-50 text-amber-700",
          info: "bg-brand-50 text-brand-700",
          mute: "bg-slate-100 text-ink-muted",
          danger: "bg-red-50 text-red-700",
        }[tone],
      )}
    >
      {tone === "live" && (
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      )}
      {children}
    </span>
  );
}

function SessionRail({
  slots,
  loading,
  error,
  onRetry,
  currentId,
  now,
  dayLabels,
  owesWork,
  doneCount,
  percent,
  attendance,
  attendanceError,
  onRetryAttendance,
  onOpen,
}: {
  slots: Session[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  currentId: number;
  now: number;
  dayLabels: { today: string; tomorrow: string; yesterday: string };
  owesWork: Set<number | null | undefined>;
  doneCount: number;
  percent: number;
  attendance: Map<number, AttendanceHistoryRow>;
  attendanceError: unknown;
  onRetryAttendance: () => void;
  onOpen: (s: Session) => void;
}) {
  const { t } = useTranslation("classSpace");
  const [filter, setFilter] = useState<RailFilter>("all");
  const today = vnDateKey(now);

  const shown = slots.filter((s) => {
    const past = sessionInstant(s, "end") <= now;
    return filter === "all" || (filter === "past" ? past : !past);
  });
  const months = [...new Set(shown.map((s) => s.sessionDate.slice(0, 7)))];

  const desktopRailRef = useRef<HTMLDivElement>(null);
  const mobileRailRef = useRef<HTMLDivElement>(null);
  const hasCenteredInitialRef = useRef(false);

  // Adjust ONLY the rail's own scroll offset (never scroll outer page); never jump visible items.
  useEffect(() => {
    if (!slots.length) return;
    const isInitial = !hasCenteredInitialRef.current;
    hasCenteredInitialRef.current = true;

    const syncContainer = (box: HTMLDivElement | null, horizontal: boolean) => {
      if (!box || box.clientWidth === 0 || box.clientHeight === 0) return;
      const el = box.querySelector<HTMLElement>('[aria-current="page"]');
      if (!el) return;
      const br = box.getBoundingClientRect();
      const er = el.getBoundingClientRect();

      if (horizontal) {
        if (isInitial) {
          box.scrollLeft += er.left - br.left - (br.width - er.width) / 2;
        } else if (er.left < br.left + 8) {
          box.scrollLeft -= br.left + 8 - er.left;
        } else if (er.right > br.right - 8) {
          box.scrollLeft += er.right - (br.right - 8);
        }
      } else if (isInitial) {
        box.scrollTop += er.top - br.top - (br.height - er.height) / 2;
      } else if (er.top < br.top + 8) {
        box.scrollTop -= br.top + 8 - er.top;
      } else if (er.bottom > br.bottom - 8) {
        box.scrollTop += er.bottom - (br.bottom - 8);
      }
    };

    syncContainer(desktopRailRef.current, false);
    syncContainer(mobileRailRef.current, true);
  }, [currentId, slots.length]);

  const row = (s: Session, compact = false) => {
    const past = sessionInstant(s, "end") <= now;
    const rawMark = attendance.get(s.id)?.status;
    const mark =
      rawMark === "Late"
        ? "Present"
        : rawMark === "Excused"
          ? "Absent"
          : rawMark;
    const present = mark === "Present";
    const absent = mark === "Absent";
    const active = s.id === currentId;
    const isToday = s.sessionDate === today;
    const online = Boolean(s.hasMeetingLink) || isMeetingLink(s.meetingLink);
    const n = s.classSessionNumber ?? slots.indexOf(s) + 1;
    const shortDate = compactDate(s.sessionDate, now, dayLabels, false);

    if (compact) {
      return (
        <button
          key={s.id}
          type="button"
          onClick={() => onOpen(s)}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative flex shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-xs transition-colors",
            active
              ? "border-brand-600 bg-brand-50 font-semibold text-brand-700"
              : "border-line bg-surface text-ink-muted hover:bg-surface-hover",
          )}
        >
          <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
            {present && (
              <Check className="h-3 w-3 text-emerald-700" aria-hidden />
            )}
            {absent && <X className="h-3 w-3 text-red-700" aria-hidden />}
            <span className="sr-only">
              {mark ? t(`attendance.${mark}`) : t("attendance.pending")}
            </span>
            {shortDayMonth(s.sessionDate)}
          </span>
          <span className="inline-flex items-center gap-1">
            {t("sessionShort", { number: n })}
            {online && (
              <Video
                className="h-3 w-3 shrink-0 text-emerald-600"
                aria-label={t("online")}
              />
            )}
          </span>
          {owesWork.has(s.id) && (
            <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
          )}
        </button>
      );
    }

    return (
      <button
        key={s.id}
        type="button"
        onClick={() => onOpen(s)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors",
          active
            ? "border-line-dark bg-surface-muted shadow-xs"
            : "border-transparent hover:bg-surface-hover",
        )}
      >
        {active && (
          <span
            className="absolute inset-y-2 left-0.5 w-1 rounded-full bg-brand-600"
            aria-hidden="true"
          />
        )}
        <span
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-full",
            present
              ? "bg-emerald-600 text-white"
              : absent
                ? "bg-red-500 text-white"
                : active
                  ? "border-[1.5px] border-ink bg-surface text-xs font-bold text-ink"
                  : "border border-line-dark bg-surface text-xs font-semibold text-ink-muted",
          )}
        >
          {present ? (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          ) : absent ? (
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <span className="tabular-nums">{n}</span>
          )}
          <span className="sr-only">
            {mark ? t(`attendance.${mark}`) : t("attendance.pending")}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-semibold leading-tight text-ink">
            <span className="truncate">{t("sessionShort", { number: n })}</span>
            {online && (
              <span
                className="inline-flex shrink-0 items-center text-emerald-600"
                title={t("online")}
                aria-label={t("online")}
              >
                <Video className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-xs leading-tight tabular-nums text-ink-muted">
            {isToday && !past ? (
              <span className="font-semibold text-amber-700">
                {t("today")} · {s.startTime.slice(0, 5)}
              </span>
            ) : (
              `${shortDate} · ${s.startTime.slice(0, 5)}`
            )}
          </span>
        </span>
        {owesWork.has(s.id) && (
          <span
            className="h-2 w-2 shrink-0 rounded-full bg-red-500"
            title={t("owesWork")}
          />
        )}
      </button>
    );
  };

  return (
    <aside
      data-guide="rail"
      aria-label={t("railTitle")}
      className={cn(
        card,
        "w-full min-w-0 shrink-0 self-start p-3.5 min-[900px]:sticky min-[900px]:top-2 min-[900px]:w-60",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{t("railTitle")}</h2>
        <span className="text-xs font-medium tabular-nums text-ink-muted">
          {t("railProgress", { done: doneCount, total: slots.length })}
        </span>
      </div>

      {Boolean(attendanceError) && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {t("attendanceReadError")}{" "}
          <button
            type="button"
            onClick={onRetryAttendance}
            className="min-h-8 underline"
          >
            {t("retryAttendance")}
          </button>
        </p>
      )}

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-brand-600"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div
        role="tablist"
        aria-label={t("railFilter")}
        className="mt-3 grid grid-cols-3 rounded-xl bg-surface-muted p-1 text-xs font-semibold"
      >
        {(["all", "past", "upcoming"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              "min-h-7 rounded-lg px-1 py-1 transition-colors",
              filter === key
                ? "bg-surface text-ink shadow-sm"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {t(`railFilters.${key}`)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-3">
          <SkeletonState rows={4} />
        </div>
      ) : error ? (
        <div className="mt-3">
          <ErrorState error={error as { message?: string }} onRetry={onRetry} />
        </div>
      ) : shown.length === 0 ? (
        <p className="mt-4 text-center text-xs text-ink-muted">
          {t("railEmpty")}
        </p>
      ) : (
        <>
          <div
            ref={mobileRailRef}
            data-rail-scroll
            className="scrollbar-none relative mt-3 flex gap-2 overflow-x-auto pb-1 min-[900px]:hidden"
          >
            {shown.map((s) => row(s, true))}
          </div>
          <div
            ref={desktopRailRef}
            data-rail-scroll
            className="scrollbar-hover relative mt-3 hidden max-h-[calc(100dvh-16rem)] space-y-3 overflow-y-auto px-0.5 py-0.5 pr-1.5 min-[900px]:block"
          >
            {months.map((month) => (
              <div key={month} className="space-y-1">
                <p className="px-2 text-xs font-semibold tabular-nums text-ink-subtle">
                  {`${month.slice(5, 7)}/${month.slice(0, 4)}`}
                </p>
                {shown
                  .filter((s) => s.sessionDate.startsWith(month))
                  .map((s) => row(s))}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
