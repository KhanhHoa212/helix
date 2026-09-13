import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/shared/utils/cn'
import { createPortal } from 'react-dom'

interface SlidePanelProps {
  isOpen: boolean
  onClose: () => void
  title: React.ReactNode
  children: React.ReactNode
  className?: string
  width?: string
}

export function SlidePanel({
  isOpen,
  onClose,
  title,
  children,
  className,
  width = 'max-w-md md:max-w-lg lg:max-w-xl',
}: SlidePanelProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [isOpen, onClose])

  // Prevent body scroll when panel is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'unset'
    }
    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [isOpen])

  if (!mounted) return null

  const panelContent = (
    <>
      {/* Backdrop */}
      <div
        className={cn(
          'fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 ease-in-out',
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        )}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        className={cn(
          'fixed inset-y-0 right-0 z-[101] w-full bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-in-out sm:border-l sm:border-slate-200',
          width,
          isOpen ? 'translate-x-0' : 'translate-x-full',
          className
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-white/80 backdrop-blur-md shrink-0">
          <div className="font-bold text-slate-900 text-lg flex-1 truncate pr-4">
            {title}
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors shrink-0 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-slate-50/50">
          {children}
        </div>
      </div>
    </>
  )

  return createPortal(panelContent, document.body)
}

export default SlidePanel
