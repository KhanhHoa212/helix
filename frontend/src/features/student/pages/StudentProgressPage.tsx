import { useState, useEffect } from 'react'
import { TrendingUp, Sparkles, Award, CheckCircle2, Calendar, Flame, Headphones } from 'lucide-react'
import { StudentLoadingSkeleton } from '../components'
import { studentApi } from '../api/studentApi'
import type { StudentProgressSummary } from '../types/student'

export function StudentProgressPage() {
  const [progress, setProgress] = useState<StudentProgressSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let isMounted = true
    const loadProgress = async () => {
      try {
        const data = await studentApi.getProgressSummary()
        if (isMounted) setProgress(data)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    loadProgress()
    return () => {
      isMounted = false
    }
  }, [])

  if (isLoading || !progress) {
    return (
      <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
        <div className="h-28 bg-slate-200 rounded-3xl animate-pulse" />
        <StudentLoadingSkeleton count={3} />
      </div>
    )
  }

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200 text-left">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600 block">
              Báo cáo năng lực
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <TrendingUp className="w-6 h-6 text-orange-500" />
              <span>Tiến trình nâng cao năng lực Tiếng Anh</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-xl leading-relaxed">
              Theo dõi sự tiến bộ hàng tuần qua 4 kỹ năng Nghe - Nói - Đọc - Viết và mức độ chuyên cần tham gia các buổi học trực tuyến.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-4 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-500" />
              <span>Chuỗi chuyên cần {progress.streakDays} ngày liên tiếp</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Core Progress Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Highlight 1: Chuyên cần */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Tỷ lệ Chuyên cần</span>
            <Calendar className="w-4 h-4 text-emerald-500" />
          </div>
          <div>
            <span className="text-3xl font-black text-slate-900">
              {progress.attendanceRate}%
            </span>
            <p className="text-xs text-slate-500 mt-1">
              Đã tham gia {progress.completedSessions}/{progress.totalSessions} buổi học trực tuyến
            </p>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${progress.attendanceRate}%` }}
            />
          </div>
          <p className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Đạt tiêu chuẩn xét khen thưởng học kỳ</span>
          </p>
        </div>

        {/* Highlight 2: Điểm trung bình */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Điểm số trung bình</span>
            <Award className="w-4 h-4 text-purple-500" />
          </div>
          <div>
            <span className="text-3xl font-black text-slate-900">
              {progress.averageScore}
              <span className="text-sm font-semibold text-slate-400"> / 10</span>
            </span>
            <p className="text-xs text-slate-500 mt-1">
              Điểm tổng hợp bài tập và thực hành nói cùng AI
            </p>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
            <div
              className="bg-purple-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${progress.averageScore * 10}%` }}
            />
          </div>
          <p className="text-[11px] text-purple-600 font-bold flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Xếp loại: Xuất sắc</span>
          </p>
        </div>

        {/* Highlight 3: Hoàn thành nhiệm vụ */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Nhiệm vụ hoàn thành</span>
            <CheckCircle2 className="w-4 h-4 text-sky-500" />
          </div>
          <div>
            <span className="text-3xl font-black text-slate-900">
              {progress.completedAssignments}
              <span className="text-sm font-semibold text-slate-400"> / {progress.totalAssignments}</span>
            </span>
            <p className="text-xs text-slate-500 mt-1">
              Bài nộp đã được chấm và phản hồi đầy đủ
            </p>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
            <div
              className="bg-sky-500 h-full rounded-full transition-all duration-500"
              style={{
                width: `${(progress.completedAssignments / progress.totalAssignments) * 100}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-sky-600 font-bold">
            Chỉ còn {progress.totalAssignments - progress.completedAssignments} bài tập đang chờ nộp
          </p>
        </div>
      </div>

      {/* 4 Skills Breakdown Section */}
      <div className="p-6 sm:p-8 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600 block">
            Phân tích chi tiết 4 kỹ năng
          </span>
          <h3 className="text-lg font-black text-slate-900 mt-0.5">
            Đánh giá theo chuẩn đầu ra Khóa học
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Dữ liệu tổng hợp từ bài kiểm tra đầu vào (Placement Test) và kết quả tương tác trong các buổi học.
          </p>
        </div>

        <div className="space-y-4">
          {progress.skillsBreakdown.map((item) => (
            <div key={item.skill} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-800 flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-orange-500" />
                  <span>{item.skill}</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-orange-600 font-extrabold">{item.score}/100</span>
                  <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-semibold">
                    {item.level}
                  </span>
                </div>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-orange-500 to-amber-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${item.score}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default StudentProgressPage
