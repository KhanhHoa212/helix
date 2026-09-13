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
  Clock,
  Award,
  ChevronRight,
  Flame,
  Bot,
} from 'lucide-react'
import { Button } from '@/components/ui'

export function StudentDashboardPage() {
  const { user } = useAuth()
  
  const { data: profile, isLoading } = useQuery({
    queryKey: ['myProfile'],
    queryFn: getLearningProfile,
  })

  if (isLoading) {
    return <div>Loading...</div>
  }

  if (!profile || !profile.isCompleted) {
    return <Navigate to={ROUTES.STUDENT_PROFILE} replace />
  }

  return (
    <div className="space-y-6">
      {/* Top Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 p-7 sm:p-9 text-white shadow-lg shadow-orange-500/15">
        <div className="relative z-10 max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Học sinh Trường Hy Vọng (Hope School)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Chào mừng trở lại, {user?.firstName || 'Bạn'}! 👋
          </h1>
          <p className="text-sm text-orange-100 leading-relaxed">
            Hôm nay bạn có 1 buổi học với Mentor và 2 bài tập phát âm đang chờ hoàn thành. Hãy cùng bắt đầu nhé!
          </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Button
                variant="primary"
                className="bg-white text-orange-600 hover:bg-orange-50 border-white shadow-sm font-bold text-xs"
              >
                <Bot className="w-4 h-4 mr-1.5 text-orange-500" />
                Luyện nói với AI Companion
              </Button>
              <Button
                variant="outline"
                className="bg-orange-600/30 text-white border-white/40 hover:bg-orange-600/50 text-xs"
              >
                Vào lớp học kế tiếp
              </Button>
            </div>
        </div>

        {/* Decorative background shape */}
        <div className="absolute right-0 bottom-0 translate-x-8 translate-y-8 w-64 h-64 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      </div>

      {/* Quick Learning Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Khoá học đang tham gia</span>
            <BookOpen className="w-4 h-4 text-orange-500" />
          </div>
          <p className="text-2xl font-black text-slate-900">2</p>
          <p className="text-[11px] text-emerald-600 font-medium">Đang học đúng tiến độ</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Chuỗi học tập (Streak)</span>
            <Flame className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-slate-900">7 ngày</p>
          <p className="text-[11px] text-amber-600 font-medium">Giữ vững phong độ!</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Số buổi đã hoàn thành</span>
            <Award className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-black text-slate-900">12 / 16</p>
          <p className="text-[11px] text-slate-500 font-medium">Tỷ lệ tham gia 100%</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Điểm phát âm AI TB</span>
            <Sparkles className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-black text-slate-900">88/100</p>
          <p className="text-[11px] text-emerald-600 font-medium">+5 điểm tuần này</p>
        </div>
      </div>

      {/* Main 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Active Courses & Upcoming Sessions */}
        <div className="lg:col-span-2 space-y-6">
          {/* Courses */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-orange-500" />
                Khoá học của tôi
              </h2>
              <button className="text-xs font-bold text-orange-600 hover:text-orange-700">
                Xem tất cả
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-2xl border border-slate-200 hover:border-orange-300 transition-colors flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-md">
                    Cơ bản · Level 1
                  </span>
                  <h3 className="font-bold text-sm text-slate-800">
                    Giao tiếp Tiếng Anh Cơ bản cho Thiếu nhi
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mentor hướng dẫn: <strong>Trần Quốc Bảo</strong>
                  </p>
                  <div className="w-48 bg-slate-100 rounded-full h-2 mt-2">
                    <div className="bg-orange-500 h-2 rounded-full w-3/4" />
                  </div>
                </div>
                <Button variant="outline" className="text-xs shrink-0">
                  Học tiếp
                  <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200 hover:border-orange-300 transition-colors flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded-md">
                    Phát âm · AI Coach
                  </span>
                  <h3 className="font-bold text-sm text-slate-800">
                    Phát âm Chuẩn Quốc tế & Ngữ điệu Tự nhiên
                  </h3>
                  <p className="text-xs text-slate-500">Tự luyện với trợ lý ảo HELIX AI</p>
                  <div className="w-48 bg-slate-100 rounded-full h-2 mt-2">
                    <div className="bg-sky-500 h-2 rounded-full w-1/2" />
                  </div>
                </div>
                <Button variant="outline" className="text-xs shrink-0">
                  Học tiếp
                  <ChevronRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Next Session & AI Companion Card */}
        <div className="space-y-6">
          {/* Next class schedule */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-orange-500" />
              Lịch học sắp tới
            </h2>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800">
                <Clock className="w-3.5 h-3.5" />
                <span>19:30 - 20:30 · Thứ Tư, 10/09</span>
              </div>
              <p className="font-bold text-sm text-slate-900">
                Buổi 13: Daily Activities & Hobbies
              </p>
              <p className="text-xs text-slate-600">
                Mentor: <span className="font-semibold text-slate-800">Bảo Trần</span> (Google Meet)
              </p>
              <Button variant="primary" className="w-full text-xs mt-2 font-bold">
                Tham gia lớp học
              </Button>
            </div>
          </div>

          {/* AI Practice Teaser */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 p-6 rounded-3xl text-white shadow-xs space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-orange-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="font-black text-base">Trợ lý AI Luyện Nói 24/7</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Bạn có thể trò chuyện và luyện phát âm bất cứ khi nào. AI sẽ sửa lỗi ngữ điệu cho bạn ngay lập tức!
            </p>
            <Button
              variant="outline"
              className="w-full bg-white/10 border-white/20 text-white hover:bg-white/20 text-xs font-bold"
            >
              Bắt đầu luyện tập
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default StudentDashboardPage
