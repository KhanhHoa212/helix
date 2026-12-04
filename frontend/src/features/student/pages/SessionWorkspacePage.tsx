import { ClassMaterialIndex } from "@/features/student/components/ClassMaterialIndex";
import { useMemo, useState, type ReactNode } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Check,
  X,
  ClipboardCheck,
  BookOpen,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  ExternalLink,
  FileText,
  FileVideo,
  PenLine,
  PlayCircle,
  User,
  Video,
} from "lucide-react";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { ClassCoursework } from "@/features/student/components/ClassCoursework";
import { useAuth } from "@/features/auth/AuthContext";
import type { Assignment } from "@/features/assignments/types";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { AttendanceHistoryRow } from "@/features/attendance/types";
import { SessionResources } from "@/features/materials/components/SessionResources";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import {
  StudentPhinGuide,
  type PhinGuideStep,
} from "@/features/student/guide/StudentPhinGuide";
import {
  isSubmitted,
  JOIN_LEAD_MS,
  sessionInstant,
  shortDayMonth,
  useNow,
  vnDateKey,
  weekdayLabel,
} from "@/features/student/home/homeTime";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import {
  loadClassSessions,
  loadClassTasks,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

type Tab = "overview" | "materials" | "tasks" | "grades";
type RailFilter = "all" | "past" | "upcoming";

const card =
  "rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]";
const primaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-ink-subtle";
const secondaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line-dark bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50";

const isMeetingLink = (link?: string | null) =>
  Boolean(link && /^https?:\/\//i.test(link));
const taskPath = (a: Assignment) =>
  `/student/assignments/${a.id}${a.hasInteractiveExercise ? "/exercise" : ""}`;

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
  const tab: Tab =
    requestedTab === "tasks" ||
    requestedTab === "grades" ||
    requestedTab === "materials"
      ? requestedTab
      : "overview";
  const requestedView =
    searchParams.get("view") ||
    (requestedTab === "attendance" ? "attendance" : null);
  const view =
    requestedView === "materials" ||
    requestedView === "tasks" ||
    requestedView === "attendance"
      ? requestedView
      : "session";
  const setView = (next: string) => {
    const query = new URLSearchParams(searchParams);
    query.set("view", next);
    query.delete("materialId");
    query.delete("taskId");
    setSearchParams(query, { replace: true });
  };
  const setTab = (next: Tab) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", next);
    nextParams.delete("materialId");
    nextParams.delete("taskId");
    setSearchParams(nextParams, { replace: true });
  };

  const session = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    {
      enabled: valid,
    },
  );
  // Class-level data stays mounted while the learner moves between sessions.
  const ready = valid;
  const classSessions = useApiResource(
    (signal) => loadClassSessions(classId, signal),
    [classId],
    { enabled: ready, queryKey: studentClassKeys.sessions(classId) },
  );
  const classTasks = useApiResource(
    (signal) => loadClassTasks(classId, signal),
    [classId],
    { enabled: ready, queryKey: studentClassKeys.tasks(classId) },
  );
  const materials = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    {
      enabled: ready,
      queryKey: ["session-materials", sessionId],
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
    },
  );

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
  const allTasks = useMemo(
    () => (classTasks.data ?? []).filter((a) => a.status !== "Draft"),
    [classTasks.data],
  );

  if (!valid)
    return (
      <EmptyState title={t("invalidTitle")} description={t("invalidBody")} />
    );
  const fromRail = slots.find((s) => s.id === sessionId);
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
  const joinable =
    isMeetingLink(current.meetingLink) && now >= start - JOIN_LEAD_MS && !ended;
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
  const materialCount = pageItems(materials.data).length;
  const owesWork = new Set(allTasks.filter(overdue).map((a) => a.sessionId));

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

  // Phin follows what matters most on this session right now.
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
      : !ended && minutesToStart <= 60
        ? {
            line: t("phin.soon", { count: minutesToStart }),
            mood: "excited" as const,
            action: materialCount
              ? {
                  label: t("openMaterials"),
                  icon: <FileText className="h-3.5 w-3.5" />,
                  onClick: () => setTab("materials"),
                }
              : undefined,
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
          : ended
            ? {
                line: isMeetingLink(current.recordingLink)
                  ? t("phin.endedRecording")
                  : t("phin.ended"),
                mood: "happy" as const,
                action: next
                  ? {
                      label: t("nextSession"),
                      icon: <ChevronRight className="h-3.5 w-3.5" />,
                      onClick: () => openSlot(next),
                    }
                  : undefined,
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
      target: "[data-guide='tabs']",
      title: t("guide.tabsTitle"),
      body: t("guide.tabsBody"),
    },
  ];

  return (
    <div
      data-workspace-scroll
      className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col overflow-y-auto bg-transparent pb-6"
    >
      {/* 1 · Class header */}
      <header className="relative z-10 mb-2 flex shrink-0 flex-wrap items-center justify-between gap-4 px-4 py-2 sm:px-5 lg:px-6">
        <div className="min-w-0">
          <nav
            aria-label={t("breadcrumb")}
            className="mb-1.5 flex min-w-0 items-center gap-2 text-xs text-ink-muted"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <Link to="/student/courses" className="hover:text-brand-700">
              {t("myClasses")}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate">{current.className}</span>
          </nav>
          <div className="flex items-center gap-1.5">
            <h1 className="min-w-0 truncate text-xl font-bold text-ink">
              {current.className}
            </h1>
            <Link
              to="/student/courses"
              aria-label={t("switchClass")}
              title={t("switchClass")}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-subtle hover:bg-white hover:text-ink"
            >
              <ChevronsUpDown className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted sm:text-sm">
            {t("headerMeta", {
              mentor: current.mentorName,
              done: doneCount,
              total,
            })}
          </p>
        </div>
        <div
          className="flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-[var(--blue-100)] bg-white p-1 shadow-2xs"
          aria-label={t("classSections")}
        >
          {(
            [
              {
                key: "session",
                label: t("classLessons"),
                icon: CalendarDays,
                count: classSessions.loading ? null : slots.length,
              },
              {
                key: "materials",
                label: t("tab.materials"),
                icon: FileText,
                count: slots.reduce(
                  (sum, slot) => sum + (slot.materialsCount ?? 0),
                  0,
                ),
              },
              {
                key: "tasks",
                label: t("tab.tasks"),
                icon: BookOpen,
                count: classTasks.loading ? null : allTasks.length,
              },
              {
                key: "attendance",
                label: t("classAttendanceReport"),
                icon: ClipboardCheck,
                count: null,
              },
            ] as const
          ).map(({ key, label, icon: Icon, count }) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs transition-colors",
                view === key
                  ? "bg-brand-50 font-semibold text-brand-800"
                  : "text-ink-muted hover:bg-slate-100",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
              {count !== null && <span className="tabular-nums">{count}</span>}
            </button>
          ))}
        </div>
      </header>

      {view === "session" && (
        <div className="mx-4 mb-5 flex min-w-0 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
          {/* 2 · Session rail */}
          <SessionRail
            slots={slots}
            loading={classSessions.loading}
            error={classSessions.error}
            onRetry={classSessions.reload}
            currentId={current.id}
            now={now}
            owesWork={owesWork}
            doneCount={doneCount}
            percent={percent}
            onOpen={openSlot}
            attendance={
              classAttendance.data ?? new Map<number, AttendanceHistoryRow>()
            }
            attendanceError={classAttendance.error}
            onRetryAttendance={classAttendance.reload}
          />

          <section
            className={cn(
              card,
              "w-full min-w-0 flex-1 self-start overflow-hidden",
            )}
          >
            {/* 4 · Session hero */}
            <div className="flex flex-wrap items-start justify-between gap-4 px-4 pb-3 pt-4">
              <div className="flex min-w-0 gap-3">
                <div className="grid h-12 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-center text-brand-800">
                  <div>
                    <div className="text-2xl font-semibold leading-7 tabular-nums">
                      {current.sessionDate.slice(8, 10)}
                    </div>
                    <div className="text-[10px] font-semibold">
                      {t("monthShort", {
                        month: Number(current.sessionDate.slice(5, 7)),
                      })}
                    </div>
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                    {number ? t("sessionOf", { number, total }) : null}
                    <Pill tone={timing.tone}>{timing.label}</Pill>
                  </div>
                  <h2 className="mt-0.5 break-words text-lg font-semibold text-ink [overflow-wrap:anywhere]">
                    {current.title ||
                      t("sessionFallback", { number: number ?? "" })}
                  </h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      {weekdayLabel(current.sessionDate, "long")}{" "}
                      {shortDayMonth(current.sessionDate)} ·{" "}
                      {current.startTime.slice(0, 5)}–
                      {current.endTime.slice(0, 5)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Video className="h-4 w-4" aria-hidden="true" />
                      {isMeetingLink(current.meetingLink)
                        ? t("online")
                        : t("noLinkYet")}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!previous}
                  onClick={() => previous && openSlot(previous)}
                  aria-label={t("previousSession")}
                  className={cn(secondaryButton, "h-10 w-10 px-0")}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!next}
                  onClick={() => next && openSlot(next)}
                  aria-label={t("nextSession")}
                  className={cn(secondaryButton, "h-10 w-10 px-0")}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                {ended && isMeetingLink(current.recordingLink) ? (
                  <button
                    type="button"
                    data-guide="join"
                    onClick={() =>
                      window.open(
                        current.recordingLink ?? "",
                        "_blank",
                        "noopener,noreferrer",
                      )
                    }
                    className={primaryButton}
                  >
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    {t("watchRecording")}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-guide="join"
                    disabled={!joinable}
                    onClick={join}
                    title={
                      !isMeetingLink(current.meetingLink)
                        ? t("noLinkYet")
                        : !joinable
                          ? t("joinOpensAt", {
                              time: current.startTime.slice(0, 5),
                            })
                          : undefined
                    }
                    className={primaryButton}
                  >
                    <Video className="h-4 w-4" aria-hidden="true" />
                    {t("join")}
                  </button>
                )}
              </div>
            </div>

            {/* 5 · Tabs */}
            <div
              data-guide="tabs"
              role="tablist"
              aria-label={t("tabsLabel")}
              className="flex gap-6 overflow-x-auto border-b border-line px-4 [scrollbar-width:none]"
            >
              {(
                [
                  ["overview", t("tab.overview"), null],
                  [
                    "materials",
                    t("tab.materials"),
                    materials.loading ? null : materialCount,
                  ],
                  [
                    "tasks",
                    t("tab.tasks"),
                    classTasks.loading ? null : allTasks.length,
                  ],
                  ["grades", t("courseGrades"), null],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={cn(
                    "relative flex h-11 shrink-0 items-center gap-1.5 text-sm font-semibold transition-colors",
                    tab === key
                      ? "text-brand-800"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {label}
                  {count !== null && (
                    <span className="rounded-full bg-slate-100 px-1.5 text-xs tabular-nums text-ink-subtle">
                      {count}
                    </span>
                  )}
                  {tab === key && (
                    <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-600" />
                  )}
                </button>
              ))}
            </div>

            {tab === "overview" && (
              <div className="space-y-5 p-4 sm:p-5">
                <h3 className="text-base font-semibold text-ink">
                  {t("sessionInfo")}
                </h3>
                <dl className="grid gap-3 sm:grid-cols-3">
                  {[
                    {
                      label: t("sessionDate"),
                      value: `${weekdayLabel(current.sessionDate, "long")} ${shortDayMonth(current.sessionDate)}`,
                      icon: Calendar,
                    },
                    {
                      label: t("sessionTime"),
                      value: `${current.startTime.slice(0, 5)}–${current.endTime.slice(0, 5)}`,
                      icon: Clock,
                    },
                    {
                      label: t("sessionMentor"),
                      value: current.mentorName,
                      icon: User,
                    },
                  ].map(({ label, value, icon: Icon }) => (
                    <div
                      key={label}
                      className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-muted p-3"
                    >
                      <Icon
                        className="size-4 shrink-0 text-brand-700"
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <dt className="text-xs text-ink-muted">{label}</dt>
                        <dd className="mt-1 break-words text-sm font-medium text-ink [overflow-wrap:anywhere]">
                          {value}
                        </dd>
                      </div>
                    </div>
                  ))}
                </dl>
                <div className="grid gap-3 md:grid-cols-2">
                  <section className="min-w-0 rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
                        <Video
                          className="size-4 shrink-0 text-brand-700"
                          aria-hidden
                        />
                        {t("sessionMeeting")}
                      </h4>
                      {isMeetingLink(current.meetingLink) && joinable && (
                        <button
                          type="button"
                          onClick={join}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-dark px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                          {t("join")}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 break-words text-sm leading-5 text-ink-muted [overflow-wrap:anywhere]">
                      {isMeetingLink(current.meetingLink)
                        ? current.meetingLink
                        : t("noLinkYet")}
                    </p>
                  </section>
                  <section className="min-w-0 rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
                        <FileVideo
                          className="size-4 shrink-0 text-brand-700"
                          aria-hidden
                        />
                        {t("sessionRecording")}
                      </h4>
                      {isMeetingLink(current.recordingLink) && (
                        <a
                          href={current.recordingLink!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-dark px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                          {t("watchRecording")}
                        </a>
                      )}
                    </div>
                    <p className="mt-2 break-words text-sm leading-5 text-ink-muted [overflow-wrap:anywhere]">
                      {isMeetingLink(current.recordingLink)
                        ? current.recordingLink
                        : t("noRecording")}
                    </p>
                  </section>
                </div>
                {current.notes && (
                  <section className="border-t border-line pt-4">
                    <h4 className="text-sm font-medium">{t("sessionNotes")}</h4>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-muted">
                      {current.notes}
                    </p>
                  </section>
                )}
              </div>
            )}
            {tab === "materials" && (
              <div className="p-4">
                <SessionResources
                  key={sessionId}
                  sessionId={sessionId}
                  focusMaterialId={
                    Number(searchParams.get("materialId")) || undefined
                  }
                />
              </div>
            )}
            {tab === "tasks" &&
              (classTasks.loading ? (
                <SkeletonState />
              ) : classTasks.error ? (
                <ErrorState
                  error={classTasks.error}
                  onRetry={classTasks.reload}
                />
              ) : (
                <ClassCoursework
                  tasks={allTasks}
                  sessions={slots}
                  sessionId={sessionId}
                  focusAssignmentId={
                    Number(searchParams.get("taskId")) || undefined
                  }
                />
              ))}
            {tab === "grades" &&
              (classTasks.loading ? (
                <SkeletonState />
              ) : classTasks.error ? (
                <ErrorState
                  error={classTasks.error}
                  onRetry={classTasks.reload}
                />
              ) : (
                <ClassCoursework
                  tasks={allTasks}
                  sessions={slots}
                  sessionId={sessionId}
                  grades
                />
              ))}
          </section>
        </div>
      )}
      {view !== "session" && (
        <section
          className={cn(
            card,
            "mx-4 mb-5 min-w-0 shrink-0 overflow-hidden sm:mx-5 lg:mx-6",
          )}
        >
          <header className="border-b border-line p-4 sm:px-5">
            <h2 className="text-base font-semibold">
              {view === "materials"
                ? t("tab.materials")
                : view === "tasks"
                  ? t("tab.tasks")
                  : t("classAttendanceReport")}
            </h2>
          </header>
          {view === "materials" &&
            (classSessions.loading ? (
              <SkeletonState />
            ) : classSessions.error ? (
              <ErrorState
                error={classSessions.error}
                onRetry={classSessions.reload}
              />
            ) : (
              <ClassMaterialIndex
                slots={slots}
                onOpen={(slot, materialId) =>
                  navigate(
                    `${studentSlotPath(classId, slot.id)}?tab=materials&materialId=${materialId}`,
                  )
                }
              />
            ))}
          {view === "tasks" &&
            (classTasks.loading ? (
              <SkeletonState />
            ) : classTasks.error ? (
              <ErrorState
                error={classTasks.error}
                onRetry={classTasks.reload}
              />
            ) : (
              <ClassCoursework
                tasks={allTasks}
                sessions={slots}
                onSelect={(assignment) =>
                  assignment.sessionId
                    ? navigate(
                        `${studentSlotPath(classId, assignment.sessionId)}?tab=tasks&taskId=${assignment.id}`,
                      )
                    : navigate(taskPath(assignment))
                }
              />
            ))}
          {view === "attendance" && (
            <div className="p-4">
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
                />
              )}
            </div>
          )}
        </section>
      )}

      {view === "session" && (
        <StudentPhinGuide
          guideKey="class-session"
          line={phin.line}
          mood={phin.mood}
          action={phin.action}
          tip={t("phin.tip")}
          steps={steps}
        />
      )}
    </div>
  );
}

function Pill({
  tone,
  children,
}: {
  tone: "live" | "soon" | "info" | "mute";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold",
        {
          live: "bg-emerald-50 text-emerald-700",
          soon: "bg-[var(--orange-100)] text-[var(--orange-700)]",
          info: "bg-brand-50 text-brand-800",
          mute: "bg-slate-100 text-ink-muted",
        }[tone],
      )}
    >
      {tone === "live" && (
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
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
  // Bring the open session into view inside the rail without scrolling the page.
  const reveal = (el: HTMLElement | null) => {
    const box = el?.closest<HTMLElement>("[data-rail-scroll]");
    if (!el || !box) return;
    if (box.scrollWidth > box.clientWidth)
      box.scrollLeft = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
    if (box.scrollHeight > box.clientHeight)
      box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
  };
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
    const todayLive = s.sessionDate === today && !past;
    const n = s.classSessionNumber ?? slots.indexOf(s) + 1;
    if (compact)
      return (
        <button
          key={s.id}
          ref={active ? reveal : undefined}
          type="button"
          onClick={() => onOpen(s)}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative flex shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-xs",
            active
              ? "border-brand-600 bg-brand-50 text-brand-800"
              : "border-line text-ink-muted",
          )}
        >
          <span className="inline-flex items-center gap-1 font-bold tabular-nums">
            {present && (
              <Check className="h-3 w-3 text-emerald-700" aria-hidden />
            )}
            {absent && <X className="h-3 w-3 text-red-700" aria-hidden />}
            <span className="sr-only">
              {mark ? t(`attendance.${mark}`) : t("attendance.pending")}
            </span>
            {shortDayMonth(s.sessionDate)}
          </span>
          <span>{t("sessionShort", { number: n })}</span>
          {owesWork.has(s.id) && (
            <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
          )}
        </button>
      );
    return (
      <button
        key={s.id}
        ref={active ? reveal : undefined}
        type="button"
        onClick={() => onOpen(s)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors",
          active ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-slate-50",
        )}
      >
        <span
          className={cn(
            "grid h-6 w-6 shrink-0 place-items-center rounded-full",
            present
              ? "bg-emerald-600 text-white"
              : absent
                ? "bg-red-600 text-white"
                : active
                  ? "border-2 border-brand-600"
                  : "border-2 border-line-dark",
          )}
        >
          {present && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          {absent && <X className="h-3.5 w-3.5" aria-hidden="true" />}
          <span className="sr-only">
            {mark ? t(`attendance.${mark}`) : t("attendance.pending")}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight text-ink">
            {weekdayLabel(s.sessionDate, "short")}{" "}
            {shortDayMonth(s.sessionDate)}
          </span>
          <span className="mt-0.5 block truncate text-xs leading-tight text-ink-muted">
            {t("sessionShort", { number: n })} ·{" "}
            {todayLive ? (
              <span className="font-semibold text-[var(--orange-700)]">
                {t("today")}
              </span>
            ) : (
              `${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}`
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
        "w-full min-w-0 shrink-0 self-start px-4 pb-3 pt-3 min-[900px]:sticky min-[900px]:top-2 min-[900px]:w-60",
      )}
    >
      <h2 className="text-sm font-semibold text-ink">{t("railTitle")}</h2>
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
      <div className="mt-2 flex items-center justify-between text-[10px] text-ink-muted">
        <span>
          {t("railProgress", { done: doneCount, total: slots.length })}
        </span>
        <span className="tabular-nums">{percent}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-brand-600"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div
        role="tablist"
        aria-label={t("railFilter")}
        className="mt-3 grid grid-cols-3 rounded-xl bg-slate-100 p-1 text-[11px] font-semibold"
      >
        {(["all", "past", "upcoming"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              "rounded-lg px-1 py-1.5 transition-colors",
              filter === key
                ? "bg-white text-[var(--blue-950)] shadow-sm"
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
        <p className="mt-4 text-center text-sm text-ink-muted">
          {t("railEmpty")}
        </p>
      ) : (
        <>
          <div
            data-rail-scroll
            className="relative mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] min-[900px]:hidden"
          >
            {shown.map((s) => row(s, true))}
          </div>
          <div
            data-rail-scroll
            className="relative -mx-2 mt-3 hidden max-h-[calc(100dvh-15rem)] space-y-3 overflow-y-auto px-2 min-[900px]:block"
          >
            {months.map((month) => (
              <div key={month}>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-ink-subtle">
                  {t("monthLabel", {
                    month: Number(month.slice(5, 7)),
                    year: month.slice(0, 4),
                  })}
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
