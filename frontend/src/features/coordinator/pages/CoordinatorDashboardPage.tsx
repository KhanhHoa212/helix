import { useAuth } from '@/features/auth'
import {
  Users,
  CheckCircle2,
  Clock,
  Sparkles,
  School,
  AlertTriangle,
  ChevronRight,
  ShieldCheck,
  FileSpreadsheet,
} from 'lucide-react'
import { Button } from '@/components/ui'

export function CoordinatorDashboardPage() {
  const { user } = useAuth()

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-700 p-7 sm:p-9 text-white shadow-lg shadow-sky-600/15">
        <div className="relative z-10 max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
            <Users className="w-3.5 h-3.5" />
            <span>FPT University · Điều Phối Viên Dự Án (Coordinator)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Chào mừng Điều phối viên, {user?.firstName || 'Bạn'}! 📋
          </h1>
          <p className="text-sm text-sky-100 leading-relaxed">
            Hệ thống ghi nhận có <strong>3 tài khoản học sinh mới (Trạng thái: Pending)</strong> vừa được đại diện trường Hy Vọng tải lên và đang chờ bạn phê duyệt kích hoạt.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Button
              variant="primary"
              className="bg-white text-sky-700 hover:bg-sky-50 border-white shadow-sm font-bold text-xs"
            >
              <ShieldCheck className="w-4 h-4 mr-1.5 text-sky-600" />
              Duyệt 3 học sinh chờ kích hoạt
            </Button>
            <Button
              variant="outline"
              className="bg-sky-700/30 text-white border-white/40 hover:bg-sky-700/50 text-xs"
            >
              Phân công Mentor vào lớp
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
            <span className="text-xs font-semibold">Học sinh chờ duyệt (Pending)</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600">3 Em</p>
          <p className="text-[11px] text-amber-600 font-medium">Cần xử lý phê duyệt</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Tổng học sinh đang học</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">45 Em</p>
          <p className="text-[11px] text-emerald-600 font-medium">Trường Hy Vọng (Đà Nẵng)</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Mentor FPTU tham gia</span>
            <Sparkles className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">8 Bạn</p>
          <p className="text-[11px] text-slate-500 font-medium">Đã phân công 4 lớp học</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Chương trình hoạt động</span>
            <School className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">2 Dự án</p>
          <p className="text-[11px] text-emerald-600 font-medium">Thu 2026 · Đang diễn ra</p>
        </div>
      </div>

      {/* Main Approval Action Queue */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              Danh sách học sinh chờ duyệt kích hoạt (Status: Pending)
            </h2>
            <p className="text-xs text-slate-500">
              Các tài khoản được đại diện trường Hy Vọng tải lên, cần Coordinator phê duyệt để cấp quyền đăng nhập
            </p>
          </div>
          <Button variant="primary" className="text-xs font-bold bg-sky-600 hover:bg-sky-700">
            Duyệt tất cả (3)
          </Button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-slate-900">Nguyễn Minh Quân</span>
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Status: Pending
                </span>
                <span className="text-xs text-slate-500 font-mono">quan.nm@hopeschool.edu.vn</span>
              </div>
              <p className="text-xs text-slate-500">Khối 6 · Trường Hy Vọng · Ngày tải lên: 08/09/2026</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" className="text-xs text-red-600 border-red-200 hover:bg-red-50">
                Từ chối
              </Button>
              <Button variant="primary" className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700">
                Phê duyệt
              </Button>
            </div>
          </div>

          <div className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-slate-900">Lê Thuỳ Trang</span>
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Status: Pending
                </span>
                <span className="text-xs text-slate-500 font-mono">trang.lt@hopeschool.edu.vn</span>
              </div>
              <p className="text-xs text-slate-500">Khối 7 · Trường Hy Vọng · Ngày tải lên: 08/09/2026</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" className="text-xs text-red-600 border-red-200 hover:bg-red-50">
                Từ chối
              </Button>
              <Button variant="primary" className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700">
                Phê duyệt
              </Button>
            </div>
          </div>

          <div className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-slate-900">Phạm Gia Hưng</span>
                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Status: Pending
                </span>
                <span className="text-xs text-slate-500 font-mono">hung.pg@hopeschool.edu.vn</span>
              </div>
              <p className="text-xs text-slate-500">Khối 8 · Trường Hy Vọng · Ngày tải lên: 08/09/2026</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" className="text-xs text-red-600 border-red-200 hover:bg-red-50">
                Từ chối
              </Button>
              <Button variant="primary" className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700">
                Phê duyệt
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CoordinatorDashboardPage
