import { Outlet, useLocation } from 'react-router-dom'
import { MegaMenuHeader } from './components/MegaMenuHeader'
import { useAuth } from '@/features/auth'
import { ROLES } from '@/shared/constants'
import { cn } from '@/shared/utils'

export function DashboardLayout() {
  const { user } = useAuth()
  const location = useLocation()
  const isAdmin = user?.role === ROLES.ADMIN || location.pathname.startsWith('/admin')

  return (
    <div
      className={cn(
        'min-h-screen flex flex-col font-sans text-slate-900 transition-colors',
        isAdmin ? 'bg-[#ebf4fa]' : 'bg-slate-50',
      )}
      style={
        isAdmin
          ? {
              backgroundImage: 'radial-gradient(rgba(2, 132, 199, 0.18) 1.2px, transparent 1.2px)',
              backgroundSize: '36px 36px',
            }
          : undefined
      }
    >
      {/* TopCV-Style Mega Menu Navigation Bar */}
      <MegaMenuHeader />

      {/* Main Page Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer
        className={cn(
          'border-t py-4 text-center text-xs transition-colors',
          isAdmin
            ? 'bg-white/85 backdrop-blur-md border-sky-200/60 text-slate-500'
            : 'border-slate-200 bg-white text-slate-400',
        )}
      >
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 HELIX — Hope English Learning Experience · FPT University Da Nang</span>
          <span className="font-mono text-[11px] text-slate-400">
            Report 3 · SRS Specifications Compliant
          </span>
        </div>
      </footer>
    </div>
  )
}

export default DashboardLayout
