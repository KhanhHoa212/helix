import { useEffect, useState } from 'react'
import dayjs from 'dayjs'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button, ConfirmDialog, Input } from '@/components/ui'
import { useAuth } from '@/features/auth'
import { cn } from '@/shared/utils'
import { formatDate } from '@/shared/utils/date'
import {
  getAdminApiErrorMessage,
  useCreateUser,
  useSetUserStatus,
  useUpdateUser,
  useUsers,
} from '../../hooks/useUsers'
import {
  type UserDto,
  type UserRole,
  type UserStatus,
} from '../../types'
import { UserRoleBadge, UserStatusBadge } from '../../components/UserBadges'
import { UserFormModal, type CreateUserFormData } from '../../components/UserFormModal'
import { EditUserModal, type UpdateUserFormData } from '../../components/EditUserModal'
import { FilterDropdown, type FilterDropdownOption } from '../../components/FilterDropdown'

const SEARCH_DEBOUNCE_MS = 400
const PAGE_SIZE = 20
export type DatePreset = 'all' | 'today' | '7days' | 'month'

const ROLE_FILTER_OPTIONS: FilterDropdownOption<UserRole | 'All'>[] = [
  { value: 'All', label: 'All Roles', dotColor: 'bg-slate-400' },
  { value: 'Admin', label: 'Administrator', dotColor: 'bg-purple-500' },
  { value: 'Coordinator', label: 'Coordinator', dotColor: 'bg-sky-500' },
  { value: 'Mentor', label: 'Mentor', dotColor: 'bg-emerald-500' },
  { value: 'Student', label: 'Student', dotColor: 'bg-amber-500' },
  { value: 'HopeSchoolRepresentative', label: 'Hope School Rep', dotColor: 'bg-indigo-500' },
]

const STATUS_FILTER_OPTIONS: FilterDropdownOption<UserStatus | 'All'>[] = [
  { value: 'All', label: 'All Statuses', dotColor: 'bg-slate-400' },
  { value: 'Active', label: 'Active', dotColor: 'bg-emerald-500' },
  { value: 'Pending', label: 'Pending', dotColor: 'bg-amber-500' },
  { value: 'Inactive', label: 'Inactive', dotColor: 'bg-slate-400' },
]

function getPageNumbers(currentPage: number, totalPages: number, maxVisible = 5): number[] {
  if (totalPages <= maxVisible) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }

  let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2))
  let endPage = startPage + maxVisible - 1

  if (endPage > totalPages) {
    endPage = totalPages
    startPage = Math.max(1, endPage - maxVisible + 1)
  }

  const pages: number[] = []
  for (let i = startPage; i <= endPage; i++) {
    pages.push(i)
  }
  return pages
}


export function UserManagementPage() {
  const { user: currentUser } = useAuth()
  const currentUserId = currentUser ? String(currentUser.id) : null

  const [roleFilter, setRoleFilter] = useState<UserRole | 'All'>('All')
  const [statusFilter, setStatusFilter] = useState<UserStatus | 'All'>('All')
  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserDto | null>(null)
  const [statusConfirmation, setStatusConfirmation] = useState<{
    target: UserDto
    nextStatus: UserStatus
  } | null>(null)

  // Debounce search so each keystroke does not fire a server query (performance).
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setPageNumber(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchInput])

  const handleRoleChangeFilter = (value: UserRole | 'All') => {
    setRoleFilter(value)
    setPageNumber(1)
  }

  const handleStatusChangeFilter = (value: UserStatus | 'All') => {
    setStatusFilter(value)
    setPageNumber(1)
  }

  const handleSelectDatePreset = (preset: DatePreset) => {
    setDatePreset(preset)
    setPageNumber(1)
  }

  // Convert date preset to UTC ISO boundaries for query accuracy (BR-43)
  const { createdFromIso, createdToIso } = (() => {
    if (datePreset === 'today') {
      return {
        createdFromIso: dayjs().startOf('day').toISOString(),
        createdToIso: dayjs().endOf('day').toISOString(),
      }
    }
    if (datePreset === '7days') {
      return {
        createdFromIso: dayjs().subtract(7, 'day').startOf('day').toISOString(),
        createdToIso: dayjs().endOf('day').toISOString(),
      }
    }
    if (datePreset === 'month') {
      return {
        createdFromIso: dayjs().startOf('month').startOf('day').toISOString(),
        createdToIso: dayjs().endOf('day').toISOString(),
      }
    }
    return { createdFromIso: undefined, createdToIso: undefined }
  })()

  const { data, isLoading, isFetching, isError, error, refetch } = useUsers({
    role: roleFilter === 'All' ? undefined : roleFilter,
    status: statusFilter === 'All' ? undefined : statusFilter,
    searchTerm: debouncedSearch || undefined,
    createdFrom: createdFromIso,
    createdTo: createdToIso,
    pageNumber,
    pageSize: PAGE_SIZE,
  })

  const createMutation = useCreateUser()
  const updateMutation = useUpdateUser()
  const statusMutation = useSetUserStatus()

  const users: UserDto[] = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = data?.totalPages ?? 0

  const fromRecord = totalCount > 0 ? (pageNumber - 1) * PAGE_SIZE + 1 : 0
  const toRecord = totalCount > 0 ? Math.min(pageNumber * PAGE_SIZE, totalCount) : 0
  const hasDateFilter = datePreset !== 'all'

  const isSelf = (target: UserDto) => currentUserId !== null && String(target.id) === currentUserId

  const handleCreate = (form: CreateUserFormData) => {
    createMutation.mutate(
      {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        phone: form.phone?.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success('Account created successfully!')
          setIsCreateOpen(false)
          setPageNumber(1)
        },
        onError: (err: unknown) =>
          toast.error(getAdminApiErrorMessage(err, 'Failed to create account.')),
      },
    )
  }

  const handleUpdate = (form: UpdateUserFormData) => {
    if (!editingUser) return
    updateMutation.mutate(
      {
        id: editingUser.id,
        payload: {
          fullName: form.fullName.trim(),
          phone: form.phone?.trim() || null,
          role: form.role,
          status: form.status,
        },
      },
      {
        onSuccess: () => {
          toast.success(`Account for "${form.fullName}" updated successfully!`)
          setEditingUser(null)
        },
        onError: (err: unknown) =>
          toast.error(getAdminApiErrorMessage(err, 'Failed to update account.')),
      },
    )
  }

  const handleToggleStatus = (target: UserDto) => {
    // Client-side mirror of backend UserAdminGuards: never lock your own account (BR-42 soft-delete only).
    if (isSelf(target)) {
      toast.error('You cannot deactivate your own account.')
      return
    }
    const nextStatus: UserStatus = target.status === 'Active' ? 'Inactive' : 'Active'
    setStatusConfirmation({ target, nextStatus })
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            {/* Tag AD-02 · ADMIN */}
            <div className="flex items-center gap-2">
              <span className="w-4 h-[2.5px] bg-[#f97316] rounded-full inline-block" />
              <span className="text-xs sm:text-sm font-black tracking-wider text-[#0284c7] uppercase">
                AD-02 · ADMIN
              </span>
            </div>

            {/* Title */}
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0a365c] tracking-tight">
              User management
            </h1>

            {/* Subtitle */}
            <p className="text-sm sm:text-base text-slate-600 font-medium max-w-2xl">
              Create, assign roles, activate and manage account lifecycle.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap">
            <Button
              type="button"
              variant="outline"
              onClick={() => toast.info('Feature Import CSV will be available soon.')}
              className="bg-white hover:bg-slate-50 text-[#0284c7] border-[#0284c7]/40 font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-xs flex items-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#0284c7]" />
              Import CSV
            </Button>

            <Button
              type="button"
              variant="primary"
              onClick={() => setIsCreateOpen(true)}
              className="bg-[#0284c7] hover:bg-[#0369a1] text-white border-[#0284c7] font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-sm flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4 text-white" />
              Create user
            </Button>
          </div>
        </div>

        {/* Unified Divider: Short Bold Accent smoothly connecting into Long Light Line */}
        <div className="flex items-center w-full mt-4 sm:mt-5">
          <div className="w-14 sm:w-16 h-[2.5px] bg-[#0a4d7c] rounded-l-full shrink-0" />
          <div className="flex-1 h-[1.5px] bg-sky-200/80 rounded-r-full" />
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Role, Status, and Created Date Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center flex-wrap gap-2.5 sm:gap-3">
            {/* Dropdowns row */}
            <div className="flex items-center gap-2 sm:gap-3">
              <FilterDropdown
                id="admin-filter-role"
                label="Role"
                value={roleFilter}
                options={ROLE_FILTER_OPTIONS}
                onChange={handleRoleChangeFilter}
                menuWidth="min-w-[170px]"
              />

              <FilterDropdown
                id="admin-filter-status"
                label="Status"
                value={statusFilter}
                options={STATUS_FILTER_OPTIONS}
                onChange={handleStatusChangeFilter}
                menuWidth="min-w-full"
              />
            </div>

            {/* Created Date Filter (Presets: All Time, Today, 7 Days, This Month) */}
            <div className="flex items-center gap-1.5 sm:gap-2 sm:pl-2.5 sm:border-l sm:border-slate-200 overflow-x-auto pb-0.5 sm:pb-0">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Created:
              </span>
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl text-xs font-semibold text-slate-600 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectDatePreset('all')}
                  className={cn(
                    'px-2 sm:px-2.5 py-1 rounded-lg transition-all text-xs shrink-0',
                    datePreset === 'all'
                      ? 'bg-white text-purple-700 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  All Time
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDatePreset('today')}
                  className={cn(
                    'px-2 sm:px-2.5 py-1 rounded-lg transition-all text-xs shrink-0',
                    datePreset === 'today'
                      ? 'bg-white text-purple-700 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDatePreset('7days')}
                  className={cn(
                    'px-2 sm:px-2.5 py-1 rounded-lg transition-all text-xs shrink-0',
                    datePreset === '7days'
                      ? 'bg-white text-purple-700 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectDatePreset('month')}
                  className={cn(
                    'px-2 sm:px-2.5 py-1 rounded-lg transition-all text-xs shrink-0',
                    datePreset === 'month'
                      ? 'bg-white text-purple-700 font-bold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  This Month
                </button>
              </div>
            </div>
          </div>

          {/* Search Input */}
          <div className="w-full lg:w-72">
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or email..."
              leadingIcon={<Search className="w-4 h-4" />}
            />
          </div>
        </div>
      </div>


      {/* Content states */}
      {isLoading ? (
        <div className="p-16 flex flex-col items-center justify-center gap-3 bg-white rounded-3xl border border-slate-200 shadow-xs">
          <Loader2 className="w-8 h-8 text-purple-600 animate-spin" />
          <span className="text-xs text-slate-500 font-medium">Loading user directory...</span>
        </div>
      ) : isError ? (
        <div className="p-8 text-center bg-red-50 rounded-3xl border border-red-200 space-y-3 shadow-xs">
          <p className="text-sm font-bold text-red-700">Failed to load user directory</p>
          <p className="text-xs text-red-600">
            {getAdminApiErrorMessage(error, 'Please try again later.')}
          </p>
          <Button variant="outline" onClick={() => refetch()} className="text-xs">
            Try Again
          </Button>
        </div>
      ) : users.length === 0 ? (
        <div className="p-16 text-center bg-white rounded-3xl border border-dashed border-slate-300 space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-sm text-slate-800">No accounts found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try loosening your filters, date ranges, or search keywords. If this is a new system, create the first account.
          </p>
          {hasDateFilter && (
            <Button
              variant="outline"
              onClick={() => handleSelectDatePreset('all')}
              className="text-xs mr-2 font-medium"
            >
              Reset to All Time
            </Button>
          )}
          <Button onClick={() => setIsCreateOpen(true)} variant="primary" className="text-xs font-bold">
            <Plus className="w-3.5 h-3.5 mr-1" /> Create Account Now
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[880px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100 bg-slate-50/60">
                  <th className="px-5 py-3 font-bold text-left">Name</th>
                  <th className="px-5 py-3 font-bold text-center">Phone</th>
                  <th className="px-5 py-3 font-bold text-center">Role</th>
                  <th className="px-5 py-3 font-bold text-center">Status</th>
                  <th className="px-5 py-3 font-bold text-center">Created Date</th>
                  <th className="px-5 py-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((target) => {
                  const self = isSelf(target)
                  const busy = statusMutation.isPending || updateMutation.isPending
                  return (
                    <tr key={target.id} className="hover:bg-slate-50/60 transition-colors">
                      {/* Name & Email Column (Matches Image 2) */}
                      <td className="px-5 py-3.5 text-left">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 text-sm truncate flex items-center gap-2">
                            <span className="truncate">{target.fullName}</span>
                            {self && (
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-700 border border-sky-200 shrink-0">
                                You
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 truncate max-w-[280px] mt-0.5">
                            {target.email}
                          </p>
                        </div>
                      </td>

                      {/* Phone Column - Centered */}
                      <td className="px-5 py-3.5 text-center">
                        <span className="text-[13px] text-slate-600 font-medium">
                          {target.phone || '—'}
                        </span>
                      </td>

                      {/* Clean Role Badge Column - Centered */}
                      <td className="px-5 py-3.5 text-center">
                        <div className="flex justify-center">
                          <UserRoleBadge role={target.role} />
                        </div>
                      </td>

                      {/* Clean Status Badge Column - Centered */}
                      <td className="px-5 py-3.5 text-center">
                        <div className="flex justify-center">
                          <UserStatusBadge status={target.status} />
                        </div>
                      </td>

                      {/* Created Date Column - Centered */}
                      <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap text-center">
                        {formatDate(target.createdAt)}
                      </td>

                      {/* Actions Column: Edit Button & Delete/Deactivate Button */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingUser(target)}
                            disabled={busy}
                            title={`Edit details for ${target.fullName}`}
                            className="h-8 px-2.5 text-xs text-purple-700 hover:bg-purple-50 hover:border-purple-300 border-slate-200 font-bold"
                          >
                            <Pencil className="w-3.5 h-3.5 mr-1 text-purple-600" />
                            Edit
                          </Button>

                          <button
                            type="button"
                            onClick={() => handleToggleStatus(target)}
                            disabled={self || busy}
                            title={
                              self
                                ? 'You cannot deactivate your own account'
                                : target.status === 'Active'
                                  ? `Deactivate ${target.fullName} (soft delete)`
                                  : `Reactivate ${target.fullName}`
                            }
                            className={cn(
                              'h-8 px-2.5 inline-flex items-center text-xs font-bold rounded-xl border transition-colors whitespace-nowrap',
                              target.status === 'Active'
                                ? 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100 hover:border-red-300'
                                : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300',
                              self && 'opacity-50 cursor-not-allowed',
                            )}
                          >
                            {target.status === 'Active' ? (
                              <>
                                <Trash2 className="w-3.5 h-3.5 mr-1 text-red-600" />
                                Delete
                              </>
                            ) : (
                              <>
                                <RotateCcw className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                                Activate
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer (server-side, high performance for 1000+ records) */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-3 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/50">
              <span className="text-xs text-slate-500 font-medium text-center sm:text-left">
                Showing <strong className="text-slate-700">{fromRecord}</strong> -{' '}
                <strong className="text-slate-700">{toRecord}</strong> of{' '}
                <strong className="text-slate-700">{totalCount}</strong> accounts (Page {pageNumber} of {totalPages})
              </span>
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

                {/* Page number indicators */}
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

      {/* Create User Modal */}
      <UserFormModal
        isOpen={isCreateOpen}
        isSubmitting={createMutation.isPending}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreate}
      />

      {/* Edit User Modal */}
      <EditUserModal
        isOpen={Boolean(editingUser)}
        isSubmitting={updateMutation.isPending}
        user={editingUser}
        isSelf={editingUser ? isSelf(editingUser) : false}
        onClose={() => setEditingUser(null)}
        onSubmit={handleUpdate}
      />

      <ConfirmDialog
        isOpen={statusConfirmation !== null}
        title={statusConfirmation?.nextStatus === 'Inactive' ? 'Deactivate account?' : 'Reactivate account?'}
        description={statusConfirmation ? (
          <>
            <strong>{statusConfirmation.target.fullName}</strong> ({statusConfirmation.target.email}) will be{' '}
            {statusConfirmation.nextStatus === 'Inactive' ? 'deactivated without deleting account data' : 'allowed to access the system again'}.
          </>
        ) : null}
        confirmLabel={statusConfirmation?.nextStatus === 'Inactive' ? 'Deactivate' : 'Reactivate'}
        tone={statusConfirmation?.nextStatus === 'Inactive' ? 'danger' : 'primary'}
        isPending={statusMutation.isPending}
        onClose={() => setStatusConfirmation(null)}
        onConfirm={() => {
          if (!statusConfirmation) return
          const { target, nextStatus } = statusConfirmation
          const action = nextStatus === 'Inactive' ? 'deactivate' : 'reactivate'
          statusMutation.mutate(
            { id: target.id, status: nextStatus },
            {
              onSuccess: () => toast.success(`Account ${action === 'deactivate' ? 'deactivated' : 'reactivated'} successfully!`),
              onError: (err: unknown) =>
                toast.error(getAdminApiErrorMessage(err, `Failed to ${action} account.`)),
            },
          )
          setStatusConfirmation(null)
        }}
      />
    </div>
  )
}

export default UserManagementPage
