import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Calendar, Clock, Mail, ShieldAlert, X } from 'lucide-react'
import { Button, Field, fieldControlClassName } from '@/components/ui'
import { formatDate } from '@/shared/utils/date'
import {
  USER_ROLES,
  USER_ROLE_LABELS,
  USER_STATUSES,
  USER_STATUS_LABELS,
  type UserDto,
  type UserRole,
  type UserStatus,
} from '../types'

function formatRoleOption(role: UserRole): string {
  const label = USER_ROLE_LABELS[role]
  return label === role ? label : `${label} (${role})`
}

const updateUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Please enter full name.')
    .max(150, 'Full name cannot exceed 150 characters.'),
  phone: z
    .string()
    .trim()
    .max(20, 'Phone number cannot exceed 20 characters.')
    .optional()
    .or(z.literal('')),
  role: z.enum(USER_ROLES as [UserRole, ...UserRole[]], {
    errorMap: () => ({ message: 'Invalid role selected.' }),
  }),
  status: z.enum(USER_STATUSES as [UserStatus, ...UserStatus[]], {
    errorMap: () => ({ message: 'Invalid status selected.' }),
  }),
})

export type UpdateUserFormData = z.infer<typeof updateUserSchema>

interface EditUserModalProps {
  isOpen: boolean
  isSubmitting: boolean
  user: UserDto | null
  isSelf: boolean
  onClose: () => void
  onSubmit: (data: UpdateUserFormData) => void
}

export function EditUserModal({
  isOpen,
  isSubmitting,
  user,
  isSelf,
  onClose,
  onSubmit,
}: EditUserModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateUserFormData>({
    resolver: zodResolver(updateUserSchema),
  })

  useEffect(() => {
    if (user) {
      reset({
        fullName: user.fullName,
        phone: user.phone || '',
        role: user.role,
        status: user.status,
      })
    }
  }, [user, reset])

  if (!isOpen || !user) return null

  const handleClose = () => {
    reset()
    onClose()
  }

  const submit = (data: UpdateUserFormData) => {
    onSubmit(data)
  }

  // Portal to document.body so the backdrop covers the full viewport.
  // An inline fixed overlay would be clipped by transformed ancestors.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-black text-slate-900">Edit User Account</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Update account details, role permissions, and active status for #{user.id}.
            </p>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Self Account Alert Notice */}
        {isSelf && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p>
              <strong>You are editing your own account.</strong> Security policies prevent self-demoting
              your role or deactivating your own account (BR-06, BR-42).
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          {/* Readonly Email Indicator */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 tracking-wide">
              Email Address
            </label>
            <div className="flex items-center gap-2 px-3.5 h-11 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600">
              <Mail className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate font-medium">{user.email}</span>
              <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-200/60 px-2 py-0.5 rounded-md">
                Verified
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Email is linked to authentication credentials and Google SSO.
            </p>
          </div>

          <Field
            label="Full Name"
            required
            error={errors.fullName?.message}
          >
            <input
              className={fieldControlClassName}
              placeholder="e.g. John Doe"
              autoFocus
              {...register('fullName')}
            />
          </Field>

          <Field label="Phone Number" error={errors.phone?.message}>
            <input
              className={fieldControlClassName}
              placeholder="+84 90xxxxxxx (optional)"
              autoComplete="off"
              {...register('phone')}
            />
          </Field>

          {/* Role Select */}
          <div className="space-y-1.5">
            <label htmlFor="edit-user-role" className="block text-xs font-bold text-slate-700 tracking-wide">
              Role *
            </label>
            <select
              id="edit-user-role"
              disabled={isSelf}
              {...register('role')}
              className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-purple-600 focus:outline-none focus:ring-3 focus:ring-purple-500/15 disabled:opacity-50 disabled:bg-slate-100 disabled:cursor-not-allowed"
            >
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>
                  {formatRoleOption(role)}
                </option>
              ))}
            </select>
            {errors.role?.message && (
              <p className="text-xs text-red-600 font-medium mt-1">{errors.role.message}</p>
            )}
          </div>

          {/* Status Select */}
          <div className="space-y-1.5">
            <label htmlFor="edit-user-status" className="block text-xs font-bold text-slate-700 tracking-wide">
              Status *
            </label>
            <select
              id="edit-user-status"
              disabled={isSelf}
              {...register('status')}
              className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-purple-600 focus:outline-none focus:ring-3 focus:ring-purple-500/15 disabled:opacity-50 disabled:bg-slate-100 disabled:cursor-not-allowed"
            >
              {USER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {USER_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
            {errors.status?.message && (
              <p className="text-xs text-red-600 font-medium mt-1">{errors.status.message}</p>
            )}
          </div>

          {/* Metadata info */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Created: {formatDate(user.createdAt)}</span>
            </div>
            <div className="flex items-center gap-1.5 justify-end">
              <Clock className="w-3.5 h-3.5" />
              <span>Updated: {formatDate(user.updatedAt)}</span>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={handleClose} className="text-xs">
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting}
              className="text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white border-purple-500"
            >
              {isSubmitting ? 'Saving…' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}

export default EditUserModal
