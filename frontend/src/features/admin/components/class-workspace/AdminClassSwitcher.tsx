import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

/**
 * Class title with the mentor-style switcher: a popover listing the classes the Admin can see
 * (first 100, filtered locally when there are more than 10). `children` (class meta) sit on the
 * same row, right of the button.
 */
export default function AdminClassSwitcher({
  classId,
  className,
  onSelect,
  children,
}: {
  classId: number;
  className: string;
  onSelect: (classId: number) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();

  const classes = useQuery({
    queryKey: ["admin-class-workspace", "switcher"],
    queryFn: ({ signal }) =>
      classesApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    enabled: open,
    staleTime: 60_000,
  });
  const all = classes.data?.items ?? [];
  const showSearch = all.length > 10;
  const query = normalize(search.trim());
  const items = query
    ? all.filter((c) => normalize(`${c.name} ${c.courseName}`).includes(query))
    : all;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative flex min-w-0 flex-wrap items-center gap-2.5"
    >
      <h1 className="m-0 min-w-0 break-words text-2xl font-bold leading-tight tracking-tight text-ink">
        {className}
      </h1>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setOpen((value) => !value);
          setSearch("");
        }}
        aria-label={tr("hopeRep:changeClassNamed", { name: className })}
        aria-expanded={open}
        aria-controls={popoverId}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:border-brand-300 hover:text-ink"
      >
        <ChevronsUpDown className="size-4" />
      </button>
      {open ? (
        <div
          id={popoverId}
          className="absolute left-0 top-full z-50 mt-1.5 w-72 max-w-[calc(100vw-32px)] rounded-2xl border border-line bg-surface p-2 shadow-xl animate-in fade-in zoom-in-95 duration-150 sm:w-80"
        >
          <div className="px-2 py-1 text-xs font-semibold text-ink-subtle">
            {tr("hopeRep:switcherTitle", {
              count: classes.data?.totalCount ?? all.length,
            })}
          </div>
          {showSearch ? (
            <div className="px-1 pb-1.5">
              <div className="relative">
                <Search
                  className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle"
                  aria-hidden
                />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={tr("hopeRep:filterClasses")}
                  aria-label={tr("hopeRep:filterClasses")}
                  className="w-full rounded-xl border border-line bg-surface-muted py-1.5 pl-8 pr-2.5 text-xs text-ink focus:border-brand-600 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            </div>
          ) : null}
          <div className="max-h-56 space-y-1 overflow-y-auto p-0.5">
            {classes.isPending ? <SkeletonState /> : null}
            {classes.isError ? (
              <ErrorState
                error={normalizeApiError(classes.error)}
                onRetry={() => void classes.refetch()}
              />
            ) : null}
            {classes.isSuccess && items.length === 0 ? (
              <p className="p-2 text-xs text-ink-muted">
                {tr("hopeRep:noMatchingClasses")}
              </p>
            ) : null}
            {items.map((c) => {
              const selected = c.id === classId;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => {
                    setOpen(false);
                    onSelect(c.id);
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-left text-sm transition-colors",
                    selected
                      ? "border-brand-200 bg-brand-50 font-semibold text-ink"
                      : "border-transparent text-ink-muted hover:bg-surface-hover hover:text-ink",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        c.status === "InProgress"
                          ? "bg-emerald-500"
                          : "bg-amber-500",
                      )}
                    />
                    <span className="min-w-0 truncate">
                      <span className="block truncate font-semibold leading-tight text-ink">
                        {c.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs leading-tight text-ink-muted">
                        {c.courseName}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-md border border-line bg-surface-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-ink-muted">
                      {c.activeEnrollmentsCount}
                    </span>
                    {selected ? (
                      <Check className="size-3.5 text-brand-700" aria-hidden />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {children}
    </div>
  );
}
