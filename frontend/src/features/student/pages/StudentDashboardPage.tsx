import { useNavigate } from "react-router-dom";
import { BookOpen, MessageCircle, Video } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { ErrorState } from "@/components/common/AsyncStates";
import type { PhinMood } from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
import { classesApi } from "@/features/coordinator/api/classesApi";
import type { ClassRecord } from "@/features/coordinator/types";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";
import {
  studentAssignmentEntry,
  studentSlotPath,
} from "@/features/student/assignmentNavigation";
import { VoyageMap, type ClassTrack } from "@/features/student/home/VoyageMap";
import {
  CountdownTile,
  HeroTile,
  LevelTile,
  StreakTile,
} from "@/features/student/home/HomeTiles";
import {
  TaskList,
  WeekTide,
  WelcomeSteps,
} from "@/features/student/home/HomeCards";
import {
  AiPracticeCard,
  CoralSkills,
  ProgressCard,
  RecentResults,
  summariseSkills,
} from "@/features/student/home/HomeRail";
import type { AgendaItem } from "@/features/student/home/WelcomePhin";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import {
  MentorNoteTile,
  QuestsTile,
  QuoteOfDayTile,
  type Quest,
} from "@/features/student/home/HomeExtras";
import {
  JOIN_LEAD_MS,
  addDays,
  daysBetween,
  isOpenTask,
  isSubmitted,
  returnedPercent,
  sessionInstant,
  shortDayMonth,
  useNow,
  vnDateKey,
  vnHour,
  vnTime,
  weekdayLabel,
} from "@/features/student/home/homeTime";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { seedClassCaches } from "@/features/student/api/studentClassQueries";
import { OverviewSkeleton } from "@/features/student/home/OverviewSkeleton";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useTranslation } from "@/shared/i18n";
import { statedLevel } from "@/features/student/ai-practice/utils/studentLevel";

function buildTracks(
  sessions: Session[],
  classes: ClassRecord[],
  fallbackMentor: string,
): ClassTrack[] {
  const byClass = new Map<number, ClassTrack>();
  for (const cls of classes) {
    byClass.set(cls.id, {
      classId: cls.id,
      className: cls.name,
      mentorName: cls.mentorName || fallbackMentor,
      sessions: [],
    });
  }
  for (const session of sessions) {
    const track = byClass.get(session.classId) ?? {
      classId: session.classId,
      className: session.className,
      mentorName: session.mentorName || fallbackMentor,
      sessions: [],
    };
    track.sessions.push(session);
    byClass.set(session.classId, track);
  }
  return [...byClass.values()]
    .map((track) => ({
      ...track,
      sessions: [...track.sessions].sort(
        (a, b) =>
          (a.classSessionNumber ?? 0) - (b.classSessionNumber ?? 0) ||
          sessionInstant(a, "start") - sessionInstant(b, "start"),
      ),
    }))
    .sort(
      (a, b) => b.sessions.length - a.sessions.length || a.classId - b.classId,
    );
}

type OverviewData = {
  classes: ClassRecord[];
  sessions: Session[];
  assignments: Assignment[];
};

function readSavedOverview(key: string | null) {
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    const parsed = raw
      ? (JSON.parse(raw) as { savedAt: number; data: OverviewData })
      : null;
    return parsed && Array.isArray(parsed.data?.sessions) ? parsed : null;
  } catch {
    return null;
  }
}

function saveOverview(key: string | null, data: OverviewData, savedAt: number) {
  if (!key) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ savedAt, data }));
  } catch {
    // A full or blocked storage only costs the instant reload.
  }
}

export default function StudentDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation("studentHome");
  const now = useNow();

  const queryClient = useQueryClient();
  // A copy of the last overview for this account in this browser tab, so a reload shows it at once while the
  // fresh data loads behind it.
  const storageKey = user?.id ? `helix:student-overview:${user.id}` : null;
  const [saved] = useState(() => readSavedOverview(storageKey));
  const resource = useApiResource(
    async (signal) => {
      const [classes, sessions, assignmentsPage] = await Promise.all([
        collectPagedItems((pageNumber) =>
          classesApi.list({ pageNumber, pageSize: 100 }, { signal }),
        ),
        sessionsApi.listAll({ excludeCancelled: true }, { signal }),
        collectPagedItems((pageNumber) =>
          assignmentsApi.list({ pageNumber, pageSize: 100 }, { signal }),
        ),
      ]);
      const loadedAt = Date.now();
      // Opening a class from here reuses these lists instead of loading them again.
      seedClassCaches(queryClient, sessions, assignmentsPage, loadedAt);
      const data = { classes, sessions, assignments: assignmentsPage };
      saveOverview(storageKey, data, loadedAt);
      return data;
    },
    [],
    {
      queryKey: ["student", "overview", user?.id],
      initialData: saved?.data,
      initialDataUpdatedAt: saved?.savedAt,
    },
  );
  // The AI coach summary only adds detail and is the slowest call, so the page does not wait for it. The same key as
  // self-study, the profile and AI practice, so moving between them reuses one request; a failure just leaves it out.
  const aiResource = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
  });

  const {
    classes = [],
    sessions = [],
    assignments: loadedAssignments = [],
  } = resource.data ?? {};
  const aiContext = aiResource.data ?? null;
  // The server's isPastDue is a snapshot from load time; the clock keeps moving.
  const assignments = loadedAssignments.map((a) =>
    !a.isPastDue && Date.parse(a.deadline) <= now
      ? { ...a, isPastDue: true }
      : a,
  );

  const today = vnDateKey(now);
  const upcoming = sessions
    .filter((s) => sessionInstant(s, "end") > now)
    .sort((a, b) => sessionInstant(a, "start") - sessionInstant(b, "start"));
  const nextLesson = upcoming[0] ?? null;
  const nextStart = nextLesson ? sessionInstant(nextLesson, "start") : 0;
  const nextEnd = nextLesson ? sessionInstant(nextLesson, "end") : 0;
  const lessonJoinable =
    Boolean(nextLesson) && now >= nextStart - JOIN_LEAD_MS && now < nextEnd;

  const openTasks = assignments
    .filter(isOpenTask)
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  const overdueTasks = openTasks.filter((a) => a.isPastDue);
  const dueToday = openTasks.filter(
    (a) => !a.isPastDue && vnDateKey(Date.parse(a.deadline)) === today,
  );
  const lessonsToday = upcoming.filter((s) => s.sessionDate === today);

  const published = assignments.filter((a) => a.status !== "Draft");
  const submittedCount = published.filter(isSubmitted).length;
  const percents = published
    .map(returnedPercent)
    .filter((value): value is number => value !== null);
  const averageScore = percents.length
    ? Math.round(percents.reduce((sum, p) => sum + p, 0) / percents.length)
    : null;
  const lessonsDone = sessions.length - upcoming.length;
  const isNewStudent =
    classes.length === 0 && sessions.length === 0 && assignments.length === 0;
  const tracks = buildTracks(sessions, classes, t("journeyNoMentor"));

  const name =
    user?.fullName?.trim().split(/\s+/).pop() ?? user?.fullName ?? "";
  const hour = vnHour(now);
  const greeting = t(
    hour < 12
      ? "greetingMorning"
      : hour < 18
        ? "greetingAfternoon"
        : "greetingEvening",
    { name },
  );
  const todayLabel = `${weekdayLabel(vnDateKey(now), "long")}, ${shortDayMonth(vnDateKey(now))}`;
  if (resource.error && !resource.data) {
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  }
  if (!resource.data) {
    return (
      <OverviewSkeleton
        eyebrow={todayLabel}
        greeting={greeting}
        name={name}
        label={t("loading")}
      />
    );
  }

  const phinSays = isNewStudent
    ? t("phinNew")
    : nextLesson && lessonJoinable
      ? t("phinLive", { className: nextLesson.className })
      : overdueTasks.length
        ? t("phinOverdue", { count: overdueTasks.length })
        : dueToday[0]
          ? t("phinDueToday", {
              title: dueToday[0].title,
              time: vnTime(dueToday[0].deadline),
            })
          : nextLesson
            ? t("phinNextLesson", {
                day:
                  nextLesson.sessionDate === today
                    ? t("todayLabel").toLowerCase()
                    : `${weekdayLabel(nextLesson.sessionDate, "long")} ${shortDayMonth(nextLesson.sessionDate)}`,
                time: nextLesson.startTime.slice(0, 5),
              })
            : t("phinAllDone");

  const urgentTask = overdueTasks[0] ?? dueToday[0] ?? openTasks[0] ?? null;
  const openSession = (session: Session) =>
    navigate(studentSlotPath(session.classId, session.id));
  const openTask = (assignment: Assignment) =>
    navigate(studentAssignmentEntry(assignment));
  const openPractice = () => navigate("/student/learning");

  const primary =
    nextLesson && lessonJoinable && nextLesson.meetingLink
      ? {
          label: t("joinLesson"),
          icon: <Video size={15} aria-hidden="true" />,
          onClick: () =>
            window.open(nextLesson.meetingLink ?? "", "_blank", "noopener"),
        }
      : urgentTask
        ? {
            label: t("doTask", { title: urgentTask.title }),
            icon: <BookOpen size={15} aria-hidden="true" />,
            onClick: () => openTask(urgentTask),
          }
        : {
            label: t("aiCardStart"),
            icon: <MessageCircle size={15} aria-hidden="true" />,
            onClick: openPractice,
          };

  const skills = summariseSkills(published);

  // Monday-to-Sunday week in Vietnam time.
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weekStart = addDays(today, -weekday);
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (dateKey: string) =>
    dateKey >= weekStart && dateKey <= weekEnd;
  const weekLessons = sessions.filter((s) => inWeek(s.sessionDate));
  // Past-due and closed assignments still belong to this week's goal once handed in.
  const weekTasks = published.filter((a) =>
    inWeek(vnDateKey(Date.parse(a.deadline))),
  );
  const quests: Quest[] = [
    {
      key: "lessons",
      icon: Video,
      title: t("questLessons"),
      done: weekLessons.filter((s) => sessionInstant(s, "end") <= now).length,
      goal: weekLessons.length,
    },
    {
      key: "tasks",
      icon: BookOpen,
      title: t("questTasks"),
      done: weekTasks.filter(isSubmitted).length,
      goal: weekTasks.length,
    },
    {
      key: "practice",
      icon: MessageCircle,
      title: t("questPractice"),
      done: aiContext?.weeklyActiveDays?.length ?? 0,
      goal: 3,
    },
  ];
  const mentorNote =
    published
      .filter(
        (a) =>
          a.currentSubmission?.status === "Returned" &&
          a.currentSubmission.currentGrade?.feedback?.trim(),
      )
      .sort(
        (a, b) =>
          Date.parse(b.currentSubmission?.currentGrade?.gradedAt ?? "") -
          Date.parse(a.currentSubmission?.currentGrade?.gradedAt ?? ""),
      )[0] ?? null;
  const dayIndex = daysBetween("2026-01-01", today);

  const summary =
    lessonsToday.length || dueToday.length
      ? t("todaySummary", {
          lessons: t("lessonCount", { count: lessonsToday.length }),
          tasks: t("taskCount", { count: dueToday.length }),
        })
      : t("todayFree");

  const nextLessonSoon =
    Boolean(nextLesson) && nextStart - now < 24 * 60 * 60 * 1000;
  const mood: PhinMood =
    hour >= 22 || hour < 6
      ? "sleepy"
      : overdueTasks.length
        ? "worried"
        : lessonJoinable || nextLessonSoon
          ? "excited"
          : "happy";
  const tips = [
    t("phinTips.t1"),
    t("phinTips.t2"),
    t("phinTips.t3"),
    t("phinTips.t4"),
    t("phinTips.t5"),
    t("phinTips.t6"),
  ];

  const agenda: AgendaItem[] = [
    ...lessonsToday.map((session) => ({
      key: `s${session.id}`,
      kind: "lesson" as const,
      time: `${session.startTime.slice(0, 5)}–${session.endTime.slice(0, 5)}`,
      label: session.classSessionNumber
        ? t("lessonNumber", {
            number: session.classSessionNumber,
            className: session.className,
          })
        : session.className,
      onOpen: () => openSession(session),
    })),
    ...dueToday.map((assignment) => ({
      key: `a${assignment.id}`,
      kind: "task" as const,
      time: t("dueAt", { time: vnTime(assignment.deadline) }),
      label: assignment.title,
      onOpen: () => openTask(assignment),
    })),
  ];

  let order = 0;
  const cell = (zone: string, className: string, child: ReactNode) => {
    const index = order++;
    return (
      <div
        key={index}
        data-zone={zone}
        className={`rise min-w-0 ${className}`}
        style={{ "--i": index } as CSSProperties}
      >
        {child}
      </div>
    );
  };

  return (
    <>
      <style>{`
        .rise>section,.rise>div>section{height:100%}
        @media (prefers-reduced-motion:no-preference){
          .rise{animation:home-rise .6s cubic-bezier(.2,.8,.3,1) both;animation-delay:calc(var(--i) * 70ms)}
        }
        @keyframes home-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
      `}</style>
      <div className="mx-auto grid w-full max-w-[1760px] grid-flow-row-dense grid-cols-2 gap-3 pb-40 sm:gap-4 md:grid-cols-6 xl:grid-cols-12">
        {cell(
          "surface",
          "col-span-2 md:col-span-6 xl:col-span-6",
          <HeroTile
            greeting={greeting}
            name={name}
            eyebrow={todayLabel}
            summary={summary}
            primary={isNewStudent ? null : primary}
            onNavigate={navigate}
          />,
        )}
        {cell(
          "surface",
          "col-span-2 md:col-span-3 xl:col-span-3",
          <CountdownTile session={nextLesson} now={now} onOpen={openSession} />,
        )}
        {cell(
          "surface",
          "col-span-2 grid gap-3 sm:gap-4 md:col-span-3 xl:col-span-3",
          <>
            <StreakTile days={aiContext?.streakDays ?? 0} />
            <LevelTile
              level={
                aiContext?.placementLevel ??
                aiContext?.placementEvidence?.estimatedCefr ??
                statedLevel(aiContext)
              }
              courseLevel={
                statedLevel(aiContext)
                  ? (aiContext?.effectiveCourseLevel ?? null)
                  : null
              }
            />
          </>,
        )}

        {isNewStudent
          ? cell(
              "reef",
              "col-span-2 md:col-span-6 xl:col-span-12",
              <WelcomeSteps onNavigate={navigate} />,
            )
          : [
              tracks.length > 0 &&
                cell(
                  "reef",
                  "col-span-2 md:col-span-6 xl:col-span-12",
                  <VoyageMap
                    tracks={tracks}
                    initialClassId={nextLesson?.classId ?? null}
                    now={now}
                    onOpenSession={openSession}
                    onOpenClass={(id) => navigate(`/student/classes/${id}`)}
                    onOpenTimetable={() => navigate("/student/timetable")}
                  />,
                ),
              cell(
                "plan",
                "col-span-2 md:col-span-3 xl:col-span-4",
                <QuestsTile quests={quests} />,
              ),
              cell(
                "plan",
                "col-span-2 md:col-span-3 xl:col-span-4",
                <TaskList
                  tasks={openTasks}
                  today={today}
                  onOpen={openTask}
                  onViewAll={() => navigate("/student/courses")}
                />,
              ),
              cell(
                "plan",
                "col-span-2 md:col-span-3 xl:col-span-4",
                <QuoteOfDayTile dayIndex={dayIndex} />,
              ),
              cell(
                "plan",
                "col-span-2 md:col-span-6 xl:col-span-8",
                <WeekTide
                  today={today}
                  sessions={upcoming}
                  tasks={openTasks}
                  onOpenSession={openSession}
                  onOpenTask={openTask}
                />,
              ),
              cell(
                "plan",
                "col-span-2 md:col-span-3 xl:col-span-4",
                <MentorNoteTile
                  assignment={mentorNote}
                  onOpen={(a) => navigate(`/student/grades/${a.id}`)}
                />,
              ),
              cell(
                "deep",
                "col-span-2 md:col-span-6 xl:col-span-6",
                <CoralSkills skills={skills} />,
              ),
              cell(
                "deep",
                "col-span-2 md:col-span-3 xl:col-span-3",
                <AiPracticeCard context={aiContext} onStart={openPractice} />,
              ),
              cell(
                "deep",
                "col-span-2 grid content-start gap-3 sm:gap-4 md:col-span-3 xl:col-span-3",
                <>
                  <ProgressCard
                    lessonsDone={lessonsDone}
                    lessonTotal={sessions.length}
                    submitted={submittedCount}
                    published={published.length}
                    averageScore={averageScore}
                  />
                  <RecentResults
                    assignments={published}
                    onOpen={(a) => navigate(`/student/grades/${a.id}`)}
                  />
                </>,
              ),
            ]}
      </div>
      <PhinPageContextBridge
        syncKey={`student-home:${name}:${mood}:${agenda.length}:${phinSays}:${isNewStudent ? 1 : 0}`}
        data={{
          key: "student-home",
          mood,
          greetingName: name,
          agendaItems: agenda,
          freeText: phinSays,
          tips,
          primaryAction: isNewStudent ? undefined : primary,
        }}
      />
    </>
  );
}
