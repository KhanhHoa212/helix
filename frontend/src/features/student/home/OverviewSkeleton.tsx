import { tile } from "@/features/student/home/HomeTiles";
import { cn } from "@/shared/utils/cn";

const bar = "rounded-full bg-[var(--blue-50)] motion-safe:animate-pulse";

function Placeholder({ className, lines = 3 }: { className: string; lines?: number }) {
  return (
    <div className={cn(tile, "flex flex-col gap-3 p-5", className)} aria-hidden="true">
      <span className={cn(bar, "h-4 w-1/3")} />
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className={cn(bar, "h-3", i % 2 ? "w-2/3" : "w-5/6")} />
      ))}
    </div>
  );
}

/**
 * Same grid and tile sizes as the loaded overview, so the page appears at once and nothing moves when the data
 * arrives. The greeting needs only the account name and the date, so it is real text from the first frame.
 */
export function OverviewSkeleton({
  eyebrow,
  greeting,
  name,
  label,
}: {
  eyebrow: string;
  greeting: string;
  name: string;
  label: string;
}) {
  const at = name ? greeting.indexOf(name) : -1;
  return (
    <div
      className="mx-auto grid w-full max-w-[1760px] grid-flow-row-dense grid-cols-2 gap-3 pb-40 sm:gap-4 md:grid-cols-6 xl:grid-cols-12"
      aria-busy="true"
    >
      <span className="sr-only" role="status">
        {label}
      </span>
      <section className={cn(tile, "col-span-2 flex min-h-[236px] flex-col p-5 sm:p-6 md:col-span-6 xl:col-span-6")}>
        <p className="m-0 text-xs font-medium text-ink-muted">{eyebrow}</p>
        <h1 className="m-0 mt-1 text-[clamp(1.6rem,2.3vw,2.2rem)] font-extrabold leading-[1.12] tracking-tight text-[var(--blue-950)]">
          {at >= 0 ? (
            <>
              {greeting.slice(0, at)}
              <span className="text-brand-600">{name}</span>
              {greeting.slice(at + name.length)}
            </>
          ) : (
            greeting
          )}
        </h1>
        <span className={cn(bar, "mt-3 h-3 w-1/2")} aria-hidden="true" />
        <span className={cn(bar, "mt-4 h-9 w-2/3")} aria-hidden="true" />
        <span className={cn(bar, "mt-auto h-10 w-full")} aria-hidden="true" />
      </section>
      <Placeholder className="col-span-2 min-h-[236px] md:col-span-3 xl:col-span-3" lines={4} />
      <div className="col-span-2 grid gap-3 sm:gap-4 md:col-span-3 xl:col-span-3">
        <Placeholder className="min-h-[110px]" lines={1} />
        <Placeholder className="min-h-[110px]" lines={1} />
      </div>
      <Placeholder className="col-span-2 min-h-[231px] md:col-span-6 xl:col-span-12" lines={4} />
      <Placeholder className="col-span-2 min-h-[233px] md:col-span-3 xl:col-span-4" lines={4} />
      <Placeholder className="col-span-2 min-h-[233px] md:col-span-3 xl:col-span-4" lines={4} />
      <Placeholder className="col-span-2 min-h-[233px] md:col-span-3 xl:col-span-4" lines={3} />
    </div>
  );
}
