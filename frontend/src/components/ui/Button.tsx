import React from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/shared/utils'

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  isLoading?: boolean
  leadingIcon?: React.ReactNode
  trailingIcon?: React.ReactNode
}

function Button({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  leadingIcon,
  trailingIcon,
  className,
  ...props
}: ButtonProps) {
  const baseStyles = 'inline-flex items-center justify-center font-semibold rounded-xl transition-all focus:outline-none focus:ring-3 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer'

  const variants = {
    primary: 'bg-gradient-to-r from-[#0872bd] to-[#065ca6] hover:from-[#097ecf] hover:to-[#0768bb] text-white focus:ring-sky-500/30 shadow-md shadow-sky-900/10 active:translate-y-px',
    secondary: 'bg-slate-100 hover:bg-slate-200 text-slate-800 focus:ring-slate-400/30',
    outline: 'border border-slate-300 hover:bg-slate-50 text-slate-700 focus:ring-sky-500/30',
    danger: 'bg-red-600 hover:bg-red-700 text-white focus:ring-red-500/30 shadow-sm',
    ghost: 'hover:bg-slate-100 text-slate-700 focus:ring-slate-400/30',
  }

  const sizes = {
    sm: 'text-xs px-3 py-1.5 gap-1.5',
    md: 'text-sm px-4 py-2.5 gap-2',
    lg: 'text-base px-5 py-3 gap-2.5',
  }

  return (
    <button
      className={cn(baseStyles, variants[variant], sizes[size], className)}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-current" />
      ) : (
        leadingIcon && <span className="inline-flex shrink-0">{leadingIcon}</span>
      )}
      <span className="inline-flex items-center justify-center gap-2">{children}</span>
      {!isLoading && trailingIcon && <span className="inline-flex shrink-0">{trailingIcon}</span>}
    </button>
  )
}

export default Button
