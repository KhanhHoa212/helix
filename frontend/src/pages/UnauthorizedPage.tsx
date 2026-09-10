import { useLocation, useNavigate, Link } from 'react-router-dom'
import { ShieldAlert, ArrowLeft, Home, LogIn } from 'lucide-react'
import { useAuth } from '@/features/auth'
import { Button } from '@/components/ui'

interface LocationState {
  attemptedRole?: string
  allowedRoles?: string[]
  attemptedPath?: string
}

export function UnauthorizedPage() {
  const { user, role, getDefaultRouteForRole, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const state = (location.state as LocationState) || {}

  const handleReturnToDashboard = () => {
    const route = getDefaultRouteForRole()
    navigate(route)
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 shadow-[0_20px_50px_rgba(15,23,42,0.08)] p-8 sm:p-10 text-center">
        {/* Warning Icon Badge */}
        <div className="w-18 h-18 mx-auto rounded-3xl bg-rose-50 border-2 border-rose-200/80 flex items-center justify-center text-rose-600 mb-6 shadow-sm">
          <ShieldAlert className="w-10 h-10 stroke-[2.2]" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold uppercase tracking-wider mb-3">
          <span>HTTP 403 · Access Denied</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Quyền truy cập bị từ chối
        </h1>

        <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
          Tài khoản của bạn không có đủ thẩm quyền để truy cập trang này. Hãy kiểm tra lại phân quyền
          hoặc chuyển sang tài khoản có quyền tương ứng.
        </p>

        {/* Diagnostic info for testing */}
        <div className="my-6 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-left text-xs space-y-2">
          <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
            <span className="text-slate-500 font-medium">Vai trò hiện tại:</span>
            <span className="font-bold text-slate-800 px-2 py-0.5 rounded bg-slate-200/80">
              {role || 'Chưa đăng nhập'}
            </span>
          </div>

          <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
            <span className="text-slate-500 font-medium">Người dùng:</span>
            <span className="font-semibold text-slate-700">
              {user ? `${user.lastName} ${user.firstName} (${user.email})` : 'Khách (Guest)'}
            </span>
          </div>

          {state.attemptedPath && (
            <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
              <span className="text-slate-500 font-medium">Đường dẫn yêu cầu:</span>
              <span className="font-mono text-slate-700">{state.attemptedPath}</span>
            </div>
          )}

          {state.allowedRoles && state.allowedRoles.length > 0 && (
            <div className="flex justify-between items-center py-1">
              <span className="text-slate-500 font-medium">Yêu cầu quyền:</span>
              <span className="font-bold text-rose-700">
                {state.allowedRoles.join(' hoặc ')}
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          {user ? (
            <>
              <Button
                variant="primary"
                onClick={handleReturnToDashboard}
                className="flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                <span>Về trang chính của tôi</span>
              </Button>

              <Button
                variant="outline"
                onClick={handleLogout}
                className="flex items-center justify-center gap-2 text-slate-600 hover:text-slate-900"
              >
                <LogIn className="w-4 h-4" />
                <span>Đổi tài khoản khác</span>
              </Button>
            </>
          ) : (
            <Link to="/login" className="w-full">
              <Button variant="primary" className="w-full flex items-center justify-center gap-2">
                <ArrowLeft className="w-4 h-4" />
                <span>Quay lại trang Đăng nhập</span>
              </Button>
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}

export default UnauthorizedPage
