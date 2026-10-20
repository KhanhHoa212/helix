import type { ComponentType, ReactNode, SVGProps } from "react";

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
  return (
    <section
      className="dashboard-hero-surface grid min-w-0 overflow-hidden rounded-3xl border border-line lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]"
      aria-labelledby={`${role}-dashboard-title`}
    >
      <div className="grid min-w-0 content-center gap-5 p-6 sm:p-8 lg:p-10">
        <span className="text-xs font-semibold text-brand-700">{eyebrow}</span>
        <h1
          className="m-0 max-w-xl text-3xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] sm:text-4xl"
          id={`${role}-dashboard-title`}
        >
          {title}
          <em className="not-italic text-brand-500">{accent}</em>
        </h1>
        <p className="m-0 max-w-xl text-sm leading-6 text-ink-muted">
          {description}
        </p>
        {meta.length ? (
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted">
            {meta.map(({ icon: Icon, label }) => (
              <span
                className="inline-flex min-w-0 items-center gap-2"
                key={label}
              >
                {Icon ? (
                  <Icon
                    size={16}
                    className="shrink-0 text-brand-700"
                    aria-hidden="true"
                  />
                ) : null}
                {label}
              </span>
            ))}
          </div>
        ) : null}
        {actions ? (
          <div className="flex flex-wrap gap-2 pt-1">{actions}</div>
        ) : null}
      </div>
      <div className="relative min-h-[240px] min-w-0 overflow-hidden bg-brand-50 lg:min-h-[320px]">
        <img
          className="h-full w-full object-cover object-center"
          src={image}
          alt={imageAlt}
        />
        {status ? (
          <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl border border-white bg-white p-4 sm:inset-x-5 sm:bottom-5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-xs font-semibold text-brand-700">
              {status.short}
            </span>
            <span className="grid min-w-0 gap-1">
              <strong className="break-words text-sm font-semibold text-ink">
                {status.title}
              </strong>
              <span className="text-xs text-ink-muted">{status.detail}</span>
            </span>
            <span className="ml-auto shrink-0 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
              {status.state}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
