import { useState, useEffect } from 'react'
import { useAuth } from '@/features/auth'
import { useQuery } from '@tanstack/react-query'
import { Navigate, Link } from 'react-router-dom'
import { ROUTES } from '@/shared/constants'
import { getLearningProfile } from '../api/learningProfileApi'
import {
  GraduationCap,
  Sparkles,
  BookOpen,
  Calendar,
  Flame,
  Award,
  Video,
  Clock,
  ArrowRight,
  Headphones,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react'
import { Button } from '@/components/ui'
import {
  CourseCard,
  UpcomingSessionCard,
  AssignmentItemCard,
  AssignmentDetailModal,
  CourseDetailModal,
  StudentLoadingSkeleton,
} from '../components'
import { studentApi } from '../api/studentApi'
import type { AssignmentSubmissionUpdate, StudentCourse, StudentSession, StudentAssignment, StudentProgressSummary } from '../types/student'

export function StudentDashboardPage() {
  const { user } = useAuth()

  const { data: profile, isLoading: isProfileLoading } = useQuery({
    queryKey: ['myProfile'],
    queryFn: getLearningProfile,
  })

  const [courses, setCourses] = useState<StudentCourse[]>([])
  const [sessions, setSessions] = useState<StudentSession[]>([])
  const [assignments, setAssignments] = useState<StudentAssignment[]>([])
  const [progress, setProgress] = useState<StudentProgressSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Interactive Modals
  const [selectedAssignment, setSelectedAssignment] = useState<StudentAssignment | null>(null)
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false)
  const [selectedCourse, setSelectedCourse] = useState<StudentCourse | null>(null)
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false)

  useEffect(() => {
    let isMounted = true
    const fetchData = async () => {
      try {
        const [cList, sList, aList, pSummary] = await Promise.all([
          studentApi.getCourses(),
          studentApi.getSessions(),
          studentApi.getAssignments(),
          studentApi.getProgressSummary(),
        ])
        if (isMounted) {
          setCourses(cList)
          setSessions(sList)
          setAssignments(aList)
          setProgress(pSummary)
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchData()
    return () => {
      isMounted = false
    }
  }, [])

  if (isProfileLoading) {
    return <div>Loading...</div>
  }

  if (!profile || !profile.isCompleted) {
    return <Navigate to={ROUTES.LEARNING_PROFILE} replace />
  }

  // Find next upcoming session
  const nextSession = sessions.find((s) => s.status === 'Upcoming' || s.status === 'Live') || sessions[0]
  // Find pending assignments (due soon)
  const pendingAssignments = assignments.filter((a) => a.status === 'Pending')
  // Find latest graded assignment for feedback encouragement
  const latestGraded = assignments.find((a) => a.status === 'Graded' && a.feedback)

  const handleOpenAssignment = (assignment: StudentAssignment) => {
    setSelectedAssignment(assignment)
    setIsAssignmentModalOpen(true)
  }

  const handleOpenAssignmentById = (assignmentId: string) => {
    const target = assignments.find((a) => a.id === assignmentId)
    if (target) {
      setSelectedAssignment(target)
      setIsAssignmentModalOpen(true)
    }
  }

  const handleSuccessSubmit = (
    assignmentId: string,
    submissionData: AssignmentSubmissionUpdate
  ) => {
    const applySubmission = (item: StudentAssignment): StudentAssignment => ({
      ...item,
      status: 'Submitted',
      submission: submissionData,
    })
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId ? applySubmission(item) : item
      )
    )
    setSelectedAssignment((current) =>
      current?.id === assignmentId ? applySubmission(current) : current
    )
  }

  const handleWithdraw = (assignmentId: string) => {
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
            ...item,
            status: 'Pending',
            submission: undefined,
          }
          : item
      )
    )
    setSelectedAssignment((current) =>
      current?.id === assignmentId
        ? { ...current, status: 'Pending', submission: undefined }
        : current
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
        <div className="h-44 bg-slate-200 rounded-3xl animate-pulse" />
        <StudentLoadingSkeleton type="kpi" />
        <StudentLoadingSkeleton type="session" count={2} />
      </div>
    )
  }

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
      {/* ========================================================= */}
      {/* 1. WELCOME HERO BANNER (Hope School Theme)               */}
      {/* ========================================================= */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 p-6 sm:p-9 text-white shadow-lg shadow-orange-500/15">
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-extrabold uppercase tracking-wider text-white">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Học sinh Trường Hy Vọng (Hope School)</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
            Chào mừng trở lại, {user?.firstName || 'Học viên Hy Vọng'}! 👋
          </h1>

          <p className="text-xs sm:text-sm text-orange-100 leading-relaxed">
            Hôm nay em có buổi học trực tuyến cùng Mentor và {pendingAssignments.length} nhiệm vụ cần hoàn thành. Chúc em một ngày học tập thật hứng khởi!
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
            {nextSession && (
              <a
                href={nextSession.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-block"
              >
                <Button
                  variant="primary"
                  className="w-full sm:w-auto min-h-[44px] bg-white text-orange-600 hover:bg-orange-50 border-white shadow-sm font-bold text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap px-4 py-2.5"
                >
                  <Video className="w-4 h-4 text-orange-500 shrink-0" />
                  <span>Vào phòng học ngay</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" />
                </Button>
              </a>
            )}
            <Link to="/student/assignments" className="w-full sm:w-auto inline-block">
              <Button
                variant="outline"
                className="w-full sm:w-auto min-h-[44px] bg-orange-600/30 text-white border-white/40 hover:bg-orange-600/50 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap px-4 py-2.5"
              >
                <span>Xem danh sách bài tập ({pendingAssignments.length})</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Decorative background shape */}
        <div className="absolute right-0 bottom-0 translate-x-10 translate-y-10 w-72 h-72 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      </div>

      {/* ========================================================= */}
      {/* 2. QUICK KPI METRICS (Mobile-first, clean & rounded)      */}
      {/* ========================================================= */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Metric 1: Khóa học */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Khóa học</span>
            <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900">
            {courses.length}
          </p>
          <p className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>Đang học đúng tiến độ</span>
          </p>
        </div>

        {/* Metric 2: Chuỗi học tập Streak */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Chuỗi học tập</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900">
            {progress?.streakDays || 7} ngày
          </p>
          <p className="text-[11px] text-amber-600 font-semibold">Giữ vững phong độ nhé!</p>
        </div>

        {/* Metric 3: Chuyên cần */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Chuyên cần</span>
            <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900">
            {progress?.attendanceRate || 100}%
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            {progress?.completedSessions || 12}/{progress?.totalSessions || 16} buổi đã học
          </p>
        </div>

        {/* Metric 4: Điểm TB */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-bold">Điểm số trung bình</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900">
            {progress?.averageScore || 9.2}/10
          </p>
          <p className="text-[11px] text-purple-600 font-semibold">Thành tích xuất sắc</p>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. TODAY'S LEARNING FOCUS: THE STREAMLINED LEARNING LOOP  */}
      {/* ========================================================= */}
      {latestGraded && latestGraded.feedback && (
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <Award className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 block">
                Kết quả bài tập vừa chấm
              </span>
              <p className="font-bold text-slate-900 text-sm leading-snug">
                {latestGraded.title}: <strong className="text-emerald-700">{latestGraded.score}/{latestGraded.maxScore} điểm</strong>
              </p>
              <p className="text-xs text-slate-600 italic line-clamp-2 mt-0.5">
                "{latestGraded.feedback.comment}"
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenAssignment(latestGraded)}
            className="w-full sm:w-auto text-xs font-bold border-emerald-300 text-emerald-800 hover:bg-emerald-100 shrink-0 min-h-[40px] cursor-pointer whitespace-nowrap"
          >
            <span>Xem lời khen của Mentor</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      )}

      {/* ========================================================= */}
      {/* 4. MAIN DASHBOARD CONTENT (2 COLUMNS)                     */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN: UPCOMING SESSION & COURSES (2 COLS) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Section: Next Session with direct Assignment connection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Video className="w-4 h-4 text-orange-500" />
                <span>Buổi học tiếp theo của em</span>
              </h2>
              <Link
                to="/student/sessions"
                className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1"
              >
                <span>Thời khóa biểu</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {nextSession && (
              <UpcomingSessionCard
                session={nextSession}
                featured
                onOpenAssignment={handleOpenAssignmentById}
              />
            )}
          </div>

          {/* Section: My Courses */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-orange-500" />
                <span>Khóa học đang tham gia ({courses.length})</span>
              </h2>
              <Link
                to="/student/courses"
                className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1"
              >
                <span>Tất cả khóa học</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {courses.map((course) => (
                <div key={course.id} onClick={() => { setSelectedCourse(course); setIsCourseModalOpen(true); }}>
                  <CourseCard
                    course={course}
                    onViewDetails={() => {
                      setSelectedCourse(course)
                      setIsCourseModalOpen(true)
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: PENDING ASSIGNMENTS & AI PRACTICE TEASER */}
        <div className="space-y-6">
          {/* Assignments to do */}
          <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/90 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-orange-500" />
                <span>Nhiệm vụ cần nộp gấp</span>
              </h2>
              <span className="text-xs font-bold text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200/60">
                {pendingAssignments.length} bài
              </span>
            </div>

            <div className="space-y-3">
              {pendingAssignments.length > 0 ? (
                pendingAssignments.map((assignment) => (
                  <AssignmentItemCard
                    key={assignment.id}
                    assignment={assignment}
                    onSubmitClick={handleOpenAssignment}
                  />
                ))
              ) : (
                <div className="p-6 text-center text-slate-400 space-y-1">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                  <p className="text-xs font-bold text-slate-700">Tuyệt vời!</p>
                  <p className="text-[11px]">Em đã hoàn thành hết các bài tập cần nộp.</p>
                </div>
              )}
            </div>

            <Link to="/student/assignments" className="block pt-2">
              <Button
                variant="outline"
                className="w-full min-h-[44px] text-xs font-bold border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <span>Xem tất cả bài tập & điểm số</span>
              </Button>
            </Link>
          </div>

          {/* AI Companion Card */}
          <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 rounded-3xl text-white shadow-md relative overflow-hidden space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-amber-400">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                HELIX AI SPEAKING
              </span>
              <h3 className="font-black text-base text-white mt-0.5">
                Trợ lý AI Luyện Nói 24/7
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Thực hành phát âm và đối thoại tiếng Anh không áp lực. Gia sư AI sẽ sửa lỗi ngữ điệu và khen thưởng em mỗi ngày!
            </p>
            <div className="pt-2">
              <Button
                variant="outline"
                className="w-full min-h-[44px] bg-white text-slate-900 hover:bg-orange-50 border-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-orange-500 mr-1.5" />
                <span>Bắt đầu luyện nói ngay</span>
              </Button>
            </div>

            {/* Decorative background blob */}
            <div className="absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-amber-500/10 blur-xl pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Interactive All-in-One Assignment Modal */}
      <AssignmentDetailModal
        isOpen={isAssignmentModalOpen}
        assignment={selectedAssignment}
        onClose={() => setIsAssignmentModalOpen(false)}
        onSuccessSubmit={handleSuccessSubmit}
        onWithdraw={handleWithdraw}
      />

      {/* Interactive Course Detail Modal */}
      <CourseDetailModal
        isOpen={isCourseModalOpen}
        course={selectedCourse}
        onClose={() => setIsCourseModalOpen(false)}
      />
    </div>
  )
}

export default StudentDashboardPage
