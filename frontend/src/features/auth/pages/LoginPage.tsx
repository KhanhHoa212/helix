import { useState, type FormEvent } from 'react'
import {
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  ShieldAlert,
  CheckCircle2,
  HelpCircle,
  School,
  Headphones,
  Calendar,
  GraduationCap,
  Info,
  UserCheck,
} from 'lucide-react'
import { Button, Input } from '@/components/ui'
import loginHero from '@/assets/login-ai-companion.jpg'

type LoginMode = 'google' | 'admin'

function LoginPage() {
  const [mode, setMode] = useState<LoginMode>('google')
  const [showPassword, setShowPassword] = useState(false)
  const [adminUsername, setAdminUsername] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const handleGoogleSignIn = () => {
    // In production, initiates Google OAuth2 redirect flow
    console.log('Initiating Google SSO sign-in...')
  }

  const handleAdminSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsLoading(true)
    setTimeout(() => {
      setIsLoading(false)
    }, 800)
  }

  return (
    <div className="w-full flex justify-center items-center py-4 sm:py-6">
      <div className="w-full max-w-[1060px] min-h-[590px] bg-white rounded-3xl shadow-[0_24px_70px_-15px_rgba(15,60,100,0.14),0_4px_20px_rgba(15,60,100,0.04)] border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-[1.18fr_1fr]">
        {/* ========================================================= */}
        {/* LEFT COLUMN: AUTHENTICATION PANEL                         */}
        {/* ========================================================= */}
        <div className="p-8 sm:p-10 lg:p-11 flex flex-col justify-between h-full">
          {mode === 'google' ? (
            /* ------------------------------------------------------- */
            /* SCREEN 1: GOOGLE SSO (Students, Mentors & Coordinators) */
            /* ------------------------------------------------------- */
            <div className="flex flex-col justify-between h-full space-y-6">
              {/* Header */}
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-50 border border-orange-200/70 text-orange-700 text-xs font-bold uppercase tracking-wider mb-3">
                  <span className="text-orange-500 font-black">✦</span>
                  <span>Hope English Learning Experience</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 leading-tight">
                  Welcome back to HELIX
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-2 leading-relaxed max-w-md">
                  Access your interactive courses, class schedules, and personalized AI speaking coach.
                </p>
              </div>

              {/* Primary Google Action Block */}
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full h-14 bg-white hover:bg-slate-50/90 border-2 border-slate-200 hover:border-sky-500 text-slate-800 rounded-2xl flex items-center justify-center gap-3.5 transition-all shadow-xs hover:shadow-md hover:shadow-sky-500/5 cursor-pointer group active:scale-[0.99]"
                >
                  <div className="w-7 h-7 flex items-center justify-center shrink-0">
                    <svg
                      viewBox="0 0 24 24"
                      className="w-6 h-6 shrink-0 group-hover:scale-105 transition-transform"
                      aria-hidden="true"
                    >
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                  </div>
                  <span className="text-[15.5px] sm:text-base font-bold text-slate-800 tracking-tight">
                    Continue with Google
                  </span>
                </button>

                <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Instant 1-click single sign-on with your institution account</span>
                </div>
              </div>

              {/* Integrated Learning Ecosystem & Policy Hub */}
              <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
                {/* 3 Core Platform Pillars */}
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                  <div className="flex flex-col items-center text-center p-2.5 rounded-xl bg-white border border-slate-200/70 shadow-2xs hover:border-sky-300 transition-colors">
                    <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center mb-1.5 shrink-0">
                      <Headphones className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-800 leading-tight">AI Speaking</span>
                    <span className="text-[10px] text-slate-500 font-medium mt-0.5">Practice 24/7</span>
                  </div>

                  <div className="flex flex-col items-center text-center p-2.5 rounded-xl bg-white border border-slate-200/70 shadow-2xs hover:border-emerald-300 transition-colors">
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-1.5 shrink-0">
                      <Calendar className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-800 leading-tight">Live Schedule</span>
                    <span className="text-[10px] text-slate-500 font-medium mt-0.5">Attendance sync</span>
                  </div>

                  <div className="flex flex-col items-center text-center p-2.5 rounded-xl bg-white border border-slate-200/70 shadow-2xs hover:border-amber-300 transition-colors">
                    <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center mb-1.5 shrink-0">
                      <GraduationCap className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-800 leading-tight">FPT Mentors</span>
                    <span className="text-[10px] text-slate-500 font-medium mt-0.5">Direct feedback</span>
                  </div>
                </div>

                {/* Hope School Policy Banner */}
                <div className="flex items-start gap-2.5 pt-2 border-t border-slate-200/70 text-[11.5px] text-slate-600 leading-relaxed">
                  <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <p>
                    <strong className="text-slate-800 font-semibold">Hope School Account Policy:</strong> Only Google accounts pre-approved by the program coordinator can access the learning portal.
                  </p>
                </div>
              </div>

              {/* Bottom Footer Section */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => setMode('admin')}
                  className="inline-flex items-center gap-1.5 text-slate-500 hover:text-sky-700 font-semibold transition-colors cursor-pointer group"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 transition-colors" />
                  <span>Admin Sign In</span>
                </button>

                <a
                  href="#support"
                  className="inline-flex items-center gap-1.5 font-semibold text-orange-600 hover:text-orange-700 hover:underline"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-orange-500" />
                  <span>Contact Coordinator</span>
                </a>
              </div>
            </div>
          ) : (
            /* ------------------------------------------------------- */
            /* SCREEN 2: SYSTEM ADMIN CONSOLE (Internal Credentials)   */
            /* ------------------------------------------------------- */
            <div className="flex flex-col justify-between h-full space-y-7">
              {/* Back to Google SSO Navigation */}
              <div className="space-y-5">
                <button
                  type="button"
                  onClick={() => setMode('google')}
                  className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-sky-700 transition-all group cursor-pointer"
                >
                  <div className="w-6 h-6 rounded-lg bg-slate-100 group-hover:bg-sky-100 flex items-center justify-center transition-colors">
                    <ArrowLeft className="w-3.5 h-3.5 text-slate-600 group-hover:text-sky-700 transition-transform group-hover:-translate-x-0.5" />
                  </div>
                  <span>Back to Hope School Google Sign In</span>
                </button>

                {/* Administrative Identity Header */}
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950 text-slate-200 text-xs font-bold tracking-wider mb-3 shadow-xs">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>System Administration · Restricted</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 leading-tight">
                    Admin Console Sign In
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 mt-2 leading-relaxed">
                    Privileged access for system administrators and platform engineers.
                  </p>
                </div>

                {/* Admin Form */}
                <form className="space-y-3.5" onSubmit={handleAdminSubmit}>
                  <Input
                    id="admin-username"
                    name="username"
                    label="Administrator Username or Email *"
                    placeholder="admin@helix.fpt.edu.vn"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    required
                    leadingIcon={<UserCheck className="w-4 h-4 text-slate-400" />}
                  />

                  <Input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    label="Master Password *"
                    placeholder="••••••••••••••••"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    required
                    leadingIcon={<Lock className="w-4 h-4 text-slate-400" />}
                    trailingElement={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    }
                  />

                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 text-slate-600 font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                      />
                      <span>Keep console active (8 hours)</span>
                    </label>
                    <a
                      href="#support"
                      className="text-slate-500 hover:text-slate-800 font-semibold hover:underline"
                    >
                      Emergency Key?
                    </a>
                  </div>

                  <Button
                    type="submit"
                    isLoading={isLoading}
                    size="md"
                    className="w-full h-14 text-sm font-bold shadow-md shadow-slate-950/20 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl cursor-pointer"
                    trailingIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Authenticate &amp; Open Console
                  </Button>
                </form>
              </div>

              {/* Bottom Security Footer */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                  HELIX Security
                </span>
                <span>Session timeout: 30m</span>
              </div>
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* RIGHT COLUMN: HERO ARTWORK PANEL (Balanced & Responsive)  */}
        {/* ========================================================= */}
        <div className="relative h-64 lg:h-full overflow-hidden bg-slate-900">
          <img
            src={loginHero}
            alt="A student practicing English with a friendly AI learning companion"
            className="absolute inset-0 w-full h-full object-cover object-[54%_center]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />

          {/* Top Badge */}
          <div className="absolute top-5 left-5 flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/90 backdrop-blur-md shadow-md border border-white/40">
            <Sparkles className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="text-[9px] font-black uppercase tracking-wider text-orange-600 leading-none">
                New in HELIX
              </span>
              <span className="text-xs font-bold text-slate-900">
                Your AI speaking companion
              </span>
            </div>
          </div>

          {/* Bottom Unified Stack */}
          <div className="absolute bottom-6 sm:bottom-8 left-6 sm:left-8 right-6 sm:right-8 flex flex-col items-start gap-2.5">
            {/* Status Badge */}
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span>AI coach online</span>
            </div>

            {/* Headline */}
            <h2 className="text-xl sm:text-2xl lg:text-[1.65rem] font-black text-white leading-tight drop-shadow-md">
              Practice out loud.<br />Grow without pressure.
            </h2>

            {/* Actions */}
            <div className="flex gap-2" aria-hidden="true">
              <span className="px-3.5 py-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/30 text-white text-[11px] font-semibold">
                ♫ Listen
              </span>
              <span className="px-3.5 py-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/30 text-white text-[11px] font-semibold">
                ○ Speak
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default LoginPage
