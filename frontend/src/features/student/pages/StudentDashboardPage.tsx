import { useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Headphones,
  ListChecks,
  Sparkles,
  Target,
  Trophy,
  Video,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, Progress } from "@/components/ui";
import { SkeletonState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { learningProfilesApi } from "@/features/student/api/learningProfilesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { placementApi } from "@/features/student/placement/api/placementApi";
import { TakePlacementDialog } from "@/features/student/components/TakePlacementDialog";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";
import { studentAssignmentEntry } from "@/features/student/assignmentNavigation";

export default function StudentDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [showPlacementModal, setShowPlacementModal] = useState(false);

  const { data: placementAssessments } = useQuery({
    queryKey: ["placement", "active"],
    queryFn: placementApi.getActive,
    staleTime: 60 * 1000,
  });

  const placementTest =
    placementAssessments?.find((a) => a.purpose === "Placement") ?? null;
  const isPlacementDone = placementTest?.studentAttemptStatus
    ? ["Graded", "Submitted", "Expired"].includes(
        placementTest.studentAttemptStatus,
      )
    : false;

  const dashboardResource = useApiResource(async (signal) => {
    const [sessionsPage, assignmentsPage, profileData, skillAreas] =
      await Promise.all([
        sessionsApi.list({ pageSize: 50 }, { signal }).catch(() => null),
        assignmentsApi.list({ pageSize: 50 }, { signal }).catch(() => null),
        learningProfilesApi.getMine({ signal }).catch(() => null),
        lookupsApi.skillAreas({ signal }).catch(() => []),
      ]);

    const sessions = pageItems<Session>(sessionsPage);
    const assignments = pageItems<Assignment>(assignmentsPage);

    // Find next upcoming session
    const upcomingSessions = sessions
      .filter((s) => s.status === "Upcoming")
      .sort(
        (a, b) =>
          new Date(a.sessionDate).getTime() - new Date(b.sessionDate).getTime(),
      );
    const nextSession =
      upcomingSessions.length > 0 ? upcomingSessions[0] : null;

    // Filter pending vs completed assignments
    const pendingAssignments = assignments.filter(
      (a) =>
        !a.currentSubmission || a.currentSubmission.status === "NotSubmitted",
    );
    const submittedAssignments = assignments.filter(
      (a) =>
        a.currentSubmission && a.currentSubmission.status !== "NotSubmitted",
    );

    const targetSkillIds = profileData?.targetSkills
      ? (() => {
          try {
            const parsed = JSON.parse(profileData.targetSkills);
            return Array.isArray(parsed)
              ? parsed.map(String)
              : [String(profileData.targetSkills)];
          } catch {
            return [String(profileData.targetSkills)];
          }
        })()
      : [];

    const targetSkills = targetSkillIds
      .map((id) => skillAreas.find((s) => String(s.id) === id)?.name)
      .filter(Boolean) as string[];

    return {
      sessions,
      nextSession,
      assignments,
      pendingAssignments,
      submittedAssignments,
      profileData,
      targetSkills,
    };
  }, []);

  if (dashboardResource.loading) {
    return <SkeletonState />;
  }

  const {
    sessions,
    nextSession,
    assignments,
    pendingAssignments,
    submittedAssignments,
    profileData,
    targetSkills,
  } = dashboardResource.data || {
    sessions: [],
    nextSession: null,
    assignments: [],
    pendingAssignments: [],
    submittedAssignments: [],
    profileData: null,
    targetSkills: [],
  };

  const totalAssignments = assignments.length;
  const completedCount = submittedAssignments.length;
  const progressPercent =
    totalAssignments > 0
      ? Math.round((completedCount / totalAssignments) * 100)
      : 0;

  // Session & Class statistics
  const completedSessions = sessions.filter((s) => s.status === "Done").length;
  const totalSessions = sessions.length;
  const attendanceRate =
    totalSessions > 0
      ? Math.round((completedSessions / totalSessions) * 100)
      : null;
  const enrolledClassIds = new Set(sessions.map((s) => s.classId));
  const enrolledClassesCount = enrolledClassIds.size;

  // Grade statistics
  const gradedAssignments = assignments.filter(
    (a) =>
      a.currentSubmission?.status === "Returned" &&
      a.currentSubmission?.currentGrade,
  );
  let averageScore: number | null = null;
  if (gradedAssignments.length > 0) {
    const totalScorePercent = gradedAssignments.reduce((acc, curr) => {
      const grade = curr.currentSubmission?.currentGrade;
      const max = curr.maxScore || 100;
      const score = grade?.score ?? 0;
      return acc + (score / max) * 100;
    }, 0);
    averageScore = Math.round(totalScorePercent / gradedAssignments.length);
  }

  const isNewStudent = sessions.length === 0 && assignments.length === 0;

  const firstName = user?.fullName ? user.fullName.trim().split(" ").pop() : "";
  const currentHour = new Date().getHours();
  const greeting =
    currentHour < 12
      ? "Good morning"
      : currentHour < 18
        ? "Good afternoon"
        : "Good evening";

  // Format date helper for next session
  const nextSessionDate = nextSession
    ? new Date(nextSession.sessionDate)
    : new Date();
  const monthStr = nextSessionDate
    .toLocaleDateString(undefined, { month: "short" })
    .toUpperCase();
  const dayStr = nextSessionDate.getDate();
  const weekdayStr = nextSessionDate
    .toLocaleDateString(undefined, { weekday: "long" })
    .toUpperCase();

  return (
    <main className="grid gap-6">
      {/* Modern Hero Greeting Header */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_16px_rgb(6,43,74,0.05)]">
        {/* Decorative left accent stripe */}
        <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-500 via-sky-500 to-brand-700 rounded-l-2xl" />

        {/* Subtle radial texture background */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(239_246_255_/_0.7)_0%,_transparent_65%)] pointer-events-none" />

        <div className="relative flex flex-col gap-5 px-6 py-5 sm:px-7 sm:py-6 sm:flex-row sm:items-center sm:justify-between">
          {/* Left: Greeting block */}
          <div className="min-w-0">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-brand-600/90">
              STUDENT LEARNING DAY · OVERVIEW
            </p>

            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.75rem]">
              {greeting}
              {firstName ? (
                <>
                  , <span className="text-brand-700">{firstName}</span>
                </>
              ) : (
                ""
              )}
            </h1>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping bg-emerald-400" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <span className="font-medium">
                  {nextSession
                    ? `Next lesson: ${nextSession.className} (${nextSession.startTime})`
                    : isNewStudent
                      ? "Welcome to Hope English Initiative"
                      : "All caught up on scheduled live classes"}
                </span>
              </span>

              <span
                className="hidden text-slate-200 sm:inline"
                aria-hidden="true"
              >
                |
              </span>

              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700">
                <Sparkles size={14} className="text-brand-500" />
                <span>Hope English Initiative · 2026</span>
              </span>
            </div>
          </div>

          {/* Right: Quick shortcuts */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="light"
              size="sm"
              icon={Calendar}
              onClick={() => navigate("/student/timetable")}
            >
              Timetable
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={Target}
              onClick={() => navigate("/student/learning-profile")}
            >
              Learning Profile
            </Button>
          </div>
        </div>
      </div>

      {/* Placement Test Pending Banner */}
      {placementTest && !isPlacementDone && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-sky-600 text-white grid place-items-center shrink-0">
              <GraduationCap size={20} />
            </div>
            <div>
              <h4 className="font-bold text-slate-900 text-sm m-0">
                Initial Placement Test Pending
              </h4>
              <p className="text-xs text-slate-600 m-0 mt-0.5">
                Take the assessment so mentors can understand your starting
                English proficiency level.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="bg-sky-600 hover:bg-sky-700 text-white shrink-0 self-start sm:self-auto"
            onClick={() => setShowPlacementModal(true)}
          >
            {placementTest.studentAttemptStatus === "InProgress"
              ? "Continue test"
              : "Take test now"}{" "}
            <ArrowRight size={14} />
          </Button>
        </section>
      )}

      {/* 4 Bento KPI Cards */}
      <div
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        aria-label="Key learning indicators"
      >
        {/* 1. My Classes */}
        <button
          type="button"
          onClick={() => navigate("/student/courses")}
          className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-600/10 transition-colors group-hover:bg-brand-100">
                <GraduationCap size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                My Classes
              </span>
            </div>
            <span className="text-[10px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-200">
              Enrolled
            </span>
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {enrolledClassesCount}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">
              {enrolledClassesCount === 1
                ? "1 active class"
                : `${enrolledClassesCount} active classes`}
            </p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-colors group-hover:bg-brand-500" />
        </button>

        {/* 2. Attendance */}
        <button
          type="button"
          onClick={() => navigate("/student/timetable")}
          className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-600/10 transition-colors group-hover:bg-amber-100">
                <Calendar size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Attendance
              </span>
            </div>
            {attendanceRate !== null && (
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  attendanceRate >= 80
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {attendanceRate >= 80 ? "On track" : "Risk"}
              </span>
            )}
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {attendanceRate !== null ? `${attendanceRate}%` : "—"}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">
              {totalSessions > 0
                ? `${completedSessions}/${totalSessions} sessions attended`
                : "No sessions recorded"}
            </p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-amber-100 transition-colors group-hover:bg-amber-500" />
        </button>

        {/* 3. Assignments */}
        <button
          type="button"
          onClick={() => navigate("/student/assignments")}
          className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10 transition-colors group-hover:bg-emerald-100">
                <ListChecks size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Assignments
              </span>
            </div>
            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {progressPercent}% Done
            </span>
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {completedCount}/{totalAssignments}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">
              {pendingAssignments.length > 0
                ? `${pendingAssignments.length} pending submission`
                : "All caught up"}
            </p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-emerald-100 transition-colors group-hover:bg-emerald-500" />
        </button>

        {/* 4. Average Grade */}
        <button
          type="button"
          onClick={() => navigate("/student/grades")}
          className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-purple-50 text-purple-600 ring-1 ring-purple-600/10 transition-colors group-hover:bg-purple-100">
                <Trophy size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Average Grade
              </span>
            </div>
            <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
              Evaluated
            </span>
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {averageScore !== null ? `${averageScore}%` : "—"}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">
              {gradedAssignments.length > 0
                ? `${gradedAssignments.length} graded task${gradedAssignments.length === 1 ? "" : "s"}`
                : "No grades returned yet"}
            </p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-purple-100 transition-colors group-hover:bg-purple-500" />
        </button>
      </div>

      {/* Onboarding Welcome Card for New / Unassigned Learners */}
      {isNewStudent && (
        <section className="rounded-xl border border-brand-200 bg-gradient-to-br from-brand-50/70 via-white to-brand-50/40 p-5 sm:p-7 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-brand-100 pb-5">
            <div className="space-y-1.5 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold tracking-widest uppercase text-brand-700">
                <Sparkles size={14} /> Welcome to Helix · Hope English
                Initiative
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-ink leading-tight">
                Let's get your learning journey started!
              </h2>
              <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                Your account is active. Academic coordinators are currently
                assigning your class based on your learning profile and
                schedule. Complete the steps below to make sure you're ready for
                your first lesson.
              </p>
            </div>
            <Button
              variant="primary"
              icon={Target}
              onClick={() => navigate("/student/learning-profile")}
              className="shrink-0"
            >
              Set up learning profile
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-line bg-white p-4 space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-brand-700 font-bold text-xs uppercase tracking-wider">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-100 text-brand-800 text-[11px]">
                    1
                  </span>
                  Learning Profile
                </div>
                <h3 className="text-sm font-extrabold text-ink">
                  Set your preferences
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Tell us your preferred learning days, device availability, and
                  target skills so we can match you accurately.
                </p>
              </div>
              <Button
                size="sm"
                variant="light"
                icon={ArrowRight}
                onClick={() => navigate("/student/learning-profile")}
                className="w-full mt-2"
              >
                Open profile
              </Button>
            </div>

            <div className="rounded-lg border border-line bg-white p-4 space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-brand-700 font-bold text-xs uppercase tracking-wider">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-50 text-brand-800 text-[11px]">
                    2
                  </span>
                  Curriculum
                </div>
                <h3 className="text-sm font-extrabold text-ink">
                  Explore course catalog
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Browse Hope School English curriculum modules, vocabulary, and
                  communication skills you will master.
                </p>
              </div>
              <Button
                size="sm"
                variant="light"
                icon={BookOpen}
                onClick={() => navigate("/student/courses")}
                className="w-full mt-2"
              >
                Browse courses
              </Button>
            </div>

            <div className="rounded-lg border border-line bg-white p-4 space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-700 font-bold text-xs uppercase tracking-wider">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-800 text-[11px]">
                    3
                  </span>
                  Class Assignment
                </div>
                <h3 className="text-sm font-extrabold text-ink">
                  Live class placement
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Once assigned by the coordinator, your class schedule,
                  assigned mentor, and live meeting links will appear right
                  here.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-emerald-800 font-semibold bg-emerald-50 px-3 py-2 rounded-md border border-emerald-100 mt-2">
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <span>Pending coordinator matching</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Hero Session Card */}
      {!isNewStudent && (
        <section className="grid grid-cols-1 overflow-hidden rounded-3xl border border-line bg-white lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
          <div className="grid content-center p-6 sm:p-8 lg:p-10">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-brand-700">
              {nextSession
                ? `NEXT SESSION · ${nextSession.className?.toUpperCase()}`
                : "ACTIVE PROGRAM · HOPE ENGLISH"}
            </span>
            <h2 className="mb-4 mt-4 max-w-xl text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">
              {nextSession ? (
                <>
                  Stay on track with{" "}
                  <em className="not-italic text-brand-700">
                    {nextSession.className}
                  </em>
                  .
                </>
              ) : (
                <>
                  You're all caught up on{" "}
                  <em className="not-italic text-brand-700">
                    scheduled live classes
                  </em>
                  .
                </>
              )}
            </h2>
            <p className="m-0 max-w-xl text-sm leading-6 text-ink-muted">
              {nextSession
                ? `Your upcoming lesson with mentor ${nextSession.mentorName}. Check your materials before joining.`
                : "Review your completed lessons, practice vocabulary, or submit pending assignments."}
            </p>

            <div className="my-6 flex flex-wrap gap-2">
              {nextSession ? (
                <>
                  <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
                    <Clock3 size={15} /> {nextSession.startTime}–
                    {nextSession.endTime}
                  </span>
                  <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
                    <Video size={15} /> Online meeting
                  </span>
                  <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
                    <Sparkles size={15} /> Mentor: {nextSession.mentorName}
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
                  <CheckCircle2 size={15} /> {sessions.length} sessions total
                  recorded
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              {nextSession?.meetingLink ? (
                <Button
                  onClick={() =>
                    window.open(
                      nextSession.meetingLink || undefined,
                      "_blank",
                      "noopener,noreferrer",
                    )
                  }
                >
                  Join meeting <Video size={16} />
                </Button>
              ) : (
                <Button onClick={() => navigate("/student/timetable")}>
                  View timetable <ArrowRight size={16} />
                </Button>
              )}
              <Button
                variant="light"
                icon={Headphones}
                onClick={() => navigate("/student/courses")}
              >
                My courses
              </Button>
            </div>
          </div>

          <div className="relative min-h-[260px] sm:min-h-[320px] overflow-hidden">
            <img
              className="h-full w-full object-cover"
              src="/assets/student/english-class-hero.jpg"
              alt="Learners practising English together"
            />
            <div className="absolute left-4 top-4 sm:left-5 sm:top-5 grid min-w-[76px] sm:min-w-[86px] place-items-center rounded-lg bg-white/95 px-3 py-2 sm:px-4 sm:py-3 text-brand-900 shadow-md">
              <span className="text-[9px] font-extrabold tracking-widest text-brand-700">
                {monthStr}
              </span>
              <strong className="text-3xl sm:text-4xl leading-none font-black">
                {dayStr}
              </strong>
              <small className="mt-1 text-[9px] font-bold">{weekdayStr}</small>
            </div>
            <div className="absolute inset-x-4 bottom-4 sm:inset-x-5 sm:bottom-5 grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-line bg-white p-4 text-ink max-sm:grid-cols-[40px_minmax(0,1fr)]">
              <span className="grid h-10 w-10 sm:h-[42px] sm:w-[42px] place-items-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-900">
                {nextSession?.mentorName
                  ? nextSession.mentorName.slice(0, 2).toUpperCase()
                  : "HP"}
              </span>
              <span className="grid gap-0.5">
                <strong className="text-xs truncate">
                  {nextSession ? nextSession.mentorName : "Hope School Mentor"}
                </strong>
                <small className="text-xs text-ink-muted truncate">
                  {nextSession ? nextSession.className : "English Mentorship"}
                </small>
              </span>
              <b className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 max-sm:col-start-2 max-sm:w-fit">
                <i className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Ready
              </b>
            </div>
          </div>
        </section>
      )}

      {/* Priorities and Schedule Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] gap-5">
        {/* Today's Priorities */}
        <section
          className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_2px_12px_rgb(6,43,74,0.03)]"
          aria-labelledby="student-priorities-title"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2
                id="student-priorities-title"
                className="m-0 text-lg font-extrabold text-slate-900"
              >
                Today's priorities
              </h2>
              <p className="mb-0 mt-1 text-xs text-slate-500">
                Action items needing your attention.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/student/assignments")}
              className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-brand-700 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 cursor-pointer"
            >
              View all <ArrowRight size={14} />
            </button>
          </div>

          <div className="grid gap-2.5">
            {pendingAssignments.slice(0, 2).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(studentAssignmentEntry(item))}
                className="group grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/80 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 max-sm:grid-cols-[40px_minmax(0,1fr)] cursor-pointer"
              >
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-amber-700 shadow-2xs max-sm:h-10 max-sm:w-10">
                  <ListChecks size={20} />
                </span>
                <span className="grid min-w-0 gap-1">
                  <strong className="text-sm font-bold text-slate-900 group-hover:text-amber-800 transition-colors">
                    {item.title}
                  </strong>
                  <small className="text-xs leading-5 text-slate-500">
                    {item.className} · Due:{" "}
                    {new Date(item.deadline).toLocaleDateString()}
                  </small>
                </span>
                <span className="rounded-full bg-amber-100/80 border border-amber-200 px-3 py-1 text-[10px] font-bold text-amber-800 max-sm:col-start-2 max-sm:w-fit">
                  Pending submission
                </span>
              </button>
            ))}

            {pendingAssignments.length === 0 && (
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 text-emerald-900 text-xs flex items-center gap-3">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span>
                  You're all caught up! No urgent assignments pending submission
                  right now.
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Today's Schedule Timeline */}
        <section
          className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_2px_12px_rgb(6,43,74,0.03)]"
          aria-labelledby="student-schedule-title"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2
                id="student-schedule-title"
                className="m-0 text-lg font-extrabold text-slate-900"
              >
                Upcoming agenda
              </h2>
              <p className="mb-0 mt-1 text-xs text-slate-500">
                Your closest sessions and deadlines.
              </p>
            </div>
            <CalendarDays size={20} className="text-brand-700" />
          </div>

          <div className="grid gap-0">
            {sessions.slice(0, 3).map((item, index) => (
              <div
                key={item.id}
                className="grid grid-cols-[54px_12px_minmax(0,1fr)] gap-3"
              >
                <time className="pt-1 text-xs font-bold text-brand-900">
                  {item.startTime}
                </time>
                <span className="relative flex justify-center before:absolute before:bottom-0 before:top-3 before:w-px before:bg-slate-200 last:before:hidden">
                  <i
                    className={`relative z-[1] mt-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                      item.status === "Upcoming"
                        ? "bg-brand-600"
                        : "bg-emerald-500"
                    }`}
                  />
                </span>
                <span
                  className={`grid gap-1 ${
                    index < Math.min(sessions.length, 3) - 1 ? "pb-5" : "pb-0"
                  }`}
                >
                  <strong className="text-sm text-slate-900">
                    {item.className}
                  </strong>
                  <small className="text-xs text-slate-500">
                    {new Date(item.sessionDate).toLocaleDateString()} ·{" "}
                    {item.mentorName}
                  </small>
                </span>
              </div>
            ))}

            {sessions.length === 0 && (
              <div className="py-6 px-3 text-center space-y-2">
                <CalendarDays size={26} className="mx-auto text-slate-300" />
                <p className="text-xs text-slate-500">
                  No scheduled sessions yet. Your timetable will appear here
                  once your class is assigned.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* My Learning Journey & Goals */}
      <section className="rounded-2xl border border-slate-200/80 bg-gradient-to-r from-brand-50/70 via-white to-sky-50/50 p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/60">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs">
              <Sparkles size={20} />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-800 block">
                Personalized Track
              </span>
              <h2 className="text-base font-extrabold text-slate-900 m-0">
                My Learning Journey & Goals
              </h2>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate("/student/learning-profile")}
          >
            Update goals <ArrowRight size={14} />
          </Button>
        </div>

        <div className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Target Skills */}
          <div className="rounded-xl border border-slate-200/80 bg-white/90 p-4 shadow-2xs space-y-2">
            <div className="flex items-center justify-between text-brand-700 text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <Target size={15} /> Target Skills
              </span>
              {targetSkills.length > 0 && (
                <span className="text-[10px] bg-brand-100 text-brand-800 px-1.5 py-0.5 rounded-md font-bold">
                  {targetSkills.length}
                </span>
              )}
            </div>
            {targetSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {targetSkills.map((name) => (
                  <span
                    key={name}
                    className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-brand-50 text-brand-900 border border-brand-200"
                  >
                    {name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm font-bold text-slate-800 m-0">
                Not selected yet
              </p>
            )}
            <p className="text-[11px] text-slate-500 m-0">
              Your focus skill priorities for live mentoring
            </p>
          </div>

          {/* Current Level */}
          <div className="rounded-xl border border-slate-200/80 bg-white/90 p-4 shadow-2xs space-y-1">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
              <Award size={15} /> Proficiency Level
            </div>
            <p className="text-sm font-bold text-slate-900 m-0">
              {profileData?.selfAssessedLevel || "Not evaluated"}
            </p>
            <p className="text-[11px] text-slate-500 m-0">
              Self-assessed foundation
            </p>
          </div>
        </div>

        {profileData?.learningGoals && (
          <div className="mt-4 pt-3 border-t border-slate-200/60 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600">
              Aspirations:
            </span>
            {profileData.learningGoals
              .split("\n")
              .filter(Boolean)
              .map((goal, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-white border border-brand-200 text-brand-900 shadow-2xs"
                >
                  {goal}
                </span>
              ))}
          </div>
        )}
      </section>

      {/* Progress Footer */}
      <section className="grid grid-cols-[180px_minmax(0,1fr)_auto] items-center gap-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm max-md:grid-cols-[140px_minmax(0,1fr)] max-sm:grid-cols-1">
        <div className="grid place-items-center rounded-xl bg-brand-50 p-5 text-center">
          <strong className="text-3xl text-brand-900 font-extrabold tabular-nums">
            {completedCount}/{totalAssignments}
          </strong>
          <span className="text-[9px] font-extrabold tracking-widest text-brand-700">
            COMPLETED TASKS
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-extrabold tracking-widest text-brand-700">
            ACADEMIC PROGRESS
          </span>
          <h2 className="mb-2 mt-1 text-xl font-extrabold text-slate-900">
            {totalAssignments === 0
              ? "No assignments currently pending"
              : completedCount >= totalAssignments
                ? "Great job! All current assignments completed"
                : "Keep moving toward your English fluency goal"}
          </h2>
          <div className="mb-4 flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
              <CheckCircle2 size={14} className="text-emerald-600" />
              {completedCount} submitted
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
              <Clock3 size={14} className="text-accent-600" />
              {pendingAssignments.length} pending
            </span>
          </div>
          <Progress value={progressPercent} label="Assignment progress" />
        </div>
        <div className="flex flex-col sm:flex-row gap-2 max-md:col-span-2 max-sm:col-auto">
          <Button
            variant="secondary"
            onClick={() => navigate("/student/assignments")}
          >
            View assignments <ArrowRight size={16} />
          </Button>
          <Button variant="light" onClick={() => navigate("/student/courses")}>
            Curriculum courses
          </Button>
        </div>
      </section>

      <TakePlacementDialog
        open={showPlacementModal}
        onClose={() => setShowPlacementModal(false)}
        assessment={placementTest}
      />
    </main>
  );
}
