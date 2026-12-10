import type { ComponentType, ReactNode, SVGProps } from "react";
import { cn } from "@/shared/utils/cn";

type HeroIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

interface RoleDashboardHeroProps {
  layout?: "default" | "community";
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
  layout = "default",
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
  const community = layout === "community";
  return (
    <section
      className={cn(
        "dashboard-hero-surface grid min-w-0 overflow-hidden rounded-3xl border border-line",
        community
          ? "lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
          : "lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]",
      )}
      aria-labelledby={`${role}-dashboard-title`}
    >
      <div
        className={cn(
          "relative grid min-w-0 content-center p-6 sm:p-8 lg:p-10",
          community ? "gap-4 bg-brand-900 lg:min-h-[352px]" : "gap-5",
        )}
      >
        <span
          className={cn(
            "text-xs font-semibold",
            community
              ? "inline-flex items-center gap-2.5 text-brand-100"
              : "text-brand-700",
          )}
        >
          {community && (
            <span className="h-px w-6 bg-brand-300" aria-hidden="true" />
          )}
          {eyebrow}
        </span>
        <h1
          className={cn(
            "m-0 font-semibold text-ink [overflow-wrap:anywhere]",
            community
              ? "grid min-w-0 gap-2"
              : "max-w-xl text-3xl leading-tight tracking-tight sm:text-4xl",
          )}
          id={`${role}-dashboard-title`}
        >
          {community ? (
            <>
              <span className="text-lg font-medium leading-7 text-white/80">
                {title}
              </span>
              <em className="min-w-0 text-balance text-3xl font-semibold not-italic leading-tight tracking-tight text-white sm:text-4xl">
                {accent}
              </em>
            </>
          ) : (
            <>
              {title}
              <em className="not-italic text-brand-500">{accent}</em>
            </>
          )}
        </h1>
        <p
          className={cn(
            "m-0 max-w-xl text-sm leading-6",
            community ? "text-white/80" : "text-ink-muted",
          )}
        >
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
          <div
            className={cn(
              "gap-2 pt-1",
              community
                ? "flex flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
                : "flex flex-wrap",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          "relative min-w-0 overflow-hidden bg-brand-50",
          community
            ? "order-first aspect-[16/9] sm:aspect-[3/1] lg:order-none lg:aspect-auto lg:min-h-[352px]"
            : "min-h-[240px] lg:min-h-[320px]",
        )}
      >
        <img
          className={cn(
            "h-full w-full object-cover",
            community ? "absolute inset-0 object-top" : "object-center",
          )}
          src={image}
          alt={imageAlt}
          decoding="async"
          fetchPriority={community ? "high" : undefined}
        />
        {community ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-28 bg-gradient-to-r from-brand-900 via-brand-900/55 to-transparent lg:block"
          />
        ) : null}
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
