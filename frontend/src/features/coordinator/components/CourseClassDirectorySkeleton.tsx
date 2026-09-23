function SkeletonLine({ className }: { className: string }) {
  return <span className={`block rounded bg-slate-100 ${className}`} />;
}

export default function CourseClassDirectorySkeleton({
  rows = 3,
}: {
  rows?: number;
}) {
  return (
    <div
      className="animate-pulse divide-y divide-line motion-reduce:animate-none"
      aria-label="Loading classes"
      role="status"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="grid gap-5 py-5 first:pt-0 last:pb-0 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1.15fr)_minmax(160px,0.9fr)_minmax(112px,0.8fr)_minmax(0,1.35fr)]"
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
