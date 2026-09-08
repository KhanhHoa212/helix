import { Link, Outlet } from 'react-router-dom'

function AuthLayout() {
  return (
    <div className="min-h-screen flex flex-col justify-between bg-gradient-to-br from-sky-100/60 via-slate-50 to-orange-50/40 font-sans selection:bg-sky-500 selection:text-white overflow-x-hidden overflow-y-auto">
      {/* Header */}
      <header className="w-full max-w-[1300px] mx-auto flex items-center justify-between px-4 sm:px-8 py-3 shrink-0">
        <Link className="inline-flex items-center gap-2.5 sm:gap-3 text-sky-800 hover:opacity-90 transition-opacity" to="/" aria-label="HELIX home">
          {/* Brand Mark: 3 dynamic bars */}
          <div className="w-6 sm:w-7 flex flex-col gap-1 pt-0.5" aria-hidden="true">
            <span className="block h-1.5 w-6 sm:w-7 rounded-xs bg-[#0876bf]" />
            <span className="block h-1.5 w-4.5 sm:w-5 ml-1 rounded-xs bg-[#f58232]" />
            <span className="block h-1.5 w-3.5 sm:w-4 ml-2 rounded-xs bg-[#18a765]" />
          </div>
          <div className="flex flex-col">
            <span className="text-base sm:text-lg font-black tracking-tight leading-tight text-slate-900 flex items-center gap-1.5">
              HELIX <span className="text-[9px] sm:text-[10px] font-bold tracking-wider text-orange-600 uppercase">FPT × HOPE</span>
            </span>
            <span className="text-[8.5px] sm:text-[9px] uppercase tracking-wider text-slate-500 font-bold">Hope English Learning Experience</span>
          </div>
        </Link>

        <span className="text-[11px] sm:text-xs font-bold tracking-widest uppercase text-sky-700 bg-sky-100/80 border border-sky-200/80 px-3 sm:px-3.5 py-1 rounded-full shadow-xs">
          Hope School · 2026
        </span>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center px-3 sm:px-6 py-2 my-auto">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="py-2.5 text-center text-[11px] text-slate-400 font-medium shrink-0">
        © 2026 Hope School · HELIX v2.0
      </footer>
    </div>
  )
}

export default AuthLayout
