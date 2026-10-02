import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Check, Copy, Eye, EyeOff, Info, KeyRound, Mail, ShieldAlert, Sparkles, X } from 'lucide-react'
import { Button, Field, fieldControlClassName } from '@/components/ui'
import { USER_ROLES, USER_ROLE_LABELS, type UserRole } from '../types'
import { phoneSchema } from '../utils/phoneValidation'

function formatRoleOption(role: UserRole): string {
  const label = USER_ROLE_LABELS[role]
  return label === role ? label : `${label} (${role})`
}

export interface CreateUserFormData {
  fullName: string
  email: string
  provisionMethod: 'invite' | 'manual'
  password?: string
  role: UserRole
  phone?: string | null
}

const createUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Please enter full name.')
    .max(150, 'Full name cannot exceed 150 characters.'),
  email: z
    .string()
    .trim()
    .min(1, 'Please enter email address.')
    .email('Invalid email address format.')
    .max(150, 'Email cannot exceed 150 characters.'),
  password: z.string().optional(),
  role: z.enum(USER_ROLES as [UserRole, ...UserRole[]], {
    errorMap: () => ({ message: 'Invalid role selected.' }),
  }),
  phone: phoneSchema,
})

type FormValues = z.infer<typeof createUserSchema>

interface UserFormModalProps {
  isOpen: boolean
  isSubmitting: boolean
  onClose: () => void
  onSubmit: (data: CreateUserFormData) => void
}

export function UserFormModal({ isOpen, isSubmitting, onClose, onSubmit }: UserFormModalProps) {
  const [provisionMethod, setProvisionMethod] = useState<'invite' | 'manual'>('invite')
  const [showPassword, setShowPassword] = useState(false)
  const [copied, setCopied] = useState(false)
  const [hasGeneratedPassword, setHasGeneratedPassword] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      role: 'Student',
      phone: '',
    },
  })

  if (!isOpen) return null

  const handleClose = () => {
    reset()
    setProvisionMethod('invite')
    setShowPassword(false)
    setCopied(false)
    setHasGeneratedPassword(false)
    onClose()
  }

  const switchProvisionMethod = (method: 'invite' | 'manual') => {
    setProvisionMethod(method)
    if (method === 'invite') {
      clearErrors('password')
    }
  }

  const submit = (data: FormValues) => {
    if (provisionMethod === 'manual') {
      const pwd = data.password?.trim()
      if (!pwd) {
        setError('password', { message: 'Please enter initial password.' })
        return
      }
      if (pwd.length < 8) {
        setError('password', { message: 'Password must be at least 8 characters.' })
        return
      }
      if (pwd.length > 100) {
        setError('password', { message: 'Password cannot exceed 100 characters.' })
        return
      }
    }
    onSubmit({
      ...data,
      provisionMethod,
      password: provisionMethod === 'manual' ? data.password : undefined,
    })
  }

  const generateRandomPassword = () => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    const lower = 'abcdefghijkmnopqrstuvwxyz'
    const numbers = '23456789'
    const symbols = '@#$!%*?&'
    const all = upper + lower + numbers + symbols
    let pwd = ''
    pwd += upper[Math.floor(Math.random() * upper.length)]
    pwd += lower[Math.floor(Math.random() * lower.length)]
    pwd += numbers[Math.floor(Math.random() * numbers.length)]
    pwd += symbols[Math.floor(Math.random() * symbols.length)]
    for (let i = pwd.length; i < 12; i++) {
      pwd += all[Math.floor(Math.random() * all.length)]
    }
    const shuffled = pwd.split('').sort(() => 0.5 - Math.random()).join('')
    setValue('password', shuffled, { shouldValidate: true })
    setHasGeneratedPassword(true)
    setShowPassword(true)
  }

  const handleCopyPassword = async () => {
    const currentPwd = getValues('password')
    if (!currentPwd) return
    await navigator.clipboard.writeText(currentPwd)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Portal to document.body so the backdrop covers the full viewport.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-black text-slate-900">Create New Account</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure user details and choose password activation or manual provisioning.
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

        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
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

          <Field
            label="Email Address"
            required
            error={errors.email?.message}
          >
            <input
              className={fieldControlClassName}
              type="email"
              placeholder="user@example.com"
              autoComplete="off"
              {...register('email')}
            />
          </Field>

          {/* Provisioning Mode Toggle */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 tracking-wide">
              Account Activation Method *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => switchProvisionMethod('invite')}
                className={`flex flex-col items-start p-3 rounded-2xl border text-left transition-all ${
                  provisionMethod === 'invite'
                    ? 'border-brand-500 bg-brand-50/50 ring-2 ring-brand-500/20 text-brand-950'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <Mail className="w-3.5 h-3.5 text-brand-600" />
                  <span>Email Activation</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-semibold px-1.5 py-0.2 rounded-full">
                    Recommended
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  Sends a 72-hour secure link for user to set their password.
                </p>
              </button>

              <button
                type="button"
                onClick={() => switchProvisionMethod('manual')}
                className={`flex flex-col items-start p-3 rounded-2xl border text-left transition-all ${
                  provisionMethod === 'manual'
                    ? 'border-brand-500 bg-brand-50/50 ring-2 ring-brand-500/20 text-brand-950'
                    : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <KeyRound className="w-3.5 h-3.5 text-slate-600" />
                  <span>Manual Password</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  Set password now and hand over out-of-band.
                </p>
              </button>
            </div>
          </div>

          {/* Conditional UI based on Provisioning Method */}
          {provisionMethod === 'invite' ? (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50/80 border border-sky-100 text-sky-900 text-xs">
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <p className="text-slate-600 text-[11px] leading-relaxed">
                Account will be created in <strong className="font-semibold text-slate-800">Pending</strong> status. An invitation email with a secure password setup link (valid for 72 hours) will be delivered to the user.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <Field
                label={
                  <div className="flex items-center justify-between w-full">
                    <span>Initial Password *</span>
                    <div className="flex items-center gap-1.5">
                      {hasGeneratedPassword && (
                        <button
                          type="button"
                          onClick={handleCopyPassword}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 transition px-1.5 py-0.5 rounded hover:bg-slate-100"
                          title="Copy password to clipboard"
                        >
                          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copied ? 'Copied!' : 'Copy'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={generateRandomPassword}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800 transition bg-sky-50 hover:bg-sky-100 px-2 py-0.5 rounded-md"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                        <span>Generate</span>
                      </button>
                    </div>
                  </div>
                }
                required
                error={errors.password?.message}
              >
                <div className="relative">
                  <input
                    className={`${fieldControlClassName} pr-10`}
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none"
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </Field>

              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200/60 text-amber-900 text-[11px]">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  For security (BR-04), passwords are not included in emails. Please copy and provide this password to the user securely.
                </span>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="admin-user-role" className="block text-xs font-bold text-slate-700 tracking-wide">
              Role *
            </label>
            <select
              id="admin-user-role"
              {...register('role')}
              className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15"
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

          <Field label="Phone Number" error={errors.phone?.message}>
            <input
              className={fieldControlClassName}
              placeholder="+84 90xxxxxxx (optional)"
              autoComplete="off"
              {...register('phone')}
            />
          </Field>

          <div className="pt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={handleClose} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmitting} className="text-xs font-bold">
              {isSubmitting
                ? 'Creating…'
                : provisionMethod === 'invite'
                  ? 'Create & Send Invitation'
                  : 'Create Account'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}

