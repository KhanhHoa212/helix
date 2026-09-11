import { Award, CheckCircle2, TrendingUp, Sparkles, BookOpen } from 'lucide-react'
import { GradeBreakdownCard } from '../components'
import { mockStudentAssignments, mockStudentProgress } from '../data/studentMockData'

export function StudentGradesPage() {
  const gradedAssignments = mockStudentAssignments.filter((a) => a.status === 'Graded')

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600 block">
              Kết quả học tập
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <Award className="w-6 h-6 text-orange-500" />
              <span>Điểm số & Nhận xét của Mentor</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl leading-relaxed">
              Theo dõi chi tiết điểm các bài tập, bài nói tiếng Anh và những lời góp ý tận tâm từ các Mentor đồng hành.
            </p>
          </div>

          {/* GPA Score Badge */}
          <div className="p-4 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-xs self-start sm:self-center flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-purple-200 block">Điểm trung bình (GPA)</span>
              <span className="text-2xl font-black leading-none">{mockStudentProgress.averageScore}/10</span>
            </div>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <span>Bài đã hoàn thành</span>
          </span>
          <p className="text-2xl font-black text-slate-900">
            {mockStudentProgress.completedAssignments} / {mockStudentProgress.totalAssignments}
          </p>
          <p className="text-[11px] text-emerald-600 font-semibold">Tỷ lệ hoàn thành 80%</p>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-sky-500" />
            <span>Đánh giá năng lực</span>
          </span>
          <p className="text-2xl font-black text-slate-900">Xuất sắc</p>
          <p className="text-[11px] text-sky-600 font-semibold">Thuộc top 5% học sinh chăm chỉ</p>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-purple-500" />
            <span>Khen thưởng trường</span>
          </span>
          <p className="text-2xl font-black text-slate-900">12 Sao Vàng</p>
          <p className="text-[11px] text-purple-600 font-semibold">Học sinh tích cực tuần này</p>
        </div>
      </div>

      {/* Graded Assignments Feed */}
      <div className="space-y-4">
        <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
          <Award className="w-5 h-5 text-orange-500" />
          <span>Chi tiết các bài đã chấm điểm ({gradedAssignments.length})</span>
        </h3>

        <div className="space-y-4">
          {gradedAssignments.map((assignment) => (
            <GradeBreakdownCard key={assignment.id} assignment={assignment} />
          ))}

          {gradedAssignments.length === 0 && (
            <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 text-slate-400 space-y-2">
              <Award className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="font-bold text-sm text-slate-700">Chưa có bài nào được chấm điểm</h3>
              <p className="text-xs">Sau khi em nộp bài, Mentor sẽ chấm điểm và gửi phản hồi tại đây nhé.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default StudentGradesPage
