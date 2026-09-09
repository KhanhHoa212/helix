import { useAuth } from '@/features/auth'
import {
  School,
  Users,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'
import { Button } from '@/components/ui'

export function HopeSchoolDashboardPage() {
  const { user } = useAuth()

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-800 p-7 sm:p-9 text-white shadow-lg shadow-indigo-600/15">
        <div className="relative z-10 max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-white">
            <School className="w-3.5 h-3.5" />
            <span>Trường Hy Vọng (Hope School) · Đại Diện Nhà Trường</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Xin chào Thầy/Cô, {user?.firstName || 'Đại diện'}! 🏫
          </h1>
          <p className="text-sm text-indigo-100 leading-relaxed">
            Cổng thông tin quản lý và đồng bộ danh sách học sinh Trường Hy Vọng tham gia các lớp học tiếng Anh trực tuyến cùng đội ngũ Mentor Đại học FPT.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Button
              variant="primary"
              className="bg-white text-indigo-700 hover:bg-indigo-50 border-white shadow-sm font-bold text-xs"
            >
              <Upload className="w-4 h-4 mr-1.5 text-indigo-600" />
              Tải lên danh sách học sinh mới (Excel)
            </Button>
            <Button
              variant="outline"
              className="bg-indigo-700/30 text-white border-white/40 hover:bg-indigo-700/50 text-xs"
            >
              Xem báo cáo chuyên cần tuần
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
            <span className="text-xs font-semibold">Tổng số học sinh trường</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">48 Em</p>
          <p className="text-[11px] text-slate-500 font-medium">Khối 6, 7, 8 và 9</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Đang học chính thức (Active)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">45 Em</p>
          <p className="text-[11px] text-emerald-600 font-medium">Đã xếp lớp hoàn chỉnh</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Chờ FPTU duyệt (Pending)</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600">3 Em</p>
          <p className="text-[11px] text-amber-600 font-medium">Đã nộp đợt 2</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Tỷ lệ chuyên cần chung</span>
            <TrendingUp className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">97.2%</p>
          <p className="text-[11px] text-emerald-600 font-medium">Rất tích cực</p>
        </div>
      </div>

      {/* Main Feature: Student Import Card & Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
              Lịch sử các đợt tải danh sách học sinh
            </h2>
            <button className="text-xs font-bold text-indigo-600 hover:text-indigo-700">
              Tải file mẫu Excel (.xlsx)
            </button>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-colors flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Danh_sach_HocSinh_Dot2_K6K7.xlsx
                  </span>
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    3 em đang Pending
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Tải lên ngày: 08/09/2026 bởi Hoàng Văn Dũng · 3 học sinh
                </p>
              </div>
              <Button variant="outline" className="text-xs shrink-0">
                Chi tiết
              </Button>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-colors flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Danh_sach_HocSinh_Dot1_ToanTruong.xlsx
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    Đã duyệt 45/45
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Tải lên ngày: 01/09/2026 bởi Hoàng Văn Dũng · 45 học sinh đã kích hoạt
                </p>
              </div>
              <Button variant="outline" className="text-xs shrink-0">
                Chi tiết
              </Button>
            </div>
          </div>
        </div>

        {/* Right Info Card */}
        <div className="bg-slate-900 text-white p-6 rounded-3xl space-y-4">
          <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-indigo-300">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="font-black text-base">Cơ chế bảo mật dữ liệu học sinh</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Thông tin cá nhân học sinh Trường Hy Vọng được bảo vệ theo tiêu chuẩn bảo mật dữ liệu trẻ em. Mọi tài khoản mới import sẽ ở trạng thái <strong>Pending</strong> cho đến khi FPTU Coordinator đối soát và xác nhận.
          </p>
          <div className="pt-2">
            <span className="text-[11px] text-slate-400">
              Đầu mối phụ trách FPTU: <strong>Lê Thị Minh Chi</strong> (chi.le@fpt.edu.vn)
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default HopeSchoolDashboardPage
