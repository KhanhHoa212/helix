import { useAuth } from '@/features/auth'
import {
  ShieldAlert,
  Users,
  Database,
  Lock,
  Activity,
  UserCheck,
  Server,
  Settings,
  Key,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui'

export function AdminDashboardPage() {
  const { user } = useAuth()

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 p-7 sm:p-9 text-white shadow-xl border border-purple-900/30">
        <div className="relative z-10 max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-xs font-bold uppercase tracking-wider text-purple-200">
            <ShieldAlert className="w-3.5 h-3.5 text-purple-400" />
            <span>HELIX · Trung Tâm Quản Trị Hệ Thống (Admin Console)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            Quản trị viên Hệ thống: {user?.firstName || 'Admin'}
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Hạ tầng HELIX đang hoạt động ổn định. Đã áp dụng cơ chế xác thực kép và mã hoá JWT kèm giám sát IP / UserAgent đối với Refresh Token.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Button
              variant="primary"
              className="bg-purple-600 hover:bg-purple-500 text-white border-purple-500 shadow-sm font-bold text-xs"
            >
              <Users className="w-4 h-4 mr-1.5" />
              Quản lý tài khoản người dùng
            </Button>
            <Button
              variant="outline"
              className="bg-white/10 text-white border-white/20 hover:bg-white/20 text-xs"
            >
              Xem Audit Logs bảo mật
            </Button>
          </div>
        </div>

        {/* Decorative background shape */}
        <div className="absolute right-0 bottom-0 translate-x-8 translate-y-8 w-64 h-64 rounded-full bg-purple-600/10 blur-3xl pointer-events-none" />
      </div>

      {/* System Status Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Cơ sở dữ liệu (PostgreSQL)</span>
            <Database className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">HelixDb_Dev</p>
          <p className="text-[11px] text-emerald-600 font-medium">17 Bảng · Migration UP TO DATE</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Tổng số Users trong hệ thống</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">61 Tài khoản</p>
          <p className="text-[11px] text-slate-500 font-medium">5 Phân quyền (Roles)</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Tài khoản Pending</span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600">3 Học sinh</p>
          <p className="text-[11px] text-amber-600 font-medium">Chờ Coordinator duyệt</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold">Bảo mật Token</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">IP Audit ON</p>
          <p className="text-[11px] text-slate-500 font-medium">Auto-revocation active</p>
        </div>
      </div>

      {/* Role Breakdown Table & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Role Statistics */}
        <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
          <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-purple-600" />
            Phân bố tài khoản theo vai trò (Role Directory)
          </h2>

          <div className="space-y-2.5">
            <div className="p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold text-xs border border-amber-200">
                  ST
                </span>
                <div>
                  <p className="font-bold text-sm text-slate-900">Student (Học sinh Trường Hy Vọng)</p>
                  <p className="text-xs text-slate-500">Google SSO · 45 Active, 3 Pending</p>
                </div>
              </div>
              <span className="font-black text-sm text-slate-800">48 users</span>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-xs border border-emerald-200">
                  ME
                </span>
                <div>
                  <p className="font-bold text-sm text-slate-900">Mentor (Sinh viên Giảng dạy FPTU)</p>
                  <p className="text-xs text-slate-500">Google SSO (@fpt.edu.vn)</p>
                </div>
              </div>
              <span className="font-black text-sm text-slate-800">8 users</span>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center font-bold text-xs border border-sky-200">
                  CO
                </span>
                <div>
                  <p className="font-bold text-sm text-slate-900">Coordinator (Điều phối viên FPTU)</p>
                  <p className="text-xs text-slate-500">Google SSO (@fpt.edu.vn)</p>
                </div>
              </div>
              <span className="font-black text-sm text-slate-800">2 users</span>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-xs border border-indigo-200">
                  HS
                </span>
                <div>
                  <p className="font-bold text-sm text-slate-900">HopeSchool Representative (Đại diện Trường Hy Vọng)</p>
                  <p className="text-xs text-slate-500">Google SSO</p>
                </div>
              </div>
              <span className="font-black text-sm text-slate-800">2 users</span>
            </div>

            <div className="p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold text-xs border border-purple-200">
                  AD
                </span>
                <div>
                  <p className="font-bold text-sm text-slate-900">System Administrator (Quản trị viên)</p>
                  <p className="text-xs text-slate-500">Local Credential / MFA</p>
                </div>
              </div>
              <span className="font-black text-sm text-slate-800">1 user</span>
            </div>
          </div>
        </div>

        {/* Right: Security Audit Logs */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
          <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-purple-600" />
            Nhật ký bảo mật gần nhất
          </h2>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Migration Applied</span>
                <span className="text-[10px] text-slate-400">Hôm nay</span>
              </div>
              <p className="text-slate-600 font-mono text-[11px]">
                AddRefreshTokenSecurityFields_AddUserStatusPending
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Admin Sign In</span>
                <span className="text-[10px] text-slate-400">10 phút trước</span>
              </div>
              <p className="text-slate-600">
                admin@helix.edu.vn đăng nhập thành công từ IP 127.0.0.1
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Token Rotation Checked</span>
                <span className="text-[10px] text-slate-400">1 giờ trước</span>
              </div>
              <p className="text-slate-600">
                Cơ chế chống Token Reuse Attack hoạt động bình thường
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AdminDashboardPage
