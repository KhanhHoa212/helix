import { useState } from "react";
import {
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Flame,
  GraduationCap,
  Headphones,
  ListChecks,
  Sparkles,
  Target,
  Video,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button, Progress } from "@/components/ui";
import { SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { learningProfilesApi } from "@/features/student/api/learningProfilesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { placementApi } from "@/features/student/placement/api/placementApi";
import { TakePlacementDialog } from "@/features/student/components/TakePlacementDialog";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";

export default function StudentDashboardPage() {
  const navigate = useNavigate();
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
    const [sessionsPage, assignmentsPage, profileData, skillAreas] = await Promise.all([
      sessionsApi.list({ pageSize: 20 }, { signal }).catch(() => null),
      assignmentsApi.list({ pageSize: 20 }, { signal }).catch(() => null),
      learningProfilesApi.getMine({ signal }).catch(() => null),
      lookupsApi.skillAreas({ signal }).catch(() => []),
    ]);

    const sessions = pageItems<Session>(sessionsPage);
    const assignments = pageItems<Assignment>(assignmentsPage);

    // Find next upcoming session
    const upcomingSessions = sessions
      .filter((s) => s.status === "Upcoming")
      .sort((a, b) => new Date(a.sessionDate).getTime() - new Date(b.sessionDate).getTime());
    const nextSession = upcomingSessions.length > 0 ? upcomingSessions[0] : null;

    // Filter pending vs completed assignments
    const pendingAssignments = assignments.filter(
      (a) => !a.currentSubmission || a.currentSubmission.status === "NotSubmitted",
    );
    const submittedAssignments = assignments.filter(
      (a) => a.currentSubmission && a.currentSubmission.status !== "NotSubmitted",
    );

    const targetSkillIds = profileData?.targetSkills
      ? (() => {
          try {
            const parsed = JSON.parse(profileData.targetSkills);
            return Array.isArray(parsed) ? parsed.map(String) : [String(profileData.targetSkills)];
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
  const progressPercent = totalAssignments > 0 ? Math.round((completedCount / totalAssignments) * 100) : 0;

  // Format date helper for next session
  const nextSessionDate = nextSession
    ? new Date(nextSession.sessionDate)
    : new Date();
  const monthStr = nextSessionDate.toLocaleDateString(undefined, { month: "short" }).toUpperCase();
  const dayStr = nextSessionDate.getDate();
  const weekdayStr = nextSessionDate.toLocaleDateString(undefined, { weekday: "long" }).toUpperCase();

  return (
    <main className="grid gap-5">
      <header className="flex items-start justify-between gap-6 py-2 max-md:flex-col">
        <div className="max-w-[760px]">
          <span className="text-[10px] font-extrabold tracking-[0.14em] text-brand-700">
            YOUR LEARNING DAY · OVERVIEW
          </span>
          <h1 className="mb-3 mt-2 text-[clamp(32px,4vw,52px)] font-extrabold leading-[1.02] tracking-[-0.045em] text-ink">
            Ready for your next step?
          </h1>
          <p className="m-0 max-w-[680px] text-sm leading-6 text-ink-muted">
            Keep today's work simple: prepare, join your lesson, and finish one
            meaningful activity.
          </p>
        </div>
        <div className="flex min-w-[220px] items-center gap-3 rounded-lg border border-[#f0dc9d] bg-[var(--yellow-100)] px-4 py-3 text-[var(--yellow-800)] max-md:min-w-0">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white/80">
            <Flame size={20} aria-hidden="true" />
          </span>
          <span className="grid gap-0.5">
            <strong className="text-sm">Active learner</strong>
            <small className="text-[11px]">
              {completedCount} assignment{completedCount === 1 ? "" : "s"} submitted
            </small>
          </span>
        </div>
      </header>

      {/* Placement Test Pending Banner */}
      {placementTest && !isPlacementDone && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-sky-600 text-white grid place-items-center shrink-0">
              <GraduationCap size={20} />
            </div>
            <div>
              <h4 className="font-bold text-slate-900 text-sm m-0">Initial Placement Test Pending</h4>
              <p className="text-xs text-slate-600 m-0 mt-0.5">
                Take the assessment so mentors can understand your starting English proficiency level.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="bg-sky-600 hover:bg-sky-700 text-white shrink-0 self-start sm:self-auto"
            onClick={() => setShowPlacementModal(true)}
          >
            {placementTest.studentAttemptStatus === "InProgress" ? "Continue test" : "Take test now"} <ArrowRight size={14} />
          </Button>
        </section>
      )}

      {/* Hero Session Card */}
      <section className="grid min-h-[390px] grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] overflow-hidden rounded-[12px] bg-brand-900 text-white shadow-[0_22px_48px_rgba(7,59,102,0.16)] max-lg:grid-cols-1">
        <div className="relative isolate grid content-center overflow-hidden bg-[linear-gradient(135deg,#073b66_0%,#0b5d96_68%,#0d66ad_100%)] p-[clamp(30px,5vw,64px)] after:absolute after:-bottom-40 after:-right-24 after:-z-[1] after:h-80 after:w-80 after:rounded-full after:border after:border-white/10 after:content-['']">
          <span className="inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.14em] text-[#bfe5fb]">
            <i className="h-2 w-2 rounded-full bg-accent-500 shadow-[0_0_0_6px_rgba(255,135,84,0.14)]" />
            {nextSession ? `NEXT SESSION · ${nextSession.className?.toUpperCase()}` : "ACTIVE PROGRAM · HOPE ENGLISH"}
          </span>
          <h2 className="mb-4 mt-5 max-w-[650px] text-[clamp(30px,3.8vw,52px)] font-extrabold leading-[1.05] tracking-[-0.04em] text-white">
            {nextSession ? (
              <>
                Stay on track with{" "}
                <em className="not-italic text-[#ff9b6c]">{nextSession.className}</em>.
              </>
            ) : (
              <>
                You're all caught up on{" "}
                <em className="not-italic text-[#ff9b6c]">scheduled live classes</em>.
              </>
            )}
          </h2>
          <p className="m-0 max-w-[590px] text-sm leading-6 text-white/75">
            {nextSession
              ? `Your upcoming lesson with mentor ${nextSession.mentorName}. Check your materials before joining.`
              : "Review your completed lessons, practice vocabulary, or submit pending assignments."}
          </p>

          <div className="my-6 flex flex-wrap gap-2">
            {nextSession ? (
              <>
                <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.08] px-3 py-2 text-[11px] font-semibold text-white/85">
                  <Clock3 size={15} /> {nextSession.startTime}–{nextSession.endTime}
                </span>
                <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.08] px-3 py-2 text-[11px] font-semibold text-white/85">
                  <Video size={15} /> Online meeting
                </span>
                <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.08] px-3 py-2 text-[11px] font-semibold text-white/85">
                  <Sparkles size={15} /> Mentor: {nextSession.mentorName}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.08] px-3 py-2 text-[11px] font-semibold text-white/85">
                <CheckCircle2 size={15} /> {sessions.length} sessions total recorded
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {nextSession?.meetingLink ? (
              <Button
                onClick={() =>
                  window.open(nextSession.meetingLink || undefined, "_blank", "noopener,noreferrer")
                }
              >
                Join meeting <Video size={16} />
              </Button>
            ) : (
              <Button onClick={() => navigate("/student/sessions")}>
                View sessions <ArrowRight size={16} />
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

        <div className="relative min-h-[330px] overflow-hidden">
          <img
            className="h-full w-full object-cover"
            src="/assets/student/english-class-hero.jpg"
            alt="Learners practising English together"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-brand-950/70 via-transparent to-brand-950/10" />
          <div className="absolute left-5 top-5 grid min-w-[86px] place-items-center rounded-lg bg-white/95 px-4 py-3 text-brand-900 shadow-md">
            <span className="text-[9px] font-extrabold tracking-widest text-accent-700">
              {monthStr}
            </span>
            <strong className="text-4xl leading-none">{dayStr}</strong>
            <small className="mt-1 text-[9px] font-bold">{weekdayStr}</small>
          </div>
          <div className="absolute inset-x-5 bottom-5 grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-white/20 bg-brand-950/90 p-3 text-white backdrop-blur-sm max-sm:grid-cols-[42px_minmax(0,1fr)]">
            <span className="grid h-[42px] w-[42px] place-items-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-900">
              {nextSession?.mentorName ? nextSession.mentorName.slice(0, 2).toUpperCase() : "HP"}
            </span>
            <span className="grid gap-0.5">
              <strong className="text-xs">
                {nextSession ? nextSession.mentorName : "Hope School Mentor"}
              </strong>
              <small className="text-[10px] text-white/60">
                {nextSession ? nextSession.className : "English Mentorship"}
              </small>
            </span>
            <b className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1.5 text-[9px] text-emerald-200 max-sm:col-start-2 max-sm:w-fit">
              <i className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Ready
            </b>
          </div>
        </div>
      </section>

      {/* Priorities and Schedule Split */}
      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] gap-5 max-lg:grid-cols-1">
        {/* Today's Priorities */}
        <section
          className="rounded-lg border border-line bg-white p-5 shadow-sm"
          aria-labelledby="student-priorities-title"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2
                id="student-priorities-title"
                className="m-0 text-lg font-extrabold text-ink"
              >
                Today's priorities
              </h2>
              <p className="mb-0 mt-1 text-xs text-ink-muted">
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

          <div className="grid gap-2">
            {pendingAssignments.slice(0, 2).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/student/assignments/${item.id}`)}
                className="group grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-[#f0dc9d] bg-[#fffaf0] p-4 text-left transition hover:border-accent-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 max-sm:grid-cols-[40px_minmax(0,1fr)] cursor-pointer"
              >
                <span className="grid h-11 w-11 place-items-center rounded-md bg-white text-accent-700 max-sm:h-10 max-sm:w-10">
                  <ListChecks size={20} />
                </span>
                <span className="grid min-w-0 gap-1">
                  <strong className="text-sm text-ink group-hover:text-accent-700">
                    {item.title}
                  </strong>
                  <small className="text-xs leading-5 text-ink-muted">
                    {item.className} · Due: {new Date(item.deadline).toLocaleDateString()}
                  </small>
                </span>
                <span className="rounded-full bg-accent-100 px-3 py-1 text-[10px] font-bold text-accent-700 max-sm:col-start-2 max-sm:w-fit">
                  Pending submission
                </span>
              </button>
            ))}

            {pendingAssignments.length === 0 && (
              <div className="p-4 rounded-md border border-emerald-200 bg-emerald-50/50 text-emerald-900 text-xs flex items-center gap-3">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span>You're all caught up! No urgent assignments pending submission right now.</span>
              </div>
            )}
          </div>
        </section>

        {/* Today's Schedule Timeline */}
        <section
          className="rounded-lg border border-line bg-white p-5 shadow-sm"
          aria-labelledby="student-schedule-title"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2
                id="student-schedule-title"
                className="m-0 text-lg font-extrabold text-ink"
              >
                Upcoming agenda
              </h2>
              <p className="mb-0 mt-1 text-xs text-ink-muted">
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
                <span className="relative flex justify-center before:absolute before:bottom-0 before:top-3 before:w-px before:bg-line last:before:hidden">
                  <i
                    className={`relative z-[1] mt-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                      item.status === "Upcoming" ? "bg-brand-600" : "bg-emerald-500"
                    }`}
                  />
                </span>
                <span
                  className={`grid gap-1 ${
                    index < Math.min(sessions.length, 3) - 1 ? "pb-5" : "pb-0"
                  }`}
                >
                  <strong className="text-sm text-ink">{item.className}</strong>
                  <small className="text-xs text-ink-muted">
                    {new Date(item.sessionDate).toLocaleDateString()} · {item.mentorName}
                  </small>
                </span>
              </div>
            ))}

            {sessions.length === 0 && (
              <p className="text-xs text-ink-muted italic py-4">
                No scheduled sessions found in your timetable.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* My Learning Journey & Goals */}
      <section className="rounded-xl border border-line bg-gradient-to-r from-brand-50/70 via-white to-sky-50/50 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line/60">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs">
              <Sparkles size={20} />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-700 block">
                Personalized Track
              </span>
              <h2 className="text-base font-extrabold text-ink m-0">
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
          <div className="rounded-xl border border-line bg-white/90 p-4 shadow-2xs space-y-2">
            <div className="flex items-center justify-between text-brand-700 text-xs font-bold">
              <span className="flex items-center gap-1.5"><Target size={15} /> Target Skills</span>
              {targetSkills.length > 0 && (
                <span className="text-[10px] bg-brand-100 text-brand-800 px-1.5 py-0.5 rounded-md font-bold">{targetSkills.length}</span>
              )}
            </div>
            {targetSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {targetSkills.map((name) => (
                  <span
                    key={name}
                    className="px-2 py-0.5 rounded-md text-xs font-bold bg-brand-50 text-brand-900 border border-brand-200"
                  >
                    {name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm font-black text-ink m-0">Not selected yet</p>
            )}
            <p className="text-[11px] text-ink-muted m-0">
              Your focus skill priorities for live mentoring
            </p>
          </div>

          {/* Current Level */}
          <div className="rounded-xl border border-line bg-white/90 p-4 shadow-2xs space-y-1">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
              <Award size={15} /> Proficiency Level
            </div>
            <p className="text-sm font-black text-ink m-0">
              {profileData?.selfAssessedLevel || "Not evaluated"}
            </p>
            <p className="text-[11px] text-ink-muted m-0">
              Self-assessed foundation
            </p>
          </div>
        </div>

        {profileData?.learningGoals && (
          <div className="mt-4 pt-3 border-t border-line/60 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink-muted">Aspirations:</span>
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
      <section className="grid grid-cols-[180px_minmax(0,1fr)_auto] items-center gap-6 rounded-lg border border-line bg-white p-5 shadow-sm max-md:grid-cols-[140px_minmax(0,1fr)] max-sm:grid-cols-1">
        <div className="grid place-items-center rounded-lg bg-brand-50 p-5 text-center">
          <strong className="text-3xl text-brand-900">
            {completedCount}/{totalAssignments}
          </strong>
          <span className="text-[9px] font-extrabold tracking-widest text-brand-700">
            COMPLETED TASKS
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-extrabold tracking-widest text-accent-700">
            ACADEMIC PROGRESS
          </span>
          <h2 className="mb-2 mt-1 text-xl font-extrabold text-ink">
            {totalAssignments === 0
              ? "No assignments currently pending"
              : completedCount >= totalAssignments
              ? "Great job! All current assignments completed"
              : "Keep moving toward your English fluency goal"}
          </h2>
          <div className="mb-4 flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
              <CheckCircle2 size={14} className="text-[var(--green-700)]" />
              {completedCount} submitted
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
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
          <Button
            variant="light"
            onClick={() => navigate("/student/courses")}
          >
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
