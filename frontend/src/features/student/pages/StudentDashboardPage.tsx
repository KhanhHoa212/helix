import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth'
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
} from 'lucide-react'
import { Button } from '@/components/ui'
import { CourseCard, UpcomingSessionCard, AssignmentItemCard, SubmissionModal } from '../components'
import {
  mockStudentCourses,
  mockStudentSessions,
  mockStudentAssignments,
  mockStudentProgress,
} from '../data/studentMockData'
import type { StudentAssignment } from '../types/student'

export function StudentDashboardPage() {
  const { user } = useAuth()
  const [assignments, setAssignments] = useState(mockStudentAssignments)
  const [selectedAssignmentForSubmit, setSelectedAssignmentForSubmit] = useState<StudentAssignment | null>(null)
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)

  // Find next upcoming session
  const nextSession = mockStudentSessions.find((s) => s.status === 'Upcoming') || mockStudentSessions[0]
  // Find pending assignments (due soon)
  const pendingAssignments = assignments.filter((a) => a.status === 'Pending')

  const handleOpenSubmit = (assignment: StudentAssignment) => {
    setSelectedAssignmentForSubmit(assignment)
    setIsSubmitModalOpen(true)
  }

  const handleSuccessSubmit = (
    assignmentId: string,
    submissionData: { fileName: string; textAnswer: string }
  ) => {
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
              ...item,
              status: 'Submitted',
              submission: {
                submittedAt: new Date().toISOString(),
                fileName: submissionData.fileName,
                textAnswer: submissionData.textAnswer,
                resubmitAllowed: true,
                resubmitCount: 1,
              },
            }
          : item
      )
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
            Hôm nay bạn có buổi học tiếp theo với Mentor và {pendingAssignments.length} bài tập đang chờ hoàn thành. Chúc bạn một ngày học tập thật hứng khởi!
          </p>

          <div className="pt-2 flex flex-wrap gap-2.5 sm:gap-3">
            {nextSession && (
              <a href={nextSession.meetingUrl} target="_blank" rel="noopener noreferrer">
                <Button
                  variant="primary"
                  className="bg-white text-orange-600 hover:bg-orange-50 border-white shadow-sm font-bold text-xs flex items-center gap-1.5"
                >
                  <Video className="w-4 h-4 text-orange-500" />
                  <span>Vào phòng học ngay</span>
                </Button>
              </a>
            )}
            <Link to="/student/assignments">
              <Button
                variant="outline"
                className="bg-orange-600/30 text-white border-white/40 hover:bg-orange-600/50 text-xs font-bold"
              >
                <span>Xem danh sách bài tập</span>
              </Button>
            </Link>
          </div>
        </div>

        {/* Decorative background shape */}
        <div className="absolute right-0 bottom-0 translate-x-10 translate-y-10 w-72 h-72 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      </div>

      {/* ========================================================= */}
      {/* 2. QUICK KPI METRICS                                      */}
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
            {mockStudentCourses.length}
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
            {mockStudentProgress.streakDays} ngày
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
            {mockStudentProgress.attendanceRate}%
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            {mockStudentProgress.completedSessions}/{mockStudentProgress.totalSessions} buổi đã học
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
            {mockStudentProgress.averageScore}/10
          </p>
          <p className="text-[11px] text-purple-600 font-semibold">Thành tích xuất sắc</p>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. MAIN DASHBOARD CONTENT (2 COLUMNS)                     */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN: UPCOMING SESSION & COURSES (2 COLS) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Section: Next Session */}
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

            {nextSession && <UpcomingSessionCard session={nextSession} featured />}
          </div>

          {/* Section: My Courses */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-orange-500" />
                <span>Khóa học đang tham gia ({mockStudentCourses.length})</span>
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
              {mockStudentCourses.map((course) => (
                <CourseCard key={course.id} course={course} />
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
                <span>Nhiệm vụ cần nộp</span>
              </h2>
              <span className="text-xs font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full">
                {pendingAssignments.length} bài
              </span>
            </div>

            <div className="space-y-3">
              {pendingAssignments.length > 0 ? (
                pendingAssignments.map((assignment) => (
                  <AssignmentItemCard
                    key={assignment.id}
                    assignment={assignment}
                    onSubmitClick={handleOpenSubmit}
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
                className="w-full text-xs font-bold border-slate-200 text-slate-700 hover:bg-slate-50"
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
                className="w-full bg-white text-slate-900 hover:bg-orange-50 border-white text-xs font-bold shadow-sm"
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

      {/* Submission Modal */}
      <SubmissionModal
        isOpen={isSubmitModalOpen}
        assignment={selectedAssignmentForSubmit}
        onClose={() => setIsSubmitModalOpen(false)}
        onSuccessSubmit={handleSuccessSubmit}
      />
    </div>
  )
}

export default StudentDashboardPage
