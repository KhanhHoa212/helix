import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  CalendarPlus,
  CalendarX,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui'
import { coordinatorSessionApi } from '@/features/coordinator/sessions/api/sessionApi'
import {
  SessionCancelDialog,
  SessionCard,
  SessionFilterBar,
  SessionFormPanel,
  SessionStatsRibbon,
  SessionTableView,
  type SessionFormValues,
} from '@/features/coordinator/sessions/components'
import type { SessionDto, SessionStatus } from '@/features/coordinator/sessions/types'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'

const PAGE_SIZE = 10

export default function SessionManagementPage() {
  const queryClient = useQueryClient()

  // State management for pagination, filters, and view mode
  const [page, setPage] = useState(1)
  const [classFilter, setClassFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches
      ? 'cards'
      : 'table',
  )

  // State management for drop-down panel, highlight & cancel modal
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingSession, setEditingSession] = useState<SessionDto | null>(null)
  const [cancellingSession, setCancellingSession] = useState<SessionDto | null>(null)
  const [highlightedId, setHighlightedId] = useState<number | null>(null)

  // Server-side query parameters
  const listParams = {
    pageNumber: page,
    pageSize: PAGE_SIZE,
    classId: classFilter ? Number(classFilter) : undefined,
    status: statusFilter === '' ? undefined : (Number(statusFilter) as SessionStatus),
  }

  // TanStack Query: Sessions List
  const sessions = useQuery({
    queryKey: ['coordinator-sessions', listParams],
    queryFn: () => coordinatorSessionApi.list(listParams),
  })

  // TanStack Query: Options (Classes & Mentors)
  const options = useQuery({
    queryKey: ['session-options'],
    queryFn: coordinatorSessionApi.options,
    staleTime: 60_000,
  })

  // Drop-down Panel handlers
  const openCreateForm = () => {
    if (isFormOpen && !editingSession) {
      setIsFormOpen(false)
      return
    }
    setEditingSession(null)
    setIsFormOpen(true)
    setTimeout(() => {
      document.getElementById('session-form-dropdown-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 100)
  }

  const openEditForm = (session: SessionDto) => {
    setEditingSession(session)
    setIsFormOpen(true)
    setTimeout(() => {
      document.getElementById('session-form-dropdown-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 100)
  }

  const closeForm = () => {
    setIsFormOpen(false)
    setEditingSession(null)
  }

  // Mutation finish callback with auto-scroll and highlight
  const finishMutation = (message: string, createdOrUpdatedId?: number, resetPage = false) => {
    toast.success(message)
    closeForm()
    if (resetPage) setPage(1)
    void queryClient.invalidateQueries({ queryKey: ['coordinator-sessions'] })

    if (createdOrUpdatedId) {
      setHighlightedId(createdOrUpdatedId)
      setTimeout(() => {
        const element =
          document.getElementById(`session-row-${createdOrUpdatedId}`) ||
          document.getElementById(`session-card-${createdOrUpdatedId}`) ||
          document.getElementById('sessions-data-region')
        element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 300)

      setTimeout(() => setHighlightedId(null), 6000)
    }
  }

  // Mutations
  const create = useMutation({
    mutationFn: coordinatorSessionApi.create,
    onSuccess: (created) => finishMutation('Đã tạo buổi học mới thành công!', created.id, true),
    onError: (error) =>
      toast.error(
        getApiErrorMessage(error, 'Không thể tạo buổi học. Hãy kiểm tra lại lịch lớp và lịch Mentor.')
      ),
  })

  const update = useMutation({
    mutationFn: (input: SessionFormValues) => coordinatorSessionApi.update(editingSession!, input),
    onSuccess: (updated) => finishMutation('Đã cập nhật lịch học thành công!', updated.id),
    onError: (error) =>
      toast.error(
        getApiErrorMessage(error, 'Không thể cập nhật lịch học. Có thể buổi học vừa được cập nhật bởi người khác.')
      ),
  })

  const cancel = useMutation({
    mutationFn: coordinatorSessionApi.cancel,
    onSuccess: () => {
      toast.success('Đã hủy buổi học thành công.')
      setCancellingSession(null)
      void queryClient.invalidateQueries({ queryKey: ['coordinator-sessions'] })
    },
    onError: (error) => toast.error(getApiErrorMessage(error, 'Không thể hủy buổi học.')),
  })

  const handleFormSubmit = (data: SessionFormValues) => {
    if (editingSession) {
      update.mutate(data)
    } else {
      create.mutate(data)
    }
  }

  const handleResetFilters = () => {
    setClassFilter('')
    setStatusFilter('')
    setPage(1)
  }

  const isFiltered = classFilter !== '' || statusFilter !== ''
  const result = sessions.data
  const sessionList = result?.items ?? []
  const totalCount = result?.totalCount ?? 0
  const totalPages = result ? Math.max(result.totalPages, 1) : 1
  const isSubmittingForm = create.isPending || update.isPending

  useEffect(() => {
    if (!sessions.isFetching && page > totalPages) {
      setPage(totalPages)
    }
  }, [page, sessions.isFetching, totalPages])

  return (
    <div className="mx-auto w-full max-w-7xl space-y-3.5 pb-12">
      {/* 1. Executive Top Header (Compact & FPT Orange accents) */}
      <header className="flex flex-col gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200/80 px-2.5 py-0.5 text-[11px] font-bold text-orange-700">
              <ShieldCheck className="h-3.5 w-3.5 text-orange-600" />
              <span>FPT Coordinator · Điều phối lịch giảng dạy</span>
            </span>
            {totalCount > 0 && (
              <span className="text-xs font-bold text-slate-500">
                ({totalCount} buổi)
              </span>
            )}
          </div>

          <h1 className="text-lg font-black tracking-tight text-slate-900 sm:text-xl">
            Quản lý buổi học
          </h1>
          <p className="text-[11px] text-slate-500 max-w-xl">
            Sắp xếp lịch học, phân công Mentor độc lập theo từng lớp và theo dõi phòng học trực tuyến.
          </p>
        </div>

        {/* Primary Action Button (Toggles drop-down panel) */}
        <button
          type="button"
          onClick={openCreateForm}
          aria-expanded={isFormOpen}
          aria-controls="session-form-dropdown-panel"
          className="inline-flex items-center justify-center font-bold rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-xs px-3.5 py-2 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white shadow-sm active:translate-y-px shrink-0 w-full sm:w-auto"
        >
          {isFormOpen && !editingSession ? (
            <>
              <X className="h-3.5 w-3.5" />
              <span>Đóng biểu mẫu</span>
            </>
          ) : (
            <>
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>Xếp buổi học mới</span>
            </>
          )}
        </button>
      </header>

      {/* 2. Compact Stats Ribbon */}
      <SessionStatsRibbon
        sessions={sessionList}
        totalCount={totalCount}
        isLoading={sessions.isLoading}
      />

      {/* 3. Khung xếp buổi học nhỏ gọn, đẹp — ĐẶT NGAY TRÊN THANH LỌC */}
      <SessionFormPanel
        isOpen={isFormOpen}
        onClose={closeForm}
        editingSession={editingSession}
        classOptions={options.data?.classes ?? []}
        mentorOptions={options.data?.mentors ?? []}
        isOptionsLoading={options.isLoading}
        isOptionsError={options.isError}
        onOptionsRetry={() => void options.refetch()}
        onSubmit={handleFormSubmit}
        isSubmitting={isSubmittingForm}
      />

      {/* 4. Thanh lọc (ngay bên dưới khung xếp lịch) */}
      <SessionFilterBar
        classFilter={classFilter}
        onClassFilterChange={(val) => {
          setClassFilter(val)
          setPage(1)
        }}
        statusFilter={statusFilter}
        onStatusFilterChange={(val) => {
          setStatusFilter(val)
          setPage(1)
        }}
        classOptions={options.data?.classes ?? []}
        isOptionsLoading={options.isLoading}
        onResetFilters={handleResetFilters}
        onRefresh={() => void sessions.refetch()}
        isRefreshing={sessions.isFetching}
        totalCount={totalCount}
        isFiltered={isFiltered}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {/* 5. Main Data Region (Lớp học) */}
      <section id="sessions-data-region" aria-label="Danh sách buổi học" className="space-y-3">
        {/* Loading State: Skeleton */}
        {sessions.isLoading && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0 animate-pulse">
                <div className="h-3.5 bg-slate-200 rounded w-1/4" />
                <div className="h-3.5 bg-slate-100 rounded w-1/6" />
                <div className="h-3.5 bg-slate-100 rounded w-1/5" />
                <div className="h-5 bg-slate-100 rounded-full w-20" />
                <div className="h-6 bg-slate-200 rounded-lg w-20" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {sessions.isError && (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50/70 p-6 text-center"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-100 text-red-600">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h2 className="mt-2.5 text-xs font-black text-red-950 sm:text-sm">
              Không tải được danh sách buổi học
            </h2>
            <p className="mt-0.5 text-[11px] text-red-700 max-w-md">
              Có lỗi xảy ra khi kết nối máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2.5 bg-white text-xs h-7"
              onClick={() => void sessions.refetch()}
            >
              Thử tải lại
            </Button>
          </div>
        )}

        {/* Empty State: Filtered Empty */}
        {!sessions.isLoading && !sessions.isError && sessionList.length === 0 && isFiltered && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
              <CalendarX className="h-5 w-5" />
            </div>
            <h2 className="mt-2.5 text-xs font-bold text-slate-800 sm:text-sm">
              Không tìm thấy buổi học nào phù hợp
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 max-w-sm">
              Không có buổi học nào đáp ứng tiêu chí lọc. Bạn có thể xóa bộ lọc để xem toàn bộ.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2.5 inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700 hover:bg-orange-100 transition-colors"
            >
              Xóa bộ lọc
            </button>
          </div>
        )}

        {/* Empty State: Initial Zero Sessions */}
        {!sessions.isLoading && !sessions.isError && sessionList.length === 0 && !isFiltered && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-orange-200 bg-orange-50/20 p-6 text-center sm:p-10">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="mt-2.5 text-sm font-black text-slate-900">
              Chưa có buổi học nào trong chương trình
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 max-w-sm">
              Bắt đầu tạo buổi học đầu tiên cho các lớp học bạn đang điều phối.
            </p>
            <button
              type="button"
              onClick={openCreateForm}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:from-orange-600 hover:to-amber-700 transition-all"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>Xếp buổi học mới ngay</span>
            </button>
          </div>
        )}

        {/* Success View: Table View (Default) or Compact Grid View */}
        {!sessions.isLoading && !sessions.isError && sessionList.length > 0 && (
          <>
            {viewMode === 'table' ? (
              <SessionTableView
                sessions={sessionList}
                onEdit={openEditForm}
                onCancel={(s) => setCancellingSession(s)}
                cancellingId={cancel.isPending ? cancellingSession?.id : null}
                highlightedId={highlightedId}
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sessionList.map((session) => (
                  <SessionCard
                    key={session.id}
                    session={session}
                    onEdit={openEditForm}
                    onCancel={(s) => setCancellingSession(s)}
                    isCancelling={cancel.isPending && cancellingSession?.id === session.id}
                    isHighlighted={highlightedId === session.id}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* 5. Server-Side Pagination Bar */}
        {!sessions.isLoading && !sessions.isError && totalCount > 0 && (
          <nav
            aria-label="Phân trang danh sách buổi học"
            className="flex flex-col gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-4"
          >
            <p className="text-center text-[11px] text-slate-500 sm:text-left">
              Trang <strong className="font-bold text-slate-800">{result?.pageNumber}</strong> /{' '}
              <strong className="font-bold text-slate-800">{totalPages}</strong> · Tổng{' '}
              <strong className="font-bold text-orange-600">{totalCount}</strong> buổi học
            </p>

            <div className="flex items-center justify-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs h-7 px-2"
                disabled={!result?.hasPreviousPage || sessions.isFetching}
                onClick={() => setPage((curr) => Math.max(1, curr - 1))}
                leadingIcon={<ChevronLeft className="h-3 w-3" />}
              >
                Trang trước
              </Button>

              <span className="hidden px-2 text-xs font-bold text-slate-600 sm:inline-block">
                {result?.pageNumber} / {totalPages}
              </span>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs h-7 px-2"
                disabled={!result?.hasNextPage || sessions.isFetching}
                onClick={() => setPage((curr) => curr + 1)}
                trailingIcon={<ChevronRight className="h-3 w-3" />}
              >
                Trang sau
              </Button>
            </div>
          </nav>
        )}
      </section>

      {/* 6. Cancel Confirmation Dialog */}
      <SessionCancelDialog
        isOpen={Boolean(cancellingSession)}
        session={cancellingSession}
        onClose={() => setCancellingSession(null)}
        onConfirm={() => {
          if (cancellingSession) {
            cancel.mutate(cancellingSession)
          }
        }}
        isPending={cancel.isPending}
      />
    </div>
  )
}
