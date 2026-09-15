import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  Headphones,
  HeartHandshake,
  LogIn,
  MessageCircle,
  Mic2,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import BrandLogo from "@/components/common/BrandLogo";
import { buttonClassName } from "@/components/ui";

const featureClass =
  "grid min-h-[190px] content-start gap-3 border border-line bg-white p-6 shadow-sm";

export default function PublicLandingPage() {
  const navigate = useNavigate();
  return (
    <main className="min-h-screen overflow-hidden bg-[linear-gradient(105deg,#e6f4ff_0%,#f5f9fc_52%,#fff1e7_100%)] text-ink">
      <header className="mx-auto flex min-h-[86px] w-[min(1480px,calc(100%-40px))] items-center gap-7 border-b border-brand-900/10 max-sm:w-[calc(100%-32px)]">
        <button
          type="button"
          className="border-0 bg-transparent p-0"
          onClick={() => navigate("/welcome")}
          aria-label="HELIX home"
        >
          <BrandLogo />
        </button>
        <span className="mr-auto text-xs text-ink-subtle max-md:hidden">
          A thoughtful English learning space for Hope School
        </span>
        <button
          type="button"
          className={buttonClassName({ variant: "secondary" })}
          onClick={() => navigate("/login")}
        >
          <LogIn size={17} /> Sign in
        </button>
      </header>

      <section className="mx-auto grid min-h-[650px] w-[min(1480px,calc(100%-40px))] grid-cols-[0.92fr_1.08fr] items-center gap-[clamp(40px,7vw,110px)] py-[72px] max-lg:grid-cols-1 max-sm:w-[calc(100%-32px)] max-sm:py-12">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-700">
            ENGLISH, WITH A CLEARER RHYTHM
          </span>
          <h1 className="my-6 text-[clamp(46px,6vw,84px)] font-black leading-[0.94] tracking-[-0.06em] text-brand-950">
            Build confidence
            <br />
            <em className="not-italic text-accent-600">
              one conversation at a time.
            </em>
          </h1>
          <p className="max-w-[650px] text-[17px] leading-relaxed text-ink-muted">
            HELIX gives every learner a steady path to better English — guided
            practice, meaningful feedback and progress you can actually see.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <button
              type="button"
              className={buttonClassName({ size: "lg" })}
              onClick={() => navigate("/login")}
            >
              Start learning <ArrowRight size={18} />
            </button>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-brand-900">
              <Sparkles size={16} /> Made for the Hope School community
            </span>
          </div>
        </div>

        <div
          className="relative min-h-[470px]"
          aria-label="HELIX learning dashboard preview"
        >
          <div className="absolute right-[3%] top-[3%] h-48 w-48 rounded-full bg-brand-100 blur-2xl" />
          <div className="absolute bottom-[2%] left-[2%] h-40 w-40 rounded-full bg-accent-100 blur-2xl" />
          <div className="absolute inset-[5%_0_0_5%] overflow-hidden rounded-[10px] border border-brand-800/15 bg-white shadow-[0_35px_90px_rgba(7,59,102,0.2)]">
            <div className="flex h-12 items-center gap-2 border-b border-line bg-brand-950 px-5 text-[9px] font-bold tracking-[0.12em] text-white/70">
              <span className="mr-auto">YOUR LEARNING ROOM</span>
              <i className="h-2 w-2 rounded-full bg-accent-500" />
              <i className="h-2 w-2 rounded-full bg-brand-500" />
              <i className="h-2 w-2 rounded-full bg-emerald-400" />
            </div>
            <div className="grid grid-cols-[1fr_180px] gap-5 p-6 max-sm:grid-cols-1">
              <div className="grid gap-2">
                <small className="text-[9px] font-extrabold tracking-wider text-brand-700">
                  NEXT UP
                </small>
                <strong className="text-2xl text-ink">Speaking practice</strong>
                <span className="text-xs text-ink-subtle">
                  Thursday · 19:00–20:30
                </span>
                <div className="mt-4 flex flex-wrap gap-2">
                  <b className="inline-flex items-center gap-1.5 rounded bg-brand-50 px-2 py-1.5 text-[10px] text-brand-900">
                    <Mic2 size={13} /> Speaking
                  </b>
                  <b className="inline-flex items-center gap-1.5 rounded bg-brand-50 px-2 py-1.5 text-[10px] text-brand-900">
                    <MessageCircle size={13} /> Mentor feedback
                  </b>
                </div>
              </div>
              <div className="border-l border-line pl-5 max-sm:border-l-0 max-sm:border-t max-sm:pl-0 max-sm:pt-4">
                <small className="text-[9px] font-bold tracking-wider text-ink-subtle">
                  LEARNING MOMENTUM
                </small>
                <strong className="my-3 block text-4xl text-brand-900">
                  64%
                </strong>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <i className="block h-full w-[64%] bg-brand-600" />
                </div>
                <span className="mt-2 block text-[10px] text-emerald-700">
                  +12% this month
                </span>
              </div>
            </div>
            <div className="grid grid-cols-3 border-t border-line max-sm:grid-cols-1">
              {[
                [BookOpenCheck, "12 sessions", "completed"],
                [CalendarDays, "2 tasks", "this week"],
                [ChartNoAxesCombined, "8.5 / 10", "latest grade"],
              ].map(([Icon, value, label]) => {
                const MetricIcon = Icon as typeof BookOpenCheck;
                return (
                  <span
                    className="grid min-h-24 place-content-center justify-items-center gap-1 border-r border-line last:border-r-0"
                    key={String(value)}
                  >
                    <MetricIcon size={18} className="text-brand-700" />
                    <b className="text-xs">{String(value)}</b>
                    <small className="text-[10px] text-ink-subtle">
                      {String(label)}
                    </small>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto flex w-[min(1480px,calc(100%-40px))] items-end justify-between gap-8 border-y border-brand-900/10 py-10 max-md:block max-sm:w-[calc(100%-32px)]">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-700">
            A BETTER WAY TO PRACTICE
          </span>
          <h2 className="mb-0 mt-3 text-[clamp(30px,4vw,50px)] text-brand-950">
            Everything you need to keep moving.
          </h2>
        </div>
        <p className="mb-0 max-w-[520px] text-sm text-ink-muted max-md:mt-4">
          From your first placement test to your next confident conversation,
          HELIX keeps the journey focused, human and encouraging.
        </p>
      </section>

      <section className="mx-auto grid w-[min(1480px,calc(100%-40px))] grid-cols-4 gap-3 py-10 max-lg:grid-cols-2 max-sm:w-[calc(100%-32px)] max-sm:grid-cols-1">
        <div className={featureClass}>
          <BookOpenCheck size={22} className="text-brand-700" />
          <strong>Practice with purpose</strong>
          <span className="text-sm text-ink-muted">
            Communication-focused listening, speaking, reading and writing.
          </span>
        </div>
        <div className={featureClass}>
          <HeartHandshake size={22} className="text-brand-700" />
          <strong>Learn with support</strong>
          <span className="text-sm text-ink-muted">
            Clear mentor feedback keeps every question and win in one place.
          </span>
        </div>
        <div className={featureClass}>
          <CheckCircle2 size={22} className="text-brand-700" />
          <strong>Remember every win</strong>
          <span className="text-sm text-ink-muted">
            Review your history, revisit mistakes and build confidence.
          </span>
        </div>
        <div className={featureClass}>
          <Headphones size={22} className="text-brand-700" />
          <strong>Find your own rhythm</strong>
          <span className="text-sm text-ink-muted">
            Short, focused practice that fits the way you learn best.
          </span>
        </div>
      </section>

      <footer className="mx-auto flex min-h-20 w-[min(1480px,calc(100%-40px))] items-center justify-between border-t border-brand-900/10 text-[10px] text-ink-subtle max-sm:w-[calc(100%-32px)]">
        <span>© 2026 Hope School · HELIX</span>
        <span>Learn with intent · Grow with confidence</span>
      </footer>
    </main>
  );
}
