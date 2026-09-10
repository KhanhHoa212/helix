import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth'
import { ROLES, ROUTES } from '@/shared/constants'
import {
  GraduationCap,
  Sparkles,
  Users,
  School,
  ShieldAlert,
  LogOut,
  LayoutDashboard,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileText,
  Settings,
  Bell,
} from 'lucide-react'

export function DashboardLayout() {
  const { user, role, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // Get theme colors and badges based on role
  const getRoleTheme = () => {
    switch (role) {
      case ROLES.STUDENT:
        return {
          title: 'Student Portal',
          badgeBg: 'bg-amber-100 text-amber-800 border-amber-300',
          navActiveBg: 'bg-amber-50 text-amber-700 font-semibold',
          icon: GraduationCap,
          navItems: [
            { label: 'My Dashboard', path: ROUTES.STUDENT_DASHBOARD, icon: LayoutDashboard },
            { label: 'My Courses', path: '#courses', icon: BookOpen },
            { label: 'Schedule', path: '#schedule', icon: Calendar },
          ],
        }
      case ROLES.MENTOR:
        return {
          title: 'Mentor Portal',
          badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-300',
          navActiveBg: 'bg-emerald-50 text-emerald-700 font-semibold',
          icon: Sparkles,
          navItems: [
            { label: 'Mentor Dashboard', path: ROUTES.MENTOR_DASHBOARD, icon: LayoutDashboard },
            { label: 'Assigned Classes', path: '#classes', icon: BookOpen },
            { label: 'Attendance', path: '#attendance', icon: CheckCircle2 },
          ],
        }
      case ROLES.COORDINATOR:
        return {
          title: 'Coordinator Workspace',
          badgeBg: 'bg-sky-100 text-sky-800 border-sky-300',
          navActiveBg: 'bg-sky-50 text-sky-700 font-semibold',
          icon: Users,
          navItems: [
            { label: 'Overview', path: ROUTES.COORDINATOR_DASHBOARD, icon: LayoutDashboard },
            { label: 'Student Approvals', path: '#approvals', icon: Users },
            { label: 'Mentor Matching', path: '#mentors', icon: Sparkles },
            { label: 'Reports', path: '#reports', icon: FileText },
          ],
        }
      case ROLES.HOPE_SCHOOL:
        return {
          title: 'Hope School Representative',
          badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-300',
          navActiveBg: 'bg-indigo-50 text-indigo-700 font-semibold',
          icon: School,
          navItems: [
            { label: 'School Dashboard', path: ROUTES.HOPE_SCHOOL_DASHBOARD, icon: LayoutDashboard },
            { label: 'Student Roster', path: '#roster', icon: Users },
            { label: 'Class Attendance', path: '#attendance', icon: CheckCircle2 },
          ],
        }
      case ROLES.ADMIN:
        return {
          title: 'System Admin Console',
          badgeBg: 'bg-purple-100 text-purple-800 border-purple-300',
          navActiveBg: 'bg-purple-50 text-purple-700 font-semibold',
          icon: ShieldAlert,
          navItems: [
            { label: 'System Overview', path: ROUTES.ADMIN_DASHBOARD, icon: LayoutDashboard },
            { label: 'User Management', path: '#users', icon: Users },
            { label: 'Audit Logs', path: '#audit', icon: FileText },
            { label: 'Settings', path: '#settings', icon: Settings },
          ],
        }
      default:
        return {
          title: 'HELIX Platform',
          badgeBg: 'bg-slate-100 text-slate-800 border-slate-300',
          navActiveBg: 'bg-slate-50 text-slate-700',
          icon: LayoutDashboard,
          navItems: [{ label: 'Home', path: '/', icon: LayoutDashboard }],
        }
    }
  }

  const theme = getRoleTheme()
  const RoleIcon = theme.icon

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      {/* Main Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Logo & Role Identity */}
          <div className="flex items-center gap-3.5 sm:gap-5">
            <Link to="/" className="flex items-center gap-2 group">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center text-white font-black text-lg shadow-sm group-hover:scale-105 transition-transform">
                H
              </div>
              <div className="flex flex-col">
                <span className="text-base font-black tracking-tight text-slate-900 leading-none">
                  HELIX
                </span>
                <span className="text-[10px] font-semibold text-slate-400 tracking-wider">
                  LEARNING
                </span>
              </div>
            </Link>

            <span className="h-5 w-px bg-slate-200 hidden sm:block" />

            {/* Current Portal Badge */}
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${theme.badgeBg}`}
            >
              <RoleIcon className="w-3.5 h-3.5" />
              <span>{theme.title}</span>
            </div>
          </div>

          {/* Center Navigation Links */}
          <nav className="hidden md:flex items-center gap-1">
            {theme.navItems.map((item) => {
              const Icon = item.icon
              const isCurrent = location.pathname === item.path
              return (
                <Link
                  key={item.label}
                  to={item.path}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs transition-colors ${
                    isCurrent
                      ? theme.navActiveBg
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </nav>

          {/* Right Profile & Actions */}
          <div className="flex items-center gap-3">
            {/* Notification bell (dummy) */}
            <button
              type="button"
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors relative cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              <span className="w-2 h-2 bg-orange-500 rounded-full absolute top-1.5 right-1.5" />
            </button>

            <div className="h-6 w-px bg-slate-200" />

            {/* User Profile Pill */}
            <div className="flex items-center gap-2.5 pl-1">
              <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-700">
                {user ? `${user.lastName[0] || ''}${user.firstName[0] || ''}` : '?'}
              </div>
              <div className="hidden lg:flex flex-col text-left">
                <span className="text-xs font-bold text-slate-800 leading-tight">
                  {user ? `${user.lastName} ${user.firstName}` : 'Guest'}
                </span>
                <span className="text-[10px] text-slate-500 leading-tight">
                  {user?.email || 'unauthenticated'}
                </span>
              </div>
            </div>

            {/* Logout Button */}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-xl border border-transparent hover:border-red-200 transition-all cursor-pointer"
              title="Log out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Page Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 HELIX — Hope English Learning Experience</span>
          <span className="font-mono text-[11px] text-slate-400">
            Auth & Authz Testing Environment
          </span>
        </div>
      </footer>
    </div>
  )
}

export default DashboardLayout
