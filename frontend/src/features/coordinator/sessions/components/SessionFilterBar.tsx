import { Filter, LayoutGrid, LayoutList, RefreshCw, RotateCcw } from 'lucide-react'
import type { SessionOption } from '@/features/coordinator/sessions/types'

interface SessionFilterBarProps {
  classFilter: string
  onClassFilterChange: (value: string) => void
  statusFilter: string
  onStatusFilterChange: (value: string) => void
  classOptions: SessionOption[]
  isOptionsLoading: boolean
  onResetFilters: () => void
  onRefresh: () => void
  isRefreshing: boolean
  totalCount: number
  isFiltered: boolean
  viewMode: 'table' | 'cards'
  onViewModeChange: (mode: 'table' | 'cards') => void
}

export function SessionFilterBar({
  classFilter,
  onClassFilterChange,
  statusFilter,
  onStatusFilterChange,
  classOptions,
  isOptionsLoading,
  onResetFilters,
  onRefresh,
  isRefreshing,
  totalCount,
  isFiltered,
  viewMode,
  onViewModeChange,
}: SessionFilterBarProps) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      {/* Left: Filter dropdowns */}
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 shrink-0">
          <Filter className="h-3.5 w-3.5 text-orange-500" />
          <span>Lọc:</span>
        </div>

        {/* Class Filter */}
        <select
          id="filter-by-class"
          value={classFilter}
          aria-label="Lọc theo lớp học"
          onChange={(e) => onClassFilterChange(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 max-w-[200px]"
        >
          <option value="">Tất cả lớp học ({classOptions.length})</option>
          {isOptionsLoading && <option disabled>Đang tải…</option>}
          {classOptions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        {/* Status Filter */}
        <select
          id="filter-by-status"
          value={statusFilter}
          aria-label="Lọc theo trạng thái"
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="Upcoming">Sắp diễn ra</option>
          <option value="Done">Đã hoàn thành</option>
          <option value="Cancelled">Đã hủy</option>
        </select>

        {/* Reset Filter Button */}
        {isFiltered && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-orange-300 bg-orange-50/60 px-2 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100/80 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Đặt lại</span>
          </button>
        )}
      </div>

      {/* Right: View Toggle (Table / Cards) & Refresh */}
      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 border-t border-slate-100 pt-2 sm:border-0 sm:pt-0">
        <span className="text-xs text-slate-400 sm:hidden">
          {totalCount} buổi học
        </span>

        {/* View Toggle */}
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
          <button
            type="button"
            onClick={() => onViewModeChange('table')}
            title="Xem dạng Bảng (Khuyên dùng cho quản lý)"
            aria-pressed={viewMode === 'table'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-all ${
              viewMode === 'table'
                ? 'bg-white text-orange-700 shadow-sm border border-orange-200/60'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dạng bảng</span>
          </button>

          <button
            type="button"
            onClick={() => onViewModeChange('cards')}
            title="Xem dạng Thẻ"
            aria-pressed={viewMode === 'cards'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-all ${
              viewMode === 'cards'
                ? 'bg-white text-orange-700 shadow-sm border border-orange-200/60'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dạng thẻ</span>
          </button>
        </div>

        {/* Refresh Button */}
        <button
          type="button"
          onClick={onRefresh}
          title="Tải lại danh sách"
          aria-label="Tải lại danh sách buổi học"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-orange-600' : ''}`} />
          <span className="hidden md:inline">Làm mới</span>
        </button>
      </div>
    </div>
  )
}
