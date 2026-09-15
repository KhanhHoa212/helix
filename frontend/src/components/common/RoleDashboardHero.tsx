import type { ComponentType, ReactNode, SVGProps } from "react";
import { cn } from "@/shared/utils/cn";

type HeroIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

interface RoleDashboardHeroProps {
  role: string;
  eyebrow: ReactNode;
  title: ReactNode;
  accent?: ReactNode;
  description: ReactNode;
  image: string;
  imageAlt: string;
  actions?: ReactNode;
  meta?: Array<{ icon?: HeroIcon; label: string }>;
  status?: {
    short: ReactNode;
    title: ReactNode;
    detail: ReactNode;
    state: ReactNode;
  };
}

export default function RoleDashboardHero({
  role,
  eyebrow,
  title,
  accent,
  description,
  image,
  imageAlt,
  actions,
  meta = [],
  status,
}: RoleDashboardHeroProps) {
  const coordinator = role === "coordinator";
  return (
    <section
      className="grid min-h-[380px] w-full min-w-0 grid-cols-[55%_45%] overflow-hidden rounded-[10px] bg-brand-900 text-white shadow-[0_20px_46px_rgba(7,59,102,0.14)] max-md:grid-cols-1"
      aria-labelledby={`${role}-dashboard-title`}
    >
      <div
        className={cn(
          "relative z-[1] grid min-w-0 content-center overflow-hidden bg-[linear-gradient(135deg,#073b66,#0b5d96)] p-[clamp(32px,4vw,52px)] after:pointer-events-none after:absolute after:bottom-[-150px] after:right-[-95px] after:h-[330px] after:w-[330px] after:rounded-full after:border after:border-white/10 after:content-['']",
          role === "admin" && "bg-[linear-gradient(135deg,#073c61,#0d6596)]",
          coordinator && "bg-[linear-gradient(135deg,#125247,#1f796b)]",
          role === "mentor" && "bg-[linear-gradient(135deg,#0a416e,#286fae)]",
        )}
      >
        <span className="relative z-[1] inline-flex items-center gap-[9px] text-[9px] font-extrabold tracking-[0.14em] text-[#c8e9ff]">
          <i className="h-[7px] w-[7px] rounded-full bg-accent-500 shadow-[0_0_0_6px_rgba(255,135,84,0.14)]" />
          {eyebrow}
        </span>
        <h1
          className="relative z-[1] my-[18px] mb-3 max-w-full text-[clamp(36px,4vw,57px)] font-extrabold leading-[0.96] tracking-[-0.055em] text-white [overflow-wrap:anywhere]"
          id={`${role}-dashboard-title`}
        >
          {title}
          <em className="inline not-italic text-[#ff9868]">{accent}</em>
        </h1>
        <p className="relative z-[1] m-0 max-w-[570px] text-sm leading-[1.6] text-white/80">
          {description}
        </p>
        {meta.length ? (
          <div className="relative z-[1] my-[22px] flex flex-wrap gap-2">
            {meta.map(({ icon: Icon, label }) => (
              <span
                className="inline-flex min-w-0 items-center gap-[7px] rounded-[5px] border border-white/20 bg-white/[0.08] px-2.5 py-2 text-[10px] text-white/90"
                key={label}
              >
                {Icon ? <Icon size={15} aria-hidden="true" /> : null}
                {label}
              </span>
            ))}
          </div>
        ) : null}
        {actions ? (
          <div className="relative z-[1] flex flex-wrap gap-[9px]">
            {actions}
          </div>
        ) : null}
      </div>
      <div className="relative min-w-0 overflow-hidden bg-[#d6e5ed] after:pointer-events-none after:absolute after:inset-0 after:bg-[linear-gradient(90deg,rgba(6,43,74,0.18),transparent_38%)] after:content-[''] max-md:min-h-[300px]">
        <img
          className="h-full w-full object-cover object-[61%_center]"
          src={image}
          alt={imageAlt}
        />
        {status ? (
          <div
            className={cn(
              "absolute inset-x-5 bottom-5 z-[2] grid grid-cols-[auto_1fr_auto] items-center gap-[11px] rounded-[7px] border border-white/20 bg-[rgba(5,38,64,0.9)] px-3.5 py-[13px] text-white shadow-[0_10px_26px_rgba(3,27,46,0.25)]",
              coordinator && "bg-[rgba(9,55,49,0.91)]",
            )}
          >
            <span
              className={cn(
                "grid h-[38px] w-[38px] place-items-center rounded-md bg-[#d9efff] text-[10px] font-extrabold text-brand-800",
                coordinator && "bg-[#dff5ee] text-[#176957]",
              )}
            >
              {status.short}
            </span>
            <span className="grid gap-[3px]">
              <strong className="text-[11px]">{status.title}</strong>
              <small className="text-[9px] text-white/65">
                {status.detail}
              </small>
            </span>
            <b className="inline-flex items-center gap-[5px] rounded-[5px] border border-[rgba(91,220,168,0.34)] bg-[rgba(26,136,100,0.35)] px-[9px] py-[7px] text-[8px] text-[#bff5df]">
              <i className="h-[5px] w-[5px] rounded-full bg-[#69dda9]" />
              {status.state}
            </b>
          </div>
        ) : null}
      </div>
    </section>
  );
}
