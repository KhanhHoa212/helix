import { useTranslation } from "@/shared/i18n";
function Pulse({ className }: { className: string }) {
  return (
    <span
      className={`block animate-pulse rounded-md bg-slate-200/70 motion-reduce:animate-none ${className}`}
    />
  );
}

export function ClassDetailSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      className="grid gap-6"
      aria-label={t("academic:classLoading.workspace")}
      role="status"
    >
      <div className="grid gap-3 py-3">
        <Pulse className="h-4 w-72 max-w-full" />
        <Pulse className="h-10 w-96 max-w-[85%]" />
        <Pulse className="h-5 w-64 max-w-[70%]" />
        <Pulse className="mt-2 h-9 w-[34rem] max-w-full" />
      </div>
      <Pulse className="h-12 w-full" />
      <div className="rounded-md border border-line bg-white p-5">
        <Pulse className="h-6 w-48" />
        <Pulse className="mt-3 h-4 w-96 max-w-full" />
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Pulse className="h-14 w-full" />
          <Pulse className="h-14 w-full" />
          <Pulse className="h-14 w-full" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <Pulse className="h-72 w-full" />
        <Pulse className="h-72 w-full" />
      </div>
    </div>
  );
}

export function ClassDirectorySkeleton({ rows = 6 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div
      className="divide-y divide-line border-y border-line"
      aria-label={t("academic:classLoading.directory")}
      role="status"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="grid min-h-[76px] grid-cols-[1.2fr_0.8fr_0.7fr_1.15fr_0.45fr] items-center gap-5 px-4 max-md:grid-cols-1 max-md:gap-3 max-md:py-4"
          key={index}
        >
          <Pulse className="h-10 w-48 max-w-full" />
          <Pulse className="h-8 w-36 max-w-full" />
          <Pulse className="h-7 w-28 max-w-full" />
          <Pulse className="h-10 w-52 max-w-full" />
          <Pulse className="h-6 w-20" />
        </div>
      ))}
    </div>
  );
}

export function ClassSessionListSkeleton({ rows = 5 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div
      className="divide-y divide-line"
      aria-label={t("academic:classLoading.sessions")}
      role="status"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="grid min-h-[72px] grid-cols-[1fr_0.75fr_0.8fr_auto] items-center gap-4 py-4 max-md:grid-cols-1"
          key={index}
        >
          <Pulse className="h-10 w-52 max-w-full" />
          <Pulse className="h-6 w-24" />
          <Pulse className="h-8 w-36 max-w-full" />
          <Pulse className="h-9 w-11" />
        </div>
      ))}
    </div>
  );
}
