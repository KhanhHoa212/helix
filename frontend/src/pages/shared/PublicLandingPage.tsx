import {
  BookOpenCheck,
  CheckCircle2,
  Headphones,
  HeartHandshake,
} from "lucide-react";
import WelcomeIntro from "@/components/common/WelcomeIntro";

const featureClass =
  "grid min-h-[190px] content-start gap-3 border border-line bg-white p-6 shadow-sm";

export default function PublicLandingPage() {
  return (
    <main className="app-canvas min-h-screen overflow-hidden text-ink">
      <WelcomeIntro />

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
