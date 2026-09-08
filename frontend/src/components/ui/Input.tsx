import React, { forwardRef } from 'react'
import { cn } from '@/shared/utils'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  leadingIcon?: React.ReactNode
  trailingElement?: React.ReactNode
}

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, id, leadingIcon, trailingElement, className, disabled, ...props },
  ref
) {
  return (
    <div className="w-full space-y-1.5 text-left">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-bold text-slate-700 tracking-wide"
        >
          {label}
        </label>
      )}
      <div className="relative rounded-xl shadow-xs">
        {leadingIcon && (
          <span
            className="pointer-events-none absolute inset-y-0 left-0 flex w-11 items-center justify-center text-slate-400 z-10"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        )}
        <input
          ref={ref}
          id={id}
          disabled={disabled}
          className={cn(
            'block w-full h-11 rounded-xl border border-slate-300 bg-white py-2 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400',
            leadingIcon && 'pl-11',
            trailingElement && 'pr-11',
            error && 'border-red-500 focus:border-red-500 focus:ring-red-500/20',
            className
          )}
          aria-invalid={error ? true : undefined}
          {...props}
        />
        {trailingElement && (
          <span className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 z-10">
            {trailingElement}
          </span>
        )}
      </div>
      {error && <p className="text-xs text-red-600 font-medium mt-1">{error}</p>}
      {!error && hint && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
    </div>
  )
})

export default Input
