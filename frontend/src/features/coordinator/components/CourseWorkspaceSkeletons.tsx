function SkeletonLine({ className }: { className: string }) {
  return <span className={`block rounded bg-slate-100 ${className}`} />;
}

export function CourseDirectorySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="animate-pulse overflow-hidden border-y border-line bg-white motion-reduce:animate-none"
      aria-label="Loading courses"
      role="status"
    >
      <div className="hidden h-11 grid-cols-[1.25fr_1fr_1fr_1.1fr_90px_44px] items-center gap-6 border-b border-line bg-[#eef8f7] px-4 md:grid">
        {Array.from({ length: 6 }, (_, index) => (
          <SkeletonLine className="h-2.5 w-16 bg-brand-100" key={index} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="grid gap-4 border-b border-line px-4 py-4 last:border-b-0 md:grid-cols-[1.25fr_1fr_1fr_1.1fr_90px_44px] md:items-center md:gap-6"
          key={index}
        >
          <div className="grid gap-2">
            <SkeletonLine className="h-4 w-40" />
            <SkeletonLine className="h-3 w-28" />
          </div>
          <SkeletonLine className="h-3 w-32" />
          <div className="grid gap-2">
            <SkeletonLine className="h-4 w-20" />
            <SkeletonLine className="h-3 w-36" />
          </div>
          <div className="grid gap-2">
            <SkeletonLine className="h-4 w-28" />
            <SkeletonLine className="h-3 w-36" />
          </div>
          <SkeletonLine className="h-6 w-16 rounded-full" />
          <SkeletonLine className="h-9 w-9 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function ClassDirectorySkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      className="animate-pulse divide-y divide-line motion-reduce:animate-none"
      aria-label="Loading classes"
      role="status"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="grid gap-5 py-5 first:pt-0 last:pb-0 lg:grid-cols-[minmax(180px,1.15fr)_minmax(150px,0.9fr)_minmax(130px,0.8fr)_minmax(220px,1.35fr)]"
          key={index}
        >
          <div className="grid gap-2">
            <SkeletonLine className="h-5 w-36" />
            <SkeletonLine className="h-3 w-28" />
          </div>
          <div className="flex items-center gap-2.5">
            <SkeletonLine className="h-8 w-8 rounded-full" />
            <SkeletonLine className="h-4 w-28" />
          </div>
          <div className="grid gap-2">
            <SkeletonLine className="h-3 w-24" />
            <SkeletonLine className="h-1.5 w-28 rounded-full" />
          </div>
          <div className="grid gap-2">
            <SkeletonLine className="h-4 w-44" />
            <SkeletonLine className="h-4 w-36" />
          </div>
        </div>
      ))}
    </div>
  );
}
