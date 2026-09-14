import { useState } from 'react'
import dayjs from 'dayjs'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  RotateCcw,
  ScrollText,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui'
import { cn } from '@/shared/utils'
import { formatDateTime, fromNow } from '@/shared/utils/date'
import { getAdminApiErrorMessage } from '../../hooks/useUsers'
import { useAuditLogs } from '../../hooks/useAuditLogs'
import { AUDIT_ACTIONS, type AuditAction, type AuditLogDto } from '../../types'
import { FilterDropdown, type FilterDropdownOption } from '../../components/FilterDropdown'
import { getPageNumbers } from '../../utils/pagination'
import {
  formatAuditAction,
  formatAuditDetails,
  formatAuditEntity,
  formatAuditIp,
} from '../../utils/auditDisplay'

const ACTION_DOT: Record<AuditAction, string> = {
  'User.Created': 'bg-emerald-500',
  'User.Updated': 'bg-sky-500',
  'User.RoleChanged': 'bg-purple-500',
  'User.StatusChanged': 'bg-amber-500',
}

export type AuditDatePreset = 'all' | 'today' | '7days' | 'month'

const ACTION_FILTER_OPTIONS: FilterDropdownOption<AuditAction | 'All'>[] = [
  { value: 'All', label: 'All actions', dotColor: 'bg-slate-400' },
  ...AUDIT_ACTIONS.map((action) => ({
    value: action as AuditAction | 'All',
    label: formatAuditAction(action),
    dotColor: ACTION_DOT[action],
  })),
]

function ActionBadge({ action }: { action: string }) {
  const dot = (ACTION_DOT as Record<string, string>)[action] ?? 'bg-slate-400'
  return (
    <span
      title={action}
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap"
    >
      <span className={cn('w-1.5 h-1.5 rounded-full', dot)} aria-hidden="true" />
      {formatAuditAction(action)}
    </span>
  )
}

function ActorCell({ log }: { log: AuditLogDto }) {
  if (!log.actorUserId) {
    return <span className="text-xs text-slate-400 italic">System</span>
  }
  return (
    <div className="min-w-0">
      <p className="font-bold text-slate-900 text-[13px] truncate">
        {log.actorName ?? `User #${log.actorUserId}`}
      </p>
      <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
        {log.actorEmail ?? `ID: #${log.actorUserId}`}
      </p>
    </div>
  )
}

function TargetCell({ log }: { log: AuditLogDto }) {
  return (
    <div className="min-w-0">
      <p className="font-bold text-slate-900 text-[13px] truncate">
        {log.entityName ?? '—'}
      </p>
      <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
        {log.entityEmail ?? formatAuditEntity(log.entityType, log.entityId)}
      </p>
    </div>
  )
}

const PAGE_SIZE_OPTIONS = [15, 20, 50, 100] as const

export function AuditLogPage() {
  const [actionFilter, setActionFilter] = useState<AuditAction | 'All'>('All')
  const [datePreset, setDatePreset] = useState<AuditDatePreset>('all')
  const [actorInput, setActorInput] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState<number>(15)

  const handleActionChange = (value: AuditAction | 'All') => {
    setActionFilter(value)
    setPageNumber(1)
  }

  const handleSelectDatePreset = (preset: AuditDatePreset) => {
    setDatePreset(preset)
    setPageNumber(1)
  }

  // Actor filter applies on Enter/blur-validated numeric id; invalid input is ignored, never sent.
  const parsedActorId = (() => {
    const trimmed = actorInput.trim()
    if (!trimmed) return undefined
    const id = Number(trimmed)
    return Number.isInteger(id) && id > 0 ? id : undefined
  })()
  const isActorInputInvalid = actorInput.trim() !== '' && parsedActorId === undefined

  // UTC ISO boundaries for query accuracy (BR-43: timestamps stored UTC).
  const { fromIso, toIso } = (() => {
    if (datePreset === 'today') {
      return {
        fromIso: dayjs().startOf('day').toISOString(),
        toIso: dayjs().endOf('day').toISOString(),
      }
    }
    if (datePreset === '7days') {
      return {
        fromIso: dayjs().subtract(7, 'day').startOf('day').toISOString(),
        toIso: dayjs().endOf('day').toISOString(),
      }
    }
    if (datePreset === 'month') {
      return {
        fromIso: dayjs().startOf('month').startOf('day').toISOString(),
        toIso: dayjs().endOf('day').toISOString(),
      }
    }
    return { fromIso: undefined, toIso: undefined }
  })()

  const { data, isLoading, isFetching, isError, error, refetch } = useAuditLogs({
    action: actionFilter === 'All' ? undefined : actionFilter,
    actorUserId: parsedActorId,
    from: fromIso,
    to: toIso,
    pageNumber,
    pageSize: pageSize,
  })

  const logs: AuditLogDto[] = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = data?.totalPages ?? 0
  const fromRecord = totalCount > 0 ? (pageNumber - 1) * pageSize + 1 : 0
  const toRecord = totalCount > 0 ? Math.min(pageNumber * pageSize, totalCount) : 0

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-4 h-[2.5px] bg-[#f97316] rounded-full inline-block" />
              <span className="text-xs sm:text-sm font-black tracking-wider text-[#0284c7] uppercase">
                AD-03 · ADMIN
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0a365c] tracking-tight">
              Audit Logs
            </h1>
            <p className="text-sm sm:text-base text-slate-600 font-medium max-w-2xl">
              History of admin actions: who did what, to which account, and when.
              Read-only data, cannot be edited or deleted.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setActionFilter('All')
                setDatePreset('all')
                setActorInput('')
                setPageNumber(1)
                refetch()
              }}
              disabled={isFetching}
              className="bg-white hover:bg-slate-50 text-[#0284c7] border-[#0284c7]/40 font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-xs flex items-center gap-2"
            >
              <RotateCcw className={cn('w-4 h-4 text-[#0284c7]', isFetching && 'animate-spin')} />
              Refresh
            </Button>
          </div>
        </div>

        <div className="flex items-center w-full mt-4 sm:mt-5">
          <div className="w-14 sm:w-16 h-[2.5px] bg-[#0a4d7c] rounded-l-full shrink-0" />
          <div className="flex-1 h-[1.5px] bg-sky-200/80 rounded-r-full" />
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center flex-wrap gap-2.5 sm:gap-3">
            <FilterDropdown
              id="audit-filter-action"
              label="Action"
              value={actionFilter}
              options={ACTION_FILTER_OPTIONS}
              onChange={handleActionChange}
              leadingIcon={<ScrollText className="w-4 h-4 text-slate-400" />}
              menuWidth="min-w-[190px]"
            />

            {/* Created Date Filter */}
            <div className="flex items-center gap-1.5 sm:gap-2 sm:pl-2.5 sm:border-l sm:border-slate-200 overflow-x-auto pb-0.5 sm:pb-0">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Date:
              </span>
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl text-xs font-semibold text-slate-600 shrink-0">
                {(['all', 'today', '7days', 'month'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectDatePreset(preset)}
                    className={cn(
                      'px-2 sm:px-2.5 py-1 rounded-lg transition-all text-xs shrink-0',
                      datePreset === preset
                        ? 'bg-white text-purple-700 font-bold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    {preset === 'all'
                      ? 'All Time'
                      : preset === 'today'
                        ? 'Today'
                        : preset === '7days'
                          ? '7 Days'
                          : 'This Month'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Actor filter: numeric user id only — validated client-side, never sent raw */}
          <div className="w-full lg:w-56">
            <input
              value={actorInput}
              onChange={(e) => {
                setActorInput(e.target.value)
                setPageNumber(1)
              }}
              inputMode="numeric"
              placeholder="Filter by actor ID..."
              aria-label="Filter by actor user ID"
              className={cn(
                'w-full px-3 py-2 text-xs rounded-xl border bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500',
                isActorInputInvalid ? 'border-red-400' : 'border-slate-200',
              )}
            />
            {isActorInputInvalid && (
              <p className="text-[11px] text-red-600 font-medium mt-1">
                Enter a positive numeric user ID.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Result meta */}
      <div className="flex items-center gap-2 text-xs text-slate-500 font-medium px-1">
        <Lock className="w-3.5 h-3.5" />
        <span>
          {isLoading ? 'Loading...' : `${totalCount} records${totalPages > 1 ? ` · Page ${pageNumber}/${totalPages}` : ''}`}
        </span>
        {isFetching && !isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />}
      </div>

      {/* Content states */}
      {isLoading ? (
        <div className="p-16 flex flex-col items-center justify-center gap-3 bg-white rounded-3xl border border-slate-200 shadow-xs">
          <Loader2 className="w-8 h-8 text-purple-600 animate-spin" />
          <span className="text-xs text-slate-500 font-medium">Loading audit trail...</span>
        </div>
      ) : isError ? (
        <div className="p-8 text-center bg-red-50 rounded-3xl border border-red-200 space-y-3 shadow-xs">
          <p className="text-sm font-bold text-red-700">Failed to load audit trail</p>
          <p className="text-xs text-red-600">
            {getAdminApiErrorMessage(error, 'Please try again later.')}
          </p>
          <Button variant="outline" onClick={() => refetch()} className="text-xs">
            Try Again
          </Button>
        </div>
      ) : logs.length === 0 ? (
        <div className="p-16 text-center bg-white rounded-3xl border border-dashed border-slate-300 space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
            <ScrollText className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-sm text-slate-800">No audit records found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Rows appear here automatically once admin actions run (e.g. account create, role or
            status changes). Try widening the date range or clearing filters.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100 bg-slate-50/60">
                  <th className="px-5 py-3 font-bold text-left">Time</th>
                  <th className="px-5 py-3 font-bold text-left">Action</th>
                  <th className="px-5 py-3 font-bold text-left">Target</th>
                  <th className="px-5 py-3 font-bold text-left">Actor</th>
                  <th className="px-5 py-3 font-bold text-left">Details</th>
                  <th className="px-5 py-3 font-bold text-right">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-[13px] text-slate-800 font-medium">
                        {formatDateTime(log.createdAt)}
                      </p>
                      <p className="text-[11px] text-slate-400">{fromNow(log.createdAt)}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <ActionBadge action={log.action} />
                    </td>
                    <td className="px-5 py-3.5 text-left">
                      <TargetCell log={log} />
                    </td>
                    <td className="px-5 py-3.5">
                      <ActorCell log={log} />
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs text-slate-600 whitespace-pre-wrap break-words max-w-[420px]">
                        {formatAuditDetails(log.details)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <span className="text-xs text-slate-500 font-mono">
                        {formatAuditIp(log.ipAddress)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalCount > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-3 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/50">
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 font-medium text-center sm:text-left">
                  Showing <strong className="text-slate-700">{fromRecord}</strong> -{' '}
                  <strong className="text-slate-700">{toRecord}</strong> of{' '}
                  <strong className="text-slate-700">{totalCount}</strong> records (Page {pageNumber} of {totalPages})
                </span>
                <label className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                  Per page:
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value))
                      setPageNumber(1)
                    }}
                    className="text-xs rounded-lg border border-slate-200 px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pageNumber <= 1 || isFetching}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                  className="text-xs h-8 px-2 sm:px-2.5"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:mr-1" />
                  <span className="hidden sm:inline">Previous</span>
                </Button>
                <div className="flex items-center gap-1 px-0.5 sm:px-1">
                  {getPageNumbers(pageNumber, totalPages, 5).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPageNumber(p)}
                      disabled={isFetching}
                      className={cn(
                        'w-7 h-7 rounded-lg text-xs font-bold transition-colors',
                        p === pageNumber
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-200/70',
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pageNumber >= totalPages || isFetching}
                  onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                  className="text-xs h-8 px-2 sm:px-2.5"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight className="w-3.5 h-3.5 sm:ml-1" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default AuditLogPage
