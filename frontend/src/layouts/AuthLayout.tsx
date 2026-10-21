import type { MouseEvent, ReactNode } from "react";
import {
  ArrowUpRight,
  BookOpenCheck,
  Headphones,
  HeartHandshake,
  LineChart,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import BrandLogo from "@/components/common/BrandLogo";

const featureClass = "flex gap-2.5 text-white/85";
const featureCopyClass = "grid gap-1";

export default function AuthLayout({
  children,
  title = "Every lesson is a step forward.",
  note = "A clear, warm English learning space designed for the Hope School community.",
  centered: _centered = false,
}: {
  children: ReactNode;
  title?: string;
  note?: string;
  centered?: boolean;
}) {
  const navigate = useNavigate();
  const goWelcome = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    navigate("/welcome");
  };

  return (
    <div className="grid min-h-screen grid-cols-[minmax(440px,1.05fr)_minmax(440px,0.95fr)] bg-white max-lg:grid-cols-1">
      <section className="relative min-h-screen overflow-hidden bg-brand-800 text-white max-lg:hidden">
        <div className="relative z-[2] flex min-h-full flex-col px-[54px] py-[42px]">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.1em] text-white/60">
            <a
              className="inline-flex no-underline"
              href="/welcome"
              onClick={goWelcome}
              aria-label="Go to the HELIX welcome page"
            >
              <BrandLogo inverse />
            </a>
            <span>HOPE SCHOOL · 2026</span>
          </div>
          <div className="my-auto mb-20 max-w-[600px]">
            <span className="mb-[18px] block text-xs font-extrabold tracking-[0.16em] text-[#9cd9ef]">
              HOPE ENGLISH LEARNING EXPERIENCE
            </span>
            <h1 className="mb-[26px] max-w-[660px] text-[clamp(42px,5vw,74px)] font-extrabold leading-[0.98] text-white">
              {title}
            </h1>
            <p className="max-w-[520px] text-lg text-white/80">{note}</p>
            <div className="mt-7 flex items-center gap-2 text-xs font-bold text-white/70">
              <span className="h-px w-8 bg-accent-500" />
              Learn with intent · Grow with confidence
            </div>
          </div>
          <div
            className="grid grid-cols-3 gap-3 border-t border-white/15 pt-5"
            aria-label="HELIX features"
          >
            <div className={featureClass}>
              <BookOpenCheck size={20} />
              <span className={featureCopyClass}>
                <strong className="text-xs">Learn in rhythm</strong>
                <small className="text-[10px] text-white/55">
                  Sessions and assignments in one calm flow.
                </small>
              </span>
            </div>
            <div className={featureClass}>
              <LineChart size={20} />
              <span className={featureCopyClass}>
                <strong className="text-xs">See progress</strong>
                <small className="text-[10px] text-white/55">
                  Every milestone is visible and meaningful.
                </small>
              </span>
            </div>
            <div className={featureClass}>
              <HeartHandshake size={20} />
              <span className={featureCopyClass}>
                <strong className="text-xs">Stay supported</strong>
                <small className="text-[10px] text-white/55">
                  Mentor feedback is part of the journey.
                </small>
              </span>
            </div>
          </div>
        </div>
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[44%] opacity-25"
          aria-hidden="true"
        >
          <i className="absolute bottom-[-12%] left-[-9%] h-[76%] w-[65%] -skew-y-[7deg] border border-white/40 bg-white/10" />
          <i className="absolute bottom-[-12%] right-[-10%] h-1/2 w-1/2 -skew-y-[7deg] border border-white/40 bg-white/10" />
        </div>
        <div
          className="absolute right-[4%] top-[3%] z-0 text-[min(45vw,650px)] font-black leading-[0.8] tracking-[-0.15em] text-white/[0.045]"
          aria-hidden="true"
        >
          H
        </div>
      </section>

      <section className="relative flex min-h-screen flex-col bg-white px-[clamp(32px,5vw,92px)] pb-6 pt-[34px]">
        <div className="absolute inset-x-[clamp(32px,5vw,92px)] top-[27px] flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle">
          <span>Hope School learning community</span>
          <ArrowUpRight size={17} />
        </div>
        <div className="my-auto w-full max-w-[500px] self-center pt-12">
          {children}
          <div
            className="relative mt-8 min-h-[220px] overflow-hidden rounded-lg bg-brand-900"
            aria-hidden="true"
          >
            <img
              className="absolute inset-0 h-full w-full object-cover opacity-70"
              src="/assets/auth/login-ai-companion.jpg"
              alt=""
            />
            <div className="absolute inset-0 bg-gradient-to-t from-brand-950 via-brand-950/20 to-transparent" />
            <div className="absolute left-4 top-4 flex items-center gap-2 rounded bg-white/95 px-3 py-2 text-brand-900 shadow-sm">
              <Sparkles size={14} />
              <span className="grid">
                <small className="text-[8px] font-bold tracking-wider text-accent-700">
                  NEW IN HELIX
                </small>
                <strong className="text-[10px]">
                  Your AI speaking companion
                </strong>
              </span>
            </div>
            <div className="absolute inset-x-5 bottom-5 z-[1] text-white">
              <span className="flex items-center gap-2 text-[9px] font-bold tracking-wider text-white/75">
                <i className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> AI
                COACH ONLINE
              </span>
              <h3 className="my-2 text-2xl text-white">
                Practice out loud.
                <br />
                Grow without pressure.
              </h3>
              <div className="flex gap-3">
                <b className="inline-flex items-center gap-1.5 text-[10px]">
                  <Headphones size={15} /> Listen
                </b>
                <b className="inline-flex items-center gap-1.5 text-[10px]">
                  <MessageCircle size={15} /> Speak
                </b>
              </div>
            </div>
          </div>
        </div>
        <footer className="mt-auto pt-8 text-center text-[10px] text-ink-subtle">
          © 2026 Hope School · HELIX v2.0
        </footer>
      </section>
    </div>
  );
}
