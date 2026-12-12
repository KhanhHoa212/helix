import { useNavigate } from "react-router-dom";
import { BookOpen, Compass, MessageCircle, Video } from "lucide-react";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ErrorState } from "@/components/common/AsyncStates";
import type { PhinMood } from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { classesApi } from "@/features/classes/api/classesApi";
import type { ClassRecord } from "@/features/classes/types";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { dictationPracticeApi } from "@/features/student/dictation-practice/api/dictationPracticeApi";
import { useMinutesLeft } from "@/features/student/placement/useMinutesLeft";
import { selfStudyApi } from "@/features/student/self-study/api/selfStudyApi";
import { useStartSelfStudy } from "@/features/student/self-study/hooks/useStartSelfStudy";
import {
  mistakeReviewPath,
  opensMistakeReview,
} from "@/features/student/self-study/reviewTopic";
import {
  isSelfStudySkill,
  type SelfStudySkill,
} from "@/features/student/self-study/types";
import { VOCAB_KEY, vocabApi } from "@/features/student/vocab/vocabApi";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";
import {
  studentAssignmentEntry,
  studentSlotPath,
} from "@/features/student/assignmentNavigation";
import type { ClassTrack } from "@/features/student/home/VoyageMap";
import {
  DAILY_QUEST_CSS,
  DailyOceanQuestMap,
  type DailyQuestStop,
  type QuestPlacementBanner,
} from "@/features/student/home/DailyOceanQuestMap";
import {
  CLASSES_SHOWCASE_CSS,
  EnrolledClassesShowcase,
} from "@/features/student/home/EnrolledClassesShowcase";
import {
  CountdownTile,
  HOME_TILES_CSS,
  HeroTile,
  LevelTile,
  StreakTile,
} from "@/features/student/home/HomeTiles";
import { WelcomeSteps } from "@/features/student/home/HomeCards";
import type { AgendaItem } from "@/features/student/home/WelcomePhin";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import { POND_ART_CSS } from "@/features/student/pond/PondArt";
import { usePond } from "@/features/student/pond/usePond";
import {
  JOIN_LEAD_MS,
  isOpenTask,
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

  // Real student dolphin + real dolphin streak + feeding status (non-blocking)
  const pond = usePond({ loadLeaderboard: false });
  const dolphin = pond.state?.dolphin ?? null;
  const dolphinStreak = dolphin?.checkInStreak ?? 0;
  const fedToday = dolphin
    ? (dolphin.fedToday ?? (!dolphin.hungry && dolphin.dailyBurnGrams <= 0))
    : false;

  // Lightweight cached queries for real CEFR level + live daily quest completion
  const aiResource = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
  });
  const vocabResource = useQuery({
    queryKey: VOCAB_KEY,
    queryFn: () => vocabApi.overview(),
    staleTime: 60_000,
    retry: false,
  });
  const dailyPlanResource = useQuery({
    queryKey: ["self-study", "daily-plan"],
    queryFn: () => selfStudyApi.getDailyPlan(),
    staleTime: 60_000,
    retry: false,
  });
  const selfStudyOverviewResource = useQuery({
    queryKey: ["self-study", "overview"],
    queryFn: () => selfStudyApi.getOverview(),
    staleTime: 30_000,
    retry: false,
  });
  const placementAvailabilityResource = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: user?.role === "Student",
    staleTime: 30_000,
    retry: false,
  });
  const selfStudy = useStartSelfStudy();
  const listeningResultsResource = useQuery({
    queryKey: ["ai-practice", "listening-quiz-results"],
    queryFn: () => aiPracticeApi.getListeningQuizResults(),
    staleTime: 60_000,
    retry: false,
  });
  const dictationHistoryResource = useQuery({
    queryKey: ["dictation-practice", "history", 1, 5],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getHistory({ pageNumber: 1, pageSize: 5 }, { signal }),
    staleTime: 60_000,
    retry: false,
  });

  const {
    classes = [],
    sessions = [],
    assignments: loadedAssignments = [],
  } = resource.data ?? {};
  const aiContext = aiResource.data ?? null;
  const vocabOverview = vocabResource.data ?? null;
  const dailyPlan = dailyPlanResource.data ?? null;
  const selfStudyOverview = selfStudyOverviewResource.data?.sessionsReady
    ? selfStudyOverviewResource.data
    : null;
  const placementAvailability = placementAvailabilityResource.data ?? null;
  const minutesToResumePlacement = useMinutesLeft(
    placementAvailability?.resumeExpiresAt,
  );
  const listeningResults = listeningResultsResource.data ?? null;
  const dictationHistory = dictationHistoryResource.data ?? null;
  const recentPondEntries = pond.state?.recentEntries ?? null;

  const currentLevel =
    placementAvailability?.currentLevel ??
    aiContext?.placementLevel ??
    aiContext?.placementEvidence?.estimatedCefr ??
    statedLevel(aiContext) ??
    null;
  const speakingLevel = aiContext?.speakingLevel ?? currentLevel;
  const studyStreak = aiContext?.streakDays ?? 0;

  const assignments = loadedAssignments.map((a) =>
    !a.isPastDue && Date.parse(a.deadline) <= now
      ? { ...a, isPastDue: true }
      : a,
  );

  const today = vnDateKey(now);
  const todayWeekdayIdx = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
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

  const isNewStudent =
    classes.length === 0 && sessions.length === 0 && assignments.length === 0;
  const tracks = useMemo(
    () => buildTracks(sessions, classes, t("journeyNoMentor")),
    [sessions, classes, t],
  );

  // Build today's 6-stop vertical underwater learning journey tailored to CEFR level & live progress
  const dailyQuestStops = useMemo<DailyQuestStop[]>(() => {
    const allVocabLessons =
      vocabOverview?.lists.flatMap((list) => list.lessons) ?? [];
    const vocabDoneToday =
      Boolean(vocabOverview && vocabOverview.coinsToday > 0) ||
      allVocabLessons.some((l) => l.doneToday || l.studyMinutesToday > 0);
    const nextVocabLesson =
      allVocabLessons.find((l) => !l.doneToday && l.stars < 3) ??
      allVocabLessons[0] ??
      null;

    const selfStudyStep =
      dailyPlan?.steps.find((step) => isSelfStudySkill(step.skill)) ?? null;
    const speakingStep =
      dailyPlan?.steps.find((step) => step.skill === "Speaking") ?? null;
    const listeningStep =
      dailyPlan?.steps.find((step) => step.skill === "Listening") ?? null;
    const selfStudyDone = Boolean(
      dailyPlan &&
        (dailyPlan.steps.some(
          (step) => isSelfStudySkill(step.skill) && step.done,
        ) ||
          (dailyPlan.steps.length === 0 && dailyPlan.completed)),
    );
    const plannerTopSkill = selfStudyOverview?.items.find(
      (item): item is typeof item & { skill: SelfStudySkill } =>
        item.target === "self-study" && Boolean(item.skill),
    );
    const targetSkill: SelfStudySkill | null =
      (selfStudyStep?.skill && isSelfStudySkill(selfStudyStep.skill)
        ? selfStudyStep.skill
        : null) ??
      plannerTopSkill?.skill ??
      null;
    const targetSkillState = targetSkill
      ? (selfStudyOverview?.skills.find((s) => s.skill === targetSkill) ?? null)
      : null;
    const openSelfStudyStop = () => {
      // Today's written step may be a review of a topic that opens the speaking-mistake review.
      if (selfStudyStep && opensMistakeReview(selfStudyStep)) {
        navigate(mistakeReviewPath(selfStudyStep.detailTag));
        return;
      }
      if (targetSkillState?.openSessionId) {
        navigate(`/student/self-study?session=${targetSkillState.openSessionId}`);
        return;
      }
      if (
        selfStudyOverview &&
        targetSkill &&
        (!targetSkillState || targetSkillState.available)
      ) {
        selfStudy.start({
          skill: targetSkill,
          detailLabel: selfStudyStep?.detailTag ?? plannerTopSkill?.detailTag,
          reason: selfStudyStep?.reason ?? plannerTopSkill?.reason,
        });
        return;
      }
      navigate("/student/learning");
    };
    const levelTag = currentLevel ?? "";
    const skillTitle =
      targetSkill === "Grammar" && levelTag
        ? t("dailyQuest.skillGrammar", { level: levelTag })
        : targetSkill === "Vocabulary" && levelTag
          ? t("dailyQuest.skillVocabulary", { level: levelTag })
          : targetSkill === "Reading" && levelTag
            ? t("dailyQuest.skillReading", { level: levelTag })
            : levelTag
              ? t("dailyQuest.skillFallback", { level: levelTag })
              : t("dailyQuest.skillDefault");

    const aiDoneToday = speakingStep
      ? speakingStep.done
      : Boolean(aiContext?.weeklyActiveDays?.includes(todayWeekdayIdx));
    const listeningDoneToday =
      Boolean(listeningStep?.done) ||
      Boolean(
        listeningResults?.some(
          (item) =>
            item.lastAttemptAt &&
            vnDateKey(Date.parse(item.lastAttemptAt)) === today,
        ),
      );
    const gamesDoneToday =
      Boolean(
        dictationHistory?.items?.some(
          (item) =>
            item.completedAt &&
            vnDateKey(Date.parse(item.completedAt)) === today,
        ),
      ) ||
      Boolean(
        recentPondEntries?.some(
          (entry) =>
            entry.sourceType === "ArcadeGame" &&
            vnDateKey(Date.parse(entry.createdAt)) === today,
        ),
      );

    return [
      {
        id: "vocab",
        icon: "vocab",
        title: t("dailyQuest.vocabTitle"),
        hint: nextVocabLesson
          ? t("dailyQuest.vocabLessonHint", { lesson: nextVocabLesson.lesson })
          : t("dailyQuest.vocabDefaultHint"),
        done: vocabDoneToday,
        to: nextVocabLesson
          ? `/student/vocab/${nextVocabLesson.list}/${nextVocabLesson.lesson}`
          : "/student/vocab",
        zone: "warmup",
      },
      {
        id: "self-study",
        icon: "skill",
        title: skillTitle,
        hint: t("dailyQuest.skillMinutes", {
          count: selfStudyStep?.minutes ?? 5,
        }),
        done: selfStudyDone,
        to: "/student/learning",
        onActivate: openSelfStudyStop,
        zone: "warmup",
      },
      {
        id: "speaking",
        icon: "speaking",
        title: t("dailyQuest.speakingTitle"),
        hint: speakingLevel
          ? t("dailyQuest.speakingHint", { level: speakingLevel })
          : t("dailyQuest.speakingDefaultHint"),
        done: aiDoneToday,
        to: "/student/learning?category=roleplay",
        zone: "practice",
      },
      {
        id: "listening",
        icon: "listening",
        title: t("dailyQuest.listeningTitle"),
        hint: t("dailyQuest.listeningHint", {
          level: currentLevel ?? "A1",
        }),
        done: listeningDoneToday,
        to: "/student/learning?category=listening",
        zone: "practice",
      },
      {
        id: "games",
        icon: "games",
        title: t("dailyQuest.gamesTitle"),
        hint: t("dailyQuest.gamesHint"),
        done: gamesDoneToday,
        to: "/student/games",
        zone: "practice",
      },
      {
        id: "pond",
        icon: "pond",
        title: t("dailyQuest.pondTitle"),
        hint:
          dolphinStreak > 0
            ? t("dailyQuest.pondStreakHint", { count: dolphinStreak })
            : t("dailyQuest.pondDefaultHint"),
        done: fedToday,
        to: "/student/pond",
        zone: "reward",
      },
    ];
  }, [
    vocabOverview,
    dailyPlan,
    selfStudyOverview,
    selfStudy,
    navigate,
    currentLevel,
    speakingLevel,
    aiContext,
    listeningResults,
    dictationHistory,
    recentPondEntries,
    today,
    todayWeekdayIdx,
    dolphinStreak,
    fedToday,
    t,
  ]);

  const placementBanner = useMemo<QuestPlacementBanner | null>(() => {
    if (placementAvailability?.resumeAttemptId) {
      const attemptId = placementAvailability.resumeAttemptId;
      return {
        title: t("dailyQuest.placementResumeTitle"),
        body:
          minutesToResumePlacement !== null
            ? t("dailyQuest.placementResumeBody", {
                count: minutesToResumePlacement,
              })
            : t("dailyQuest.placementNeededBody"),
        cta: t("dailyQuest.placementCtaResume"),
        onClick: () => navigate(`/student/placement/adaptive/${attemptId}`),
      };
    }
    if (!currentLevel && placementAvailability?.available) {
      return {
        title: t("dailyQuest.placementNeededTitle"),
        body: t("dailyQuest.placementNeededBody"),
        cta: t("dailyQuest.placementCtaStart"),
        onClick: () => navigate("/student/learning"),
      };
    }
    return null;
  }, [placementAvailability, minutesToResumePlacement, currentLevel, navigate, t]);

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
      : placementAvailability?.resumeAttemptId
        ? {
            label: t("dailyQuest.placementCtaResume"),
            icon: <Compass size={15} aria-hidden="true" />,
            onClick: () =>
              navigate(
                `/student/placement/adaptive/${placementAvailability.resumeAttemptId}`,
              ),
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
        .rise>section,.rise>div:not([data-stack-column])>section,.rise>div>button{height:100%}
        @media (prefers-reduced-motion:no-preference){
          .rise{animation:home-rise .6s cubic-bezier(.2,.8,.3,1) both;animation-delay:calc(var(--i) * 70ms)}
        }
        @keyframes home-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
        ${HOME_TILES_CSS}
        ${POND_ART_CSS}
        ${DAILY_QUEST_CSS}
        ${CLASSES_SHOWCASE_CSS}
      `}</style>
      <div className="mx-auto grid w-full max-w-[1760px] grid-flow-row-dense grid-cols-2 gap-3 pb-12 sm:gap-4 md:grid-cols-6 xl:grid-cols-12">
        {/* Row 1 · Tinted Coastal Header Tiles (Zero stark plain white boxes!) */}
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
            showRoute={false}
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
            <StreakTile
              days={studyStreak}
              onOpen={() => navigate("/student/learning")}
            />
            <LevelTile
              level={currentLevel}
              courseLevel={
                statedLevel(aiContext)
                  ? (aiContext?.effectiveCourseLevel ?? null)
                  : null
              }
              onOpen={() =>
                placementAvailability?.resumeAttemptId
                  ? navigate(
                      `/student/placement/adaptive/${placementAvailability.resumeAttemptId}`,
                    )
                  : navigate(
                      currentLevel ? "/student/proficiency" : "/student/learning",
                    )
              }
            />
          </>,
        )}

        {/* Row 2 · Left Main Stage (Vertical 6-stop Underwater Dive Quest) + Right Colorful Classes Showcase */}
        {isNewStudent ? (
          <>
            {cell(
              "quest",
              "col-span-2 md:col-span-6 xl:col-span-7",
              <DailyOceanQuestMap
                stops={dailyQuestStops}
                cefrLevel={currentLevel}
                dolphin={dolphin}
                placementBanner={placementBanner}
                onNavigate={navigate}
              />,
            )}
            {cell(
              "reef",
              "col-span-2 md:col-span-6 xl:col-span-5",
              <WelcomeSteps onNavigate={navigate} />,
            )}
          </>
        ) : (
          <>
            {cell(
              "quest",
              "col-span-2 md:col-span-6 xl:col-span-7",
              <DailyOceanQuestMap
                stops={dailyQuestStops}
                cefrLevel={currentLevel}
                dolphin={dolphin}
                placementBanner={placementBanner}
                onNavigate={navigate}
              />,
            )}
            {cell(
              "classes",
              "col-span-2 md:col-span-6 xl:col-span-5",
              <EnrolledClassesShowcase
                tracks={tracks}
                now={now}
                today={today}
                openTasks={openTasks}
                dolphin={dolphin}
                onOpenTimetable={() => navigate("/student/timetable")}
                onOpenTask={openTask}
                onViewAllTasks={() => navigate("/student/courses")}
              />,
            )}
          </>
        )}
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
