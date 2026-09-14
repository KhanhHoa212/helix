import { useAuth } from '@/features/auth'
import { useNavigate } from 'react-router-dom'
import {
  Sparkles,
  Users,
  CheckCircle2,
  Calendar,
  Clock,
  MessageSquare,
  BookOpen,
  ArrowUpRight,
  AlertCircle,
} from 'lucide-react'
import { Button } from '@/components/ui'
import { ROUTES } from '@/shared/constants'

export function MentorDashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 p-7 sm:p-9 text-white shadow-lg shadow-emerald-600/15">
        <div className="relative z-10 max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
            <Sparkles className="w-3.5 h-3.5" />
            <span>FPT University · Mentor Giảng Dạy</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Xin chào Mentor, {user?.firstName || 'Bạn'}! 🌟
          </h1>
          <p className="text-sm text-emerald-100 leading-relaxed">
            Hôm nay bạn có <strong>1 lớp học trực tuyến</strong> vào lúc 19:30. Hãy kiểm tra danh sách điểm danh và tài liệu trước giờ lên lớp nhé.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Button
              variant="primary"
              className="bg-white text-emerald-700 hover:bg-emerald-50 border-white shadow-sm font-bold text-xs"
              onClick={() => navigate(ROUTES.MENTOR_SESSIONS)}
            >
              <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-600" />
              Điểm danh & Bắt đầu lớp
            </Button>
            <Button
              variant="outline"
              className="bg-emerald-700/30 text-white border-white/40 hover:bg-emerald-700/50 text-xs"
              onClick={() => navigate(ROUTES.MENTOR_ASSIGNMENTS)}
            >
              Quản lý bài tập
            </Button>
          </div>
        </div>

        {/* Decorative background shape */}
        <div className="absolute right-0 bottom-0 translate-x-8 translate-y-8 w-64 h-64 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Lớp đang phụ trách</span>
            <BookOpen className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">2 Lớp</p>
          <p className="text-[11px] text-emerald-600 font-medium">Hy Vọng A1 & Hy Vọng B2</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Tổng số học sinh</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">12 Em</p>
          <p className="text-[11px] text-slate-500 font-medium">100% tài khoản đã kích hoạt</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Buổi dạy hôm nay</span>
            <Calendar className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">1 Buổi</p>
          <p className="text-[11px] text-amber-600 font-medium">19:30 - 20:30 (Online)</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Chuyên cần trung bình</span>
            <CheckCircle2 className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">96.8%</p>
          <p className="text-[11px] text-emerald-600 font-medium">Đạt mục tiêu tháng</p>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Assigned Classes & Feedback Queue */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-600" />
                Lớp học đang phụ trách
              </h2>
              <button
                type="button"
                onClick={() => navigate(ROUTES.MENTOR_SESSIONS)}
                className="text-xs font-bold text-emerald-600 hover:text-emerald-700"
              >
                Quản lý buổi học
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-2xl border border-slate-200 hover:border-emerald-300 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                      Lớp Hy Vọng A1
                    </span>
                    <span className="text-xs text-slate-500">6 học sinh</span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-800">
                    Tiếng Anh Giao Tiếp Cơ Bản — Khóa Mùa Thu 2026
                  </h3>
                  <p className="text-xs text-slate-500">
                    Lịch: <strong>Thứ 2 - Thứ 4 (19:30 - 20:30)</strong> · Buổi tiếp theo: Hôm nay
                  </p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <Button
                    variant="outline"
                    className="text-xs w-full sm:w-auto"
                    onClick={() => navigate(ROUTES.MENTOR_SESSIONS)}
                  >
                    Điểm danh
                  </Button>
                  <Button
                    variant="primary"
                    className="text-xs w-full sm:w-auto font-bold bg-emerald-600 hover:bg-emerald-700"
                    onClick={() => navigate(ROUTES.MENTOR_SESSIONS)}
                  >
                    Vào lớp
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200 hover:border-emerald-300 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md">
                      Lớp Hy Vọng B2
                    </span>
                    <span className="text-xs text-slate-500">6 học sinh</span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-800">
                    Luyện Âm & Giao Tiếp Nâng Cao — Khóa Mùa Thu 2026
                  </h3>
                  <p className="text-xs text-slate-500">
                    Lịch: <strong>Thứ 3 - Thứ 5 (19:30 - 20:30)</strong> · Buổi tiếp theo: Ngày mai
                  </p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <Button
                    variant="outline"
                    className="text-xs w-full sm:w-auto"
                    onClick={() => navigate(ROUTES.MENTOR_SESSIONS)}
                  >
                    Chi tiết lớp
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: Quick Notice & Feedback */}
        <div className="space-y-6">
          {/* Notification / Alert for Mentor */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              Nhắc nhở từ Điều phối viên
            </h2>
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs text-amber-900 space-y-1.5">
              <p className="font-bold">Nhập nhận xét tuần 2</p>
              <p className="text-amber-700 leading-relaxed">
                Vui lòng cập nhật nhận xét quá trình học tập của các em học sinh lớp A1 trước 23:59 Chủ Nhật này.
              </p>
            </div>
            <Button
              variant="outline"
              className="w-full text-xs font-semibold"
              onClick={() => navigate(ROUTES.MENTOR_ASSIGNMENTS)}
            >
              <MessageSquare className="w-3.5 h-3.5 mr-1.5" />
              Gửi nhận xét học sinh
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default MentorDashboardPage
