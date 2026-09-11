import { Outlet } from 'react-router-dom'
import { MegaMenuHeader } from './components/MegaMenuHeader'

export function DashboardLayout() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      {/* TopCV-Style Mega Menu Navigation Bar */}
      <MegaMenuHeader />

      {/* Main Page Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-400">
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
