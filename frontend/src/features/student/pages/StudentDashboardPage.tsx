import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Flame,
  Headphones,
  Mic2,
  Sparkles,
  Video,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Progress } from "@/components/ui";

const schedule = [
  {
    time: "16:30",
    title: "Review Unit 6 vocabulary",
    detail: "10 minutes · 18 words",
    tone: "bg-brand-600",
  },
  {
    time: "18:40",
    title: "Prepare for class",
    detail: "Check your microphone and materials",
    tone: "bg-accent-500",
  },
  {
    time: "19:00",
    title: "Speaking class · Unit 6",
    detail: "Online · 90 minutes",
    tone: "bg-brand-600",
  },
];

const goals = [
  "Attend two live sessions",
  "Complete the vocabulary activity",
  "Practise speaking for 20 minutes",
];

export default function StudentDashboardPage() {
  const navigate = useNavigate();

  return (
    <main className="grid gap-5">
      <header className="flex items-start justify-between gap-6 py-2 max-md:flex-col">
        <div className="max-w-[760px]">
          <span className="text-[10px] font-extrabold tracking-[0.14em] text-brand-700">
            YOUR LEARNING DAY · OVERVIEW
          </span>
          <h1 className="mb-3 mt-2 text-[clamp(32px,4vw,52px)] font-extrabold leading-[1.02] tracking-[-0.045em] text-ink">
            Ready for your next step?
          </h1>
          <p className="m-0 max-w-[680px] text-sm leading-6 text-ink-muted">
            Keep today's work simple: prepare, join your lesson, and finish one
            meaningful activity.
          </p>
        </div>
        <div className="flex min-w-[220px] items-center gap-3 rounded-lg border border-[#f0dc9d] bg-[var(--yellow-100)] px-4 py-3 text-[var(--yellow-800)] max-md:min-w-0">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white/80">
            <Flame size={20} aria-hidden="true" />
          </span>
          <span className="grid gap-0.5">
            <strong className="text-sm">Six-day streak</strong>
            <small className="text-[11px]">Your best this month</small>
          </span>
        </div>
      </header>

      <section className="grid min-h-[390px] grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] overflow-hidden rounded-[12px] bg-brand-900 text-white shadow-[0_22px_48px_rgba(7,59,102,0.16)] max-lg:grid-cols-1">
        <div className="relative isolate grid content-center overflow-hidden bg-[linear-gradient(135deg,#073b66_0%,#0b5d96_68%,#0d66ad_100%)] p-[clamp(30px,5vw,64px)] after:absolute after:-bottom-40 after:-right-24 after:-z-[1] after:h-80 after:w-80 after:rounded-full after:border after:border-white/10 after:content-['']">
          <span className="inline-flex items-center gap-2 text-[10px] font-extrabold tracking-[0.14em] text-[#bfe5fb]">
            <i className="h-2 w-2 rounded-full bg-accent-500 shadow-[0_0_0_6px_rgba(255,135,84,0.14)]" />
            NEXT SESSION · EVERYDAY ENGLISH A2
          </span>
          <h2 className="mb-4 mt-5 max-w-[650px] text-[clamp(34px,4vw,56px)] font-extrabold leading-[0.98] tracking-[-0.05em] text-white">
            Stay on track with{" "}
            <em className="not-italic text-[#ff9b6c]">Giving directions.</em>
          </h2>
          <p className="m-0 max-w-[590px] text-sm leading-6 text-white/75">
            Practise useful direction phrases before joining a guided speaking
            session with your mentor.
          </p>
          <div className="my-6 flex flex-wrap gap-2">
            {[
              { icon: Clock3, label: "19:00–20:30" },
              { icon: Video, label: "Online meeting" },
              { icon: Sparkles, label: "Unit 6 · 64%" },
            ].map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.08] px-3 py-2 text-[11px] font-semibold text-white/85"
              >
                <Icon size={15} /> {label}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigate("/student/sessions")}>
              View session <ArrowRight size={16} />
            </Button>
            <Button
              variant="light"
              icon={Headphones}
              onClick={() => navigate("/student/sessions")}
            >
              Learning materials
            </Button>
          </div>
        </div>

        <div className="relative min-h-[330px] overflow-hidden">
          <img
            className="h-full w-full object-cover"
            src="/assets/student/english-class-hero.jpg"
            alt="Learners practising English together"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-brand-950/70 via-transparent to-brand-950/10" />
          <div className="absolute left-5 top-5 grid min-w-[86px] place-items-center rounded-lg bg-white/95 px-4 py-3 text-brand-900 shadow-md">
            <span className="text-[9px] font-extrabold tracking-widest text-accent-700">
              SEP
            </span>
            <strong className="text-4xl leading-none">15</strong>
            <small className="mt-1 text-[9px] font-bold">TUESDAY</small>
          </div>
          <div className="absolute inset-x-5 bottom-5 grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-white/20 bg-brand-950/90 p-3 text-white backdrop-blur-sm max-sm:grid-cols-[42px_minmax(0,1fr)]">
            <span className="grid h-[42px] w-[42px] place-items-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-900">
              MH
            </span>
            <span className="grid gap-0.5">
              <strong className="text-xs">Your English mentor</strong>
              <small className="text-[10px] text-white/60">Speaking · A2</small>
            </span>
            <b className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1.5 text-[9px] text-emerald-200 max-sm:col-start-2 max-sm:w-fit">
              <i className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Ready
            </b>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] gap-5 max-lg:grid-cols-1">
        <section
          className="rounded-lg border border-line bg-white p-5 shadow-sm"
          aria-labelledby="student-priorities-title"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2
                id="student-priorities-title"
                className="m-0 text-lg font-extrabold text-ink"
              >
                Today's priorities
              </h2>
              <p className="mb-0 mt-1 text-xs text-ink-muted">
                Two focused activities before class.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/student/assignments")}
              className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-brand-700 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              View all <ArrowRight size={14} />
            </button>
          </div>
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => navigate("/student/assignments")}
              className="group grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-[#f0dc9d] bg-[#fffaf0] p-4 text-left transition hover:border-accent-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 max-sm:grid-cols-[40px_minmax(0,1fr)]"
            >
              <span className="grid h-11 w-11 place-items-center rounded-md bg-white text-accent-700 max-sm:h-10 max-sm:w-10">
                <Mic2 size={20} />
              </span>
              <span className="grid min-w-0 gap-1">
                <strong className="text-sm text-ink">
                  Submit a short voice note
                </strong>
                <small className="text-xs leading-5 text-ink-muted">
                  Use at least four direction phrases from class.
                </small>
              </span>
              <span className="rounded-full bg-accent-100 px-3 py-1 text-[10px] font-bold text-accent-700 max-sm:col-start-2 max-sm:w-fit">
                Due today
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/student/learning-profile")}
              className="group grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-white p-4 text-left transition hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 max-sm:grid-cols-[40px_minmax(0,1fr)]"
            >
              <span className="grid h-11 w-11 place-items-center rounded-md bg-brand-50 text-brand-700 max-sm:h-10 max-sm:w-10">
                <BookOpen size={20} />
              </span>
              <span className="grid min-w-0 gap-1">
                <strong className="text-sm text-ink">
                  Review your learning profile
                </strong>
                <small className="text-xs leading-5 text-ink-muted">
                  Keep your goals and skill preferences current.
                </small>
              </span>
              <ArrowRight className="text-ink-subtle max-sm:hidden" size={17} />
            </button>
          </div>
        </section>

        <section
          className="rounded-lg border border-line bg-white p-5 shadow-sm"
          aria-labelledby="student-schedule-title"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2
                id="student-schedule-title"
                className="m-0 text-lg font-extrabold text-ink"
              >
                Today's schedule
              </h2>
              <p className="mb-0 mt-1 text-xs text-ink-muted">
                A calm path to your evening lesson.
              </p>
            </div>
            <CalendarDays size={20} className="text-brand-700" />
          </div>
          <div className="grid gap-0">
            {schedule.map((item, index) => (
              <div
                key={item.time}
                className="grid grid-cols-[54px_12px_minmax(0,1fr)] gap-3"
              >
                <time className="pt-1 text-xs font-bold text-brand-900">
                  {item.time}
                </time>
                <span className="relative flex justify-center before:absolute before:bottom-0 before:top-3 before:w-px before:bg-line last:before:hidden">
                  <i
                    className={`relative z-[1] mt-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${item.tone}`}
                  />
                </span>
                <span
                  className={`grid gap-1 ${index < schedule.length - 1 ? "pb-5" : "pb-0"}`}
                >
                  <strong className="text-sm text-ink">{item.title}</strong>
                  <small className="text-xs text-ink-muted">
                    {item.detail}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="grid grid-cols-[180px_minmax(0,1fr)_auto] items-center gap-6 rounded-lg border border-line bg-white p-5 shadow-sm max-md:grid-cols-[140px_minmax(0,1fr)] max-sm:grid-cols-1">
        <div className="grid place-items-center rounded-lg bg-brand-50 p-5 text-center">
          <strong className="text-3xl text-brand-900">4/5</strong>
          <span className="text-[9px] font-extrabold tracking-widest text-brand-700">
            WEEKLY GOALS
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-extrabold tracking-widest text-accent-700">
            YOUR PROGRESS
          </span>
          <h2 className="mb-2 mt-1 text-xl font-extrabold text-ink">
            One more step to complete the week
          </h2>
          <div className="mb-4 flex flex-wrap gap-3">
            {goals.map((goal) => (
              <span
                key={goal}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted"
              >
                <CheckCircle2 size={14} className="text-[var(--green-700)]" />
                {goal}
              </span>
            ))}
          </div>
          <Progress value={80} label="Weekly progress" />
        </div>
        <Button
          variant="secondary"
          onClick={() => navigate("/student/courses")}
          className="max-md:col-span-2 max-sm:col-auto"
        >
          Open course <ArrowRight size={16} />
        </Button>
      </section>
    </main>
  );
}
