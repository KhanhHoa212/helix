interface StudentLoadingSkeletonProps {
  count?: number
  type?: 'card' | 'session' | 'assignment' | 'kpi'
}

export function StudentLoadingSkeleton({ count = 3, type = 'card' }: StudentLoadingSkeletonProps) {
  const items = Array.from({ length: count }, (_, i) => i)

  if (type === 'kpi') {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 animate-pulse">
        {items.map((i) => (
          <div key={i} className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 space-y-2">
            <div className="flex justify-between items-center">
              <div className="h-3 w-16 bg-slate-200 rounded-md" />
              <div className="w-8 h-8 bg-slate-200 rounded-xl" />
            </div>
            <div className="h-7 w-20 bg-slate-300 rounded-md" />
            <div className="h-3 w-28 bg-slate-200 rounded-md" />
          </div>
        ))}
      </div>
    )
  }

  if (type === 'session') {
    return (
      <div className="space-y-4 animate-pulse">
        {items.map((i) => (
          <div key={i} className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 space-y-3">
            <div className="flex justify-between items-center">
              <div className="h-4 w-40 bg-slate-200 rounded-md" />
              <div className="h-6 w-20 bg-slate-200 rounded-full" />
            </div>
            <div className="h-5 w-3/4 bg-slate-300 rounded-md" />
            <div className="h-10 w-full bg-slate-100 rounded-2xl" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
      {items.map((i) => (
        <div key={i} className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden space-y-3 p-5">
          <div className="h-28 bg-slate-200 rounded-2xl w-full" />
          <div className="h-5 w-3/4 bg-slate-300 rounded-md" />
          <div className="h-3 w-1/2 bg-slate-200 rounded-md" />
          <div className="h-10 w-full bg-slate-100 rounded-2xl" />
        </div>
      ))}
    </div>
  )
}
